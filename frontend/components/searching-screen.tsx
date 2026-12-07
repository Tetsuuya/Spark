"use client";

import { useEffect, useRef } from "react";
import { STRANGER_FLAME, YOUR_FLAME } from "@/lib/mark";
import type { CallState } from "@/lib/spark-call";
import { MicMeter } from "./mic-meter";
import { SparkMark } from "./spark-mark";

type SearchPhase = "mic" | "searching" | "connecting" | "ended";

interface SearchingScreenProps {
  phase: SearchPhase;
  interests: string[];
  localStream: CallState["localStream"];
  onStop: () => void;
  onRestart: () => void;
}

export function SearchingScreen({ phase, interests, localStream, onStop, onRestart }: SearchingScreenProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  const { title, detail } = describe(phase, interests);
  const matched = phase === "connecting";
  const ended = phase === "ended";

  useEffect(() => {
    heading.current?.focus();
  }, [phase]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center gap-3 px-5 py-5 font-display text-[25px] font-bold sm:px-10 sm:py-6 sm:text-[28px] lg:px-15">
        <SparkMark className="h-[34px] w-[37px] sm:h-10 sm:w-[43px]" />
        Spark
      </header>

      <main className="flex flex-1 flex-col items-center justify-center gap-11 px-6 pt-4 pb-18 text-center">
        <svg aria-hidden="true" viewBox="6 14 86 80" className="w-full max-w-60 overflow-visible sm:max-w-80">
          <path
            className={matched ? "fill-flame" : "fill-none stroke-[#8086a3]"}
            strokeWidth={1.1}
            strokeDasharray="3 2.6"
            strokeLinecap="round"
            d={STRANGER_FLAME}
          />
          <path
            className={`origin-bottom fill-ember [transform-box:fill-box] ${ended ? "" : "motion-safe:animate-kindle"}`}
            d={YOUR_FLAME}
          />
        </svg>

        <div aria-live="polite" className="flex flex-col items-center gap-3.5">
          <h1
            ref={heading}
            tabIndex={-1}
            className="max-w-[720px] font-display text-[clamp(38px,4.4vw,60px)] leading-[1.02] font-extrabold tracking-[-0.015em] text-balance wrap-anywhere"
          >
            {title}
          </h1>
          <p className="max-w-[520px] text-[17px] leading-normal text-mist sm:text-[19px]">{detail}</p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-8 gap-y-5">
          {localStream && <MicMeter stream={localStream} />}
          {ended && (
            <button
              type="button"
              onClick={onRestart}
              className="h-15 rounded-full bg-ember px-8 font-display text-xl font-bold text-ink hover:bg-glow"
            >
              Find someone new
            </button>
          )}
          <button
            type="button"
            onClick={onStop}
            className="h-15 rounded-full border-2 border-line px-8 font-display text-xl font-semibold hover:border-paper"
          >
            {ended ? "I’m done" : "Stop looking"}
          </button>
        </div>
      </main>
    </div>
  );
}

function listInterests(interests: string[]) {
  return new Intl.ListFormat("en", { type: "disjunction" }).format(interests.slice(0, 3));
}

function describe(phase: SearchPhase, interests: string[]) {
  switch (phase) {
    case "mic":
      return { title: "Allow your microphone", detail: "Your browser is asking. Spark needs it to start a call." };
    case "searching":
      return {
        title: interests.length ? `Finding someone to talk about ${listInterests(interests)}` : "Finding someone to talk to",
        detail: "You’ll be connected automatically. Keep this tab open.",
      };
    case "connecting":
      return { title: "Found someone", detail: "Connecting your call." };
    case "ended":
      return { title: "They left the call", detail: "Your microphone is off. Ready for someone new?" };
  }
}
