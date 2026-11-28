import type { LanguageCode } from '../engine/types';

export interface ASRResult {
  transcript: string;
  confidence: number;
  lowConfidence: boolean;
}

export interface VoiceCaptureResult extends ASRResult {
  source: 'browser_asr' | 'recorded_audio';
}

export interface SpeechPlaybackState {
  enabled: boolean;
  speaking: boolean;
  activeId: string | null;
  canRestartInterrupted: boolean;
}

interface SpeechRequest {
  id: string | null;
  text: string;
  lang: LanguageCode;
  slow?: boolean;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  [index: number]: SpeechRecognitionAlternativeLike;
  length: number;
}

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: SpeechRecognitionResultLike;
    length: number;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function isASRSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function isMicRecorderSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function isVoiceInputAvailable(): boolean {
  return isASRSupported() || isMicRecorderSupported();
}

export function isTTSSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function langToLocale(lang: LanguageCode): string {
  switch (lang) {
    case 'bn':
      return 'bn-IN';
    case 'as':
      return 'as-IN';
    case 'hi':
      return 'hi-IN';
    case 'ne':
      return 'ne-NP';
    case 'en':
      return 'en-IN';
  }
}

const VOICE_PRIORITY_BY_LANG: Record<LanguageCode, string[]> = {
  bn: ['bn-in', 'bn-bd', 'bn', 'as-in', 'as', 'hi-in', 'hi', 'en-in'],
  as: ['as-in', 'as', 'bn-in', 'bn-bd', 'bn', 'hi-in', 'hi', 'en-in'],
  hi: ['hi-in', 'hi', 'ne-np', 'ne-in', 'ne', 'en-in'],
  ne: ['ne-np', 'ne-in', 'ne', 'hi-in', 'hi', 'en-in'],
  en: ['en-in', 'en-gb', 'en-us', 'en'],
};

const STRICT_LANG_PREFIXES: Record<LanguageCode, string[]> = {
  bn: ['bn'],
  as: ['as', 'bn'],
  hi: ['hi'],
  ne: ['ne', 'hi'],
  en: ['en'],
};

let cachedVoices: SpeechSynthesisVoice[] = [];
let voicesListenerRegistered = false;
let activeSpeakSessionId = 0;
let speechEnabled = true;
let isSpeakingFlag = false;
let activeRequest: SpeechRequest | null = null;
let interruptedRequest: SpeechRequest | null = null;
let activeAudioElement: HTMLAudioElement | null = null;
let activeTtsAbort: AbortController | null = null;
let ttsQuotaCooldownUntil = 0;
const ttsAudioCache = new Map<string, string>();
const speechListeners = new Set<(state: SpeechPlaybackState) => void>();

export function getSpeechPlaybackState(): SpeechPlaybackState {
  return {
    enabled: speechEnabled,
    speaking: isSpeakingFlag,
    activeId: activeRequest?.id ?? null,
    canRestartInterrupted: interruptedRequest !== null,
  };
}

function notifySpeechListeners(): void {
  const snapshot = getSpeechPlaybackState();
  for (const listener of speechListeners) {
    listener(snapshot);
  }
}

export function subscribeSpeechState(listener: (state: SpeechPlaybackState) => void): () => void {
  speechListeners.add(listener);
  listener(getSpeechPlaybackState());
  return () => {
    speechListeners.delete(listener);
  };
}

export function clearInterruptedSpeech(): void {
  if (interruptedRequest !== null) {
    interruptedRequest = null;
    notifySpeechListeners();
  }
}

export function isSpeechEnabled(): boolean {
  return speechEnabled;
}

export function setSpeechEnabled(enabled: boolean): void {
  if (!enabled) {
    if (isSpeakingFlag && activeRequest) {
      interruptedRequest = { ...activeRequest };
    }
    speechEnabled = false;
    stopSpeaking();
    return;
  }

  speechEnabled = true;
  if (interruptedRequest) {
    const toRestart = interruptedRequest;
    interruptedRequest = null;
    speakText(toRestart.text, toRestart.lang, {
      slow: toRestart.slow,
      id: toRestart.id ?? undefined,
    });
    return;
  }
  notifySpeechListeners();
}

function ensureVoicesLoaded(): SpeechSynthesisVoice[] {
  if (!isTTSSupported()) return [];
  const synth = window.speechSynthesis;
  const list = synth.getVoices();
  if (list.length > 0) {
    cachedVoices = list;
  }
  if (!voicesListenerRegistered && typeof synth.addEventListener === 'function') {
    voicesListenerRegistered = true;
    synth.addEventListener('voiceschanged', () => {
      const updated = synth.getVoices();
      if (updated.length > 0) {
        cachedVoices = updated;
      }
    });
  }
  return cachedVoices.length > 0 ? cachedVoices : list;
}

