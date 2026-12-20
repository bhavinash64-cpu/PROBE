'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  Check,
  ChevronDown,
  ChevronRight,
  Command as CommandIcon,
  FileCode2,
  FolderKanban,
  Globe,
  History,
  Laptop,
  LayoutDashboard,
  Menu,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlusCircle,
  Radio,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Terminal,
} from 'lucide-react';

import { ProbeLogo, ProbeMark } from '@/components/probe/logo';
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
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import '@/lib/probe/desktop-bridge';
import { formatDateTime, stripScheme } from '@/lib/probe/format';
import {
  useWorkspaceHealth,
  useWorkspaceProjects,
  useWorkspaceRuns,
} from '@/lib/probe/queries';
import type { WorkspaceHealth, WorkspaceProject, WorkspaceRun } from '@/lib/probe/workspace';
import { cn } from '@/lib/utils';

export type { WorkspaceProject, WorkspaceRun, WorkspaceHealth };

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  shortcut: string;
  match: (pathname: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: '/app',
    label: 'Home',
    icon: LayoutDashboard,
    shortcut: 'G H',
    match: (p) => p === '/app' || p.startsWith('/app/new-scan'),
  },
  {
    href: '/app/live',
    label: 'Swarm',
    icon: Radio,
    shortcut: 'G L',
    match: (p) => p.startsWith('/app/live'),
  },
  {
    href: '/app/history',
    label: 'Runs',
    icon: History,
    shortcut: 'G R',
    match: (p) =>
      p.startsWith('/app/history') || p.startsWith('/app/projects') || p.startsWith('/app/reports'),
  },
  {
    href: '/app/code-review',
    label: 'Code',
    icon: FileCode2,
    shortcut: 'G C',
    match: (p) => p.startsWith('/app/code-review') || p.startsWith('/app/cli'),
  },
];

