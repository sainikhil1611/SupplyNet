"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Globe2 } from "lucide-react";

const tabs = [
  {
    href: "/",
    label: "GSSI Early Warning",
    shortLabel: "GSSI",
    icon: Activity,
  },
  {
    href: "/maritime",
    label: "Maritime intelligence",
    shortLabel: "Maritime",
    icon: Globe2,
  },
] as const;

export default function SupplyNetTabBar() {
  const pathname = usePathname();

  return (
    <div
      className="pointer-events-none fixed top-0 left-0 right-0 z-[100] w-full"
      role="navigation"
      aria-label="Primary"
    >
      <div className="pointer-events-auto grid w-full grid-cols-[1fr_auto_1fr] items-center gap-2 px-6 pt-4 pb-1 sm:gap-4 sm:pt-5">
        <Link
          href="/"
          className="group justify-self-start select-none"
          aria-label="Supply Net home"
        >
          <span className="inline-flex items-baseline text-xl font-bold tracking-[-0.04em] text-white sm:text-2xl">
            <span className="transition-colors group-hover:text-white/90">Supply</span>
            <span className="pl-1.5 font-bold text-[var(--accent-orange)] transition-colors group-hover:text-[#ff8c4a]">
              Net
            </span>
          </span>
        </Link>

        <div className="col-start-2 flex min-w-0 shrink items-center justify-center gap-1 rounded-full border border-white/[0.12] bg-[rgba(12,10,16,0.55)] p-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.06)] backdrop-blur-xl">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive =
              tab.href === "/"
                ? pathname === "/"
                : pathname === tab.href ||
                  pathname.startsWith(`${tab.href}/`);

            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`flex min-h-[44px] min-w-0 max-w-[min(45vw,14rem)] items-center justify-center gap-2 rounded-full px-3 py-2 text-sm font-medium transition sm:max-w-none sm:px-5 ${
                  isActive
                    ? "border border-white/[0.12] bg-black/40 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
                    : "text-white/65 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <Icon
                  className={`h-[18px] w-[18px] shrink-0 sm:h-5 sm:w-5 ${isActive ? "text-[var(--accent-orange)]" : "text-white/80"}`}
                  aria-hidden
                />
                <span className="truncate sm:max-w-none">
                  <span className="sm:hidden">{tab.shortLabel}</span>
                  <span className="hidden sm:inline">{tab.label}</span>
                </span>
              </Link>
            );
          })}
        </div>

        <div className="col-start-3" aria-hidden />
      </div>
    </div>
  );
}
