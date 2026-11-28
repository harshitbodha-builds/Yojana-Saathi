import 'dotenv/config';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Request, type Response } from 'express';
import { GoogleGenAI, Type } from '@google/genai';
import type { SchemePack } from './src/engine/types';
import {
  getAllPackStatuses,
  normalizePackState,
  refreshAllPacks,
  resolvePack,
  type PackStateKey,
} from './src/packs/packFeed';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

type SupportedLang = 'bn' | 'as' | 'hi' | 'ne' | 'en';

const LANG_NAMES: Record<SupportedLang, string> = {
  bn: 'Bengali (বাংলা)',
  as: 'Assamese (অসমীয়া)',
  hi: 'Hindi (हिन्दी)',
  ne: 'Nepali (नेपाली)',
  en: 'English',
};

const modelCooldownUntil = new Map<string, number>();
const ttsResponseCache = new Map<string, { audioBase64: string; mimeType: string }>();
const extractResponseCache = new Map<string, Record<string, unknown>>();
const answerResponseCache = new Map<string, string>();

function setBoundedCache<K, V>(cache: Map<K, V>, key: K, value: V, maxSize = 60): void {
  if (cache.size >= maxSize) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function getErrorStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const record = err as { status?: unknown; message?: unknown };
  if (typeof record.status === 'number') return record.status;
  if (typeof record.message === 'string' && (record.message.includes('"code":429') || record.message.includes('RESOURCE_EXHAUSTED'))) {
    return 429;
  }
  return undefined;
}

function parseRetrySeconds(err: unknown): number {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const match = msg.match(/"retryDelay"\s*:\s*"(\d+)s"/);
  if (match) {
    return Math.min(Math.max(Number(match[1]) || 60, 30), 3600);
  }
  return 300;
}

