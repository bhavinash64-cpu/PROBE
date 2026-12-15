import { useState, type ReactNode } from "react";
import { FlaskConical, Monitor, Moon, Palette, ScanSearch, Search, ShieldCheck, Sun, User, type LucideIcon } from "lucide-react";

import { LogoMark } from "@/components/probe/logo";
import { InstallApp } from "@/components/probe/workbench/install-app";
import { useTheme, type Theme } from "@/components/theme-provider";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { DEPTHS } from "@/lib/probe/constants";
import { usePreferences } from "@/lib/probe/preferences";
import type { Device, ScanDepth } from "@/lib/probe/types";
import { cn } from "@/lib/utils";

export type SettingsSection = "appearance" | "scans" | "privacy" | "account" | "app";

const SECTIONS: { id: SettingsSection; label: string; hint?: string; icon: LucideIcon; group: string; words: string }[] = [
  { id: "appearance", label: "Appearance", icon: Palette, group: "Workspace", words: "theme light dark system look" },
  { id: "scans", label: "Scan preferences", icon: ScanSearch, group: "Workspace", words: "devices desktop mobile depth ai suggestions notify" },
  { id: "privacy", label: "Privacy", icon: ShieldCheck, group: "Workspace", words: "screenshots redact secrets usage data retention" },
  { id: "account", label: "Your account", hint: "Not signed in", icon: User, group: "You", words: "name email sign in profile team" },
  { id: "app", label: "This app", hint: "Runs on sample data", icon: FlaskConical, group: "Probe", words: "shortcuts keyboard install desktop about" },
];
const SUBTITLE: Record<SettingsSection, string> = {
  appearance: "Choose how Probe looks.",
  scans: "What a new scan starts with.",
  privacy: "What Probe keeps, and for how long.",
  account: "Sign-in arrives with the Probe backend.",
  app: "Shortcuts and the desktop app.",
};
const THEMES: { value: Theme; label: string; hint: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", hint: "White-first", icon: Sun },
  { value: "dark", label: "Dark", hint: "Deep charcoal", icon: Moon },
  { value: "system", label: "System", hint: "Follows your device", icon: Monitor },
];
const SHORTCUTS = [
  ["N", "Start a new scan"],
  ["Ctrl / ⌘ K", "Search and jump anywhere"],
  ["Ctrl / ⌘ J", "Show or hide the agent"],
  ["Ctrl / ⌘ B", "Show or hide the side rail"],
  ["Ctrl / ⌘ ,", "Open settings"],
] as const;

export function isSettingsSection(value: string | undefined): value is SettingsSection {
  return SECTIONS.some((s) => s.id === value);
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="px-1 text-sm font-medium">{title}</h3>
      <div className="mt-2.5 divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">{children}</div>
    </section>
  );
}

