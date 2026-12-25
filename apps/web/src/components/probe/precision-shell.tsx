'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Activity,
  Archive,
  ArchiveRestore,
  BarChart3,
  Bot,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Command as CommandIcon,
  CreditCard,
  Crosshair,
  FileCode2,
  FolderKanban,
  FolderLock,
  GitCompareArrows,
  Globe,
  History,
  Inbox,
  Laptop,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  Plus,
  PlusCircle,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Terminal,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { LockerDialog } from '@/components/probe/locker-dialog';
import { ProbeMark } from '@/components/probe/logo';
import { useTheme, type Theme } from '@/components/theme-provider';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import '@/lib/probe/desktop-bridge';
import { formatDateTime, stripScheme } from '@/lib/probe/format';
import {
  useWorkspaceHealth,
  useWorkspaceInvalidate,
  useWorkspaceProjects,
  useWorkspaceRuns,
} from '@/lib/probe/queries';
import { useVaultState } from '@/lib/probe/vault';
import {
  computeWorkspaceUsage,
  getPlanSpec,
  useSelectedPlan,
} from '@/lib/probe/plans';
import {
  clearOperatorSession,
  useOperatorSession,
  usePinnedSites,
  wasExplicitlySignedOut,
} from '@/lib/probe/session';
import { useWorkspaceSyncBridge } from '@/lib/probe/workspace-sync';
import type { WorkspaceHealth, WorkspaceProject, WorkspaceRun } from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

export type { WorkspaceProject, WorkspaceRun, WorkspaceHealth };

interface NavItem {
  href: string;
  label: string;
  icon: typeof Crosshair;
  shortcut: string;
  section: 'diagnose' | 'engine' | 'utility';
  match: (pathname: string) => boolean;
}

const CORE_NAV: NavItem[] = [
  {
    href: '/app',
    label: 'Target Bay',
    icon: Crosshair,
    shortcut: 'G H',
    section: 'diagnose',
    match: (p) => p === '/app',
  },
  {
    href: '/app/fixes',
    label: 'Fixes',
    icon: Inbox,
    shortcut: 'G F',
    section: 'diagnose',
    match: (p) => p.startsWith('/app/fixes'),
  },
  {
    href: '/app/history?tab=compare',
    label: 'Compare',
    icon: GitCompareArrows,
    shortcut: 'G D',
    section: 'diagnose',
    match: () => false,
  },
  {
    href: '/app/history',
    label: 'Reports',
    icon: History,
    shortcut: 'G R',
    section: 'diagnose',
    match: (p) =>
      p.startsWith('/app/history') || p.startsWith('/app/projects') || p.startsWith('/app/reports'),
  },
  {
    href: '/app/billing',
    label: 'Plan & quotas',
    icon: CreditCard,
    shortcut: 'G B',
    section: 'utility',
    match: (p) => p.startsWith('/app/billing'),
  },
];

const COMMAND_DESTINATIONS: NavItem[] = [
  ...CORE_NAV,
  {
    href: '/app/analyse',
    label: 'Analytics',
    icon: BarChart3,
    shortcut: 'G Y',
    section: 'diagnose',
    match: (p) => p.startsWith('/app/analyse'),
  },
  {
    href: '/app/live',
    label: 'Live Swarm',
    icon: Radio,
    shortcut: 'G L',
    section: 'engine',
    match: (p) => p.startsWith('/app/live'),
  },
  {
    href: '/app/code-review',
    label: 'Code Review',
    icon: FileCode2,
    shortcut: 'G C',
    section: 'diagnose',
    match: (p) => p.startsWith('/app/code-review'),
  },
  {
    href: '/app/cli',
    label: 'CLI & local',
    icon: Terminal,
    shortcut: 'G X',
    section: 'engine',
    match: (p) => p.startsWith('/app/cli'),
  },
  {
    href: '/app/new-scan',
    label: 'Full Scan Config',
    icon: PlusCircle,
    shortcut: 'G N',
    section: 'diagnose',
    match: (p) => p.startsWith('/app/new-scan'),
  },
  {
    href: '/app/projects',
    label: 'Projects',
    icon: FolderKanban,
    shortcut: 'G P',
    section: 'diagnose',
    match: (p) => p.startsWith('/app/projects'),
  },
  {
    href: '/app/settings',
    label: 'Settings',
    icon: Settings,
    shortcut: 'G S',
    section: 'utility',
    match: (p) => p.startsWith('/app/settings'),
  },
];

const HUB_TABS: Array<{
  match: (pathname: string) => boolean;
  tabs: Array<{ href: string; label: string; icon: typeof History; active: (p: string) => boolean }>;
}> = [
  {
    match: (p) => p.startsWith('/app/history') || p.startsWith('/app/projects'),
    tabs: [
      {
        href: '/app/history',
        label: 'Scan History',
        icon: History,
        active: (p) => p.startsWith('/app/history'),
      },
      {
        href: '/app/projects',
        label: 'Projects',
        icon: FolderKanban,
        active: (p) => p.startsWith('/app/projects'),
      },
    ],
  },
];

const SWARM_DOT_COLORS = ['#4E5BFF', '#84CC16', '#F59E0B', '#06B6D4', '#F43F5E', '#A855F7'];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PR';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

