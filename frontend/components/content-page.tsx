import Link from "next/link";
import { SparkMark } from "./spark-mark";

const PAGES = [
  { href: "/about", label: "About" },
  { href: "/rules", label: "Rules" },
  { href: "/privacy", label: "Privacy" },
] as const;

interface ContentPageProps {
  current: (typeof PAGES)[number]["href"];
  title: string;
  intro: string;
  children: React.ReactNode;
}

/** Shared layout for About, Rules and Privacy. */
export function ContentPage({ current, title, intro, children }: ContentPageProps) {
  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between gap-8 px-5 py-5 sm:px-10 sm:py-6 lg:px-15">
        <Link href="/" className="flex items-center gap-3 font-display text-[25px] font-bold sm:text-[28px]">
          <SparkMark className="h-[34px] w-[37px] sm:h-10 sm:w-[43px]" />
          Spark
        </Link>
        <Link
          href="/"
          className="flex min-h-[50px] items-center rounded-full bg-ember px-6 font-display text-lg font-bold text-ink hover:bg-glow"
        >
          Start talking
        </Link>
      </header>

      <div className="mx-auto flex max-w-[1440px] flex-col gap-8 px-5 pt-4 pb-20 sm:px-10 md:flex-row md:gap-18 md:pt-10 lg:px-15">
        <nav
          aria-label="Pages"
          className="flex flex-none gap-6 font-display text-xl font-semibold md:w-45 md:flex-col md:gap-1 md:text-[22px]"
        >
          {PAGES.map((page) => (
            <Link
              key={page.href}
              href={page.href}
              aria-current={page.href === current ? "page" : undefined}
              className={`self-start py-2.5 ${page.href === current ? "text-glow" : "text-[#b9bdcf] hover:text-paper"}`}
            >
              {page.label}
            </Link>
          ))}
        </nav>

        <main className="flex min-w-0 max-w-[800px] flex-1 flex-col gap-13">
          <div className="flex flex-col gap-[18px]">
            <h1 className="font-display text-[clamp(42px,5vw,68px)] leading-none font-extrabold tracking-[-0.02em] text-balance">
              {title}
            </h1>
            <p className="max-w-[600px] text-xl leading-normal text-mist">{intro}</p>
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}

export function ContentSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-[22px]">
      <h2 className="font-display text-[30px] leading-tight font-bold">{title}</h2>
      {children}
    </section>
  );
}

export function PointList({ points }: { points: { title: string; detail: string }[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-12 gap-y-7 sm:grid-cols-2">
      {points.map((point) => (
        <div key={point.title}>
          <dt className="text-[19px] font-semibold">{point.title}</dt>
          <dd className="mt-1.5 text-[17px] leading-normal text-mist">{point.detail}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Callout({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5 rounded-[28px] bg-glow px-7 py-7 text-ink sm:px-8">
      <h2 className="font-display text-[28px] leading-tight font-bold">{title}</h2>
      <p className="text-lg leading-normal">{children}</p>
    </section>
  );
}
