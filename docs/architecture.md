# ScamShield Architecture, Flow Diagrams & Repository Structure

This document provides the visual system architecture, end-to-end data flows, calibrated AI routing logic, and module structure for **ScamShield**.

---

## 1. High-Level System Architecture & Trust Boundaries

All `GEMINI_API_KEY` credentials stay exclusively on the Express backend ([`server/gemini.ts`](../server/gemini.ts)). Every HTTP `/api/*` endpoint except `GET /api/health` requires a verified Firebase ID token ([`server/auth.ts`](../server/auth.ts)), and WebSocket connections on `/live-guard` verify `?token=` on HTTP upgrade ([`server/liveGuard.ts`](../server/liveGuard.ts)).

```mermaid
flowchart LR
  subgraph ClientTier["Parent & Guardian Browsers (React 19 + Vite PWA)"]
    ParentUI["Parent App<br/>ParentHome, LiveCallGuard,<br/>CheckScreen, PauseBeforePayModal,<br/>VoiceAssistant, History, Lessons"]
    GuardianUI["Guardian App<br/>GuardianDashboard, /stage Mirror,<br/>ScamRadar, Impact, /eval Runner"]
  end

  subgraph ServerTier["ScamShield Express Server (Port 3000)"]
    AuthGate["Firebase Admin Auth & Rate Limiter<br/>requireFirebaseAuth + Per-UID Windows"]
    RestAPI["Express /api/* Router<br/>check, call-guard/score, live-token,<br/>tts, video-check, sandbox-inspect,<br/>research-start/status, cybercrime-report"]
    LiveProxy["/live-guard WebSocket Proxy<br/>Verifies ?token= Firebase ID Token"]
    Orchestrator["Agent Orchestrator<br/>server/scamService.ts<br/>Untrusted-Input Stripping & Delimiters"]
  end

  subgraph GeminiTier["Google Gemini APIs (Server-Held Key)"]
    Decision["Decisions API<br/>gemini-decision-1"]
    Hydrogen["generateContent & Interactions<br/>gemini-4-hydrogen"]
    Neon["Interactions & Thinking High<br/>gemini-4-neon"]
    LiveModels["Live Audio & Transcription<br/>gemini-3.5-transcribe-live<br/>gemini-3.8-live"]
    Managed["Managed Agents & Speech<br/>antigravity-preview-09-2026<br/>deep-research-preview-04-2026<br/>gemini-3.8-flash-lite-tts / flash-tts"]
  end

  subgraph FirebaseTier["Firebase Auth & Cloud Firestore"]
    FBAuth["Firebase Authentication<br/>Google Sign-In + Verified Email"]
    Firestore["Cloud Firestore<br/>firestore.rules Enforced<br/>Real-Time Snapshot Sync"]
  end

  ParentUI -->|"Google Sign-In"| FBAuth
  GuardianUI -->|"Google Sign-In"| FBAuth
  ParentUI -->|"UID Rules Sync"| Firestore
  GuardianUI -->|"UID Rules Sync"| Firestore

  ParentUI -->|"Bearer ID Token"| AuthGate
  GuardianUI -->|"Bearer ID Token"| AuthGate
  ParentUI -->|"WS ?token=ID Token"| LiveProxy

  AuthGate --> RestAPI
  RestAPI --> Orchestrator
  RestAPI -->|"Single-use live token"| ParentUI
  ParentUI -->|"Ephemeral token Live WS"| LiveModels
  LiveProxy -->|"live.connect + tools"| LiveModels

  Orchestrator -->|"decisions.create"| Decision
  Orchestrator -->|"generateContent / interactions"| Hydrogen
  Orchestrator -->|"Thinking high / agentic video"| Neon
  RestAPI -->|"Sandbox / Deep Research / TTS"| Managed
```

---

## 2. End-to-End Request & Multi-Agent Flow

ScamShield dispatches incoming checks across parallel multimodal workers, isolated browser sandboxes, calibrated decision scoring, and human-in-the-loop safety gates:

```mermaid
flowchart TD
  Entry["Parent Input<br/>Live Speakerphone Call, Message,<br/>Screenshots, Audio, Video, or URL"] --> Route{"Entry Channel"}

  Route -->|"Speakerphone Call"| LiveToken["POST /api/live-token<br/>Mint single-use ephemeral token"]
  LiveToken --> Captions["16 kHz AudioWorklet PCM<br/>Live Captions + Firestore parentLiveState"]
  Captions --> CallScore["POST /api/call-guard/score<br/>Every 5s or finalized line"]

  Route -->|"Text / Images / Audio"| CheckAPI["POST /api/check<br/>Strip control chars + wrap untrusted content"]
  CheckAPI --> Extract["gemini-4-hydrogen<br/>Multimodal Entity Extraction"]
  Extract --> FanOut{"2 or more candidate<br/>items?"}
  FanOut -->|"Yes"| Workers["Parallel gemini-4-hydrogen Workers<br/>Text, URLs, Screenshots, Audio"]
  FanOut -->|"No"| Triage
  Workers --> SandboxNeed{"Any URL flagged<br/>needs_sandbox?"}
  SandboxNeed -->|"Yes"| Sandbox["antigravity-preview-09-2026<br/>Remote Linux Headless Browser"]
  SandboxNeed -->|"No"| Triage
  Sandbox --> Triage

  Route -->|"Recorded Video"| VideoAPI["POST /api/video-check<br/>Files API + gemini-4-neon agentic"]
  Route -->|"Advisor / App Check"| ResearchAPI["POST /api/research-start<br/>deep-research-preview-04-2026"]

  CallScore --> Triage["gemini-decision-1<br/>Calibrated Probability & Confidence Scoring"]
  Triage --> Escalate{"Uncertain band 0.50-0.80<br/>or low confidence?"}
  Escalate -->|"Yes"| NeonReason["gemini-4-neon<br/>thinking_level = high"]
  Escalate -->|"No"| Outcome
  NeonReason --> Outcome

  Outcome{"Risk Outcome"} -->|"Money, OTP, Remote App,<br/>ID, or Gift Card Ask"| Pause["PauseBeforePayModal<br/>+ Urgent Guardian Firestore Alert"]
  Outcome -->|"SCAM / High Risk Call"| Warn["Red Overlay + Vibration +<br/>Tamil / Hindi / English TTS"]
  Outcome -->|"SUSPICIOUS / SAFE"| Explain["WhyScamShieldDecided<br/>Probability Bars + Action Card"]
```