function getRouteLabel(pathname: string): string {
  if (pathname === '/app') return '';
  if (pathname.startsWith('/app/analyse')) return 'Analytics';
  if (pathname.startsWith('/app/new-scan')) return 'New Scan';
  if (pathname.startsWith('/app/live')) return 'Live Swarm';
  if (pathname.startsWith('/app/fixes')) return 'Fixes';
  if (pathname.startsWith('/app/agents')) return 'Agents';
  if (pathname.startsWith('/app/automations')) return 'Automations';
  if (pathname.startsWith('/app/projects')) return 'Projects';
  if (pathname.startsWith('/app/history')) return 'Reports';
  if (pathname.startsWith('/app/reports/')) {
    const id = decodeURIComponent(pathname.replace('/app/reports/', '').split('?')[0] ?? '');
    return id ? `Report · ${id.slice(0, 12)}` : 'Report';
  }
  if (pathname.startsWith('/app/code-review')) return 'Code Review';
  if (pathname.startsWith('/app/master')) return 'Master Console';
  if (pathname.startsWith('/app/cli')) return 'CLI & Local';
  if (pathname.startsWith('/app/billing')) return 'Plan & billing';
  if (pathname.startsWith('/app/settings')) return 'Settings';
  return 'Probe';
}

export function PrecisionShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/app';
  const searchParams = useSearchParams();
  const router = useRouter();
  const { theme, resolved, setTheme } = useTheme();
  const [session, sessionReady] = useOperatorSession();
  const [selectedTier] = useSelectedPlan();
  const { pinned, togglePin, isPinned } = usePinnedSites();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [lockerOpen, setLockerOpen] = useState(false);
  const [pendingLockRunId, setPendingLockRunId] = useState<string | null>(null);
  const [desktopVersion, setDesktopVersion] = useState<string | null>(null);
  const [isMaster, setIsMaster] = useState(false);

  const { data: projects = [] } = useWorkspaceProjects();
  const { data: runs = [] } = useWorkspaceRuns({ refetchIntervalMs: 12_000 });
  const { data: health = null } = useWorkspaceHealth();
  const invalidateWorkspace = useWorkspaceInvalidate();
  const {
    vault,
    hasPin,
    isUnlocked,
    lockedCount,
    lockNow,
    archiveRun,
    unarchiveRun,
    lockRun,
    purgeRun,
  } = useVaultState();
  useWorkspaceSyncBridge();
  const activePlan = getPlanSpec(selectedTier);
  const usageStats = useMemo(
    () => computeWorkspaceUsage(runs, health, activePlan),
    [runs, health, activePlan]
  );

  const isHomeCanvas = pathname === '/app';
  const currentSearchTab = searchParams?.get('tab') ?? '';
  const showModeToggle =
    pathname === '/app' ||
    pathname.startsWith('/app/code-review') ||
    pathname.startsWith('/app/master');
  const activeMode: 'scan' | 'code' | 'master' =
    pathname.startsWith('/app/master')
      ? 'master'
      : pathname.startsWith('/app/code-review') || searchParams?.get('mode') === 'code'
        ? 'code'
        : 'scan';
  const currentHomeMode = activeMode === 'code' ? 'code' : 'qa';

  useEffect(() => {
    const checkMaster = () => {
      fetch('/api/master/auth', { cache: 'no-store' })
        .then((r) => r.json())
        .then((d: { authenticated?: boolean }) => setIsMaster(Boolean(d.authenticated)))
        .catch(() => setIsMaster(false));
    };
    checkMaster();
    window.addEventListener('probe-master-changed', checkMaster);
    return () => window.removeEventListener('probe-master-changed', checkMaster);
  }, []);

  useEffect(() => {
    try {
      if (window.localStorage.getItem('probe-sidebar-collapsed') === '1') {
        setCollapsed(true);
      }
    } catch { /* ignore */ }
    if (window.probeDesktop?.isDesktop) {
      window.probeDesktop
        .getInfo()
        .then((info) => setDesktopVersion(info.version))
        .catch(() => setDesktopVersion('0.1.0'));
    }
  }, []);

  useEffect(() => {
    if (sessionReady && wasExplicitlySignedOut() && !session) {
      router.replace('/auth');
    }
  }, [sessionReady, session, router]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.probeDesktop?.setTheme) {
      window.probeDesktop.setTheme(resolved).catch(() => {});
    }
  }, [resolved]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        toggleCollapsed();
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'm') {
        e.preventDefault();
        router.push(isMaster ? '/app/master' : '/master');
      } else if ((e.metaKey || e.ctrlKey) && e.key === '1') {
        e.preventDefault();
        router.push('/app');
      } else if ((e.metaKey || e.ctrlKey) && e.key === '2') {
        e.preventDefault();
        router.push('/app?mode=code');
      } else if ((e.metaKey || e.ctrlKey) && e.key === '3' && isMaster) {
        e.preventDefault();
        router.push('/app/master');
      } else if (e.key === '[' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const t = e.target as HTMLElement | null;
        if (!t || (t.tagName !== 'INPUT' && t.tagName !== 'TEXTAREA' && !t.isContentEditable)) {
          toggleCollapsed();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('probe-sidebar-collapsed', next ? '1' : '0');
      } catch { /* ignore */ }
      return next;
    });
  }

  function handleSignOut() {
    clearOperatorSession();
    router.replace('/auth');
  }

  const recentUniqueRuns = useMemo(() => {
    const hidden = new Set([...vault.archivedRunIds, ...vault.lockedRunIds]);
    return runs.filter((r) => !hidden.has(r.id)).slice(0, 12);
  }, [runs, vault.archivedRunIds, vault.lockedRunIds]);

  const archivedRuns = useMemo(() => {
    const archivedSet = new Set(vault.archivedRunIds);
    const lockedSet = new Set(vault.lockedRunIds);
    return runs.filter((r) => archivedSet.has(r.id) && !lockedSet.has(r.id));
  }, [runs, vault.archivedRunIds, vault.lockedRunIds]);

  async function handleDeleteRun(runId: string) {
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}`, { method: 'DELETE' });
      if (!res.ok) {
        toast.error('Failed to delete run');
        return;
      }
      purgeRun(runId);
      await invalidateWorkspace();
      toast.success('Deleted chat & scan report');
    } catch {
      toast.error('Network error while deleting scan');
    }
  }

  function handleArchiveRun(runId: string, label: string) {
    archiveRun(runId);
    toast.success(`Archived ${label}`, {
      action: {
        label: 'Undo',
        onClick: () => unarchiveRun(runId),
      },
    });
  }

  function handleMoveRunToLocker(runId: string, label: string) {
    if (!hasPin) {
      setPendingLockRunId(runId);
      setLockerOpen(true);
      toast.info('Create a Locker passcode first to protect this chat');
      return;
    }
    lockRun(runId);
    toast.success(`Moved ${label} into Locker Folder`);
  }

  const activeRuns = useMemo(
    () => runs.filter((r) => r.status === 'running' || r.status === 'queued'),
    [runs]
  );
  const routeLabel = useMemo(() => getRouteLabel(pathname), [pathname]);
  const displayName = session?.name ?? 'Local Operator';
  const displayEmail = session?.email ?? 'local@probe.dev';
  const initials = getInitials(displayName);

  const trimmedCmdUrl = cmdQuery.trim();
  const looksLikeUrl = /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$|^https?:\/\/.+/i.test(trimmedCmdUrl);
  const activeHub = HUB_TABS.find((h) => h.match(pathname));

  function openPinnedTarget(url: string) {
    if (/localhost|127\.0\.0\.1/i.test(url)) {
      router.push('/app/cli');
    } else {
      router.push(`/app/live?url=${encodeURIComponent(url)}`);
    }
  }

  function renderNavBody(isCompact: boolean, inDrawer = false) {
    return (
      <div className="flex h-full flex-col bg-transparent text-foreground select-none">
        {/* Top Mode Switcher Row: Probe ▾  [Search] */}
        <div
          className={cn(
            'flex h-12 shrink-0 items-center',
            isCompact ? 'justify-center px-1.5' : 'justify-between px-3',
            inDrawer && 'pr-11'
          )}
        >
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Switch Probe mode"
                className={cn(
                  'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg text-[14px] font-semibold tracking-tight text-foreground transition-colors hover:bg-secondary/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  isCompact ? 'size-8 justify-center px-0' : 'px-2'
                )}
              >
                <ProbeMark size={16} accentDot className="text-foreground shrink-0" />
                {!isCompact && (
                  <>
                    <span>{currentHomeMode === 'code' ? 'Code' : 'Probe'}</span>
                    <ChevronDown className="size-3.5 text-muted-foreground" />
                  </>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
                Workspace Mode
              </DropdownMenuLabel>
              <DropdownMenuItem
                onSelect={() => router.push('/app')}
                className="justify-between"
              >
                <span className="flex items-center gap-2">
                  <Radio className="size-3.5 text-primary" />
                  <span>
                    <span className="block text-[13px] font-medium">QA Swarm</span>
                    <span className="block text-[11px] text-muted-foreground">6-agent live browser audit</span>
                  </span>
                </span>
                {currentHomeMode === 'qa' ? <Check className="size-3.5 text-primary" /> : null}
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => router.push('/app?mode=code')}
                className="justify-between"
              >
                <span className="flex items-center gap-2">
                  <FileCode2 className="size-3.5 text-primary" />
                  <span>
                    <span className="block text-[13px] font-medium">Code Review</span>
                    <span className="block text-[11px] text-muted-foreground">Local repo, GitHub &amp; snippets</span>
                  </span>
                </span>
                {currentHomeMode === 'code' ? <Check className="size-3.5 text-primary" /> : null}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => router.push('/app/new-scan')}>
                <Plus className="size-3.5 text-muted-foreground" /> Full scan configuration
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          {!isCompact && (
            <div className="flex items-center gap-0.5">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    onClick={() => setCmdOpen(true)}
                    aria-label="Search workspace"
                    className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  >
                    <Search className="size-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom">Search (Ctrl+K)</TooltipContent>
              </Tooltip>
            </div>
          )}
        </div>

        {/* Scrollable Primary Nav + Pinned + Projects + Recents */}
        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-5">
          <nav className="space-y-4 pt-1" aria-label="Main Navigation">
            {([
              { key: 'diagnose', label: 'Diagnose' },
              { key: 'engine', label: 'Engine' },
              { key: 'utility', label: '' },
            ] as const).map((group) => {
              const items = CORE_NAV.filter((i) => i.section === group.key);
              if (items.length === 0) return null;
              return (
                <div
                  key={group.key}
                  className={cn(
                    'space-y-0.5',
                    group.key === 'utility' && 'border-t border-border/50 pt-3'
                  )}
                >
                  {!isCompact && group.label && (
                    <p className="px-2.5 pb-1 font-mono text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">
                      {group.label}
                    </p>
                  )}
                  {items.map((item) => {
                    const active =
                      item.href === '/app'
                        ? pathname === '/app' && activeMode !== 'code'
                        : item.href === '/app/history?tab=compare'
                          ? pathname.startsWith('/app/history') && currentSearchTab === 'compare'
                          : item.href === '/app/history'
                            ? (pathname.startsWith('/app/history') && currentSearchTab !== 'compare') ||
                              pathname.startsWith('/app/projects') ||
                              pathname.startsWith('/app/reports')
                            : item.match(pathname);
                    const linkEl = (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'relative flex h-8.5 items-center rounded-md text-[13px] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                          isCompact ? 'justify-center px-0' : 'gap-2.5 px-2.5',
                          active
                            ? 'bg-sidebar-accent font-semibold text-foreground'
                            : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground'
                        )}
                      >
                        {active && (
                          <span
                            aria-hidden="true"
                            className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-primary"
                          />
                        )}
                        <item.icon
                          className={cn(
                            'size-4 shrink-0 transition-colors',
                            active ? 'text-primary' : 'text-muted-foreground'
                          )}
                        />
                        {!isCompact && <span className="truncate">{item.label}</span>}
                      </Link>
                    );

                    if (isCompact) {
                      return (
                        <Tooltip key={item.href}>
                          <TooltipTrigger asChild>{linkEl}</TooltipTrigger>
                          <TooltipContent side="right">{item.label}</TooltipContent>
                        </Tooltip>
                      );
                    }
                    return linkEl;
                  })}
                </div>
              );
            })}
          </nav>

          {/* Pinned Sites (only shown when expanded) */}
          {!isCompact && pinned.length > 0 && (
            <div className="space-y-0.5">
              <p className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground">Pinned</p>
              {pinned.map((site) => (
                <div
                  key={site.url}
                  className="group flex h-8 items-center justify-between gap-1 rounded-lg px-2.5 text-[13px] text-foreground/85 transition-colors hover:bg-secondary/75"
                >
                  <button
                    type="button"
                    onClick={() => openPinnedTarget(site.url)}
                    className="min-w-0 flex-1 cursor-pointer truncate text-left"
                    title={`Re-run audit for ${site.url}`}
                  >
                    {site.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePin(site.url, site.label)}
                    aria-label={`Unpin ${site.label}`}
                    className="hidden size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground group-hover:inline-flex"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Collapsible Projects ▸ */}
          {!isCompact && (
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={() => setProjectsOpen((v) => !v)}
                className="flex h-7 w-full cursor-pointer items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <span>Projects</span>
                <ChevronRight
                  className={cn('size-3 transition-transform', projectsOpen && 'rotate-90')}
                />
              </button>
              {projectsOpen && (
                <div className="space-y-0.5 pt-0.5">
                  {projects.length === 0 ? (
                    <p className="px-2.5 py-1 text-[12px] text-muted-foreground">
                      No saved projects yet
                    </p>
                  ) : (
                    projects.slice(0, 8).map((p) => (
                      <Link
                        key={p.id}
                        href={`/app/history?project=${encodeURIComponent(p.id)}`}
                        className="flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] text-foreground/80 transition-colors hover:bg-secondary/75 hover:text-foreground"
                      >
                        <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                        <span className="truncate">{p.name}</span>
                      </Link>
                    ))
                  )}
                </div>
              )}
            </div>
          )}

          {/* Recents Feed (Real Neon PG runs — deletable, archivable & lockable) */}
          {!isCompact && (
            <div className="space-y-0.5">
              <p className="px-2.5 pb-1 text-[11px] font-medium text-muted-foreground">Recents</p>
              {recentUniqueRuns.length === 0 ? (
                <p className="px-2.5 py-1 text-[12px] text-muted-foreground">
                  Runs will appear here
                </p>
              ) : (
                recentUniqueRuns.map((r) => {
                  const host = stripScheme(r.targetUrl).replace(/\/$/, '');
                  const alreadyPinned = isPinned(r.targetUrl);
                  return (
                    <div
                      key={r.id}
                      className="group flex h-8 items-center justify-between gap-1 rounded-lg px-2.5 text-[13px] text-foreground/80 transition-colors hover:bg-secondary/75 hover:text-foreground"
                    >
                      <Link
                        href={`/app/reports/${encodeURIComponent(r.id)}`}
                        className="min-w-0 flex-1 truncate"
                        title={`${host}${r.overallScore !== null ? ` · ${r.overallScore}/100` : ''}`}
                      >
                        {host}
                      </Link>
                      {r.overallScore !== null && (
                        <span className="tabular font-mono text-[10px] text-muted-foreground">
                          {r.overallScore}
                        </span>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={`Actions for ${host}`}
                            className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-55 transition-all hover:bg-secondary hover:text-foreground hover:opacity-100 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:bg-secondary data-[state=open]:text-foreground data-[state=open]:opacity-100"
                          >
                            <MoreHorizontal className="size-3.5" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent side="right" align="start" sideOffset={8} collisionPadding={12} className="w-44 rounded-xl p-1 shadow-lift">
                          <DropdownMenuItem onSelect={() => togglePin(r.targetUrl, host)} className="rounded-lg text-xs">
                            <Pin className={cn('size-3.5', alreadyPinned && 'text-primary')} />
                            <span>{alreadyPinned ? 'Unpin target' : 'Pin target'}</span>
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => handleMoveRunToLocker(r.id, host)} className="rounded-lg text-xs">
                            <Lock className="size-3.5 text-primary" />
                            <span>Move to Locker</span>
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => handleArchiveRun(r.id, host)} className="rounded-lg text-xs">
                            <Archive className="size-3.5" />
                            <span>Archive chat</span>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onSelect={() => void handleDeleteRun(r.id)}
                            className="rounded-lg text-xs text-destructive focus:text-destructive"
                          >
                            <Trash2 className="size-3.5" />
                            <span>Delete</span>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Archived Chats & Locker Folder */}
          {!isCompact ? (
            <div className="space-y-1 border-t border-border/50 pt-3">
              <button
                type="button"
                onClick={() => setArchivedOpen((v) => !v)}
                className="flex h-7 w-full cursor-pointer items-center justify-between rounded-lg px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-secondary/60 hover:text-foreground"
              >
                <span className="flex items-center gap-1.5">
                  <Archive className="size-3.5" />
                  <span>Archived</span>
                </span>
                <span className="flex items-center gap-1">
                  {archivedRuns.length > 0 && (
                    <span className="tabular rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[9.5px] text-foreground">
                      {archivedRuns.length}
                    </span>
                  )}
                  <ChevronRight className={cn('size-3 transition-transform', archivedOpen && 'rotate-90')} />
                </span>
              </button>

              {archivedOpen && (
                <div className="space-y-0.5 pt-0.5">
                  {archivedRuns.length === 0 ? (
                    <p className="px-2.5 py-1 text-[11.5px] text-muted-foreground">
                      No archived chats
                    </p>
                  ) : (
                    archivedRuns.slice(0, 8).map((r) => {
                      const host = stripScheme(r.targetUrl).replace(/\/$/, '');
                      return (
                        <div
                          key={r.id}
                          className="group flex h-8 items-center justify-between gap-1 rounded-lg px-2.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-secondary/75 hover:text-foreground"
                        >
                          <Link
                            href={`/app/reports/${encodeURIComponent(r.id)}`}
                            className="min-w-0 flex-1 truncate"
                          >
                            {host}
                          </Link>
                          <div className="inline-flex items-center gap-0.5 opacity-60 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                            <button
                              type="button"
                              title="Restore to Recents"
                              onClick={() => {
                                unarchiveRun(r.id);
                                toast.success(`Restored ${host}`);
                              }}
                              className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-primary"
                            >
                              <ArchiveRestore className="size-3" />
                            </button>
                            <button
                              type="button"
                              title="Delete permanently"
                              onClick={() => void handleDeleteRun(r.id)}
                              className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="size-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setLockerOpen(true)}
                  className="flex h-8 flex-1 cursor-pointer items-center justify-between rounded-lg px-2.5 text-[12px] font-medium text-foreground/85 transition-colors hover:bg-secondary/75 hover:text-foreground"
                >
                  <span className="flex items-center gap-1.5">
                    {hasPin && !isUnlocked ? (
                      <Lock className="size-3.5 text-primary" />
                    ) : (
                      <FolderLock className="size-3.5 text-primary" />
                    )}
                    <span>Locker Folder</span>
                  </span>
                  <span className="flex items-center gap-1">
                    {lockedCount > 0 && (
                      <span className="tabular rounded-full border border-primary/25 bg-primary/10 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-primary">
                        {lockedCount}
                      </span>
                    )}
                    <span className="font-mono text-[9.5px] uppercase text-muted-foreground">
                      {!hasPin ? 'Setup' : isUnlocked ? 'Open' : 'PIN'}
                    </span>
                  </span>
                </button>
                {hasPin && isUnlocked && (
                  <button
                    type="button"
                    title="Lock Folder"
                    onClick={() => {
                      lockNow();
                      toast.info('Locker Folder locked');
                    }}
                    className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-foreground"
                  >
                    <Unlock className="size-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setLockerOpen(true)}
                  aria-label="Open Locker Folder"
                  className="mx-auto flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
                >
                  {hasPin && !isUnlocked ? <Lock className="size-4 text-primary" /> : <FolderLock className="size-4 text-primary" />}
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Locker Folder ({lockedCount})</TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* Bottom Profile Row */}
        <div className="shrink-0 p-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Operator profile menu"
                className={cn(
                  'flex w-full cursor-pointer items-center rounded-lg p-1.5 text-left transition-colors hover:bg-secondary/80 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  isCompact ? 'justify-center' : 'gap-2.5'
                )}
              >
                <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-foreground text-[11px] font-semibold text-background">
                  {initials}
                </div>
                {!isCompact && (
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-medium leading-tight text-foreground">
                      {displayName}
                    </p>
                    <p className="truncate text-[11px] leading-tight text-muted-foreground flex items-center gap-1">
                      <span
                        className={cn(
                          'inline-block size-1.5 rounded-full',
                          health?.database === 'connected'
                            ? 'bg-success'
                            : health
                              ? 'bg-warning'
                              : 'bg-muted-foreground/40'
                        )}
                      />
                      {health?.database === 'connected' ? 'Connected' : health ? 'Local' : 'Syncing…'}
                      {desktopVersion ? ` · v${desktopVersion}` : ''}
                    </p>
                  </div>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-64 p-1.5 rounded-xl shadow-lift">
              <div className="flex items-center gap-2.5 px-2.5 py-2">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground">
                  {getInitials(displayName)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-xs font-semibold text-foreground">{displayName}</p>
                    <span
                      className={cn(
                        'size-1.5 shrink-0 rounded-full',
                        health?.database === 'connected' ? 'bg-success' : 'bg-warning'
                      )}
                    />
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground">{displayEmail}</p>
                </div>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="rounded-lg whitespace-nowrap">
                  <Sun className="size-3.5 dark:hidden" />
                  <Moon className="hidden size-3.5 dark:block" />
                  <span>Theme</span>
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="w-36 rounded-xl">
                  {(['light', 'dark', 'system'] as Theme[]).map((mode) => (
                    <DropdownMenuItem
                      key={mode}
                      onSelect={() => setTheme(mode)}
                      className="justify-between capitalize rounded-lg"
                    >
                      <span className="flex items-center gap-2">
                        {mode === 'light' ? (
                          <Sun className="size-3.5" />
                        ) : mode === 'dark' ? (
                          <Moon className="size-3.5" />
                        ) : (
                          <Monitor className="size-3.5" />
                        )}
                        {mode}
                      </span>
                      {theme === mode ? <Check className="size-3.5 text-primary" /> : null}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuItem
                onSelect={() => router.push('/app/billing')}
                className="justify-between gap-2 rounded-lg whitespace-nowrap"
              >
                <span className="flex items-center gap-2">
                  <CreditCard className="size-3.5 shrink-0" />
                  <span>Plans &amp; billing</span>
                </span>
                <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-primary">
                  {activePlan.name}
                  {activePlan.monthlyPriceUsd > 0 ? ` · $${activePlan.monthlyPriceUsd}` : ''}
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => router.push('/app/settings')}
                className="justify-between rounded-lg whitespace-nowrap"
              >
                <span className="flex items-center gap-2">
                  <Settings className="size-3.5 shrink-0" />
                  <span>Settings</span>
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {usageStats.totalRuns30d} runs
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => router.push('/app/cli')}
                className="rounded-lg whitespace-nowrap"
              >
                <Terminal className="size-3.5 shrink-0" />
                <span>CLI runner</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={handleSignOut}
                className="rounded-lg whitespace-nowrap text-destructive focus:text-destructive"
              >
                <LogOut className="size-3.5 shrink-0" />
                <span>Sign out</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    );
  }

  const isFullScreenSettings = pathname.startsWith('/app/settings');

  return (
    <div className="flex h-screen w-full overflow-hidden bg-transparent text-foreground">
      {/* Whisper-quiet Milky Desktop Sidebar (hidden on full-screen Settings console) */}
      {!isFullScreenSettings && (
        <aside
          className={cn(
            'hidden md:block shrink-0 border-r border-border/60 bg-sidebar/80 backdrop-blur-md transition-[width] duration-150 ease-out',
            collapsed ? 'w-[56px]' : 'w-[240px]'
          )}
        >
          {renderNavBody(collapsed)}
        </aside>
      )}

      {/* Mobile Navigation Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[264px] p-0">
          <SheetTitle className="sr-only">Probe Navigation Menu</SheetTitle>
          {renderNavBody(false, true)}
        </SheetContent>
      </Sheet>

      {/* Main Seamless Canvas */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-transparent">
        {/* Seamless 40px Topbar matching Electron titleBarOverlay (hidden on full-screen Settings) */}
        {!isFullScreenSettings && (
        <header className="relative flex h-10 shrink-0 items-center justify-between gap-2 px-2.5 md:px-3">
          {/* Left: Mobile Drawer, Collapse, Back / Forward, Optional Route Label */}
          <div className="flex min-w-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation drawer"
              className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground md:hidden"
            >
              <Menu className="size-4" />
            </button>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  className="hidden md:inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)'}
              </TooltipContent>
            </Tooltip>

            <button
              type="button"
              onClick={() => router.back()}
              aria-label="Go back"
              className="hidden sm:inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => router.forward()}
              aria-label="Go forward"
              className="hidden sm:inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
            >
              <ChevronRight className="size-4" />
            </button>

            {routeLabel && (
              <span className="ml-2 truncate text-[12px] font-medium text-muted-foreground">
                {routeLabel}
              </span>
            )}
          </div>

          {/* Center: High-Contrast Primary Mode Switch (Live Scan | Code Review [+ Secret 3rd Master switch when unlocked]) */}
          {showModeToggle && (
            <div
              role="tablist"
              aria-label="Probe mode"
              className="inline-flex sm:absolute sm:left-1/2 sm:-translate-x-1/2 items-center gap-0.5 rounded-full border border-border-strong/80 milky-glass p-0.5 shadow-soft"
            >
              {([
                { id: 'scan', label: 'Live Scan', shortLabel: 'Scan', href: '/app', icon: Radio, tip: 'Live browser scan (Ctrl+1)' },
                { id: 'code', label: 'Code Review', shortLabel: 'Code', href: '/app?mode=code', icon: FileCode2, tip: 'AST & GitHub code review (Ctrl+2)' },
                ...(isMaster
                  ? [{ id: 'master' as const, label: 'Master', shortLabel: 'Master', href: '/app/master', icon: Lock, tip: 'Founder Master Telemetry (Ctrl+3)' }]
                  : []),
              ] as const).map((tab) => {
                const active = activeMode === tab.id;
                const Icon = tab.icon;
                return (
                  <Tooltip key={tab.id}>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => router.push(tab.href)}
                        className={cn(
                          'inline-flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 sm:px-3 text-[11.5px] sm:text-[12.5px] transition-all duration-150 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                          active
                            ? 'bg-primary text-primary-foreground font-semibold shadow-sm'
                            : 'text-foreground/75 font-medium hover:text-foreground hover:bg-card/60'
                        )}
                      >
                        <Icon className="size-3.5 shrink-0" />
                        <span className="sm:hidden">{tab.shortLabel}</span>
                        <span className="hidden sm:inline">{tab.label}</span>
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">{tab.tip}</TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          )}

          {/* Right: Quiet Actions (Live Pill, Theme, Analytics) — no Command button or Settings gear */}
          <div className="flex shrink-0 items-center gap-1 pr-0 md:pr-2">
            {activeRuns.length > 0 && (
              <Link
                href={`/app/live?runId=${encodeURIComponent(activeRuns[0]!.id)}`}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 text-[11px] font-medium text-foreground hover:bg-primary/15 transition-colors"
              >
                <span className="size-1.5 rounded-full bg-lime ring-2 ring-primary/40 animate-pulse" />
                <span className="tabular font-mono text-primary">{activeRuns.length} live</span>
              </Link>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Change theme"
                  className="inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <Sun className="size-3.5 dark:hidden" />
                  <Moon className="hidden size-3.5 dark:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-36">
                <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">
                  Theme
                </DropdownMenuLabel>
                {(['light', 'dark', 'system'] as Theme[]).map((mode) => (
                  <DropdownMenuItem
                    key={mode}
                    onSelect={() => setTheme(mode)}
                    className="justify-between capitalize"
                  >
                    <span className="flex items-center gap-2">
                      {mode === 'light' ? (
                        <Sun className="size-3.5" />
                      ) : mode === 'dark' ? (
                        <Moon className="size-3.5" />
                      ) : (
                        <Monitor className="size-3.5" />
                      )}
                      {mode}
                    </span>
                    {theme === mode ? <Check className="size-3.5 text-primary" /> : null}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href="/app/analyse"
                  aria-label="Workspace Analytics"
                  className={cn(
                    'inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[11.5px] font-medium transition-colors',
                    pathname.startsWith('/app/analyse')
                      ? 'border-primary/40 bg-primary/12 text-primary font-semibold'
                      : 'border-border-strong/70 bg-card text-foreground/85 hover:border-primary/45 hover:text-foreground hover:bg-secondary'
                  )}
                >
                  <BarChart3 className="size-3.5 shrink-0" />
                  <span className="hidden md:inline">Analytics</span>
                </Link>
              </TooltipTrigger>
              <TooltipContent side="bottom">Audit scores, trends &amp; findings</TooltipContent>
            </Tooltip>
          </div>
        </header>
        )}

        {/* Scrollable Workspace Content */}
        <main
          className={cn(
            'flex-1 overflow-y-auto bg-transparent',
            (isHomeCanvas || isFullScreenSettings) && 'flex flex-col'
          )}
        >
          {isHomeCanvas || isFullScreenSettings ? (
            <div className={cn('flex flex-1 flex-col', activeRuns.length > 0 && !isFullScreenSettings && 'pb-20')}>
              {children}
            </div>
          ) : (
            <div
              className={cn(
                'mx-auto w-full max-w-[1440px] px-4 py-6 md:px-6 lg:px-8 space-y-5',
                activeRuns.length > 0 && !pathname.startsWith('/app/live') && 'pb-20'
              )}
            >
              {activeHub && (
                <div
                  role="tablist"
                  aria-label="Workspace section tabs"
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-secondary/70 p-1"
                >
                  {activeHub.tabs.map((tab) => {
                    const isActive = tab.active(pathname);
                    return (
                      <Link
                        key={tab.href}
                        href={tab.href}
                        role="tab"
                        aria-selected={isActive}
                        className={cn(
                          'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-all',
                          isActive
                            ? 'bg-card text-foreground shadow-sm border border-border/80'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <tab.icon className={cn('size-3.5', isActive ? 'text-primary' : 'text-muted-foreground')} />
                        {tab.label}
                      </Link>
                    );
                  })}
                </div>
              )}
              {children}
            </div>
          )}
        </main>
      </div>

      {/* Floating Mini-Swarm Pill when a live run executes while browsing other pages */}
      {activeRuns.length > 0 && !pathname.startsWith('/app/live') && (
        <Link
          href={`/app/live?runId=${encodeURIComponent(activeRuns[0]!.id)}`}
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2.5 rounded-full border border-border bg-card/95 px-3.5 py-2 text-xs font-medium text-foreground shadow-lg backdrop-blur-sm hover:border-primary/50 transition-all"
        >
          <span className="flex items-center -space-x-1">
            {SWARM_DOT_COLORS.map((color, idx) => (
              <span
                key={color}
                className="size-2.5 rounded-full border border-card animate-pulse"
                style={{ backgroundColor: color, animationDelay: `${idx * 120}ms` }}
              />
            ))}
          </span>
          <span className="font-mono text-[11px]">
            6 bots live ({activeRuns.length})
          </span>
          <span className="text-primary font-semibold">Watch →</span>
        </Link>
      )}

      {/* Cmd/Ctrl + K Command Palette */}
      <CommandDialog open={cmdOpen} onOpenChange={setCmdOpen}>
        <CommandInput
          value={cmdQuery}
          onValueChange={setCmdQuery}
          placeholder="Search pages, pinned sites, scan IDs, or paste a URL to audit..."
        />
        <CommandList>
          <CommandEmpty>No matching page, project, or audit found.</CommandEmpty>

          {looksLikeUrl && (
            <CommandGroup heading="Quick Action">
              <CommandItem
                onSelect={() => {
                  const target = /^https?:\/\//i.test(trimmedCmdUrl)
                    ? trimmedCmdUrl
                    : `https://${trimmedCmdUrl}`;
                  setCmdOpen(false);
                  setCmdQuery('');
                  if (/localhost|127\.0\.0\.1/i.test(target)) {
                    router.push('/app/cli');
                  } else {
                    router.push(`/app/live?url=${encodeURIComponent(target)}`);
                  }
                }}
              >
                <Activity className="text-primary" />
                <span>Launch inspection for {trimmedCmdUrl}</span>
                <CommandShortcut>Enter</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          )}

          <CommandGroup heading="Navigation">
            {COMMAND_DESTINATIONS.map((item) => (
              <CommandItem
                key={item.href}
                onSelect={() => {
                  setCmdOpen(false);
                  router.push(item.href);
                }}
              >
                <item.icon />
                <span>{item.label}</span>
                <CommandShortcut>{item.shortcut}</CommandShortcut>
              </CommandItem>
            ))}
          </CommandGroup>

          {projects.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Projects">
                {projects.slice(0, 6).map((p) => (
                  <CommandItem
                    key={p.id}
                    value={`${p.name} ${p.targetUrl}`}
                    onSelect={() => {
                      setCmdOpen(false);
                      router.push(`/app/history?project=${encodeURIComponent(p.id)}`);
                    }}
                  >
                    <Globe />
                    <span>{p.name}</span>
                    <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                      {stripScheme(p.targetUrl)}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}

          {runs.filter((r) => !vault.lockedRunIds.includes(r.id) && !vault.archivedRunIds.includes(r.id)).length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Recent Runs">
                {runs
                  .filter((r) => !vault.lockedRunIds.includes(r.id) && !vault.archivedRunIds.includes(r.id))
                  .slice(0, 5)
                  .map((r) => (
                  <CommandItem
                    key={r.id}
                    value={`${r.id} ${r.targetUrl}`}
                    onSelect={() => {
                      setCmdOpen(false);
                      router.push(`/app/reports/${encodeURIComponent(r.id)}`);
                    }}
                  >
                    <ShieldCheck />
                    <span className="truncate">{stripScheme(r.targetUrl)}</span>
                    <span className="ml-auto font-mono text-[11px] text-muted-foreground">
                      {r.overallScore !== null ? `${r.overallScore}/100` : r.status} · {formatDateTime(r.startedAt).split('·')[0]}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </>
          )}

          <CommandSeparator />
          <CommandGroup heading="Workspace">
            <CommandItem onSelect={() => { setTheme('light'); setCmdOpen(false); }}>
              <Sun />
              <span>Switch to Light Theme</span>
            </CommandItem>
            <CommandItem onSelect={() => { setTheme('dark'); setCmdOpen(false); }}>
              <Moon />
              <span>Switch to Dark Theme</span>
            </CommandItem>
            <CommandItem onSelect={() => { toggleCollapsed(); setCmdOpen(false); }}>
              <PanelLeftClose />
              <span>Toggle Sidebar Collapse</span>
              <CommandShortcut>Ctrl+B</CommandShortcut>
            </CommandItem>
            <CommandItem onSelect={() => { setCmdOpen(false); handleSignOut(); }}>
              <LogOut />
              <span>Sign out</span>
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </CommandDialog>

      <LockerDialog
        open={lockerOpen}
        onOpenChange={(v) => {
          setLockerOpen(v);
          if (!v) setPendingLockRunId(null);
        }}
        runs={runs}
        onDeleteRun={handleDeleteRun}
        onAfterPinCreated={() => {
          if (pendingLockRunId) {
            lockRun(pendingLockRunId);
            setPendingLockRunId(null);
            toast.success('Run moved into Locker Folder');
          }
        }}
      />
    </div>
  );
}
