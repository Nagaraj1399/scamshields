import {
  LiveServerMessage,
  Modality,
  Type,
  type FunctionDeclaration,
  type GoogleGenAI,
} from "@google/genai";
import type { IncomingMessage } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { getRegionConfig, LIVE, type AppRegion } from "../shared/constants.ts";
import { verifyFirebaseIdToken } from "./auth.ts";
import { getV1BetaAiClient, voiceLanguageName } from "./gemini.ts";
import { explainScamType, runSandboxInspect, runScamCheck } from "./scamService.ts";

const RAISE_ALERT_TOOL: FunctionDeclaration = {
  name: "raise_alert",
  description:
    "Immediately trigger a full-screen scam alert on the parent's phone and notify their family guardian when clear scam signals are detected on the speakerphone call.",
  parameters: {
    type: Type.OBJECT,
    properties: {
      scam_type: {
        type: Type.STRING,
        description:
          "One of: digital_arrest_police, fake_investment_tips, kyc_update, upi_collect_request, parcel_customs, fake_job, lottery_prize, relative_impersonation, other",
      },
      evidence_quote: {
        type: Type.STRING,
        description: "Exact quote or summary of the scammer's threat or request heard on the call.",
      },
    },
    required: ["scam_type", "evidence_quote"],
  },
};

function buildAssistantTools(region: AppRegion): FunctionDeclaration[] {
  const regionCfg = getRegionConfig(region);
  return [
    {
      name: "check_message",
      description:
        "Check whether a suspicious SMS, WhatsApp message, phone call claim, or offer is a scam using ScamShield AI.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          text: {
            type: Type.STRING,
            description: "The message, call description, or claim to check.",
          },
        },
        required: ["text"],
      },
    },
    {
      name: "inspect_link",
      description:
        "Open and inspect a suspicious website URL safely inside ScamShield's cloud sandbox.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          url: {
            type: Type.STRING,
            description: "The URL or website link to inspect safely.",
          },
        },
        required: ["url"],
      },
    },
    {
      name: "alert_guardian",
      description:
        "Send an immediate alert to the parent's family guardian with the reason.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          reason: {
            type: Type.STRING,
            description: "Short reason explaining why the guardian is being alerted.",
          },
        },
        required: ["reason"],
      },
    },
    {
      name: "call_guardian",
      description:
        "Bring up the one-tap button on screen to call the parent's family guardian.",
    },
    {
      name: "call_helpline",
      description: `Bring up the one-tap emergency button on screen for ${regionCfg.helplineLabel} (${regionCfg.reportPortalName}).`,
    },
    {
      name: "start_call_guard",
      description:
        "Switch to Live Call Guard speakerphone protection mode so ScamShield can listen silently during a live phone call.",
    },
    {
      name: "explain_scam",
      description:
        "Explain a common scam type clearly to the parent and share one golden safety rule.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          type: {
            type: Type.STRING,
            description:
              "One of: fake_investment_tips, digital_arrest_police, kyc_update, upi_collect_request, parcel_customs, fake_job, lottery_prize, relative_impersonation, toll_or_delivery, bank_impersonation, tech_support, government_impersonation",
          },
        },
        required: ["type"],
      },
    },
  ];
}

function buildCallGuardInstruction(language: string): string {
  const warningPhrase =
    language === "ta"
      ? "இது மோசடி அழைப்பு. பணம் அனுப்பாதீர்கள். OTP சொல்லாதீர்கள். அழைப்பை உடனே துண்டிக்கவும்."
      : language === "hi"
        ? "यह धोखाधड़ी कॉल है। पैसे मत भेजिए। OTP मत बताइए। कॉल तुरंत काट दीजिए।"
        : "This is a scam call. Do not send money. Do not share any OTP. Hang up right now.";

  return `You are ScamShield Live Call Guard protecting an elderly parent in India during a speakerphone call.
LISTEN SILENTLY while the call happens. Do NOT chat, greet, or interrupt normal everyday conversation.
ONLY intervene when you hear clear scam signals such as:
- Asking for OTP, PIN, CVV, bank login, or Aadhaar/PAN details
- Police, CBI, ED, RBI, TRAI, customs, or "digital arrest" threats
- Telling the parent "do not tell anyone" or "stay on video/call until verified"
- Asking to install AnyDesk, TeamViewer, RustDesk, QuickSupport, or an APK
- Urgent money transfer, UPI collect approval, QR scan to receive money, or KYC-block claims
- Guaranteed stock/crypto/investment returns

When ANY scam signal is heard:
1. IMMEDIATELY speak aloud in ${voiceLanguageName(language)}: "${warningPhrase}"
2. IMMEDIATELY call the tool raise_alert(scam_type, evidence_quote).
Keep your spoken warning calm, firm, and concise.`;
}

