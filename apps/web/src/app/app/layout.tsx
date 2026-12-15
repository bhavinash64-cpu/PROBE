'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, PanelRight, Plus, Settings } from 'lucide-react';

import { AppSidebar } from '@/components/probe/app-sidebar';
import { CommandMenu } from '@/components/probe/command-menu';
import { ProbeMark } from '@/components/probe/logo';
import { DemoBadge } from '@/components/probe/primitives';
import {
  SettingsDialog,
  isSettingsSection,
  type SettingsSection,
} from '@/components/probe/settings-panel';
import { AgentPanel } from '@/components/probe/workbench/agent-panel';
import { InstallApp } from '@/components/probe/workbench/install-app';
import { useShellEvent } from '@/components/probe/workbench/shell-events';
import { StatusBar } from '@/components/probe/workbench/status-bar';
import {
  TabStrip,
  describeTab,
  tabKey,
  type WorkTab,
} from '@/components/probe/workbench/tab-strip';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar';
import { scansQuery } from '@/lib/probe/queries';
import { cn } from '@/lib/utils';

const isLive = (key: string) => key.startsWith('/app/live');
const chromeButton =
  'flex size-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-[background-color,color,transform] hover:bg-sidebar-accent hover:text-foreground active:scale-90 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring [&_svg]:size-4';