const COMMAND_DESTINATIONS: NavItem[] = [
  ...NAV_ITEMS,
  {
    href: '/app/new-scan',
    label: 'New Scan',
    icon: PlusCircle,
    shortcut: 'G N',
    match: (p) => p.startsWith('/app/new-scan'),
  },
  {
    href: '/app/projects',
    label: 'Projects',
    icon: FolderKanban,
    shortcut: 'G P',
    match: (p) => p.startsWith('/app/projects'),
  },
  {
    href: '/app/cli',
    label: 'CLI & Code Fixer',
    icon: Terminal,
    shortcut: 'G X',
    match: (p) => p.startsWith('/app/cli'),
  },
  {
    href: '/app/settings',
    label: 'Settings',
    icon: Settings,
    shortcut: 'G S',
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
  {
    match: (p) => p.startsWith('/app/code-review') || p.startsWith('/app/cli'),
    tabs: [
      {
        href: '/app/code-review',
        label: 'Code Review',
        icon: FileCode2,
        active: (p) => p.startsWith('/app/code-review'),
      },
      {
        href: '/app/cli',
        label: 'CLI & Code Fixer',
        icon: Terminal,
        active: (p) => p.startsWith('/app/cli'),
      },
    ],
  },
];

const SWARM_DOT_COLORS = ['#4E5BFF', '#84CC16', '#F59E0B', '#06B6D4', '#F43F5E', '#A855F7'];

function getRouteMeta(pathname: string): { title: string; crumbs: Array<{ label: string; href?: string }> } {
  if (pathname === '/app') {
    return { title: 'Overview', crumbs: [{ label: 'Workspace', href: '/app' }, { label: 'Overview' }] };
  }
  if (pathname.startsWith('/app/new-scan')) {
    return { title: 'New Scan', crumbs: [{ label: 'Workspace', href: '/app' }, { label: 'New Scan' }] };
  }
  if (pathname.startsWith('/app/live')) {
    return { title: 'Live Bot', crumbs: [{ label: 'Workspace', href: '/app' }, { label: 'Live Workstation' }] };
  }
  if (pathname.startsWith('/app/projects')) {
    return { title: 'Projects', crumbs: [{ label: 'Workspace', href: '/app' }, { label: 'Projects' }] };
  }
  if (pathname.startsWith('/app/history')) {
    return { title: 'Scan History', crumbs: [{ label: 'Workspace', href: '/app' }, { label: 'Scan History' }] };
  }
  if (pathname.startsWith('/app/reports/')) {
    const id = decodeURIComponent(pathname.replace('/app/reports/', '').split('?')[0] ?? '');
    return {
      title: 'Scan Report',
      crumbs: [
        { label: 'Scan History', href: '/app/history' },
        { label: id || 'Report' },
      ],
    };
  }
  if (pathname.startsWith('/app/code-review')) {
    return { title: 'Code Review', crumbs: [{ label: 'Workspace', href: '/app' }, { label: 'Code Review' }] };
  }
  if (pathname.startsWith('/app/cli')) {
    return { title: 'CLI & Code Fixer', crumbs: [{ label: 'Workspace', href: '/app' }, { label: 'CLI & Code Fixer' }] };
  }
  if (pathname.startsWith('/app/settings')) {
    return { title: 'Settings', crumbs: [{ label: 'Workspace', href: '/app' }, { label: 'Settings' }] };
  }
  return { title: 'Probe', crumbs: [{ label: 'Workspace', href: '/app' }] };
}

export function PrecisionShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? '/app';
  const router = useRouter();
  const { theme, resolved, setTheme } = useTheme();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [workspaceFilter, setWorkspaceFilter] = useState<string>('all');
  const [desktopVersion, setDesktopVersion] = useState<string | null>(null);

  const { data: projects = [] } = useWorkspaceProjects();
  const { data: runs = [] } = useWorkspaceRuns({ refetchIntervalMs: 12_000 });
  const { data: health = null } = useWorkspaceHealth();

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

  const activeRuns = useMemo(
    () => runs.filter((r) => r.status === 'running' || r.status === 'queued'),
    [runs]
  );
  const routeMeta = useMemo(() => getRouteMeta(pathname), [pathname]);
  const selectedWorkspaceProject = projects.find((p) => p.id === workspaceFilter);

  const trimmedCmdUrl = cmdQuery.trim();
  const looksLikeUrl = /^[a-z0-9.-]+\.[a-z]{2,}(?:\/.*)?$|^https?:\/\/.+/i.test(trimmedCmdUrl);

  function renderNavBody(isCompact: boolean) {
    return (
      <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground select-none">
        {/* Brand Row */}
        <div
          className={cn(
            'flex h-16 shrink-0 items-center border-b border-sidebar-border',
            isCompact ? 'justify-center px-2' : 'justify-between px-4'
          )}
        >
          <Link
            href="/app"
            className="flex items-center gap-2 rounded-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            {isCompact ? <ProbeMark size={20} accentDot className="text-primary" /> : <ProbeLogo size={18} />}
          </Link>
          {!isCompact && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label="Collapse sidebar"
                  className="hidden md:inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground transition-colors"
                >
                  <PanelLeftClose className="size-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Collapse sidebar (Ctrl+B)</TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* Workspace Scope Switcher */}
        <div className={cn('px-3 pt-3 pb-2', isCompact && 'px-2 flex justify-center')}>
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Switch workspace target scope"
                    className={cn(
                      'flex h-9 cursor-pointer items-center rounded-md border border-sidebar-border bg-background/60 text-xs transition-colors hover:bg-sidebar-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                      isCompact ? 'w-10 justify-center px-0' : 'w-full justify-between px-2.5'
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex size-5 shrink-0 items-center justify-center rounded bg-primary/10 text-primary">
                        <Laptop className="size-3" />
                      </span>
                      {!isCompact && (
                        <span className="truncate font-medium text-foreground">
                          {selectedWorkspaceProject ? selectedWorkspaceProject.name : 'All Workspaces'}
                        </span>
                      )}
                    </span>
                    {!isCompact && <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />}
                  </button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              {isCompact && <TooltipContent side="right">Workspace scope</TooltipContent>}
            </Tooltip>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel className="text-[11px] font-medium text-muted-foreground">
                Target Workspace
              </DropdownMenuLabel>
              <DropdownMenuItem
                onSelect={() => {
                  setWorkspaceFilter('all');
                  router.push('/app');
                }}
                className="justify-between"
              >
                <span className="flex items-center gap-2">
                  <Laptop className="size-3.5 text-muted-foreground" /> All Workspaces
                </span>
                {workspaceFilter === 'all' ? <Check className="size-3.5 text-primary" /> : null}
              </DropdownMenuItem>
              {projects.length > 0 && <DropdownMenuSeparator />}
              {projects.slice(0, 6).map((proj) => (
                <DropdownMenuItem
                  key={proj.id}
                  onSelect={() => {
                    setWorkspaceFilter(proj.id);
                    router.push(`/app/history?project=${encodeURIComponent(proj.id)}`);
                  }}
                  className="justify-between"
                >
                  <span className="truncate flex items-center gap-2">
                    <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{proj.name}</span>
                  </span>
                  {workspaceFilter === proj.id ? <Check className="size-3.5 text-primary" /> : null}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => router.push('/app/projects')}>
                <FolderKanban className="size-3.5 text-muted-foreground" /> Manage all projects
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label="Main Navigation">
          {NAV_ITEMS.map((item) => {
            const active = item.match(pathname);
            const linkEl = (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative flex h-9 items-center rounded-md text-[13px] transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring',
                  isCompact ? 'justify-center px-0' : 'gap-2.5 px-2.5',
                  active
                    ? 'bg-sidebar-accent font-medium text-foreground'
                    : 'text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground'
                )}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-primary"
                    aria-hidden="true"
                  />
                )}
                <item.icon
                  className={cn(
                    'size-4 shrink-0 transition-colors',
                    active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground'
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
        </nav>

        {/* Expand button when collapsed + Bottom User/Account Status */}
        <div className="shrink-0 border-t border-sidebar-border p-3 space-y-2">
          {isCompact && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={toggleCollapsed}
                  aria-label="Expand sidebar"
                  className="flex h-9 w-full cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-sidebar-accent hover:text-foreground transition-colors"
                >
                  <PanelLeftOpen className="size-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Expand sidebar (Ctrl+B)</TooltipContent>
            </Tooltip>
          )}

          <div className={cn('flex items-center gap-1.5', isCompact && 'flex-col')}>
            <Link
              href="/app/settings?tab=account"
              className={cn(
                'flex flex-1 items-center rounded-md border border-sidebar-border bg-background/60 transition-colors hover:bg-sidebar-accent',
                isCompact ? 'justify-center p-2 w-full' : 'gap-2 px-2 py-1.5 min-w-0'
              )}
            >
              <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/15 font-mono text-[11px] font-semibold text-primary">
                PR
              </div>
              {!isCompact && (
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">Operator</p>
                  <p className="truncate font-mono text-[10px] text-muted-foreground flex items-center gap-1">
                    <span
                      className={cn(
                        'inline-block size-1.5 rounded-full',
                        health?.database === 'connected' ? 'bg-success' : 'bg-warning'
                      )}
                    />
                    {health?.database === 'connected' ? 'Neon PG' : 'Local'}
                  </p>
                </div>
              )}
            </Link>
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href="/app/settings"
                  aria-label="Settings"
                  className={cn(
                    'inline-flex shrink-0 items-center justify-center rounded-md border transition-colors',
                    isCompact ? 'h-9 w-full' : 'size-9',
                    pathname.startsWith('/app/settings')
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-sidebar-border bg-background/60 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground'
                  )}
                >
                  <Settings className="size-4" />
                </Link>
              </TooltipTrigger>
              <TooltipContent side="right">Settings</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>
    );
  }

  const activeHub = HUB_TABS.find((h) => h.match(pathname));

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      {/* Desktop Collapsible Slim Sidebar (216px / 68px — Option B Consolidated 4-Link Rail) */}
      <aside
        className={cn(
          'hidden md:block shrink-0 border-r border-border transition-[width] duration-150 ease-out',
          collapsed ? 'w-[68px]' : 'w-[216px]'
        )}
      >
        {renderNavBody(collapsed)}
      </aside>

      {/* Mobile Navigation Drawer */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-[268px] p-0">
          <SheetTitle className="sr-only">Probe Navigation Menu</SheetTitle>
          {renderNavBody(false)}
        </SheetContent>
      </Sheet>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Topbar (64px height) */}
        <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-card px-4 md:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation drawer"
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-foreground hover:bg-secondary md:hidden"
            >
              <Menu className="size-4" />
            </button>

            <div className="min-w-0">
              <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1 text-[11px] text-muted-foreground">
                {routeMeta.crumbs.map((c, idx) => (
                  <React.Fragment key={`${c.label}-${idx}`}>
                    {idx > 0 && <ChevronRight className="size-3 shrink-0" />}
                    {c.href ? (
                      <Link href={c.href} className="truncate hover:text-foreground transition-colors">
                        {c.label}
                      </Link>
                    ) : (
                      <span className="truncate font-mono text-foreground/80">{c.label}</span>
                    )}
                  </React.Fragment>
                ))}
              </nav>
              <h1 className="truncate text-[16px] font-semibold tracking-tight leading-tight text-foreground">
                {routeMeta.title}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {desktopVersion && (
              <span className="hidden lg:inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-secondary px-2.5 font-mono text-[11px] font-medium text-foreground">
                <Laptop className="size-3.5 text-primary" />
                Desktop v{desktopVersion}
              </span>
            )}
            {/* Real Live Scan Indicator (only shown when actual runs are executing) */}
            {activeRuns.length > 0 && (
              <Link
                href={`/app/live?runId=${encodeURIComponent(activeRuns[0]!.id)}`}
                className="inline-flex h-11 md:h-8 items-center gap-2 rounded-full border border-primary/30 bg-primary/10 px-3 text-xs font-medium text-foreground hover:bg-primary/15 transition-colors"
              >
                <span className="size-2 rounded-full bg-lime ring-2 ring-primary/40 animate-pulse" />
                <span className="hidden sm:inline">Live scan</span>
                <span className="tabular font-mono text-[11px] text-primary">
                  {activeRuns.length} running
                </span>
              </Link>
            )}

            {/* Global Search / Command Palette Trigger (Cmd/Ctrl + K) */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="Open command palette"
              className="inline-flex h-11 md:h-9 cursor-pointer items-center gap-2 rounded-md border border-border bg-background px-3 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
            >
              <Search className="size-3.5 shrink-0" />
              <span className="hidden lg:inline">Search workspace or jump to URL...</span>
              <span className="hidden sm:inline lg:hidden">Search</span>
              <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded border border-border bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                <CommandIcon className="size-2.5" />K
              </kbd>
            </button>

            {/* Theme Selector */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Change theme"
                  className="inline-flex size-11 md:size-9 cursor-pointer items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
                >
                  <Sun className="size-4 dark:hidden" />
                  <Moon className="hidden size-4 dark:block" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                <DropdownMenuLabel className="text-[11px] text-muted-foreground font-normal">
                  Appearance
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

            <Link
              href="/app/new-scan"
              className="hidden sm:inline-flex h-11 md:h-9 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground hover:opacity-90 transition-opacity"
            >
              <Activity className="size-3.5" />
              New Audit
            </Link>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 overflow-y-auto">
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
          placeholder="Search pages, saved sites, scan IDs, or paste a URL to audit..."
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

          {runs.length > 0 && (
            <>
              <CommandSeparator />
              <CommandGroup heading="Recent Runs">
                {runs.slice(0, 5).map((r) => (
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
          <CommandGroup heading="Appearance & Shortcuts">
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
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </div>
  );
}