---

## 3. Live Call Guard & Pause-Before-Pay Sequence

When a suspicious phone call is placed on speakerphone, audio never leaves the session for storage—only live captions and risk events synchronize with the guardian in real time:

```mermaid
sequenceDiagram
  participant Parent as Parent Device
  participant Server as Express Server
  participant Live as Gemini Live API
  participant Dec1 as gemini-decision-1
  participant Neon as gemini-4-neon
  participant DB as Cloud Firestore
  participant Guard as Guardian /stage

  Parent->>Server: POST /api/tts to pre-warm spoken alert
  Parent->>Server: POST /api/live-token with Bearer token
  Server-->>Parent: Ephemeral single-use Live token
  Parent->>Live: Stream 16 kHz PCM from AudioWorklet
  Live-->>Parent: Interim & finalized transcript lines
  Parent->>DB: Write parentLiveState live captions

  loop Rolling 5s or Finalized Utterance
    Parent->>Server: POST /api/call-guard/score
    Server->>Dec1: Score 6 rubric questions including injection_attempt
    Dec1-->>Server: Calibrated probabilities & confidences
    alt Uncertain band or low confidence on is_scam
      Server->>Neon: thinking_level high escalation
      Neon-->>Server: Verdict, red flags & plain reason
    end
    Server-->>Parent: Score response + 20s cooldown status
  end

  alt Sensitive ask or scam detected
    Parent->>Parent: Play spoken alert + open PauseBeforePayModal
    Parent->>DB: Create urgent alert in families/id/alerts
    DB-->>Guard: Real-time alert chime + /stage card update
    Guard->>DB: Guardian taps HOLD scam or It is safe
    DB-->>Parent: Sync guardianDecision & pauseTimeline
  end
```

---

## 4. Repository & Module Structure

```mermaid
flowchart TD
  Root["scamshield/"] --> ServerDir["server/<br/>Backend Express, Auth & Gemini"]
  Root --> SharedDir["shared/<br/>Shared Contracts & Constants"]
  Root --> SrcDir["src/<br/>React 19 PWA Client"]
  Root --> PublicDir["public/<br/>Worklet, PWA & /theme Assets"]
  Root --> EvalDir["eval/ & scripts/<br/>40-Case Benchmark & CLI"]
  Root --> DocsDir["docs/<br/>Architecture & Security Spec"]
  Root --> RootCfg["Root Config & Rules<br/>server.ts, firestore.rules,<br/>firebase-blueprint.json"]

  ServerDir --> S1["auth.ts · gemini.ts · liveGuard.ts<br/>routes.ts · scamService.ts"]
  SharedDir --> SH1["constants.ts · types.ts · eval.ts"]
  SrcDir --> SR1["App.tsx · firebase.ts<br/>services/firestoreService.ts<br/>utils/media.ts · i18n/translations.ts"]
  SrcDir --> SR2["components/<br/>ParentHome, LiveCallGuard, CheckScreen,<br/>PauseBeforePayModal, GuardianDashboard,<br/>StagePresenterView, EvalScreen, ThemeVisuals"]
  PublicDir --> P1["pcm-worklet.js<br/>theme/shield-*.png, og-image.png, app-icon-*.png"]
```

---

## 5. Security & Safety Controls Summary

| Layer | Enforcement | File |
|---|---|---|
| **API Key Isolation** | `GEMINI_API_KEY` read only on Node server; browser Live calls use `uses: 1` ephemeral tokens | [`server/gemini.ts`](../server/gemini.ts), [`server/routes.ts`](../server/routes.ts) |
| **HTTP & WS Authentication** | Firebase ID token verified on `/api/*` (except `/api/health`) and `/live-guard?token=` | [`server/auth.ts`](../server/auth.ts), [`server/liveGuard.ts`](../server/liveGuard.ts) |
| **Prompt-Injection Defense** | Control/bidi character stripping, `<untrusted_content>` delimiters, and `injection_attempt` Decision 1 guard | [`server/scamService.ts`](../server/scamService.ts), [`server/routes.ts`](../server/routes.ts) |
| **Human-in-the-Loop Controls** | No money transfer APIs; drafts-only incident reports; guardian-only `guardianDecision` writes | [`src/components/PauseBeforePayModal.tsx`](../src/components/PauseBeforePayModal.tsx), [`firestore.rules`](../firestore.rules) |
| **Sandboxed Link Inspection** | `http:`/`https:` check + isolated `antigravity-preview-09-2026` remote browser + `750 KB` screenshot cap | [`server/scamService.ts`](../server/scamService.ts) |
| **Database Hardening** | Email-verified auth, family UID membership gates, `hasOnly` field allowlists, immutable terminal alerts | [`firestore.rules`](../firestore.rules), [`docs/security-spec.md`](security-spec.md) |