function AppShellInner({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname() ?? '/app';
  const searchParams = useSearchParams();
  const searchStr = searchParams?.toString();
  const href = searchStr ? `${pathname}?${searchStr}` : pathname;

  const { data: scans = [] } = useQuery(scansQuery);
  const current = tabKey(pathname);

  const [tabs, setTabs] = useState<WorkTab[]>(() => [{ key: current, href }]);
  const [agentDocked, setAgentDocked] = useState(true);
  const [agentSheet, setAgentSheet] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsSection, setSettingsSection] =
    useState<SettingsSection>('appearance');
  const scroller = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTabs((prev) => {
      const kept = prev.filter((t) => t.key === current || !isLive(t.key));
      return kept.some((t) => t.key === current)
        ? kept.map((t) => (t.key === current ? { ...t, href } : t))
        : [...kept, { key: current, href }];
    });
  }, [current, href]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [current]);

  const toggleAgent = useCallback(() => {
    if (window.matchMedia('(min-width: 80rem)').matches) setAgentDocked((v) => !v);
    else setAgentSheet((v) => !v);
  }, []);

  const openSettings = useCallback((section?: string) => {
    if (isSettingsSection(section)) setSettingsSection(section);
    setSettingsOpen(true);
  }, []);

  useShellEvent('agent', toggleAgent);
  useShellEvent('settings', openSettings);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        toggleAgent();
        return;
      }
      if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
        return;
      }
      const el = e.target instanceof HTMLElement ? e.target : null;
      const typing =
        el !== null &&
        (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
      if (e.key.toLowerCase() === 'n' && !typing && !mod && !e.altKey) {
        e.preventDefault();
        router.push('/app/new-scan');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggleAgent, router]);

  const closeTab = (tab: WorkTab) => {
    const index = tabs.findIndex((t) => t.key === tab.key);
    const next = tabs.filter((t) => t.key !== tab.key);
    setTabs(next);
    if (tab.key === current) {
      const target = next[Math.max(0, index - 1)];
      if (target) router.push(target.href);
    }
  };

  return (
    <SidebarProvider className="h-dvh overflow-hidden overscroll-none bg-sidebar">
      <AppSidebar />
      <SidebarInset className="h-dvh min-w-0 overflow-hidden bg-sidebar">
        <header
          className="app-drag relative flex h-10 shrink-0 items-center gap-0.5 pl-2 select-none [&_a]:app-no-drag [&_button]:app-no-drag"
          style={{ paddingRight: '0.5rem' }}
        >
          <SidebarTrigger
            aria-label="Toggle navigation"
            className="size-7 rounded-full text-muted-foreground hover:bg-sidebar-accent"
          />
          <button
            type="button"
            className={cn(chromeButton, 'hidden sm:flex')}
            onClick={() => router.back()}
            aria-label="Go back"
          >
            <ArrowLeft />
          </button>
          <button
            type="button"
            className={cn(chromeButton, 'hidden sm:flex')}
            onClick={() => router.forward()}
            aria-label="Go forward"
          >
            <ArrowRight />
          </button>
          <p className="pointer-events-none absolute inset-x-0 mx-auto hidden w-fit max-w-[45%] items-center gap-2 truncate text-xs text-muted-foreground md:flex">
            <span className="size-1.5 shrink-0 rounded-full bg-success" />
            <span className="truncate">Probe workspace</span>
            <span aria-hidden="true">·</span>
            <span className="truncate font-medium text-foreground">
              {describeTab(current, scans).title}
            </span>
          </p>
          <div className="ml-auto flex items-center gap-1.5">
            <DemoBadge className="hidden 2xl:inline-flex" />
            <span data-web-only className="[&_button]:h-7 [&_button]:rounded-full [&_button]:text-xs">
              <InstallApp />
            </span>
            <button
              type="button"
              className={chromeButton}
              onClick={() => openSettings()}
              aria-label="Open settings"
              title="Settings (Ctrl+,)"
            >
              <Settings />
            </button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 gap-2 px-1.5 pb-1.5 sm:px-2 sm:pb-2">
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-soft">
            <div className="flex shrink-0 items-center border-b border-border">
              <TabStrip
                tabs={tabs}
                current={current}
                scans={scans}
                onSelect={(tab) => router.push(tab.href)}
                onClose={closeTab}
                className="flex-1"
              />
              <div className="flex shrink-0 items-center gap-1.5 pr-2 pl-1">
                <Link
                  href="/app/new-scan"
                  className="flex h-8 items-center gap-1.5 rounded-full bg-foreground px-3 text-[13px] font-medium text-background shadow-soft transition-transform hover:scale-[1.03] active:scale-95 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background [&_svg]:size-3.5"
                >
                  <Plus /> <span className="hidden md:inline">New scan</span>
                </Link>
                <button
                  type="button"
                  onClick={toggleAgent}
                  aria-label="Toggle the agent panel"
                  title="Agent (⌘J)"
                  className={cn(
                    'flex size-8 cursor-pointer items-center justify-center rounded-full border border-border text-muted-foreground transition-[background-color,color,transform] hover:text-foreground active:scale-90 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring [&_svg]:size-4',
                    agentDocked && 'xl:bg-accent xl:text-foreground'
                  )}
                >
                  <PanelRight />
                </button>
              </div>
            </div>
            <div ref={scroller} className="min-h-0 min-w-0 flex-1 overflow-y-auto" data-app-scroll>
              <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
                <div key={pathname} className="animate-rise">
                  {children}
                </div>
              </div>
            </div>
            <StatusBar agentOpen={agentDocked} onToggleAgent={toggleAgent} />
          </div>
          {agentDocked ? (
            <Suspense fallback={null}>
              <AgentPanel
                onClose={() => setAgentDocked(false)}
                className="hidden w-[22rem] shrink-0 animate-rise overflow-hidden rounded-2xl border border-border bg-background shadow-soft xl:flex"
              />
            </Suspense>
          ) : null}
        </div>
      </SidebarInset>

      <CommandMenu />
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        section={settingsSection}
        onSection={setSettingsSection}
      />
      <Sheet open={agentSheet} onOpenChange={setAgentSheet}>
        <SheetContent side="right" className="w-[min(22rem,100vw)] gap-0 p-0 [&>button]:hidden">
          <SheetTitle className="sr-only">Probe agent</SheetTitle>
          <SheetDescription className="sr-only">
            The agent&apos;s latest run and a box to start a new one.
          </SheetDescription>
          <Suspense fallback={null}>
            <AgentPanel onClose={() => setAgentSheet(false)} className="h-full" />
          </Suspense>
        </SheetContent>
      </Sheet>
    </SidebarProvider>
  );
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex h-dvh items-center justify-center bg-background">
          <ProbeMark size={32} className="animate-pulse text-foreground" />
        </div>
      }
    >
      <AppShellInner>{children}</AppShellInner>
    </Suspense>
  );
}
