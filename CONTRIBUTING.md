# Contributing to ScamShield

Thank you for helping protect families against phone, message, and link scams.

## Local Development

1. Copy `.env.example` to `.env` and set `GEMINI_API_KEY` and `APP_URL`.
2. Ensure [`firebase-applet-config.json`](firebase-applet-config.json) points to your Firebase project with Google Sign-In enabled and [`firestore.rules`](firestore.rules) deployed.
3. Install dependencies and start the server:
   ```bash
   npm install
   npm run dev
   ```

## Required Checks Before Opening a PR

Run all checks locally:

```bash
npm run typecheck
npx eslint .
npm run build
```

If you have a valid `GEMINI_API_KEY` and modify Live Call Guard scoring, also run the 40-case benchmark:

```bash
npm run eval
```

## Engineering & Safety Rules

Review [`agent.md`](agent.md), [`SECURITY.md`](SECURITY.md), and [`docs/security-spec.md`](docs/security-spec.md) before changing AI pipelines or Firestore rules:

- **Never** expose `GEMINI_API_KEY` in client code or `VITE_*` env vars.
- **Never** return mocked AI verdicts or bypass human approval gates for money, OTPs, or incident reports.
- **Always** wrap attacker-controlled text, transcripts, OCR, and sandbox output in `<untrusted_content>` delimiters and strip invisible/bidi control characters.
- **Always** keep [`firestore.rules`](firestore.rules) and [`firebase-blueprint.json`](firebase-blueprint.json) aligned and passing `npx eslint firestore.rules`.
