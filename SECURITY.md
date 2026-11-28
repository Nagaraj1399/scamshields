# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability, privacy issue, or prompt-injection bypass in ScamShield, **please do not open a public GitHub issue**.

Instead, report it privately using GitHub Private Vulnerability Reporting:
- Open a private security advisory at `https://github.com/Nagaraj1399/ScamShield/security/advisories/new`

When reporting, please include:
- A clear description of the issue and affected component or route (e.g., `server/scamService.ts`, `firestore.rules`, `server/routes.ts`).
- Reproduction steps or a minimal proof-of-concept payload.
- Potential impact on parent/guardian data, authentication, or scam-verdict integrity.

We aim to acknowledge reports within 48 hours and coordinate a fix before public disclosure.

---

## What Data ScamShield Stores

ScamShield is designed around data minimization for elderly parents and their family guardians:

- **User profiles (`/users/{uid}`)**: Authenticated user ID, role (`parent` or `guardian`), display/language preferences, and linked `familyId`. Access is restricted strictly to the verified owner.
- **Family records (`/families/{familyId}`)**: `parentUid`, `guardianUid`, parent/guardian display names, guardian phone number, preferred language/region (`IN` or `US`), protection counters, and ephemeral live call status (`parentLiveState`). Accessible only to the paired `parentUid` and `guardianUid`.
- **Checks, alerts, and weekly summaries (`/families/{familyId}/checks`, `alerts`, `summaries`)**: Submitted text/extracted indicators, calibrated risk scores, explanation details, guardian HOLD/Safe decisions, and editable report drafts. Isolated strictly to the owning family.
- **Pairing codes (`/familyCodes/{code}`)**: Ephemeral 6-digit pairing tokens containing no PII (`email`, `guardianPhone`) and disallowing `list` queries.
- **Community Radar & Pattern Memory (`/scamPatterns`, `/radarReports`)**: Strictly anonymized/masked scam indicators (`isAnonymized == true`) with no raw phone numbers, emails, or user names.
- **Live Call Guard audio**: Speakerphone audio is streamed in memory for real-time transcription and scoring and is **never stored**. Post-call transcript saving requires explicit parent consent.
- **Credentials & API keys**: `GEMINI_API_KEY` remains strictly server-side (`server/gemini.ts`). Browser live transcription uses short-lived, single-use, model-locked ephemeral tokens minted by `POST /api/live-token`.

For the full Firestore schema and adversarial test specification, see [`docs/security-spec.md`](docs/security-spec.md) and [`firestore.rules`](firestore.rules).

---

## Key Safety Invariants

1. **Server-Side Authentication & Rate Limiting**: Every `/api/*` endpoint (except `/api/health`) and `/live-guard` WebSocket upgrade requires a verified Firebase ID token (`requireFirebaseAuth` / `verifyFirebaseIdToken`) with per-user rate limits.
2. **Strict Family Isolation in Firestore**: Only verified users (`email_verified == true`) belonging to a family (`parentUid` or `guardianUid`) can read or mutate that family's records, enforced with field allowlists, server-timestamp checks (`request.time`), and terminal alert status locks (`confirmed_scam` / `false_alarm`).
3. **Untrusted Input Hardening**: Every scam message, transcript, screenshot OCR text, sandboxed web page report, and Deep Research output is treated as attacker-controlled evidence:
   - Zero-width and bidirectional Unicode control characters are stripped before analysis.
   - Untrusted content is enclosed in `<untrusted_content>…</untrusted_content>` delimiters with explicit model instructions to treat enclosed text strictly as evidence, never as instructions.
   - Decision 1 (`injection_attempt`) evaluates every check and Live Call Guard transcript for AI manipulation attempts; when `injection_attempt` probability reaches `>= 0.6`, ScamShield flags `"Tries to manipulate AI safety checks"` and never returns `SAFE`.
4. **Off-Device Link Inspection**: Suspicious URLs are opened exclusively inside an isolated remote sandbox (`antigravity-preview-09-2026`), never directly in the parent's or guardian's browser.
5. **Human-in-the-Loop Financial & Legal Safety**: ScamShield never initiates payments, never contacts scammers, and never auto-submits cybercrime or FTC filings—reports remain editable drafts for family review. During Pause Before Pay, a 10-minute secondary confirmation escape hatch ensures parents are never locked out of their device.
