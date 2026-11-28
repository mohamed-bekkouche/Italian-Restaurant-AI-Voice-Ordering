"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ConnectionState, TokenSource } from "livekit-client";
import {
  SessionProvider,
  useAgent,
  useLocalParticipant,
  useSession,
  RoomAudioRenderer,
} from "@livekit/components-react";
import type { UseSessionReturn } from "@livekit/components-react";
import type { OrderSummary } from "@/lib/api";
import { OrderPanel } from "./OrderPanel";
import { Transcript } from "./Transcript";
import { ConnectionStatus } from "./ConnectionStatus";
import { TestingControls } from "./TestingControls";
import { LanguageSelector } from "./LanguageSelector";
import { SimulationControls } from "./SimulationControls";

type Role = "user" | "assistant" | "system";
type Message = {
  role: Role;
  text: string;
  time: string;
  translation?: string;
  target?: string;
};
type Lang = "darija" | "italian" | "english" | "french";
type Status = "idle" | "connecting" | "connected" | "disconnected" | "error";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:4000";
const ROOM_NAME = process.env.NEXT_PUBLIC_ROOM_NAME || "bella-napoli";
const AGENT_NAME = "restaurant-assistant";
const VOLUME_THRESHOLD = 0.12;

// Module-level ref so TokenSource can read the current language selection.
const languageRef: { current: Lang } = { current: "darija" };

const tokenSource = TokenSource.custom(async () => {
  const lang = languageRef.current;
  console.log(
    `[DIAG frontend] tokenSource requesting token with language=${lang}`
  );
  const res = await fetch(
    `${API_BASE}/api/token?roomName=${encodeURIComponent(ROOM_NAME)}&language=${encodeURIComponent(lang)}`
  );
  if (!res.ok) throw new Error("Unable to obtain access token");
  const data = await res.json();
  console.log(
    `[DIAG frontend] token response: language=${data.language}, has_token=${!!data.participant_token}`
  );
  if (!data.participant_token || !data.server_url)
    throw new Error("Invalid token response");
  return {
    participantToken: data.participant_token,
    serverUrl: data.server_url,
  };
});

