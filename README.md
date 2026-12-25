# Talaqqā (تلقّى)

A calm, free, open-source Qur'an memorization & Tajweed web app — combining a structured daily path, continuous Madani Mushaf reading, live color-coded Tajweed, adaptive per-ayah drills, spaced-repetition review, voice checking, and private family or study circles.

> **No AI API keys required.** Text, Tajweed markup, translations, Mushaf pages, and reciter audio stream directly from [Al-Quran Cloud](https://alquran.cloud/api). Voice checking runs in the browser via the Web Speech API (`ar-SA`) with optional on-device checking via [Tilawa](https://tilawa.dev/).

---

## Features

- **Structured Learning Path** — Bite-sized lessons with an **Up Next** focus card, daily XP ring, collapsible unit bands, per-verse progress, pinned chapters, and direct full recitation checks.
- **Continuous Madani Mushaf (Pages 1–604)** — Read page-by-page in authentic right-to-left flow with ornamental surah headers, live Tajweed colors, a **Hide for Recall** toggle, English toggle, inline ayah audio, and chapter/page jumpers.
- **Adaptive Quick Drills (Endless & Single-Ayah)** — Seven non-repetitive drill formats: word order (with rotating phrase slices for long ayahs), single & multi-blank fill-ins, audio-only listen drills, Arabic↔English meaning matching, Tajweed rule spotting, verse-chain bridges, and active recall skeletons. Lock drills to one ayah or an entire chapter in **5, 10, or Endless** rounds.
- **Live Color-Coded Tajweed** — Full stack-based parser supporting nested and multi-word Tajweed spans (Ghunnah, Qalqalah, Madd, Ikhfa, Idgham, Iqlab, and silent letters) plus an interactive Tajweed Color Guide.
- **Voice Recitation Check** — Instant browser-native Arabic speech recognition with Uthmani-aware word matching and skipped-word detection, plus optional on-device Tilawa engine.
- **Spaced-Repetition Review & Tricky Words** — Verses return right before you forget them, and peeked or flagged words are saved automatically for focused review.
- **Streak Freezes & Quiet Milestones** — Start with 1 complimentary rest day (max 2) and earn another every 7-day streak milestone. Track 10 quiet progress milestones directly from your real memorization stats.
- **Family & Study Groups** — Private circles joined via 6-character uppercase invite codes, backed by Firebase Firestore with **Weekly Highlights** and a **This week / All time** board toggle (only first name, streak, XP, and verses practiced are shared — never email addresses).

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons
- **Typography:** Fraunces (display), Plus Jakarta Sans (UI), Amiri (Arabic), IBM Plex Mono (tabular metrics)
- **Qur'an Data & Audio:** [Al-Quran Cloud API](https://alquran.cloud/api) (`quran-uthmani`, `quran-tajweed`, `en.sahih`, `en.transliteration`, reciters `ar.alafasy`, `ar.husary`, `ar.abdulbasitmurattal`)
- **Voice Check:** Browser Web Speech API (`ar-SA`) + optional `@tilawa/core` (`onnxruntime-web`)
- **Sync & Groups:** Firebase Authentication (Google Sign-In) & Cloud Firestore (optional — local progress works immediately with no sign-in)

---

## Local Development

```bash
npm install
npm run dev
```

Useful scripts:

```bash
npm run lint    # Type-check with tsc --noEmit
npm run build   # Build production bundle into ./dist
npm run preview # Preview the production build locally
npx eslint firestore.rules # Validate Firestore security rules
```

---

## Deploying to GitHub Pages

This repository includes a ready-to-use GitHub Actions workflow at `.github/workflows/deploy-pages.yml` and uses relative asset paths (`base: './'`) in `vite.config.ts`.

1. Push this repository to GitHub (default branch: `main`).
2. In your GitHub repo, open **Settings → Pages**.
3. Under **Build and deployment → Source**, select **GitHub Actions**.
4. Push a commit to `main` (or run the workflow manually under the **Actions** tab) to publish automatically.
5. **If using Google Sign-In / Cloud Sync / Study Groups:** In your [Firebase Console](https://console.firebase.google.com/), go to **Authentication → Settings → Authorized domains** and add `<your-username>.github.io` (or your custom domain).

> Local practice, drills, Mushaf reading, Tajweed guide, streaks, and milestones work out of the box even without signing in.

---

## Project Structure

```text
src/
  components/       UI views (Path, Mushaf, Drills, Practice, FullCheck, Library, Tajweed, Groups, Review)
  data/             Curated path units, reciter options, and error explanations
  lib/              Qur'an API client, Tajweed parser, drill generator, SRS/streaks, milestones, voice check, Firebase sync
  types/            Shared TypeScript interfaces
.github/workflows/  Automated GitHub Pages deployment workflow
firestore.rules     Hardened Firestore security rules (no PII stored)
firebase-blueprint.json Schema specification for Firestore collections
security_spec.md    Security invariants and attack scenarios
```

---

## Scholarship Note

Voice checking and spaced repetition are helpful tools for daily self-study and revision, but they are not a substitute for reciting to a qualified Qur'an teacher (*ustadh* / *ustadhah*) to verify *makhārij* and applied *tajwīd*.
