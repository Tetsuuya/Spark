"use client";

import { useEffect, useRef, useState } from "react";
import { SPEAKING_LEVEL, watchLevel } from "@/lib/audio-level";

const BARS = [0.6, 0.95, 0.75, 1, 0.5];

export function MicMeter({ stream }: { stream: MediaStream }) {
  const bars = useRef<HTMLDivElement>(null);
  const [heard, setHeard] = useState(false);

  useEffect(
    () =>
      watchLevel(stream, (level) => {
        bars.current?.style.setProperty("--level", level.toFixed(2));
        if (level > SPEAKING_LEVEL) setHeard(true);
      }),
    [stream],
  );

  return (
    <div className="flex items-center gap-4">
      <div ref={bars} aria-hidden="true" className="flex h-8 items-center gap-[5px]">
        {BARS.map((scale, index) => (
          <span
            key={index}
            className="h-full w-[5px] rounded-full bg-ember transition-transform duration-75"
            style={{ transform: `scaleY(calc(0.16 + var(--level, 0) * ${0.84 * scale}))` }}
          />
        ))}
      </div>
      <span role="status" className="text-[17px] font-semibold">
        {heard ? "Your mic is working" : "Say something to test your mic"}
      </span>
    </div>
  );
}
