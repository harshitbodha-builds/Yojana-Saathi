# Yojana Sathi · যোজনা সাথী

An offline-first, multilingual civic PWA that helps citizens in **West Bengal** and **Assam** discover Central and State welfare schemes they may qualify for, plan missing documents, locate nearby application offices, and track applications privately on their own device.

> **Important Notice**: Always verify scheme details with the issuing government office before applying. Yojana Sathi is a citizen guidance tool—not an official government app—and applications for welfare schemes are free (never pay an agent or middleman).

---

## Key Features

- **Deterministic Eligibility Rules Engine**: Evaluates citizen profiles against Central, West Bengal, and Assam scheme rules using three-valued logic (`eligible`, `maybe`, `not_eligible`) with explainable matched/missing/failed reasons. AI never decides eligibility.
- **5-Language Support**: Full UI and rule explanations in **English (`en`)**, **Bengali (`bn`)**, **Assamese (`as`)**, **Hindi (`hi`)**, and **Nepali (`ne`)**, with adjustable text sizes (`Standard`, `Large`, `Extra Large`).
- **Built-In Voice Input & Spoken Answers (With Offline Fallback)**:
  - Speak answers during the guided check or ask natural-language questions via the **Ask by Voice** panel.
  - Uses browser `SpeechRecognition` and `speechSynthesis`, enhanced by optional server-side Gemini transcription, TTS, and grounded Q&A when configured.
  - Automatically falls back to built-in deterministic field extraction, rules-based voice Q&A, and device speech synthesis whenever offline, unconfigured, or rate-limited.
- **Document Wallet & Gap Plan**: Tracks held documents, identifies which missing document unlocks the most schemes, and detects document names locally from pasted/scanned text without storing photos.
- **Nearby Offices & Low-Bandwidth Mode**: Lists district/block/panchayat offices with GPS distance sorting and an interactive Leaflet map (with a low-bandwidth toggle to disable remote map tiles).
- **Scheme Sharing & Deep Links**: Share a privacy-safe scheme summary using the mobile Web Share API (`navigator.share`) or copy a direct `?scheme=<schemeId>` deep link from any scheme's detail modal.
- **Cases, Family & Helper Desk**: Track submitted applications and follow-up reminders locally, manage multiple family profiles, and generate WhatsApp/PNG/printable checklists in Helper (CSC/ASHA/Anganwadi/NGO) mode.
- **Privacy-First On-Device Storage**: Stores data in browser IndexedDB only, clears citizen session answers automatically when closing or starting a new check, and never asks for or stores Aadhaar numbers or bank account numbers.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons, Leaflet, `vite-plugin-pwa`, `idb`
- **Backend**: Node.js (v22+), Express 4, `@google/genai` (optional server-side voice AI proxy)
- **Testing & Quality**: Vitest, TypeScript (`tsc --noEmit`)

---

## Getting Started

### Prerequisites

- **Node.js 22+** (supports native TypeScript execution for `npm start`)
- **npm**

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables (optional)

Copy `.env.example` to `.env` if you want to customize environment variables:

```bash
cp .env.example .env
```

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | Optional | Enables server-side Gemini audio transcription, neural TTS, and natural-language phrasing in Voice Q&A. Without it, the app automatically uses browser speech APIs and deterministic offline voice Q&A. |
| `PORT` | Optional | Server port (defaults to `3000`). |
| `NODE_ENV` | Production only | Set to `production` when running the built app with `npm start`. |
| `APP_URL` | Optional | Hosted application URL (injected automatically in Cloud Run / AI Studio). |

### 3. Run in development

```bash
npm run dev
```

Starts the Express API server with Vite middleware on `http://localhost:3000`.

### 4. Test, typecheck, and build for production

```bash
npm test       # Run Vitest unit & scheme-pack tests
npm run lint   # Run TypeScript check (tsc --noEmit)
npm run build  # Build production PWA bundle into dist/
```

### 5. Start in production

```bash
NODE_ENV=production npm start
```

Serves the compiled `dist/` bundle and `/api/*` routes via `node server.ts`.

### Deploying to Vercel

This repo includes `vercel.json` and `api/index.ts` so both the static Vite PWA and the `/api/*` routes deploy together:

1. Push the repository to GitHub.
2. Import it in Vercel (**Framework Preset**: `Vite`, **Build Command**: `npm run build`, **Output Directory**: `dist`).
3. *(Optional)* Add `GEMINI_API_KEY` under **Project Settings → Environment Variables** to enable server-side AI voice features. If omitted or if quota is exceeded, the app automatically falls back to built-in offline answers and browser speech.
4. Click **Deploy**.

---

## Project Structure

```text
├── api/index.ts               # Vercel serverless entry point wrapping the Express API
├── server.ts                  # Express server, pack endpoints, & optional Gemini voice routes
├── vercel.json                # Vercel build, serverless pack bundling, & SPA/API rewrites
├── vite.config.ts             # Vite + Tailwind + PWA Workbox configuration
├── public/                    # PWA icons and static public assets
└── src/
    ├── App.tsx                # Top-level state, navigation, deep-link routing, & session lifecycle
    ├── conversation/          # Guided interview state machine & question picker
    ├── engine/                # Deterministic three-valued rules engine & document gap ranker
    ├── i18n/                  # Localized dictionaries (en, bn, as, hi, ne)
    ├── packs/                 # Scheme packs (CENTRAL, WB, AS), groups, fields, docs, & offices JSON
    ├── storage/               # IndexedDB persistence & sanitization helpers
    ├── ui/
    │   ├── components/        # Reusable UI components (VoiceAnswerPanel, SpeechToggleButton, etc.)
    │   └── screens/           # App screens (Home, Interview, Results, Documents, Offices, Cases, etc.)
    ├── utils/                 # Geo helpers, OCR text detection, deep-link/share builders, & PNG export
    └── voice/                 # Speech capture/TTS wrapper, built-in field parser, & voice Q&A assistant
```

---

## Server API Endpoints

- `GET /api/health` — Service health check and whether `GEMINI_API_KEY` is configured (`voiceAiConfigured`).
- `GET /api/packs/:state/version` — Version metadata for `CENTRAL`, `WB`, or `AS` packs.
- `GET /api/packs/:state/latest` — Latest JSON scheme pack for `CENTRAL`, `WB`, or `AS`.
- `POST /api/voice/transcribe` — Server-side audio transcription fallback when `GEMINI_API_KEY` is set.
- `POST /api/voice/tts` — Server-side speech synthesis fallback when `GEMINI_API_KEY` is set.
- `POST /api/voice/extract-fields` — Structured field extraction from spoken text.
- `POST /api/voice/answer` — Grounded voice Q&A phrased from deterministic engine results.

---

## Porting to Flutter (Android Production Target)

1. **Reuse directly**: `src/packs/sample_packs.json`, `src/packs/groups.json`, `src/packs/fields.json`, `src/packs/documents_catalog.json`, and all embedded scheme `tests` blocks.
2. **Rules engine**: Port `src/engine/rulesEngine.ts` 1:1 into Dart (`evalRule`, `combineAll`, `combineAny`, `combineNot`, `nextQuestion`, `documentGap`) and validate with the same JSON test cases.
3. **Platform replacements**:
   - IndexedDB (`src/storage/db.ts`) → SQLite (`drift` or `isar`)
   - Web Speech API (`src/voice/speech.ts`) → Android `SpeechRecognizer` / TTS
   - Leaflet (`src/ui/screens/WhereToGoScreen.tsx`) → `flutter_map` with OpenStreetMap tiles