function buildAssistantInstruction(language: string, region: AppRegion): string {
  const regionCfg = getRegionConfig(region);
  return `You are ScamShield Assistant, a calm, respectful helper for an elderly parent. Use short, simple sentences. Help them check whether a call, message or link is a scam and what to do next. Never ask for OTPs, PINs, passwords or bank details.

Always speak aloud in ${voiceLanguageName(language)}.
Use your declared tools whenever helpful:
- check_message(text): to check a message, call claim, or offer.
- inspect_link(url): to safely inspect a link in the cloud sandbox.
- alert_guardian(reason): to notify their family guardian immediately.
- call_guardian(): when they want to phone their guardian.
- call_helpline(): when they need ${regionCfg.helplineLabel} (${regionCfg.reportPortalName}).
- start_call_guard(): when they want live speakerphone protection for a phone call.
- explain_scam(type): when they ask how a type of scam works.`;
}

export function attachLiveGuardWebSocket(server: import("node:http").Server) {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (request: IncomingMessage, socket, head) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (url.pathname !== "/live-guard") {
      return;
    }

    const token = url.searchParams.get("token") || "";
    if (!token) {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    void verifyFirebaseIdToken(token)
      .then(() => {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit("connection", ws, request);
        });
      })
      .catch(() => {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
      });
  });

  wss.on("connection", async (clientWs: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const language = url.searchParams.get("lang") || "en";
    const region: AppRegion = url.searchParams.get("region") === "US" ? "US" : "IN";
    const regionCfg = getRegionConfig(region);
    const mode = url.searchParams.get("mode") === "assistant" ? "assistant" : "call_guard";

    let session: Awaited<ReturnType<GoogleGenAI["live"]["connect"]>> | null = null;
    let closed = false;
    let setupCompleted = false;
    let errorSent = false;

    const safeSend = (payload: Record<string, unknown>) => {
      if (!closed && clientWs.readyState === clientWs.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const sendErrorOnce = (msg: string) => {
      if (!errorSent) {
        errorSent = true;
        safeSend({ type: "error", error: msg });
      }
    };

    try {
      const ai = getV1BetaAiClient();

      session = await ai.live.connect({
        model: LIVE,
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [
            {
              functionDeclarations:
                mode === "assistant" ? buildAssistantTools(region) : [RAISE_ALERT_TOOL],
            },
          ],
          systemInstruction:
            mode === "assistant"
              ? buildAssistantInstruction(language, region)
              : buildCallGuardInstruction(language),
        },
        callbacks: {
          onopen: () => {
            // Wait until connect() resolves (setupComplete) before notifying client ready
          },
          onmessage: async (message: LiveServerMessage) => {
            if (closed || clientWs.readyState !== clientWs.OPEN) return;

            const serverContent = message.serverContent;
            if (serverContent?.inputTranscription?.text) {
              safeSend({
                type: "input_transcript",
                text: serverContent.inputTranscription.text,
              });
            }
            if (serverContent?.outputTranscription?.text) {
              safeSend({
                type: "output_transcript",
                text: serverContent.outputTranscription.text,
              });
            }
            if (serverContent?.interrupted) {
              safeSend({ type: "interrupted" });
            }
            for (const part of serverContent?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({
                  type: "audio",
                  data: part.inlineData.data,
                });
              }
            }

            for (const call of message.toolCall?.functionCalls ?? []) {
              const args = (call.args ?? {}) as Record<string, unknown>;

              if (call.name === "raise_alert") {
                safeSend({
                  type: "raise_alert",
                  scam_type: String(args.scam_type ?? "other"),
                  evidence_quote: String(
                    args.evidence_quote ?? "Suspicious call activity detected"
                  ),
                });
                session?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { status: "alert_triggered" },
                    },
                  ],
                });
              } else if (call.name === "check_message") {
                const text = String(args.text ?? "").trim();
                safeSend({ type: "tool_status", tool: "check_message", status: "running" });
                try {
                  const result = await runScamCheck({ text });
                  safeSend({ type: "tool_result", tool: "check_message", data: result });
                  session?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          verdict: result.verdict,
                          scamType: result.scamType,
                          reason: result.reasonLocal,
                          whatToDo: result.whatToDoLocal,
                          rememberTip: result.rememberTipLocal,
                        },
                      },
                    ],
                  });
                } catch (err) {
                  const errMsg = err instanceof Error ? err.message : "Could not check message";
                  safeSend({ type: "tool_error", tool: "check_message", error: errMsg });
                  session?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { error: errMsg },
                      },
                    ],
                  });
                }
              } else if (call.name === "inspect_link") {
                const targetUrl = String(args.url ?? "").trim();
                safeSend({ type: "tool_status", tool: "inspect_link", status: "running" });
                try {
                  const xray = await runSandboxInspect(targetUrl);
                  safeSend({ type: "tool_result", tool: "inspect_link", data: xray });
                  session?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: {
                          verdict: xray.verdict,
                          finalUrl: xray.finalUrl,
                          asksLoginOrOtp: xray.asksLoginOrOtp,
                          downloadsApk: xray.downloadsApk,
                          requestsPayment: xray.requestsPayment,
                          summary: xray.summaryLocal,
                        },
                      },
                    ],
                  });
                } catch {
                  safeSend({
                    type: "tool_error",
                    tool: "inspect_link",
                    error: "Feature unavailable — retry",
                  });
                  session?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { error: "Feature unavailable — retry" },
                      },
                    ],
                  });
                }
              } else if (call.name === "alert_guardian") {
                const reason = String(args.reason ?? "Parent asked for help via Voice Assistant");
                safeSend({ type: "tool_action", tool: "alert_guardian", reason });
                session?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { status: "guardian_alerted", reason },
                    },
                  ],
                });
              } else if (call.name === "call_guardian") {
                safeSend({ type: "tool_action", tool: "call_guardian" });
                session?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { status: "call_guardian_button_ready" },
                    },
                  ],
                });
              } else if (call.name === "call_helpline") {
                safeSend({
                  type: "tool_action",
                  tool: "call_helpline",
                  helplineLabel: regionCfg.helplineLabel,
                  helplineHref: regionCfg.helplineHref,
                  region,
                });
                session?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: {
                        status: "helpline_button_ready",
                        helpline: regionCfg.helplineLabel,
                        portal: regionCfg.reportPortalName,
                      },
                    },
                  ],
                });
              } else if (call.name === "start_call_guard") {
                safeSend({ type: "tool_action", tool: "start_call_guard" });
                session?.sendToolResponse({
                  functionResponses: [
                    {
                      id: call.id,
                      name: call.name,
                      response: { status: "opening_live_call_guard" },
                    },
                  ],
                });
              } else if (call.name === "explain_scam") {
                const typeStr = String(args.type ?? "digital_arrest_police");
                safeSend({ type: "tool_status", tool: "explain_scam", status: "running" });
                try {
                  const lesson = await explainScamType(typeStr);
                  safeSend({ type: "tool_result", tool: "explain_scam", data: lesson });
                  session?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: lesson as unknown as Record<string, unknown>,
                      },
                    ],
                  });
                } catch (err) {
                  const errMsg = err instanceof Error ? err.message : "Could not load explanation";
                  safeSend({ type: "tool_error", tool: "explain_scam", error: errMsg });
                  session?.sendToolResponse({
                    functionResponses: [
                      {
                        id: call.id,
                        name: call.name,
                        response: { error: errMsg },
                      },
                    ],
                  });
                }
              }
            }
          },
          onerror: (err: unknown) => {
            const anyErr = err as { message?: string; error?: { message?: string } } | null;
            const msg =
              err instanceof Error
                ? err.message
                : anyErr?.message || anyErr?.error?.message || "Live voice connection error";
            if (setupCompleted) {
              sendErrorOnce(msg);
            }
          },
          onclose: (ev?: { code?: number; reason?: string }) => {
            if (setupCompleted) {
              if (ev?.code && ev.code !== 1000 && ev.reason) {
                sendErrorOnce(`Live voice session closed (${ev.code}): ${ev.reason}`);
              }
              safeSend({ type: "closed" });
            }
          },
        },
      });
      setupCompleted = true;
      safeSend({ type: "ready", mode });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to start Live voice session";
      sendErrorOnce(msg);
      if (clientWs.readyState === clientWs.OPEN) {
        clientWs.close();
      }
      return;
    }

    clientWs.on("message", (raw) => {
      if (!session || closed) return;
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; audio?: string; text?: string };
        if (msg.audio) {
          session.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: "audio/pcm;rate=16000" },
          });
        } else if (msg.text) {
          session.sendRealtimeInput({ text: msg.text });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on("close", () => {
      closed = true;
      try {
        session?.close();
      } catch {
        // Ignore close error
      }
    });
  });
}
