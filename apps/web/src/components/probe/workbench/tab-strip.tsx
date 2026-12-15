import { motion } from "motion/react";
import { FileText, Radar, X, type LucideIcon } from "lucide-react";

import { NAV_ITEMS } from "@/components/probe/app-sidebar";
import { stripScheme } from "@/lib/probe/format";
import type { ScanSummary } from "@/lib/probe/types";
import { cn } from "@/lib/utils";

export interface WorkTab {
  /** Pathname without a trailing slash. */
  key: string;
  /** Full address including filters, so reopening a tab restores its state. */
  href: string;
}

export function tabKey(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

export function describeTab(key: string, scans: ScanSummary[]): { title: string; icon: LucideIcon } {
  const nav = NAV_ITEMS.find((item) => item.to === key);
  if (nav) return { title: nav.title, icon: nav.icon };
  if (key.startsWith("/app/live")) return { title: "Live scan", icon: Radar };
  if (key.startsWith("/app/reports/")) {
    let id = key.slice("/app/reports/".length);
    try {
      id = decodeURIComponent(id);
    } catch {
      // Keep the raw id.
    }
    const known = scans.find((s) => s.id === id);
    const simulated = /^demo\.[a-z]+\.[0-9a-z]+\.(.+)$/.exec(id);
    let url = known?.url ?? simulated?.[1];
    if (url && !known) {
      try {
        url = decodeURIComponent(url);
      } catch {
        // Keep as is.
      }
    }
    const host = url ? (stripScheme(url).split("/")[0] ?? "") : "";
    return { title: host ? `Report · ${host}` : "Report", icon: FileText };
  }
  return { title: "Page", icon: FileText };
}

/** Editor-style row of open pages. */
export function TabStrip({ tabs, current, scans, onSelect, onClose, className }: { tabs: WorkTab[]; current: string; scans: ScanSummary[]; onSelect: (tab: WorkTab) => void; onClose: (tab: WorkTab) => void; className?: string }) {
  return (
    <nav aria-label="Open tabs" className={cn("flex h-11 min-w-0 items-center gap-1 overflow-x-auto px-2 select-none [scrollbar-width:none]", className)}>
      {tabs.map((tab) => {
        const { title, icon: Icon } = describeTab(tab.key, scans);
        const active = tab.key === current;
        return (
          <div key={tab.key} className={cn("group relative flex h-8 shrink-0 animate-rise items-center rounded-full text-[13px] transition-colors", active ? "text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground")}>
            {active ? <motion.span layoutId="tab-active" className="absolute inset-0 rounded-full bg-accent shadow-soft" transition={{ type: "spring", stiffness: 420, damping: 34 }} aria-hidden="true" /> : null}
            <button
              type="button"
              onClick={() => onSelect(tab)}
              aria-current={active ? "page" : undefined}
              className={cn("relative flex h-full max-w-56 cursor-pointer items-center gap-2 rounded-full pl-3 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring", tabs.length > 1 ? "pr-1" : "pr-3.5")}
            >
              <Icon className={cn("size-3.5 shrink-0", active && "text-primary")} />
              <span className="truncate font-medium">{title}</span>
            </button>
            {tabs.length > 1 ? (
              <button
                type="button"
                onClick={() => onClose(tab)}
                aria-label={`Close ${title}`}
                className={cn(
                  "relative mr-1.5 flex size-5 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-[opacity,background-color] hover:bg-foreground/10 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
                  active ? "opacity-100" : "opacity-50 group-hover:opacity-100",
                )}
              >
                <X className="size-3" />
              </button>
            ) : null}
          </div>
        );
      })}
    </nav>
  );
}