if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  try {
    ensureVoicesLoaded();
  } catch {
    // ignore in restricted environments
  }
}

export function pickBuiltInVoice(
  voices: SpeechSynthesisVoice[],
  lang: LanguageCode
): SpeechSynthesisVoice | undefined {
  if (voices.length === 0) return undefined;
  const priorities = VOICE_PRIORITY_BY_LANG[lang] ?? ['en-in', 'en'];
  for (const prefix of priorities) {
    const exact = voices.find((v) => v.lang.toLowerCase().replace('_', '-') === prefix);
    if (exact) return exact;
    const startsWith = voices.find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(prefix));
    if (startsWith) return startsWith;
  }
  return voices.find((v) => v.lang.toLowerCase().includes('-in')) ?? voices[0];
}

function hasNativeLanguageVoice(voices: SpeechSynthesisVoice[], lang: LanguageCode): boolean {
  const prefixes = STRICT_LANG_PREFIXES[lang] ?? ['en'];
  return voices.some((v) => {
    const norm = v.lang.toLowerCase().replace('_', '-');
    return prefixes.some((p) => norm === p || norm.startsWith(`${p}-`));
  });
}

function splitSpeechChunks(text: string, maxLen = 170): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  if (normalized.length <= maxLen) return [normalized];

  const sentences = normalized.split(/(?<=[।.!?])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (!sentence) continue;
    if (sentence.length > maxLen) {
      if (current) {
        chunks.push(current.trim());
        current = '';
      }
      const words = sentence.split(/\s+/);
      let part = '';
      for (const word of words) {
        if ((part ? `${part} ${word}` : word).length > maxLen) {
          if (part) chunks.push(part.trim());
          part = word;
        } else {
          part = part ? `${part} ${word}` : word;
        }
      }
      if (part) chunks.push(part.trim());
      continue;
    }

    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > maxLen) {
      if (current) chunks.push(current.trim());
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current.trim());
  return chunks;
}

function cacheTtsUrl(cacheKey: string, url: string): void {
  if (ttsAudioCache.size >= 40) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) {
      const oldUrl = ttsAudioCache.get(oldestKey);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      ttsAudioCache.delete(oldestKey);
    }
  }
  ttsAudioCache.set(cacheKey, url);
}

function base64ToAudioBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
  return URL.createObjectURL(blob);
}

function speakWithBrowserSynthesis(
  clean: string,
  lang: LanguageCode,
  sessionId: number,
  options?: { slow?: boolean; onEnd?: () => void }
): void {
  if (!isTTSSupported()) {
    if (sessionId === activeSpeakSessionId) {
      activeRequest = null;
      isSpeakingFlag = false;
      notifySpeechListeners();
    }
    options?.onEnd?.();
    return;
  }

  const chunks = splitSpeechChunks(clean);
  if (chunks.length === 0) {
    if (sessionId === activeSpeakSessionId) {
      activeRequest = null;
      isSpeakingFlag = false;
      notifySpeechListeners();
    }
    options?.onEnd?.();
    return;
  }

  try {
    const synth = window.speechSynthesis;
    const voices = ensureVoicesLoaded();
    const matchedVoice = pickBuiltInVoice(voices, lang);
    const targetLocale = langToLocale(lang);

    let index = 0;
    const finishPlayback = () => {
      if (sessionId !== activeSpeakSessionId) return;
      activeRequest = null;
      isSpeakingFlag = false;
      notifySpeechListeners();
      options?.onEnd?.();
    };

    const speakNextChunk = () => {
      if (sessionId !== activeSpeakSessionId) return;
      if (index >= chunks.length) {
        finishPlayback();
        return;
      }

      const utter = new SpeechSynthesisUtterance(chunks[index]);
      index += 1;

      if (matchedVoice) {
        utter.voice = matchedVoice;
        utter.lang = matchedVoice.lang || targetLocale;
      } else {
        utter.lang = targetLocale;
      }
      utter.rate = options?.slow ? 0.78 : 0.96;
      utter.pitch = 1.0;

      let finished = false;
      const advance = () => {
        if (finished) return;
        finished = true;
        speakNextChunk();
      };
      utter.onend = advance;
      utter.onerror = () => {
        if (finished) return;
        finished = true;
        finishPlayback();
      };

      synth.speak(utter);
    };

    // Short micro-delay avoids Chrome swallowing speak() immediately after cancel()
    setTimeout(() => {
      if (sessionId === activeSpeakSessionId) {
        speakNextChunk();
      }
    }, 20);
  } catch {
    if (sessionId === activeSpeakSessionId) {
      activeRequest = null;
      isSpeakingFlag = false;
      notifySpeechListeners();
    }
    options?.onEnd?.();
  }
}

