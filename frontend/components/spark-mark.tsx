import { MARK_VIEWBOX, SHARED_GLOW, STRANGER_FLAME, YOUR_FLAME } from "@/lib/mark";

export function SparkMark({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox={MARK_VIEWBOX} className={className}>
      <path className="fill-flame" d={STRANGER_FLAME} />
      <path className="fill-ember" d={YOUR_FLAME} />
      <path className="fill-glow" d={SHARED_GLOW} />
    </svg>
  );
}

/** One-color version, for the yellow live screen. */
export function SparkMarkInk({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox={MARK_VIEWBOX} className={className}>
      <path className="fill-ink" d={STRANGER_FLAME} />
      <path className="fill-ink" d={YOUR_FLAME} />
      <path className="fill-glow" d={SHARED_GLOW} />
    </svg>
  );
}
