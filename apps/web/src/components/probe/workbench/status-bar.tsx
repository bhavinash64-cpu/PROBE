import { useSuspenseQuery } from "@tanstack/react-query";
import { Bug, FlaskConical, Monitor, Moon, PanelRight, ScanSearch, Sun } from "lucide-react";

import { useTheme, type Theme } from "@/components/theme-provider";
import { scansQuery } from "@/lib/probe/queries";
import { cn } from "@/lib/utils";

const THEME_ICON: Record<Theme, typeof Sun> = { light: Sun, dark: Moon, system: Monitor };
const NEXT: Record<Theme, Theme> = { light: "dark", dark: "system", system: "light" };

const item = "flex h-full items-center gap-1.5 px-2 whitespace-nowrap";
const action = cn(item, "cursor-pointer transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring");

/** Thin bar along the bottom of the window, like a desktop editor. */
export function StatusBar({ agentOpen, onToggleAgent }: { agentOpen: boolean; onToggleAgent: () => void }) {
  const { data: scans } = useSuspenseQuery(scansQuery);
  const { theme, setTheme } = useTheme();
  const ThemeIcon = THEME_ICON[theme];
  const issues = scans.reduce((sum, s) => sum + s.issueCount, 0);

  return (
    <footer className="flex h-7 shrink-0 select-none items-stretch border-t border-border px-1.5 text-[11px] text-muted-foreground">
      <span className={cn(item, "font-medium text-foreground")}>
        <span className="relative flex size-1.5">
          <span className="absolute inset-0 animate-ping-soft rounded-full bg-success" />
          <span className="relative size-1.5 rounded-full bg-success" />
        </span>
        Agent ready
      </span>
      <span className={item}>
        <ScanSearch className="size-3" /> <span className="tabular">{scans.length}</span> scans
      </span>
      <span className={cn(item, "hidden sm:flex")}>
        <Bug className="size-3" /> <span className="tabular">{issues}</span> issues found
      </span>
      <span className={cn(item, "hidden md:flex")}>
        <FlaskConical className="size-3" /> Sample data
      </span>
      <div className="ml-auto flex items-stretch">
        <button type="button" className={action} onClick={() => setTheme(NEXT[theme])} aria-label={`Theme: ${theme}. Switch to ${NEXT[theme]}`}>
          <ThemeIcon className="size-3" /> <span className="hidden capitalize sm:inline">{theme}</span>
        </button>
        <button type="button" className={cn(action, agentOpen && "xl:text-foreground")} onClick={onToggleAgent} aria-label="Toggle the agent panel">
          <PanelRight className="size-3" /> Agent <kbd className="hidden font-mono sm:inline">⌘J</kbd>
        </button>
      </div>
    </footer>
  );
}
