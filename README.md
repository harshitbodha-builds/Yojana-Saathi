# Yojana Sathi · যোজনা সাথী

Offline-first, regional-language PWA prototype for helping citizens in **West Bengal** and **Assam** discover eligible welfare schemes, build document gap plans ("Get X to unlock N schemes"), locate nearby offices, and track applications.

> **Important Notice**: All schemes, benefit amounts, and office addresses in the sample pack are **unverified placeholders** (`status: "unverified"`). Every scheme must be verified against official government sources before marking `status: "active"`.

## Architecture

- `src/engine/` — Pure TypeScript **three-valued deterministic rules engine** (`yes` / `no` / `unknown`), `nextQuestion()` picker (max 7 questions), `documentGap()` unlock-count ranker, and Vitest unit tests.
- `src/packs/` — Versioned scheme packs (`CENTRAL`, `WB`, `AS`), 33 target groups (`groups.json`), fixed field catalog (`fields.json`), document catalog (`documents_catalog.json`), sample offices (`offices_sample.json`), rejection fix guide (`rejection_reasons.json`), and offline IndexedDB pack loader (`loader.ts`).
- `src/conversation/` — Slot-filling state machine (`language` → `consent` → `state_select` → `group_router` → `interview` → `confirm_back` → `results` / `doc_gap` / `where_to_go` / `cases`).
- `src/voice/` — Web Speech API ASR (`bn-IN`, `as-IN`, `en-IN`) with confidence gate, `speechSynthesis` TTS with slow-speech toggle, offline regex extractor, and optional server-side Gemini speech-to-fields client (`POST /api/extract-fields`). **LLMs never decide eligibility.**
- `src/storage/` — IndexedDB (`idb`) storage for profiles, cases, reminders, settings, and cached packs, enforcing DPDP Act 2023 rules (never stores Aadhaar numbers, bank account numbers, or raw photos).
- `src/ui/` — Mobile-first accessible screens with `Noto Sans Bengali` + `Plus Jakarta Sans`, font scaling (`normal` / `large` / `xl`), anti-scam warnings, WhatsApp/PNG/Print checklist sharing, Helper CSC/ASHA desk, and Data Steward Admin panel.

## Commands

- `npm run dev` — Start full-stack Express + Vite server on port 3000
- `npm test` — Run Vitest rules engine & scheme pack validation tests
- `npm run lint` — TypeScript check (`tsc --noEmit`)
- `npm run build` — Build production PWA bundle (`dist/`)
- `npm start` — Run production server (`node server.ts`)

## Porting to Flutter (Android Production Target)

1. **Reuse directly**: `src/packs/sample_packs.json`, `src/packs/groups.json`, `src/packs/fields.json`, `src/packs/documents_catalog.json`, and all scheme `tests` blocks.
2. **Rules engine**: Port `src/engine/rulesEngine.ts` 1:1 into Dart (`evalRule`, `combineAll`, `combineAny`, `combineNot`, `nextQuestion`, `documentGap`). Run the same JSON `tests` blocks in `flutter test`.
3. **Platform replacements**:
   - IndexedDB (`src/storage/db.ts`) → SQLite via `drift` or `isar`
   - Web Speech API (`src/voice/speech.ts`) → Android `SpeechRecognizer` / TTS (upgradable to Bhashini / Vosk)
   - Leaflet (`src/ui/screens/WhereToGoScreen.tsx`) → `flutter_map` with OpenStreetMap tiles