function isModelOnCooldown(model: string): number {
  const until = modelCooldownUntil.get(model) ?? 0;
  const remainingMs = until - Date.now();
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

function handleGeminiRouteError(res: Response, routeLabel: string, model: string, err: unknown, fallbackMessage: string): void {
  const status = getErrorStatus(err);
  if (status === 429) {
    const retryAfterSeconds = parseRetrySeconds(err);
    const wasOnCooldown = isModelOnCooldown(model) > 0;
    modelCooldownUntil.set(model, Date.now() + Math.min(retryAfterSeconds, 900) * 1000);
    if (!wasOnCooldown) {
      console.warn(`[${routeLabel}] Gemini quota reached for ${model}; using deterministic offline fallback for ${Math.min(retryAfterSeconds, 900)}s.`);
    }
    res.status(429).json({
      code: 'QUOTA_EXCEEDED',
      retryAfterSeconds,
      error: 'Gemini API quota exceeded. You can select a billing-enabled API key in Settings > Secrets, or continue using offline deterministic voice mode.',
    });
    return;
  }

  const msg = err instanceof Error ? err.message : fallbackMessage;
  console.warn(`[${routeLabel}] upstream error:`, msg.slice(0, 240));
  res.status(502).json({
    code: 'UPSTREAM_ERROR',
    error: fallbackMessage,
  });
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function normalizeLang(input: unknown): SupportedLang {
  const val = String(input || 'en').toLowerCase();
  if (val === 'bn' || val === 'as' || val === 'hi' || val === 'ne' || val === 'en') {
    return val;
  }
  return 'en';
}

type PackBundle = Record<PackStateKey, SchemePack>;

const require = createRequire(import.meta.url);

function loadSamplePacks(): PackBundle {
  return require('./src/packs/sample_packs.json') as PackBundle;
}

function loadFieldsCatalog(): Array<{ id: string; type: string; values?: Array<string | number> }> {
  return require('./src/packs/fields.json') as Array<{
    id: string;
    type: string;
    values?: Array<string | number>;
  }>;
}

function loadOfficesSample(): unknown[] {
  return require('./src/packs/offices_sample.json') as unknown[];
}

export function createApiApp(): express.Express {
  const app = express();
  const standardJson = express.json({ limit: '256kb' });
  const audioJson = express.json({ limit: '10mb' });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'yojana-saathi',
      voiceAiConfigured: Boolean(getGeminiClient()),
    });
  });

  // Pack Status & Refresh API (Remote Feed -> Synced Local Packs -> Bundled Fallback)
  app.get('/api/packs/status', async (_req: Request, res: Response) => {
    const bundled = loadSamplePacks();
    const packs = await getAllPackStatuses(bundled, __dirname);
    res.json({
      ok: true,
      packs,
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/packs/refresh', async (_req: Request, res: Response) => {
    const bundled = loadSamplePacks();
    const result = await refreshAllPacks(bundled, __dirname);
    res.json({
      ok: true,
      ...result,
      checkedAt: new Date().toISOString(),
    });
  });

  // Pack API: GET /api/packs/:state/version and /api/packs/:state/latest
  app.get('/api/packs/:state/version', async (req: Request, res: Response) => {
    const stateKey = normalizePackState(String(req.params.state || ''));
    if (!stateKey) {
      res.status(404).json({ error: 'Unknown pack state' });
      return;
    }
    const bundled = loadSamplePacks();
    const resolved = await resolvePack(stateKey, bundled[stateKey], __dirname);
    res.setHeader('X-Pack-Source', resolved.origin);
    res.json({
      state: stateKey,
      version: resolved.pack.version,
      updatedAt: resolved.pack.updatedAt,
      source: resolved.origin,
      schemeCount: resolved.pack.schemes.length,
    });
  });

  app.get('/api/packs/:state/latest', async (req: Request, res: Response) => {
    const stateKey = normalizePackState(String(req.params.state || ''));
    if (!stateKey) {
      res.status(404).json({ error: 'Unknown pack state' });
      return;
    }
    const bundled = loadSamplePacks();
    const resolved = await resolvePack(stateKey, bundled[stateKey], __dirname);
    res.setHeader('X-Pack-Source', resolved.origin);
    res.json(resolved.pack);
  });

  // Built-in Audio Transcription (MediaRecorder -> Gemini 3.5 Transcribe)
  app.post('/api/voice/transcribe', audioJson, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured for voice transcription.' });
      return;
    }

    const model = 'gemini-3.5-transcribe';
    const cooldown = isModelOnCooldown(model);
    if (cooldown > 0) {
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        retryAfterSeconds: cooldown,
        error: 'Gemini API quota exceeded for transcription.',
      });
      return;
    }

    const { audioBase64, mimeType, lang } = (req.body ?? {}) as {
      audioBase64?: string;
      mimeType?: string;
      lang?: string;
    };

    if (!audioBase64 || typeof audioBase64 !== 'string') {
      res.status(400).json({ error: 'Missing audioBase64 payload.' });
      return;
    }

    const cleanBase64 = audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
    if (!cleanBase64 || cleanBase64.length < 32) {
      res.status(400).json({ error: 'Audio recording was empty.' });
      return;
    }

    const rawMime = typeof mimeType === 'string' ? mimeType.split(';')[0].trim().toLowerCase() : 'audio/webm';
    const safeMime = ['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/mp3'].includes(rawMime)
      ? rawMime
      : 'audio/webm';
    const targetLang = normalizeLang(lang);

    try {
      const response = await ai.models.generateContent({
        model,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: safeMime,
                data: cleanBase64,
              },
            },
            {
              text: `Transcribe this spoken audio accurately in ${LANG_NAMES[targetLang]} (or whatever Indian/English language is spoken). Return ONLY the exact spoken transcript text with no extra labels or quotes.`,
            },
          ],
        },
      });

      const transcript = (response.text ?? '').trim();
      res.json({ transcript, lang: targetLang });
    } catch (err) {
      handleGeminiRouteError(res, 'voice/transcribe', model, err, 'Voice transcription failed.');
    }
  });

  // Built-in Text-to-Speech (Gemini 3.8 Flash Lite TTS -> audio/wav)
  app.post('/api/voice/tts', standardJson, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured for speech synthesis.' });
      return;
    }

    const { text, lang, slow } = (req.body ?? {}) as {
      text?: string;
      lang?: string;
      slow?: boolean;
    };

    const cleanText = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 900) : '';
    if (!cleanText) {
      res.status(400).json({ error: 'Missing text to speak.' });
      return;
    }

    const targetLang = normalizeLang(lang);
    const cacheKey = `${targetLang}:${Boolean(slow)}:${cleanText}`;
    const cachedAudio = ttsResponseCache.get(cacheKey);
    if (cachedAudio) {
      res.json(cachedAudio);
      return;
    }

    const model = 'gemini-3.8-flash-lite-tts';
    const cooldown = isModelOnCooldown(model);
    if (cooldown > 0) {
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        retryAfterSeconds: cooldown,
        error: 'Gemini API quota exceeded for speech synthesis.',
      });
      return;
    }

    const style = slow
      ? `Speak slowly, clearly, warmly, and patiently in ${LANG_NAMES[targetLang]} for a citizen using a public welfare assistant.`
      : `Speak clearly, warmly, and naturally in ${LANG_NAMES[targetLang]} for a citizen using a public welfare assistant.`;

    try {
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style,
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: 'Kore' },
            },
          },
        },
      });

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        res.status(502).json({ error: 'No audio returned by speech model.' });
        return;
      }

      const payload = { audioBase64: base64Audio, mimeType: 'audio/wav' };
      setBoundedCache(ttsResponseCache, cacheKey, payload, 40);
      res.json(payload);
    } catch (err) {
      handleGeminiRouteError(res, 'voice/tts', model, err, 'Speech synthesis failed.');
    }
  });

  // Built-in Speech-to-Fields Extractor (never decides eligibility; only structures spoken profile answers)
  app.post('/api/voice/extract-fields', standardJson, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured for smart field extraction.' });
      return;
    }

    const { transcript, lang, targetFieldId } = (req.body ?? {}) as {
      transcript?: string;
      lang?: string;
      targetFieldId?: string;
    };

    const cleanTranscript = typeof transcript === 'string' ? transcript.trim().slice(0, 800) : '';
    if (!cleanTranscript) {
      res.status(400).json({ error: 'Missing transcript.' });
      return;
    }

    const targetLang = normalizeLang(lang);
    const cacheKey = `${targetLang}:${targetFieldId ?? ''}:${cleanTranscript.toLowerCase()}`;
    const cachedFields = extractResponseCache.get(cacheKey);
    if (cachedFields) {
      res.json({ fields: cachedFields });
      return;
    }

    const model = 'gemini-3.1-flash-lite';
    const cooldown = isModelOnCooldown(model);
    if (cooldown > 0) {
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        retryAfterSeconds: cooldown,
        error: 'Gemini API quota exceeded for field extraction.',
      });
      return;
    }

    const catalog = loadFieldsCatalog();
    const relevantFields = targetFieldId
      ? catalog.filter((f) => f.id === targetFieldId)
      : catalog.filter((f) => f.id !== 'documents_held');

    const schemaDescription = relevantFields
      .map((f) => (f.values ? `${f.id} (${f.type}: ${f.values.join('|')})` : `${f.id} (${f.type})`))
      .join('\n');

    try {
      const response = await ai.models.generateContent({
        model,
        contents: `Extract structured citizen profile values from the following spoken text (${LANG_NAMES[targetLang]}):
"${cleanTranscript}"

Allowed fields and values:
${schemaDescription}

Rules:
- Only include fields clearly stated or strongly implied by the speaker.
- For income_band: 1 = under 60,000 INR/year, 2 = 60,000-1.2L, 3 = 1.2L-2.5L, 4 = 2.5L-5L, 5 = above 5L.
- For state/home_state: "WB" for West Bengal, "AS" for Assam.
- Never invent or store Aadhaar numbers or bank account numbers.
- If targetFieldId "${targetFieldId ?? ''}" is set and the speaker says "prefer not to say", return value "__prefer_not_to_say" as stringValue.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              entries: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    fieldId: { type: Type.STRING },
                    valueType: { type: Type.STRING, description: 'boolean, number, or string' },
                    boolValue: { type: Type.BOOLEAN },
                    numValue: { type: Type.NUMBER },
                    strValue: { type: Type.STRING },
                  },
                  required: ['fieldId', 'valueType'],
                },
              },
            },
            required: ['entries'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{"entries":[]}').trim()) as {
        entries?: Array<{
          fieldId: string;
          valueType: string;
          boolValue?: boolean;
          numValue?: number;
          strValue?: string;
        }>;
      };

      const fields: Record<string, unknown> = {};
      const validIds = new Set(relevantFields.map((f) => f.id));

      for (const entry of parsed.entries ?? []) {
        if (!validIds.has(entry.fieldId)) continue;
        if (entry.valueType === 'boolean' && typeof entry.boolValue === 'boolean') {
          fields[entry.fieldId] = entry.boolValue;
        } else if (entry.valueType === 'number' && typeof entry.numValue === 'number' && Number.isFinite(entry.numValue)) {
          fields[entry.fieldId] = entry.numValue;
        } else if (entry.valueType === 'string' && typeof entry.strValue === 'string' && entry.strValue.trim()) {
          fields[entry.fieldId] = entry.strValue.trim();
        }
      }

      setBoundedCache(extractResponseCache, cacheKey, fields, 80);
      res.json({ fields });
    } catch (err) {
      handleGeminiRouteError(res, 'voice/extract-fields', model, err, 'Field extraction failed.');
    }
  });

  // Built-in Grounded Voice Q&A (answers citizen questions in spoken style using deterministic engine results)
  app.post('/api/voice/answer', standardJson, async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({ error: 'GEMINI_API_KEY is not configured for voice answers.' });
      return;
    }

    const { question, lang, profileSummary, evaluationsSummary, missingDocsSummary, stateCode } = (req.body ?? {}) as {
      question?: string;
      lang?: string;
      profileSummary?: Record<string, unknown>;
      evaluationsSummary?: Array<{
        id: string;
        name: string;
        outcome: string;
        benefit: string;
        missingFields?: string[];
        failedFields?: string[];
        docsMissing?: string[];
        officeTypes?: string[];
      }>;
      missingDocsSummary?: Array<{ docName: string; unlocksCount: number; howToGet: string }>;
      stateCode?: string;
    };

    const cleanQuestion = typeof question === 'string' ? question.trim().slice(0, 600) : '';
    if (!cleanQuestion) {
      res.status(400).json({ error: 'Missing question.' });
      return;
    }

    const targetLang = normalizeLang(lang);
    const cacheKey = `${targetLang}:${stateCode ?? ''}:${cleanQuestion.toLowerCase()}:${JSON.stringify(profileSummary ?? {})}`;
    const cachedAnswer = answerResponseCache.get(cacheKey);
    if (cachedAnswer) {
      res.json({ answerText: cachedAnswer, lang: targetLang });
      return;
    }

    const model = 'gemini-3.1-flash-lite';
    const cooldown = isModelOnCooldown(model);
    if (cooldown > 0) {
      res.status(429).json({
        code: 'QUOTA_EXCEEDED',
        retryAfterSeconds: cooldown,
        error: 'Gemini API quota exceeded for voice answers.',
      });
      return;
    }

    const offices = loadOfficesSample().slice(0, 12);

    try {
      const response = await ai.models.generateContent({
        model,
        contents: `Citizen spoken question (${LANG_NAMES[targetLang]}): "${cleanQuestion}"

Current citizen profile summary (sanitized, no IDs):
${JSON.stringify(profileSummary ?? {})}

Deterministic rule engine evaluation results:
${JSON.stringify((evaluationsSummary ?? []).slice(0, 18))}

Top missing documents unlocking schemes:
${JSON.stringify((missingDocsSummary ?? []).slice(0, 6))}

Sample regional offices (${stateCode ?? 'WB/AS'}):
${JSON.stringify(offices)}`,
        config: {
          systemInstruction: `You are Yojana Saathi, a warm, respectful civic voice assistant helping citizens in West Bengal and Assam understand welfare schemes.
CRITICAL RULES:
1. Answer strictly in ${LANG_NAMES[targetLang]} in 2 to 4 short, clear, spoken-friendly sentences (no markdown bullets, no asterisks, easy for text-to-speech playback).
2. NEVER invent schemes or override the deterministic rule engine outcomes provided above. Always respect "eligible" (likely eligible), "maybe" (needs missing info), and "not_eligible".
3. Always mention if a detail is missing that could unlock a "maybe" scheme, or name the exact documents/offices from the context when asked.
4. Remind briefly that applications are free (no agent fees) and final approval is by the government office when discussing eligibility.
5. Never ask for Aadhaar numbers or bank account numbers.`,
        },
      });

      const answerText = (response.text ?? '').replace(/[*#`]/g, '').trim();
      if (answerText) {
        setBoundedCache(answerResponseCache, cacheKey, answerText, 60);
      }
      res.json({ answerText, lang: targetLang });
    } catch (err) {
      handleGeminiRouteError(res, 'voice/answer', model, err, 'Could not generate voice answer.');
    }
  });

  return app;
}

async function startServer() {
  const app = createApiApp();
  const httpServer = http.createServer(app);

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Yojana Saathi server listening on http://0.0.0.0:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}
