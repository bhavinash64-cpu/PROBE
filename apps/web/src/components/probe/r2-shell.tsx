'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Download,
  FolderKanban,
  Gauge,
  GitCompareArrows,
  Globe,
  HelpCircle,
  History,
  Inbox,
  Laptop,
  Menu,
  Monitor,
  Moon,
  Pin,
  Plus,
  Power,
  RotateCw,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Terminal,
  User,
  X,
} from 'lucide-react';

import { ProbeMark } from '@/components/probe/logo';
import { useTheme, type Theme } from '@/components/theme-provider';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { stripScheme } from '@/lib/probe/format';
import { cn } from '@/lib/utils';

export interface R2Project {
  id: string;
  name: string;
  targetUrl: string;
  createdAt: string;
}

export interface R2Run {
  id: string;
  projectId: string;
  targetUrl: string;
  executionMode: string;
  status: string;
  overallScore: number | null;
  startedAt: string;
  completedAt?: string;
}

type EnvMode = 'auto' | 'cloud' | 'local' | 'desktop' | 'mobile' | 'off';
type SettingsTab = 'general' | 'devices' | 'ai' | 'usage' | 'export' | 'appearance' | 'privacy';

const ENV_TILES: Array<{ id: EnvMode; label: string; sub: string; icon: typeof Monitor }> = [
  { id: 'auto', label: 'Auto', sub: 'Smart', icon: Sparkles },
  { id: 'cloud', label: 'Cloud', sub: 'Safe Mode', icon: Cloud },
  { id: 'local', label: 'Local CLI', sub: 'No tunnel', icon: Terminal },
  { id: 'desktop', label: 'Desktop', sub: '1440×900', icon: Monitor },
  { id: 'mobile', label: 'Mobile', sub: '390×844', icon: Smartphone },
  { id: 'off', label: 'Off', sub: 'Paused', icon: Power },
];