async function trySpeakWithBuiltInServerTTS(
  clean: string,
  lang: LanguageCode,
  sessionId: number,
  options?: { slow?: boolean; onEnd?: () => void }
): Promise<boolean> {
  if (typeof Audio === 'undefined' || typeof fetch !== 'function') return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;

  const cacheKey = `${lang}:${options?.slow ? 'slow' : 'norm'}:${clean}`;
  let audioUrl = ttsAudioCache.get(cacheKey);

  if (!audioUrl) {
    if (Date.now() < ttsQuotaCooldownUntil) return false;
    const controller = new AbortController();
    activeTtsAbort = controller;
    try {
      const resp = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: clean, lang, slow: Boolean(options?.slow) }),
        signal: controller.signal,
      });
      if (resp.status === 429 || resp.status === 503) {
        ttsQuotaCooldownUntil = Date.now() + 10 * 60 * 1000;
        return false;
      }
      if (!resp.ok) return false;
      const data = (await resp.json()) as { audioBase64?: string; mimeType?: string };
      if (!data.audioBase64) return false;
      audioUrl = base64ToAudioBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
      cacheTtsUrl(cacheKey, audioUrl);
    } catch {
      return false;
    } finally {
      if (activeTtsAbort === controller) {
        activeTtsAbort = null;
      }
    }
  }

  if (sessionId !== activeSpeakSessionId) return true;

  return new Promise<boolean>((resolve) => {
    try {
      const audio = new Audio(audioUrl);
      activeAudioElement = audio;
      const done = (ok: boolean) => {
        if (activeAudioElement === audio) {
          activeAudioElement = null;
        }
        if (ok && sessionId === activeSpeakSessionId) {
          activeRequest = null;
          isSpeakingFlag = false;
          notifySpeechListeners();
          options?.onEnd?.();
        }
        resolve(ok);
      };
      audio.onended = () => done(true);
      audio.onerror = () => done(false);
      void audio.play().catch(() => done(false));
    } catch {
      resolve(false);
    }
  });
}

export function speakText(
  text: string,
  lang: LanguageCode,
  options?: { slow?: boolean; onEnd?: () => void; id?: string; preferServerVoice?: boolean }
): void {
  const clean = text.trim();
  const canUseAudioElement = typeof Audio !== 'undefined';
  if (!speechEnabled || !clean || (!isTTSSupported() && !canUseAudioElement)) {
    options?.onEnd?.();
    return;
  }

  interruptedRequest = null;
  stopSpeaking();
  const sessionId = ++activeSpeakSessionId;

  activeRequest = {
    id: options?.id ?? null,
    text: clean,
    lang,
    slow: options?.slow,
  };
  isSpeakingFlag = true;
  notifySpeechListeners();

  const voices = ensureVoicesLoaded();
  const hasNative = hasNativeLanguageVoice(voices, lang);
  const shouldUseServerTTS =
    canUseAudioElement &&
    (options?.preferServerVoice ||
      !isTTSSupported() ||
      (voices.length > 0 && !hasNative) ||
      (voices.length === 0 && (lang === 'bn' || lang === 'as' || lang === 'ne')));

  if (shouldUseServerTTS) {
    void trySpeakWithBuiltInServerTTS(clean, lang, sessionId, options).then((played) => {
      if (!played && sessionId === activeSpeakSessionId) {
        speakWithBrowserSynthesis(clean, lang, sessionId, options);
      }
    });
    return;
  }

  speakWithBrowserSynthesis(clean, lang, sessionId, options);
}

