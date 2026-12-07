"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { SparkMark } from "./spark-mark";

const PAGES = [
  { href: "/about", label: "About" },
  { href: "/rules", label: "Rules" },
  { href: "/privacy", label: "Privacy" },
];

export function SiteHeader({ onlineCount }: { onlineCount: number | null }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="flex flex-wrap items-center justify-between gap-x-8 px-5 py-5 sm:px-10 sm:py-6 lg:px-15">
      <Link href="/" className="flex items-center gap-3 font-display text-[25px] font-bold sm:text-[28px]">
        <SparkMark className="h-[34px] w-[37px] sm:h-10 sm:w-[43px]" />
        Spark
      </Link>

      <button
        type="button"
        aria-label={menuOpen ? "Close menu" : "Open menu"}
        aria-expanded={menuOpen}
        aria-controls="site-menu"
        onClick={() => setMenuOpen(!menuOpen)}
        className="grid size-[46px] place-items-center rounded-full bg-coal sm:hidden"
      >
        {menuOpen ? <X className="size-[22px]" /> : <Menu className="size-[22px]" />}
      </button>

      <nav
        id="site-menu"
        aria-label="Main"
        className={`${menuOpen ? "flex" : "hidden"} w-full flex-col pt-3 sm:flex sm:w-auto sm:flex-row sm:items-center sm:gap-7 sm:pt-0`}
      >
        {PAGES.map((page) => (
          <Link key={page.href} href={page.href} className="py-3 text-mist hover:text-paper">
            {page.label}
          </Link>
        ))}
        {onlineCount !== null && (
          <span className="flex items-center gap-2 py-3 font-semibold text-glow tabular-nums">
            <span aria-hidden="true" className="size-[9px] rounded-full bg-glow" />
            {onlineCount} online
          </span>
        )}
      </nav>
    </header>
  );
}