export function R2Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() ?? '/app';
  const { theme, setTheme } = useTheme();

  const [projects, setProjects] = useState<R2Project[]>([]);
  const [runs, setRuns] = useState<R2Run[]>([]);
  const [search, setSearch] = useState('');
  const [browserOpen, setBrowserOpen] = useState(true);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [settingsSearch, setSettingsSearch] = useState('');
  const [env, setEnv] = useState<EnvMode>('auto');
  const [localOnlyMode, setLocalOnlyMode] = useState(false);
  const [budget, setBudget] = useState(25);
  const [previewUrl, setPreviewUrl] = useState('');
  const [health, setHealth] = useState<{ db: string; gemini: boolean; openRouter: boolean }>({
    db: 'checking',
    gemini: false,
    openRouter: false,
  });

  useEffect(() => {
    fetch('/api/projects')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { projects?: R2Project[] } | null) => {
        if (d?.projects) setProjects(d.projects);
      })
      .catch(() => {});
    fetch('/api/runs')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { runs?: R2Run[] } | null) => {
        if (d?.runs) setRuns(d.runs);
      })
      .catch(() => {});
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { database?: string; ai?: { geminiConfigured?: boolean; openRouterConfigured?: boolean } } | null) => {
        if (d) {
          setHealth({
            db: d.database ?? 'unknown',
            gemini: Boolean(d.ai?.geminiConfigured),
            openRouter: Boolean(d.ai?.openRouterConfigured),
          });
        }
      })
      .catch(() => {});
  }, [pathname]);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        setBrowserOpen((v) => !v);
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const filteredProjects = projects.filter(
    (p) => !search.trim() || `${p.name} ${p.targetUrl}`.toLowerCase().includes(search.toLowerCase())
  );

  const activeTile = ENV_TILES.find((t) => t.id === env) ?? ENV_TILES[0]!;
  const isMobilePreview = env === 'mobile';
  const isOff = env === 'off';
  const latestRun = runs[0];

  const settingsTabs = [
    { id: 'general' as const, label: 'This workspace', icon: Laptop },
    { id: 'devices' as const, label: 'CLI & Devices', icon: Terminal },
    { id: 'ai' as const, label: 'AI engines', icon: Sparkles },
    { id: 'usage' as const, label: 'Usage & spend', icon: Gauge },
    { id: 'export' as const, label: 'Import & export', icon: Download },
    { id: 'appearance' as const, label: 'Appearance', icon: Monitor },
    { id: 'privacy' as const, label: 'Privacy', icon: ShieldCheck },
  ].filter((t) => !settingsSearch.trim() || t.label.toLowerCase().includes(settingsSearch.toLowerCase()));

  function handlePreviewNavigate(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = previewUrl.trim();
    if (!trimmed) return;
    const target = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    if (/localhost|127\.0\.0\.1/i.test(target) || localOnlyMode || env === 'local') {
      router.push('/app/cli');
      return;
    }
    router.push(`/app/live?url=${encodeURIComponent(target)}`);
  }

  function exportJsonBundle() {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), projects, runs }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = `probe-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(href);
  }

  const sidebarContent = (
    <>
      {/* Top Search Pill + Circular Icon Buttons (r2 Screenshot 10439 / 10444) */}
      <div className="flex items-center gap-1.5 px-1 pb-4">
        <div
          className={cn(
            'flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full px-3 text-xs',
            localOnlyMode ? 'bg-white/10 text-zinc-400' : 'bg-sidebar-accent text-muted-foreground'
          )}
        >
          <Search className="size-3.5 shrink-0" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search"
            className={cn(
              'min-w-0 flex-1 bg-transparent outline-hidden',
              localOnlyMode ? 'text-zinc-100 placeholder:text-zinc-500' : 'text-foreground placeholder:text-muted-foreground'
            )}
          />
        </div>
        <Link
          href="/app"
          title="Probe Home"
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-105',
            localOnlyMode
              ? pathname === '/app'
                ? 'bg-zinc-100 text-zinc-950 shadow-soft'
                : 'border border-white/15 bg-white/10 text-zinc-100 hover:bg-white/15'
              : pathname === '/app'
                ? 'bg-foreground text-background shadow-soft'
                : 'border border-sidebar-border bg-background/80 text-foreground hover:bg-background'
          )}
        >
          <Pin className="size-3.5" />
        </Link>
        <Link
          href="/app/history"
          title="Run history"
          className={cn(
            'flex size-9 shrink-0 items-center justify-center rounded-full border transition-colors',
            localOnlyMode
              ? pathname === '/app/history'
                ? 'border-zinc-100 bg-zinc-100 text-zinc-950'
                : 'border-white/15 bg-white/10 text-zinc-100 hover:bg-white/15'
              : pathname === '/app/history'
                ? 'border-foreground bg-foreground text-background'
                : 'border-sidebar-border bg-background/80 text-foreground hover:bg-background'
          )}
        >
          <Inbox className="size-3.5" />
        </Link>

        {/* r2 '+' Action Dropdown (Screenshot 10439) */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title="Create or run..."
              className={cn(
                'flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors',
                localOnlyMode
                  ? 'border-white/15 bg-white/10 text-zinc-100 hover:bg-white/15'
                  : 'border-sidebar-border bg-background/80 text-foreground hover:bg-background'
              )}
            >
              <Plus className="size-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52 rounded-2xl border border-border bg-card p-1.5 shadow-lift">
            <DropdownMenuItem onSelect={() => router.push('/app/new-scan')}>
              <Globe className="size-3.5" /> New URL audit
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push('/app/cli')}>
              <Terminal className="size-3.5" /> Localhost CLI
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => router.push('/app/projects')}>
              <FolderKanban className="size-3.5" /> Sites &amp; projects
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => router.push('/app/history')}>
              <GitCompareArrows className="size-3.5" /> Compare two runs
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Focal Probe™ Hub Tile */}
      <Link
        href="/app"
        className={cn(
          'mx-auto mb-5 flex flex-col items-center gap-1.5 rounded-2xl p-2 transition-colors',
          localOnlyMode ? 'hover:bg-white/10' : 'hover:bg-sidebar-accent/70'
        )}
      >
        <div
          className={cn(
            'relative flex size-14 items-center justify-center rounded-2xl border shadow-soft',
            localOnlyMode ? 'border-white/15 bg-zinc-900' : 'border-sidebar-border bg-background'
          )}
        >
          <ProbeMark size={30} className={localOnlyMode ? 'text-zinc-100' : 'text-foreground'} />
          <span
            className={cn(
              'absolute -right-1 -top-1 size-2.5 rounded-full border-2',
              localOnlyMode ? 'border-[#141416] bg-zinc-100' : 'border-sidebar bg-success'
            )}
          />
        </div>
        <span className={cn('text-xs font-medium', localOnlyMode ? 'text-zinc-100' : 'text-foreground')}>Probe</span>
      </Link>

      {/* Clean Flat Navigation / Real Neon Sites */}
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-1">
        {[
          { href: '/app/new-scan', label: 'New audit', icon: Plus },
          { href: '/app/cli', label: 'Localhost CLI', icon: Terminal },
          { href: '/app/history', label: 'Run history', icon: History },
          { href: '/app/projects', label: 'Sites', icon: FolderKanban },
        ].map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                'flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] transition-colors',
                localOnlyMode
                  ? active
                    ? 'bg-white/15 font-medium text-white'
                    : 'text-zinc-300 hover:bg-white/10 hover:text-white'
                  : active
                    ? 'bg-sidebar-accent font-medium text-foreground'
                    : 'text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-foreground'
              )}
            >
              <item.icon className="size-4 shrink-0 opacity-75" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}

        {filteredProjects.length > 0 ? (
          <div className="pt-4">
            <p className={cn('px-3 pb-1.5 text-[10.5px] font-medium uppercase tracking-wider', localOnlyMode ? 'text-zinc-400' : 'text-muted-foreground')}>
              Audited sites ({filteredProjects.length})
            </p>
            {filteredProjects.map((p) => {
              const runForSite = runs.find((r) => r.projectId === p.id);
              const dest = runForSite
                ? `/app/reports/${encodeURIComponent(runForSite.id)}`
                : `/app/new-scan?url=${encodeURIComponent(p.targetUrl)}`;
              return (
                <Link
                  key={p.id}
                  href={dest}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] transition-colors',
                    localOnlyMode
                      ? 'text-zinc-300 hover:bg-white/10 hover:text-white'
                      : 'text-sidebar-foreground hover:bg-sidebar-accent/60 hover:text-foreground'
                  )}
                >
                  <Globe className="size-3.5 shrink-0 opacity-60" />
                  <span className="min-w-0 flex-1 truncate">{stripScheme(p.targetUrl)}</span>
                  {runForSite?.overallScore !== null && runForSite?.overallScore !== undefined ? (
                    <span className={cn('font-mono text-[10.5px]', localOnlyMode ? 'text-zinc-400' : 'text-muted-foreground')}>{runForSite.overallScore}</span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>

      {/* Bottom Profile Flyout Trigger (r2 Screenshot 10443 exact calm layout) */}
      <div className="flex items-center justify-between px-1.5 pt-3">
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                'flex size-8 cursor-pointer items-center justify-center rounded-full border transition-colors',
                localOnlyMode
                  ? 'border-white/15 bg-white/10 text-zinc-200 hover:text-white'
                  : 'border-sidebar-border bg-background text-muted-foreground hover:text-foreground'
              )}
              aria-label="Workspace menu"
            >
              <User className="size-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" side="top" className="w-60 rounded-2xl border border-border bg-card p-1.5 shadow-lift">
            <div className="px-3 py-2 border-b border-border/60">
              <p className="text-xs font-semibold text-foreground">Probe Workspace</p>
              <p className="text-[11px] text-muted-foreground">
                {localOnlyMode ? 'Local-Only · Zero uploads' : health.db === 'connected' ? 'Neon PostgreSQL active' : 'Local memory store'}
              </p>
            </div>
            <div className="py-1 space-y-0.5 text-[13px]">
              <button
                type="button"
                onClick={() => router.push('/app/cli')}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-surface"
              >
                <Terminal className="size-3.5 text-muted-foreground" />
                <span>Connect Localhost CLI</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsTab('general');
                  setSettingsOpen(true);
                }}
                className="flex w-full cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-surface"
              >
                <span className="flex items-center gap-2.5">
                  <Settings className="size-3.5 text-muted-foreground" />
                  <span>Settings</span>
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">Ctrl+,</span>
              </button>
              <button
                type="button"
                onClick={() => router.push('/app/projects')}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-surface"
              >
                <FolderKanban className="size-3.5 text-muted-foreground" />
                <span>Audited sites</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSettingsTab('usage');
                  setSettingsOpen(true);
                }}
                className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-surface"
              >
                <Gauge className="size-3.5 text-muted-foreground" />
                <span>Usage &amp; spend</span>
              </button>
              <Link href="/bot" className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 hover:bg-surface">
                <HelpCircle className="size-3.5 text-muted-foreground" />
                <span>ProbeBot policy</span>
              </Link>
            </div>
          </PopoverContent>
        </Popover>

        <div className={cn('flex items-center gap-1.5 text-[11px]', localOnlyMode ? 'text-zinc-300' : 'text-muted-foreground')}>
          <span className={cn('size-1.5 rounded-full', localOnlyMode ? 'bg-zinc-100' : health.db === 'connected' ? 'bg-success' : 'bg-muted-foreground')} />
          <span>{localOnlyMode ? 'Local-Only' : health.db === 'connected' ? 'Neon PG' : 'Local'}</span>
        </div>

        <button
          type="button"
          onClick={() => {
            setSettingsTab('ai');
            setSettingsOpen(true);
          }}
          title="AI Engines"
          className={cn(
            'flex size-8 cursor-pointer items-center justify-center rounded-full transition-colors',
            localOnlyMode ? 'text-zinc-300 hover:bg-white/10 hover:text-white' : 'text-muted-foreground hover:bg-sidebar-accent hover:text-foreground'
          )}
        >
          <Sparkles className="size-4" />
        </button>
      </div>
    </>
  );

  return (
    <div
      className={cn(
        'flex h-dvh w-full flex-col overflow-hidden select-none transition-colors',
        localOnlyMode ? 'bg-[#141416] text-zinc-100' : 'bg-sidebar text-foreground'
      )}
    >
      {/* Clean 36px Native Desktop Titlebar (r2 Screenshots 10444, 10469, 10480) */}
      <header className="app-drag flex h-9 shrink-0 items-center justify-between px-3 md:px-4">
        <div className="app-no-drag flex w-24 items-center gap-1">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            className={cn(
              'flex size-7 cursor-pointer items-center justify-center rounded-full md:hidden',
              localOnlyMode ? 'text-zinc-200 hover:bg-white/10' : 'text-muted-foreground hover:bg-sidebar-accent hover:text-foreground'
            )}
            aria-label="Toggle sidebar"
          >
            <Menu className="size-3.5" />
          </button>
        </div>

        {/* Center Workspace Switcher Popover (Screenshot 10469) */}
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className={cn(
                'app-no-drag inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors',
                localOnlyMode ? 'text-zinc-100 hover:bg-white/10' : 'text-muted-foreground hover:bg-sidebar-accent hover:text-foreground'
              )}
            >
              <span
                className={cn(
                  'size-1.5 rounded-full',
                  localOnlyMode ? 'bg-zinc-100' : health.db === 'connected' ? 'bg-success' : 'bg-muted-foreground/50'
                )}
              />
              <span>{localOnlyMode ? 'Local-Only (Zero Upload)' : 'This workspace'}</span>
            </button>
          </PopoverTrigger>
          <PopoverContent align="center" className="w-64 rounded-2xl border border-border bg-card p-1.5 text-foreground shadow-lift">
            <button
              type="button"
              onClick={() => setLocalOnlyMode(false)}
              className="flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs hover:bg-surface"
            >
              <span className="flex items-center gap-2 font-medium">
                <span className="size-2 rounded-full bg-success" />
                This workspace (Neon PG)
              </span>
              {!localOnlyMode ? <Check className="size-3.5" /> : null}
            </button>
            <button
              type="button"
              onClick={() => {
                setLocalOnlyMode(true);
                setEnv('local');
              }}
              className="flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-xs hover:bg-surface"
            >
              <span>
                <span className="block font-medium">Local-Only Mode</span>
                <span className="block text-[11px] text-muted-foreground">CLI stays 100% offline (--local-only)</span>
              </span>
              {localOnlyMode ? <Check className="size-3.5" /> : null}
            </button>
            <div className="my-1 border-t border-border/60" />
            <Link href="/app/new-scan" className="block rounded-xl px-3 py-2 text-xs hover:bg-surface">
              Audit a new public URL...
            </Link>
            <Link href="/app/cli" className="block rounded-xl px-3 py-2 text-xs hover:bg-surface">
              Pair localhost with Probe CLI...
            </Link>
          </PopoverContent>
        </Popover>

        <div className="app-no-drag flex w-24 items-center justify-end gap-1">
          <button
            type="button"
            onClick={() => setBrowserOpen((v) => !v)}
            title="Toggle Probe Browser (⌘J)"
            className={cn(
              'flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors',
              localOnlyMode ? 'text-zinc-200 hover:bg-white/10' : 'text-muted-foreground hover:bg-sidebar-accent hover:text-foreground'
            )}
          >
            <Monitor className="size-3.5" />
          </button>
          <Link
            href="/app/settings"
            title="Full Settings Page"
            className={cn(
              'hidden size-7 items-center justify-center rounded-full transition-colors sm:flex',
              localOnlyMode ? 'text-zinc-200 hover:bg-white/10' : 'text-muted-foreground hover:bg-sidebar-accent hover:text-foreground'
            )}
          >
            <Settings className="size-3.5" />
          </Link>
        </div>
      </header>

      {/* Main 3-column floating native desktop workspace */}
      <div className="flex min-h-0 flex-1 gap-2.5 px-2.5 pb-2.5">
        {/* Desktop LEFT SIDEBAR */}
        <aside className="hidden w-[228px] shrink-0 flex-col md:flex">{sidebarContent}</aside>

        {/* Mobile Slide-Over Sidebar */}
        {mobileNavOpen ? (
          <div className="fixed inset-0 z-50 flex md:hidden">
            <div className="fixed inset-0 bg-black/40" onClick={() => setMobileNavOpen(false)} />
            <aside
              className={cn(
                'relative z-10 flex h-full w-64 flex-col p-3 shadow-lift',
                localOnlyMode ? 'bg-[#141416] text-zinc-100' : 'bg-sidebar text-foreground'
              )}
            >
              {sidebarContent}
            </aside>
          </div>
        ) : null}

        {/* CENTER FLOATING ROUNDED SHEET */}
        <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[22px] border border-border bg-background text-foreground shadow-soft">
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </main>

        {/* RIGHT FLOATING "PROBE BROWSER" PANEL */}
        {browserOpen ? (
          <aside className="hidden w-[312px] shrink-0 flex-col overflow-hidden rounded-[22px] border border-border bg-background text-foreground shadow-soft xl:flex">
            <div className="flex h-12 shrink-0 items-center justify-between px-4">
              <button
                type="button"
                onClick={() => setBrowserOpen(false)}
                className="flex size-7 cursor-pointer items-center justify-center rounded-full border border-border text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                aria-label="Collapse Probe Browser"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <span className="text-xs font-semibold tracking-tight">Probe Browser</span>
              <button
                type="button"
                onClick={() => setBrowserOpen(false)}
                className="flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                aria-label="Close Probe Browser"
              >
                <X className="size-3.5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
              {/* Preview Frame */}
              <div className="overflow-hidden rounded-2xl border border-border bg-surface">
                <div className="flex min-h-[190px] flex-col items-center justify-center p-4 text-center">
                  {isOff ? (
                    <>
                      <Power className="size-6 text-muted-foreground/50" />
                      <p className="mt-2.5 text-xs text-muted-foreground">
                        Probe browser is paused.<br />Select a mode below.
                      </p>
                    </>
                  ) : (
                    <div
                      className={cn(
                        'mx-auto flex flex-col items-center justify-center rounded-xl border border-border bg-background px-3 shadow-soft transition-all duration-200',
                        isMobilePreview ? 'h-[156px] w-[116px]' : 'h-[144px] w-full'
                      )}
                    >
                      <ProbeMark size={24} className="text-foreground/85" />
                      <p className="mt-2 text-xs font-medium">
                        {latestRun ? stripScheme(latestRun.targetUrl) : 'Playwright Ready'}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                        {activeTile.label} · {activeTile.sub}
                      </p>
                      {latestRun?.overallScore !== null && latestRun?.overallScore !== undefined ? (
                        <Link
                          href={`/app/reports/${encodeURIComponent(latestRun.id)}`}
                          className="mt-2 rounded-full border border-border px-2.5 py-0.5 font-mono text-[10px] hover:bg-surface"
                        >
                          Last: {latestRun.overallScore}/100 →
                        </Link>
                      ) : null}
                    </div>
                  )}
                </div>

                {/* Browser Bar (interactive URL jump) */}
                <form onSubmit={handlePreviewNavigate} className="flex items-center gap-1 border-t border-border bg-background px-2.5 py-2">
                  <ArrowLeft className="size-3 text-muted-foreground/50 shrink-0" />
                  <ArrowRight className="ml-0.5 size-3 text-muted-foreground/50 shrink-0" />
                  <RotateCw className="ml-0.5 size-3 text-muted-foreground/50 shrink-0" />
                  <div className="ml-1.5 flex min-w-0 flex-1 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 font-mono text-[10.5px] text-muted-foreground">
                    <Globe className="size-3 shrink-0" />
                    <input
                      value={previewUrl}
                      onChange={(e) => setPreviewUrl(e.target.value)}
                      placeholder={env === 'local' ? 'localhost:3000' : 'Search or enter URL'}
                      className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
                    />
                  </div>
                </form>
              </div>

              {/* 2×3 Grid */}
              <section>
                <h3 className="text-xs font-semibold">Where Probe runs</h3>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {ENV_TILES.map((t) => {
                    const active = env === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setEnv(t.id)}
                        className={cn(
                          'flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-2 py-2.5 text-center transition-all',
                          active
                            ? 'border-foreground bg-accent text-foreground'
                            : 'border-border bg-card text-muted-foreground hover:bg-surface hover:text-foreground'
                        )}
                      >
                        <t.icon className="size-4" />
                        <span className="text-[11px] font-medium leading-tight">{t.label}</span>
                        <span className="text-[9.5px] leading-tight opacity-70">{t.sub}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Action Budget + Links */}
              <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card text-xs">
                <Popover>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="flex w-full cursor-pointer items-center justify-between px-3.5 py-3 hover:bg-surface transition-colors"
                    >
                      <span className="flex items-center gap-2 font-medium">
                        <Gauge className="size-3.5 text-muted-foreground" />
                        Action budget
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground">{budget} max</span>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="end" side="top" className="w-60 rounded-2xl border border-border bg-card p-3.5 shadow-lift">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>Safe Mode click cap</span>
                      <span className="font-mono text-muted-foreground">{budget} / 40</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface">
                      <div className="h-full rounded-full bg-foreground" style={{ width: `${(budget / 40) * 100}%` }} />
                    </div>
                    <div className="mt-3 flex gap-1.5">
                      {[10, 25, 40].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setBudget(n)}
                          className={cn(
                            'flex-1 cursor-pointer rounded-lg border py-1.5 font-mono text-xs',
                            budget === n ? 'border-foreground bg-foreground text-background' : 'border-border hover:bg-accent'
                          )}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
                <Link href="/app/cli" className="flex items-center justify-between px-3.5 py-3 hover:bg-surface transition-colors">
                  <span className="flex items-center gap-2 font-medium">
                    <Terminal className="size-3.5 text-muted-foreground" />
                    Localhost CLI
                  </span>
                  <ChevronRight className="size-3.5 text-muted-foreground" />
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setSettingsTab('privacy');
                    setSettingsOpen(true);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between px-3.5 py-3 hover:bg-surface transition-colors"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <ShieldCheck className="size-3.5 text-muted-foreground" />
                    Safe Mode rules
                  </span>
                  <ChevronRight className="size-3.5 text-muted-foreground" />
                </button>
              </div>
            </div>
          </aside>
        ) : null}
      </div>

      {/* r2 SEARCHABLE SETTINGS MODAL (Screenshots 10460, 10463, 10464, 10465, 10468, 10481) */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-3xl overflow-hidden rounded-[22px] border border-border bg-background p-0 shadow-lift sm:max-w-[780px]">
          <DialogTitle className="sr-only">Probe Settings</DialogTitle>
          <div className="grid min-h-[480px] sm:grid-cols-[210px_minmax(0,1fr)]">
            <nav className="border-r border-border bg-sidebar p-3 space-y-3">
              <div className="flex h-8 items-center gap-2 rounded-lg border border-border bg-background px-2.5 text-xs text-muted-foreground">
                <Search className="size-3.5 shrink-0" />
                <input
                  value={settingsSearch}
                  onChange={(e) => setSettingsSearch(e.target.value)}
                  placeholder="Search settings"
                  className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-muted-foreground"
                />
              </div>
              <div className="space-y-0.5">
                {settingsTabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSettingsTab(t.id)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] transition-colors',
                      settingsTab === t.id
                        ? 'bg-sidebar-accent font-medium text-foreground'
                        : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground'
                    )}
                  >
                    <t.icon className="size-4 shrink-0" />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </nav>

            <div className="p-6 space-y-5 overflow-y-auto max-h-[520px]">
              {settingsTab === 'general' && (
                <>
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">This workspace</h2>
                    <p className="text-xs text-muted-foreground">Probe™ v0.1.0 · Independent QA platform</p>
                  </div>
                  <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card text-sm">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span>Database</span>
                      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                        <span className={cn('size-1.5 rounded-full', health.db === 'connected' ? 'bg-success' : 'bg-warning')} />
                        {health.db === 'connected' ? 'Neon PostgreSQL connected' : health.db}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span>Audited sites</span>
                      <span className="font-mono text-xs text-muted-foreground">{projects.length}</span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <span>Persisted runs</span>
                      <span className="font-mono text-xs text-muted-foreground">{runs.length}</span>
                    </div>
                  </div>
                </>
              )}

              {settingsTab === 'devices' && (
                <>
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">CLI &amp; Devices</h2>
                    <p className="text-xs text-muted-foreground">Audit localhost directly with zero tunnels.</p>
                  </div>
                  <div className="rounded-2xl border border-border bg-card p-4 space-y-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">Localhost CLI</span>
                      <span className="inline-flex items-center gap-1.5 text-xs text-success">
                        <span className="size-1.5 rounded-full bg-success" />
                        No tunnel required
                      </span>
                    </div>
                    <code className="block rounded-xl bg-surface px-3 py-2 font-mono text-xs text-foreground">
                      npx @probe/cli scan http://localhost:3000
                    </code>
                    <Link
                      href="/app/cli"
                      onClick={() => setSettingsOpen(false)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground underline-offset-4 hover:underline"
                    >
                      Open CLI pairing guide →
                    </Link>
                  </div>
                </>
              )}

              {settingsTab === 'ai' && (
                <>
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">AI engines</h2>
                    <p className="text-xs text-muted-foreground">Grounded strictly against Playwright screenshots &amp; DOM evidence.</p>
                  </div>
                  <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card text-sm">
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <div>
                        <p className="font-medium">Google Gemini</p>
                        <p className="text-xs text-muted-foreground">gemini-2.5-flash · Visual Critic</p>
                      </div>
                      <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', health.gemini ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground')}>
                        {health.gemini ? 'Ready' : 'Missing key'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-3.5">
                      <div>
                        <p className="font-medium">OpenRouter</p>
                        <p className="text-xs text-muted-foreground">Fallback reasoning gateway</p>
                      </div>
                      <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', health.openRouter ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground')}>
                        {health.openRouter ? 'Ready' : 'Missing key'}
                      </span>
                    </div>
                  </div>
                </>
              )}

              {settingsTab === 'usage' && (
                <>
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Usage &amp; spend</h2>
                    <p className="text-xs text-muted-foreground">Estimated compute &amp; model cost across Neon-stored runs.</p>
                  </div>
                  <div className="rounded-2xl border border-border bg-card p-5">
                    <p className="text-xs text-muted-foreground">Estimated cumulative spend</p>
                    <p className="mt-1 text-4xl font-semibold tracking-tight tabular">
                      ${(runs.length * 0.015).toFixed(2)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">{runs.length} runs persisted in Neon PostgreSQL</p>
                  </div>
                </>
              )}

              {settingsTab === 'export' && (
                <>
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Import &amp; export</h2>
                    <p className="text-xs text-muted-foreground">Download all workspace projects and runs as portable JSON.</p>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-4">
                    <div>
                      <p className="text-sm font-medium">Workspace JSON snapshot</p>
                      <p className="text-xs text-muted-foreground">{projects.length} projects · {runs.length} runs</p>
                    </div>
                    <button
                      type="button"
                      onClick={exportJsonBundle}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-4 py-1.5 text-xs font-medium text-background hover:opacity-90"
                    >
                      <Download className="size-3.5" /> Export
                    </button>
                  </div>
                </>
              )}

              {settingsTab === 'appearance' && (
                <>
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Appearance</h2>
                    <p className="text-xs text-muted-foreground">Match your Windows or macOS desktop environment.</p>
                  </div>
                  <div className="flex items-center justify-between rounded-2xl border border-border bg-card px-4 py-3.5">
                    <span className="text-sm font-medium">Light or dark</span>
                    <div className="inline-flex rounded-full border border-border bg-surface p-0.5">
                      {(['system', 'light', 'dark'] as Theme[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setTheme(m)}
                          className={cn(
                            'inline-flex cursor-pointer items-center gap-1 rounded-full px-3 py-1 text-xs capitalize transition-colors',
                            theme === m ? 'bg-background font-medium text-foreground shadow-soft' : 'text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {m === 'light' ? <Sun className="size-3" /> : m === 'dark' ? <Moon className="size-3" /> : <Monitor className="size-3" />}
                          {m}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {settingsTab === 'privacy' && (
                <>
                  <div>
                    <h2 className="text-lg font-semibold tracking-tight">Privacy &amp; Safe Mode</h2>
                    <p className="text-xs text-muted-foreground">Non-negotiable scanning safeguards.</p>
                  </div>
                  <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card text-xs text-muted-foreground">
                    <div className="px-4 py-3">✓ Read-only Safe Mode blocks delete, checkout, payment, and logout actions.</div>
                    <div className="px-4 py-3">✓ SSRF protection blocks private, loopback, and metadata IPs on cloud runs.</div>
                    <div className="px-4 py-3">✓ CLI runs Playwright locally with zero tunnels; use <code>--local-only</code> for zero uploads.</div>
                    <div className="px-4 py-3">✓ Full repositories are never uploaded by default.</div>
                  </div>
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