export function stopSpeaking(): void {
  activeSpeakSessionId += 1;
  activeRequest = null;
  isSpeakingFlag = false;
  if (activeTtsAbort) {
    try {
      activeTtsAbort.abort();
    } catch {
      // ignore
    }
    activeTtsAbort = null;
  }
  if (activeAudioElement) {
    try {
      activeAudioElement.pause();
      activeAudioElement.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioElement = null;
  }
  if (isTTSSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  notifySpeechListeners();
}

export function toggleSpeakText(
  id: string,
  text: string,
  lang: LanguageCode,
  options?: { slow?: boolean; onEnd?: () => void }
): boolean {
  if (!speechEnabled) {
    options?.onEnd?.();
    return false;
  }
  if (isSpeakingFlag && activeRequest?.id === id) {
    stopSpeaking();
    options?.onEnd?.();
    return false;
  }
  speakText(text, lang, { ...options, id });
  return true;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('BLOB_READ_FAILED'));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export function recordAndTranscribe(
  lang: LanguageCode,
  maxDurationMs = 11000
): { promise: Promise<VoiceCaptureResult>; stop: () => void; cancel: () => void } {
  if (!isMicRecorderSupported()) {
    return {
      promise: Promise.reject(new Error('ASR_UNSUPPORTED')),
      stop: () => {},
      cancel: () => {},
    };
  }

  let recorder: MediaRecorder | null = null;
  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let silenceRaf = 0;
  let maxTimer: ReturnType<typeof setTimeout> | null = null;
  let cancelled = false;
  let stopRequested = false;

  const cleanupMedia = () => {
    if (maxTimer) {
      clearTimeout(maxTimer);
      maxTimer = null;
    }
    if (silenceRaf) {
      cancelAnimationFrame(silenceRaf);
      silenceRaf = 0;
    }
    if (audioCtx) {
      try {
        void audioCtx.close();
      } catch {
        // ignore
      }
      audioCtx = null;
    }
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      stream = null;
    }
  };

  const stopRecording = () => {
    stopRequested = true;
    if (recorder && recorder.state === 'recording') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
  };

  const cancelRecording = () => {
    cancelled = true;
    stopRecording();
    cleanupMedia();
  };

  const promise = (async (): Promise<VoiceCaptureResult> => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        throw new Error('MIC_PERMISSION_DENIED');
      }
      throw new Error('MIC_UNAVAILABLE');
    }

    if (cancelled) {
      cleanupMedia();
      return { transcript: '', confidence: 0, lowConfidence: true, source: 'recorded_audio' };
    }

    const preferredMime = pickSupportedRecorderMime();
    const chunks: Blob[] = [];
    recorder = preferredMime
      ? new MediaRecorder(stream, { mimeType: preferredMime })
      : new MediaRecorder(stream);

    const recordedBlob = await new Promise<Blob>((resolve, reject) => {
      if (!recorder) {
        reject(new Error('RECORDER_INIT_FAILED'));
        return;
      }
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };
      recorder.onerror = () => reject(new Error('RECORDER_ERROR'));
      recorder.onstop = () => {
        resolve(new Blob(chunks, { type: recorder?.mimeType || preferredMime || 'audio/webm' }));
      };

      recorder.start(250);

      if (stopRequested) {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
        return;
      }

      maxTimer = setTimeout(() => {
        stopRecording();
      }, maxDurationMs);

      // Gentle auto-stop after 1.7s of silence once speech has occurred
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx && stream) {
          audioCtx = new AudioCtx();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const startedAt = Date.now();
          let heardSpeech = false;
          let lastLoudAt = Date.now();

          const checkVolume = () => {
            if (!recorder || recorder.state !== 'recording' || cancelled) return;
            analyser.getByteTimeDomainData(data);
            let sumSq = 0;
            for (let i = 0; i < data.length; i += 1) {
              const v = (data[i] - 128) / 128;
              sumSq += v * v;
            }
            const rms = Math.sqrt(sumSq / data.length);
            const now = Date.now();
            if (rms > 0.028) {
              heardSpeech = true;
              lastLoudAt = now;
            } else if (heardSpeech && now - startedAt > 1200 && now - lastLoudAt > 1700) {
              stopRecording();
              return;
            }
            silenceRaf = requestAnimationFrame(checkVolume);
          };
          silenceRaf = requestAnimationFrame(checkVolume);
        }
      } catch {
        // Silence auto-stop is optional; user can tap stop or wait maxDurationMs
      }
    });

    cleanupMedia();

    if (cancelled || recordedBlob.size < 256) {
      return { transcript: '', confidence: 0, lowConfidence: true, source: 'recorded_audio' };
    }

    const base64 = await blobToBase64(recordedBlob);
    const resp = await fetch('/api/voice/transcribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioBase64: base64,
        mimeType: recordedBlob.type || 'audio/webm',
        lang,
      }),
    });

    if (!resp.ok) {
      const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
      throw new Error(errBody.error || 'TRANSCRIBE_FAILED');
    }

    const result = (await resp.json()) as { transcript?: string };
    const transcript = (result.transcript ?? '').trim();
    return {
      transcript,
      confidence: transcript ? 0.92 : 0,
      lowConfidence: !transcript,
      source: 'recorded_audio',
    };
  })();

  return {
    promise,
    stop: stopRecording,
    cancel: cancelRecording,
  };
}