// Analytics helpers
const analyticsSessionStart = async (
  sessionId: string,
  language: string
) => {
  try {
    await fetch(`${API_BASE}/api/analytics/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        language,
        status: "active",
        startTime: new Date().toISOString(),
      }),
    });
  } catch {
    /* analytics failures must not interrupt conversation */
  }
};

const analyticsSessionEnd = async (
  sessionId: string,
  status: string,
  endTime: string,
  durationMs: number | null,
  orderConfirmed: boolean,
  orderTotal: number | null
) => {
  try {
    await fetch(`${API_BASE}/api/analytics/session`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        status,
        endTime,
        durationMs,
        orderConfirmed,
        orderTotal: orderTotal ? String(orderTotal) : undefined,
      }),
    });
  } catch {
    /* analytics failures must not interrupt conversation */
  }
};

const analyticsTurn = async (
  sessionId: string,
  turnNumber: number,
  speaker: string,
  startTime: string,
  endTime: string | null,
  textLength: number | null
) => {
  try {
    await fetch(`${API_BASE}/api/analytics/turn`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId,
        turnNumber,
        speaker,
        startTime,
        endTime,
        durationMs:
          endTime && startTime
            ? new Date(endTime).getTime() - new Date(startTime).getTime()
            : undefined,
        textLength,
      }),
    });
  } catch {
    /* analytics failures must not interrupt conversation */
  }
};

function Inner({ session }: { session: UseSessionReturn }) {
  const { localParticipant, isMicrophoneEnabled, microphoneTrack } =
    useLocalParticipant();
  const agent = useAgent();
  const room = session.room;

  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [order, setOrder] = useState<OrderSummary | null>(null);
  const [micActive, setMicActive] = useState(false);
  const [language, setLanguage] = useState<Lang>("darija");
  console.log(`[DIAG frontend] language state initialized: ${language}`);

  const [configAcked, setConfigAcked] = useState(false);
  const [simActive, setSimActive] = useState(false);
  const [simIdx, setSimIdx] = useState(0);

  // Analytics state
  const [analyticsSessionId, setAnalyticsSessionId] = useState<string | null>(null);
  const [customerTurnCount, setCustomerTurnCount] = useState(0);
  const [assistantTurnCount, setAssistantTurnCount] = useState(0);
  const [customerUtteranceTime, setCustomerUtteranceTime] = useState<Date | null>(null);
  const [firstResponseLatency, setFirstResponseLatency] = useState<number | null>(null);

  // Keep the module-level tokenSource ref in sync so token requests
  // include the selected language.
  useEffect(() => {
    languageRef.current = language;
    console.log(
      `[DIAG frontend] languageRef synced: ${language} (from useEffect dependency)`
    );
  }, [language]);

  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>(0);

  const connected = session.isConnected;
  const status: Status =
    session.connectionState === ConnectionState.Connected
      ? "connected"
      : session.connectionState === ConnectionState.Disconnected
      ? "disconnected"
      : "connecting";
  const aiSpeaking = agent.state === "speaking";
  const micEnabled = isMicrophoneEnabled;

  const now = () =>
    new Date().toLocaleTimeString("it-IT", {
      hour: "2-digit",
      minute: "2-digit",
    });

  const addMessage = useCallback((role: Role, text: string, translation?: string, target?: string) => {
    setMessages((prev) => [...prev.slice(-49), { role, text, time: now(), translation, target }]);
  }, []);

  const system = useCallback((text: string) => addMessage("system", text), [
    addMessage,
  ]);

  // Publish language/simulation config to the agent once connected and on change.
  useEffect(() => {
    if (!connected || configAcked) return;
    const sendConfig = async () => {
      try {
        await room.localParticipant.publishData(
          new TextEncoder().encode(
            JSON.stringify({
              type: "config",
              language,
              simulation: simActive,
              analyticsSessionId: analyticsSessionId || undefined,
            })
          ),
          { reliable: true },
        );
        setConfigAcked(true);
        system(`Language set: ${language}`);
      } catch {
        /* ignore */
      }
    };
    sendConfig();
  }, [connected, configAcked, language, simActive, room, system]);

  // Microphone volume analyser (user speaking indicator)
  useEffect(() => {
    if (!microphoneTrack?.track || analyserRef.current) return;
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    const ctx = ctxRef.current!;
    const stream = microphoneTrack.track.mediaStream;
    if (!stream) return;
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    src.connect(analyser);
    analyserRef.current = analyser;
  }, [microphoneTrack]);

  useEffect(() => {
    if (!analyserRef.current) return;
    const loop = () => {
      const data = new Uint8Array(analyserRef.current!.fftSize);
      analyserRef.current!.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      const vol = Math.sqrt(sum / data.length);
      setMicActive(vol > VOLUME_THRESHOLD);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [analyserRef.current]);

  // Data messages from the agent: order, transcript, translation, config ack
  useEffect(() => {
    const onData = (payload: Uint8Array) => {
      try {
        const msg = JSON.parse(new TextDecoder().decode(payload));
        if (msg.type === "order") {
          setOrder(msg.order);
          // Record order confirmation for analytics
          if (analyticsSessionId && msg.order?.status === "Confirmed") {
            void analyticsSessionEnd(
              analyticsSessionId,
              "completed",
              new Date().toISOString(),
              null,
              true,
              msg.order.total ?? null
            );
            setAnalyticsSessionId(null);
          }
        } else if (msg.type === "transcript") {
          const role = msg.role as Role;
          const text = msg.text as string;
          addMessage(role, text);

          // Record analytics turn
          if (analyticsSessionId) {
            const now = new Date().toISOString();
            if (role === "user") {
              setCustomerTurnCount((c) => c + 1);
              setCustomerUtteranceTime(new Date());
              void analyticsTurn(
                analyticsSessionId,
                customerTurnCount + 1,
                "customer",
                now,
                null,
                text.length
              );
            } else if (role === "assistant") {
              setAssistantTurnCount((c) => c + 1);
              const endTime = new Date().toISOString();
              let latency: number | null = null;
              if (customerUtteranceTime) {
                latency = new Date(endTime).getTime() - customerUtteranceTime.getTime();
                setFirstResponseLatency(latency);
              }
              void analyticsTurn(
                analyticsSessionId,
                assistantTurnCount + 1,
                "assistant",
                now,
                endTime,
                text.length
              );
            }
          }
        } else if (msg.type === "translation") {
          // Attach translation to the last assistant message.
          setMessages((prev) => {
            const last = prev[prev.length - 1];
            if (
              last &&
              last.role === "assistant" &&
              last.text === msg.text &&
              !last.translation
            ) {
              const updated = [...prev];
              updated[updated.length - 1] = {
                ...last,
                translation: msg.text,
                target: msg.target,
              };
              return updated;
            }
            return prev;
          });
        } else if (msg.type === "config") {
          setConfigAcked(true);
          system(`Agent config: language=${msg.language}`);
        } else if (msg.type === "system") {
          system(msg.text);
        }
      } catch {
        // ignore malformed data messages
      }
    };
    room.on("dataReceived", onData);
    return () => {
      room.off("dataReceived", onData);
    };
  }, [room, addMessage, system, analyticsSessionId, customerTurnCount, assistantTurnCount, customerUtteranceTime]);

  useEffect(() => {
    if (connected) setError(null);
  }, [connected]);

  const startConversation = async () => {
    setError(null);
    setConfigAcked(false);
    setCustomerTurnCount(0);
    setAssistantTurnCount(0);
    setCustomerUtteranceTime(null);
    setFirstResponseLatency(null);
    try {
      await session.start();
      // Record analytics session start once connected
      const sid = crypto.randomUUID();
      setAnalyticsSessionId(sid);
      await analyticsSessionStart(sid, language);
    } catch (e: any) {
      setError(e?.message || "Connection failed");
    }
  };

  const endConversation = async () => {
    try {
      await session.end();
    } catch {
      /* ignore */
    }
    await localParticipant.setMicrophoneEnabled(false);
    setMicActive(false);
    setOrder(null);
    setConfigAcked(false);
    setSimActive(false);
    setSimIdx(0);
    setMessages([]);
    setLanguage("darija");

    // Record analytics session end
    if (analyticsSessionId) {
      const endTime = new Date().toISOString();
      const startTime = new Date();
      // We don't have the original start time stored, so approximate
      const durationMs = Date.now() - startTime.getTime();
      await analyticsSessionEnd(
        analyticsSessionId,
        "completed",
        endTime,
        durationMs,
        false, // orderConfirmed - we don't track this in frontend
        null // orderTotal
      );
      setAnalyticsSessionId(null);
    }
  };

  const toggleMic = async () => {
    const next = !micEnabled;
    if (!next) {
      await localParticipant.setMicrophoneEnabled(false);
      return;
    }
    // Enable the microphone with noise suppression, echo cancellation, and auto gain.
    // voiceIsolation is experimental (Chrome 131+); try it, fall back if unsupported.
    try {
      await localParticipant.setMicrophoneEnabled(true, {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        voiceIsolation: true,
      });
    } catch {
      await localParticipant.setMicrophoneEnabled(true, {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
    }
  };

  const resetConversation = () => {
    setMessages([]);
    setOrder(null);
    system("Conversation reset.");
  };

  const resetOrder = () => {
    setOrder(null);
    system("Order reset.");
  };

  const testConnection = async () => {
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/health`);
      if (!res.ok) throw new Error("Backend not reachable");
      const data = await res.json();
      system(`Backend test: ${data.status}`);
    } catch {
      setError("Backend not reachable at " + API_BASE);
    }
  };

  // Italian Customer Simulation
  const startSimulation = () => {
    setSimActive(true);
    setSimIdx(0);
    system("Italian Customer Simulation started.");
  };

  const pauseSimulation = () => {
    setSimActive(false);
    system("Simulation paused.");
  };

  const restartSimulation = () => {
    setSimActive(true);
    setSimIdx(0);
    system("Simulation restarted.");
  };

  const sendSimPhrase = async (it: string) => {
    try {
      await room.localParticipant.publishData(
        new TextEncoder().encode(
          JSON.stringify({ type: "simulated_user", text: it })
        ),
        { reliable: true },
      );
    } catch {
      /* ignore */
    }
  };

  const handleSimNext = () => {
    if (!simActive) return;
    const next = simIdx + 1;
    if (next >= 6) {
      setSimActive(false);
      system("Simulation completed.");
      return;
    }
    setSimIdx(next);
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-amber-100 bg-amber-50/60 backdrop-blur sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-900 flex items-center justify-center text-yellow-100 font-bold text-lg">
              BN
            </div>
            <div>
              <div className="font-bold text-amber-900 text-lg">Bella Napoli</div>
                <div className="text-xs text-amber-600">
                  AI Voice Ordering Assistant
                </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <ConnectionStatus status={status} />
            {connected ? (
              <button
                onClick={endConversation}
                className="btn-outline text-xs py-2 px-4"
              >
                End Conversation
              </button>
            ) : (
              <button
                onClick={startConversation}
                disabled={status === "connecting"}
                className="btn-primary text-xs py-2 px-4"
              >
                Start Conversation
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-8 flex flex-col lg:flex-row gap-6">
        <section className="flex-1 lg:w-3/5">
          <div className="card mb-5 p-5">
            <div className="flex items-center gap-3 mb-4">
              <div className={`w-8 h-8 rounded-full ${micEnabled ? 'bg-emerald-100' : 'bg-amber-100'} flex items-center justify-center text-[10px] font-bold ${micEnabled ? 'text-emerald-700' : 'text-amber-700'}`}>
                MIC
              </div>
              <span className="text-sm font-semibold text-amber-900">
                {micEnabled ? "Microphone On" : "Microphone Off"}
              </span>
              {micActive && (
                <span className="text-xs text-emerald-600 font-semibold">&bull; you are speaking</span>
              )}
              {!micEnabled && (
                <span className="text-xs text-amber-500">
                  Click Start to activate
                </span>
              )}
            </div>
            <div className="flex items-center gap-3 mb-4">
              <div className={`w-8 h-8 rounded-full ${aiSpeaking ? 'bg-emerald-100' : 'bg-amber-100'} flex items-center justify-center text-[10px] font-bold ${aiSpeaking ? 'text-emerald-700' : 'text-amber-700'}`}>
                AI
              </div>
              <span className="text-sm font-semibold text-amber-900">
                {aiSpeaking ? "Bella Napoli speaking" : "Waiting"}
              </span>
            </div>
            <div className="h-1 w-full bg-amber-100 rounded-full overflow-hidden mb-4">
              <div
                className={`h-full bg-amber-600 transition-all duration-100 ${micActive || aiSpeaking ? 'w-2/3' : 'w-1/12'}`}
              ></div>
            </div>
          </div>

          <div className="flex-1 min-h-[300px] border border-amber-200 rounded-xl bg-white/60 p-4 relative">
            <RoomAudioRenderer />
            <Transcript messages={messages} language={language} />
            {error && (
              <div className="absolute bottom-2 left-2 right-2 bg-rose-50 border border-rose-100 text-rose-800 rounded p-2 text-xs">
                {error}
              </div>
            )}
          </div>
        </section>

        <aside className="lg:w-2/5 flex flex-col gap-5">
          <OrderPanel order={order} />
          <LanguageSelector language={language} onChange={setLanguage} />
          <SimulationControls
            language={language}
            onStart={startSimulation}
            onPause={pauseSimulation}
            onRestart={restartSimulation}
            onSendPhrase={async (it) => {
              await sendSimPhrase(it);
              handleSimNext();
            }}
            active={simActive}
            index={simIdx}
            total={6}
          />
          <TestingControls
            onResetConversation={resetConversation}
            onResetOrder={resetOrder}
            onTestConnection={testConnection}
            error={error}
          />
        </aside>
      </main>
    </div>
  );
}

export default function VoiceRoom() {
  const session = useSession(tokenSource, { agentName: AGENT_NAME });
  return (
    <SessionProvider session={session}>
      <Inner session={session} />
    </SessionProvider>
  );
}