function Row({ id, title, description, children }: { id?: string; title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 px-4 py-3.5">
      <div className="min-w-0">
        {id ? <Label htmlFor={id} className="text-sm font-medium">{title}</Label> : <p className="text-sm font-medium">{title}</p>}
        {description ? <p className="mt-0.5 text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {children ? <div className="shrink-0">{children}</div> : null}
    </div>
  );
}

function SectionBody({ section }: { section: SettingsSection }) {
  const { theme, setTheme } = useTheme();
  const [prefs, update] = usePreferences();
  const toggleDevice = (device: Device) => {
    const next = prefs.defaultDevices.includes(device) ? prefs.defaultDevices.filter((d) => d !== device) : [...prefs.defaultDevices, device];
    if (next.length > 0) update({ defaultDevices: next });
  };

  if (section === "appearance") {
    return (
      <section>
        <h3 className="px-1 text-sm font-medium">Theme</h3>
        <div role="radiogroup" aria-label="Theme" className="mt-2.5 grid gap-3 sm:grid-cols-3">
          {THEMES.map((t) => (
            <button
              key={t.value}
              type="button"
              role="radio"
              aria-checked={theme === t.value}
              onClick={() => setTheme(t.value)}
              className={cn(
                "cursor-pointer rounded-2xl border bg-card p-3 text-left transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
                theme === t.value ? "border-primary shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_18%,transparent)]" : "border-border hover:border-primary/40",
              )}
            >
              <div className={cn("flex h-16 items-end gap-1 rounded-xl border p-2", t.value === "dark" ? "border-white/10 bg-[oklch(0.155_0.005_270)]" : t.value === "light" ? "border-black/10 bg-[oklch(1_0_0)]" : "border-border bg-linear-to-r from-[oklch(1_0_0)] from-50% to-[oklch(0.155_0.005_270)] to-50%")}>
                <span className="h-2 w-8 rounded-sm bg-primary" />
                <span className="h-2 w-5 rounded-sm bg-[oklch(0.6_0.01_270)]" />
              </div>
              <span className="mt-3 flex items-center gap-2 text-sm font-medium"><t.icon className="size-4" />{t.label}</span>
              <span className="text-xs text-muted-foreground">{t.hint}</span>
            </button>
          ))}
        </div>
      </section>
    );
  }
  if (section === "scans") {
    return (
      <>
        <Group title="New scans start with">
          <Row title="Default devices" description="Pre-selected on the New Scan page. At least one stays on.">
            <div className="flex gap-4">
              {(["desktop", "mobile"] as const).map((d) => (
                <label key={d} className="flex cursor-pointer items-center gap-2 text-sm capitalize">
                  <Checkbox checked={prefs.defaultDevices.includes(d)} onCheckedChange={() => toggleDevice(d)} /> {d}
                </label>
              ))}
            </div>
          </Row>
          <Row title="Default depth" description="How many pages a scan explores unless you change it.">
            <Select value={prefs.defaultDepth} onValueChange={(v) => update({ defaultDepth: v as ScanDepth })}>
              <SelectTrigger className="w-32 rounded-full" aria-label="Default depth"><SelectValue /></SelectTrigger>
              <SelectContent>
                {DEPTHS.map((d) => <SelectItem key={d.value} value={d.value}>{d.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Row>
        </Group>
        <Group title="In reports">
          <Row id="s-ai" title="Include AI suggestions" description="Add unverified ideas to reports, always separate from confirmed findings.">
            <Switch id="s-ai" checked={prefs.aiSuggestions} onCheckedChange={(v) => update({ aiSuggestions: v })} />
          </Row>
          <Row id="s-notify" title="Notify when a scan finishes" description="Takes effect once notifications are connected to the Probe backend.">
            <Switch id="s-notify" checked={prefs.notifyOnComplete} onCheckedChange={(v) => update({ notifyOnComplete: v })} />
          </Row>
        </Group>
      </>
    );
  }
  if (section === "privacy") {
    return (
      <>
        <Group title="Evidence">
          <Row id="p-screens" title="Store screenshots" description="Keep page captures with each report as visual evidence.">
            <Switch id="p-screens" checked={prefs.storeScreenshots} onCheckedChange={(v) => update({ storeScreenshots: v })} />
          </Row>
          <Row id="p-redact" title="Redact secrets in evidence" description="Mask keys and tokens found in bundles, console output and network data.">
            <Switch id="p-redact" checked={prefs.redactSecrets} onCheckedChange={(v) => update({ redactSecrets: v })} />
          </Row>
          <Row title="Report retention" description="How long reports and their evidence are kept.">
            <Select value={prefs.retentionDays} onValueChange={(v) => update({ retentionDays: v })}>
              <SelectTrigger className="w-32 rounded-full" aria-label="Report retention"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="30">30 days</SelectItem>
                <SelectItem value="90">90 days</SelectItem>
                <SelectItem value="365">1 year</SelectItem>
              </SelectContent>
            </Select>
          </Row>
        </Group>
        <Group title="Usage">
          <Row id="p-usage" title="Share anonymous usage data" description="Help improve Probe with usage statistics. Scan contents are never included.">
            <Switch id="p-usage" checked={prefs.usageAnalytics} onCheckedChange={(v) => update({ usageAnalytics: v })} />
          </Row>
        </Group>
      </>
    );
  }
  if (section === "account") {
    return (
      <Group title="Profile">
        <div className="p-4">
          <p className="rounded-xl border border-dashed border-border bg-surface px-3 py-2 text-xs text-muted-foreground">Accounts aren't connected in this prototype. Sign-in, profile and team management arrive with the Probe backend.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="account-name">Name</Label>
              <Input id="account-name" disabled placeholder="Available after sign-in" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="account-email">Email</Label>
              <Input id="account-email" disabled placeholder="Available after sign-in" />
            </div>
          </div>
        </div>
      </Group>
    );
  }
  return (
    <>
      <Group title="At a glance">
        <Row title="Data" description="Scans are simulated and reports use sample findings. No site is contacted.">
          <span className="text-xs text-muted-foreground">Sample data</span>
        </Row>
        <div data-web-only>
          <Row title="Desktop app" description="Put Probe in its own window with its own icon.">
            <InstallApp />
          </Row>
        </div>
      </Group>
      <Group title="Keyboard shortcuts">
        {SHORTCUTS.map(([keys, what]) => (
          <Row key={keys} title={what}>
            <kbd className="rounded-md border border-border bg-muted px-2 py-1 font-mono text-[11px] text-muted-foreground">{keys}</kbd>
          </Row>
        ))}
      </Group>
    </>
  );
}

/** Settings laid out like a desktop preferences window: sections on the left, grouped rows on the right. */
export function SettingsPanel({ section, onSection, className }: { section: SettingsSection; onSection: (next: SettingsSection) => void; className?: string }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const visible = SECTIONS.filter((s) => !q || `${s.label} ${s.words}`.toLowerCase().includes(q));
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const groups = [...new Set(visible.map((s) => s.group))];

  return (
    <div className={cn("grid min-h-0 md:grid-cols-[15rem_minmax(0,1fr)]", className)}>
      <nav aria-label="Settings sections" className="flex min-h-0 flex-col gap-3 border-b border-border bg-sidebar p-3 md:border-b-0 md:border-r">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search settings" aria-label="Search settings" className="h-9 rounded-full bg-background pl-8.5 text-sm" />
        </div>
        <div className="flex gap-1 overflow-x-auto md:flex-col md:gap-0.5 md:overflow-y-auto">
          {groups.map((group, gi) => (
            <div key={group} className={cn("flex shrink-0 gap-1 md:flex-col md:gap-0.5", gi > 0 && "md:mt-3")}>
              {visible.filter((s) => s.group === group).map((s) => {
                const active = s.id === section;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onSection(s.id)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex shrink-0 cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-colors focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
                      active ? "bg-sidebar-accent font-medium text-foreground" : "text-sidebar-foreground hover:bg-sidebar-accent/60",
                    )}
                  >
                    {s.id === "app" ? <LogoMark className="size-4.5" /> : <s.icon className="size-4 shrink-0 text-muted-foreground" />}
                    <span className="min-w-0">
                      <span className="block truncate">{s.label}</span>
                      {s.hint ? <span className="hidden truncate text-xs font-normal text-muted-foreground md:block">{s.hint}</span> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {visible.length === 0 ? <p className="px-2.5 py-2 text-sm text-muted-foreground">No setting matches that.</p> : null}
        </div>
      </nav>
      <div className="min-h-0 overflow-y-auto bg-background p-5 sm:p-7">
        <div key={section} className="mx-auto max-w-2xl animate-rise space-y-7">
          <header>
            <h2 className="text-xl font-semibold tracking-tight">{current?.label}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{SUBTITLE[section]} Changes save automatically on this device.</p>
          </header>
          <SectionBody section={section} />
        </div>
      </div>
    </div>
  );
}

/** The same settings in a floating window, opened from the gear or with Ctrl/⌘ + comma. */
export function SettingsDialog({ open, onOpenChange, section, onSection }: { open: boolean; onOpenChange: (open: boolean) => void; section: SettingsSection; onSection: (next: SettingsSection) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[min(40rem,calc(100dvh-3rem))] max-w-[min(58rem,calc(100vw-2rem))] gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-[min(58rem,calc(100vw-2rem))]">
        <DialogTitle className="sr-only">Settings</DialogTitle>
        <DialogDescription className="sr-only">Appearance, scan preferences, privacy, account and app settings.</DialogDescription>
        <SettingsPanel section={section} onSection={onSection} className="h-full grid-rows-[auto_minmax(0,1fr)] md:grid-rows-1" />
      </DialogContent>
    </Dialog>
  );
}