export function startVoiceCapture(
  lang: LanguageCode,
  options?: {
    confidenceThreshold?: number;
    preferRecorder?: boolean;
    onInterim?: (transcript: string) => void;
  }
): { promise: Promise<VoiceCaptureResult>; stop: () => void; cancel: () => void } {
  const confidenceThreshold = options?.confidenceThreshold ?? 0.6;
  const Ctor = getSpeechRecognitionCtor();

  if (options?.preferRecorder || !Ctor) {
    return recordAndTranscribe(lang);
  }

  let activeStop = () => {};
  let activeCancel = () => {};
  let abortedByUser = false;

  const promise = new Promise<VoiceCaptureResult>((resolve, reject) => {
    const recognition = new Ctor();
    recognition.lang = langToLocale(lang);
    recognition.interimResults = Boolean(options?.onInterim);
    recognition.maxAlternatives = 1;

    let settled = false;
    let latestTranscript = '';
    let latestConfidence = 0.85;

    activeStop = () => {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    };
    activeCancel = () => {
      abortedByUser = true;
      activeStop();
    };

    const fallbackToRecorder = () => {
      if (abortedByUser || !isMicRecorderSupported() || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        return false;
      }
      const rec = recordAndTranscribe(lang);
      activeStop = rec.stop;
      activeCancel = rec.cancel;
      rec.promise.then(resolve).catch(reject);
      return true;
    };

    recognition.onresult = (event) => {
      if (settled) return;
      const results = event.results;
      let combined = '';
      let allFinal = true;
      let conf = 0.85;
      for (let i = 0; i < results.length; i += 1) {
        const res = results[i] as unknown as {
          isFinal?: boolean;
          0?: { transcript: string; confidence: number };
        };
        const alt = res?.[0];
        if (alt?.transcript) {
          combined += (combined ? ' ' : '') + alt.transcript.trim();
          if (typeof alt.confidence === 'number' && alt.confidence > 0) {
            conf = alt.confidence;
          }
        }
        if (res && res.isFinal === false) {
          allFinal = false;
        }
      }
      latestTranscript = combined.trim();
      latestConfidence = conf;
      if (latestTranscript && options?.onInterim) {
        options.onInterim(latestTranscript);
      }
      if (!options?.onInterim || allFinal) {
        settled = true;
        const lowConfidence = !latestTranscript || latestConfidence < confidenceThreshold;
        resolve({
          transcript: latestTranscript,
          confidence: latestConfidence,
          lowConfidence,
          source: 'browser_asr',
        });
      }
    };

    recognition.onerror = (ev) => {
      if (settled) return;
      settled = true;
      if (ev.error === 'not-allowed' || ev.error === 'permission-denied') {
        reject(new Error('MIC_PERMISSION_DENIED'));
        return;
      }
      // Recoverable browser speech errors: seamlessly switch to built-in mic recorder + /api/voice/transcribe
      if (
        ['service-not-allowed', 'language-not-supported', 'network', 'audio-capture', 'no-speech'].includes(ev.error) &&
        fallbackToRecorder()
      ) {
        return;
      }
      reject(new Error(ev.error || 'ASR_ERROR'));
    };

    recognition.onend = () => {
      if (!settled) {
        settled = true;
        const lowConfidence = !latestTranscript || latestConfidence < confidenceThreshold;
        resolve({
          transcript: latestTranscript,
          confidence: latestTranscript ? latestConfidence : 0,
          lowConfidence,
          source: 'browser_asr',
        });
      }
    };

    try {
      recognition.start();
    } catch (err) {
      settled = true;
      if (!fallbackToRecorder()) {
        reject(err);
      }
    }
  });

  return {
    promise,
    stop: () => activeStop(),
    cancel: () => activeCancel(),
  };
}

export function listenOnce(
  lang: LanguageCode,
  confidenceThreshold = 0.65
): { promise: Promise<ASRResult>; stop: () => void } {
  const capture = startVoiceCapture(lang, { confidenceThreshold });
  return {
    promise: capture.promise.then(({ transcript, confidence, lowConfidence }) => ({
      transcript,
      confidence,
      lowConfidence,
    })),
    stop: capture.stop,
  };
}
