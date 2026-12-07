"use client";

import { useEffect, useRef, useState } from "react";
import { Flag, Mic, MicOff, SkipForward, X } from "lucide-react";
import { SPEAKING_LEVEL, watchLevel } from "@/lib/audio-level";
import { MARK_VIEWBOX, SHARED_GLOW, STRANGER_FLAME, YOUR_FLAME } from "@/lib/mark";
import type { CallState } from "@/lib/spark-call";
import { ChatPanel } from "./chat-panel";
import { SparkMarkInk } from "./spark-mark";

// Long enough to bridge the gaps between words.
const SPEAKING_HOLD_MS = 350;

interface CallScreenProps {
  call: CallState;
  onToggleMute: () => void;
  onNext: () => void;
  onEnd: () => void;
  onReport: () => void;
  onSend: (text: string) => void;
}

export function CallScreen({ call, onToggleMute, onNext, onEnd, onReport, onSend }: CallScreenProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const strangerTalking = useSpeaking(call.remoteStream);
  const youTalking = useSpeaking(call.localStream) && !call.muted;
  const lastMessage = call.messages.at(-1);

  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <div
      className="flex min-h-dvh bg-glow text-ink lg:h-dvh"
      style={{ "--focus": "var(--color-ink)" } as React.CSSProperties}
    >
      <main className="flex min-w-0 flex-1 flex-col justify-between gap-6 px-5 pt-5 pb-8 sm:px-10 sm:pt-6 sm:pb-10 lg:overflow-y-auto lg:px-15">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-3 font-display text-[25px] font-bold sm:text-[28px]">
            <SparkMarkInk className="h-[34px] w-[37px] sm:h-10 sm:w-[43px]" />
            Spark
          </span>
          <button
            type="button"
            onClick={onReport}
            className="flex h-12 items-center gap-2.5 rounded-full border-2 border-ink px-[18px] text-[15px] font-semibold hover:bg-ink hover:text-paper sm:px-5 sm:text-base"
          >
            <Flag aria-hidden="true" className="size-[18px]" strokeWidth={2.2} />
            Report and leave
          </button>
        </div>

        <div className="flex flex-col items-center gap-7 lg:gap-9">
          <div className="relative aspect-82/76 w-full max-w-[min(330px,42vh)] text-[17px] leading-[1.3] font-semibold lg:max-w-[min(500px,50vh)] lg:text-[19px]">
            <svg aria-hidden="true" viewBox={MARK_VIEWBOX} className="block size-full overflow-visible">
              <Flame className="fill-flame" path={STRANGER_FLAME} talking={strangerTalking} />
              <Flame className={call.muted ? "fill-[#e5b93c]" : "fill-ember"} path={YOUR_FLAME} talking={youTalking} />
              <path className="fill-spark" d={SHARED_GLOW} />
            </svg>
            <span className="absolute top-[57%] left-[24%] -translate-1/2 text-center">
              Stranger
              {strangerTalking && (
                <>
                  <br />
                  is talking
                </>
              )}
            </span>
            <span className="absolute top-[66%] left-[86%] -translate-1/2 text-center whitespace-pre">
              {call.muted ? "You,\nmuted" : "You"}
            </span>
          </div>

          <div className="flex flex-col items-center gap-2 text-center">
            <h1
              ref={heading}
              tabIndex={-1}
              className="font-display text-[clamp(34px,3.6vw,48px)] leading-[1.05] font-extrabold tracking-[-0.01em] text-balance wrap-anywhere"
            >
              {call.sharedInterests.length > 0 ? `You both picked ${joinWords(call.sharedInterests)}` : "Say hello"}
            </h1>
            {call.connectedAt !== null && <CallTimer since={call.connectedAt} />}
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="flex min-h-15 items-center justify-between gap-3.5 rounded-[30px] bg-spark px-5 py-2.5 text-left lg:hidden"
          >
            <span className="line-clamp-2 min-w-0 wrap-anywhere">{lastMessage?.text ?? "Send a message instead"}</span>
            <span className="flex-none font-semibold">{lastMessage ? "Reply" : "Chat"}</span>
          </button>

          <div className="grid grid-cols-3 gap-2.5 sm:flex sm:flex-wrap sm:justify-center sm:gap-3">
            <button
              type="button"
              aria-pressed={call.muted}
              onClick={onToggleMute}
              className={`${CONTROL} ${call.muted ? "bg-paper text-ink" : "bg-ink text-paper"}`}
            >
              {call.muted ? <MicOff {...CONTROL_ICON} /> : <Mic {...CONTROL_ICON} />}
              {call.muted ? "Unmute" : "Mute"}
            </button>
            <button type="button" onClick={onNext} className={`${CONTROL} bg-ink text-paper`}>
              <SkipForward {...CONTROL_ICON} />
              Next person
            </button>
            <button type="button" onClick={onEnd} className={`${CONTROL} bg-stop text-white`}>
              <X {...CONTROL_ICON} />
              End call
            </button>
          </div>
        </div>
      </main>

      <ChatPanel messages={call.messages} open={chatOpen} onClose={() => setChatOpen(false)} onSend={onSend} />
    </div>
  );
}

const CONTROL =
  "flex h-[84px] flex-col items-center justify-center gap-2 rounded-[26px] font-display text-[17px] font-semibold hover:brightness-110 sm:h-[68px] sm:flex-row sm:gap-3 sm:rounded-full sm:px-[30px] sm:text-[21px]";

const CONTROL_ICON = { "aria-hidden": true, className: "size-6 flex-none", strokeWidth: 2.2 } as const;

function Flame({ className, path, talking }: { className: string; path: string; talking: boolean }) {
  return (
    <path
      className={`${className} ${talking ? "stroke-ink motion-safe:animate-speak" : ""}`}
      strokeWidth={talking ? 2 : 0}
      strokeLinejoin="round"
      paintOrder="stroke"
      d={path}
    />
  );
}

function CallTimer({ since }: { since: number }) {
  const [now, setNow] = useState(since);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const seconds = Math.max(0, Math.floor((now - since) / 1000));
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  return <p className="text-lg tabular-nums">{clock} together</p>;
}

function useSpeaking(stream: MediaStream | null) {
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!stream) return;
    let lastHeard = -Infinity;
    const stopWatching = watchLevel(stream, (level) => {
      const now = performance.now();
      if (level > SPEAKING_LEVEL) lastHeard = now;
      setSpeaking(now - lastHeard < SPEAKING_HOLD_MS);
    });
    return () => {
      stopWatching();
      setSpeaking(false);
    };
  }, [stream]);

  return speaking;
}

function joinWords(words: string[]) {
  return new Intl.ListFormat("en", { type: "conjunction" }).format(words.slice(0, 3));
}
