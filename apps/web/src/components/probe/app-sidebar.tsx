"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, FolderKanban, History, Keyboard, LayoutDashboard, Monitor, Moon, Plus, ScanSearch, Search, Settings, Sparkles, Sun, Terminal, User } from "lucide-react";

import { Logo, LogoMark } from "@/components/probe/logo";
import { emitShell } from "@/components/probe/workbench/shell-events";
import { useTheme, type Theme } from "@/components/theme-provider";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarRail, useSidebar } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

export const NAV_ITEMS = [
  { title: "Overview", to: "/app", icon: LayoutDashboard },
  { title: "New Scan", to: "/app/new-scan", icon: ScanSearch },
  { title: "Projects", to: "/app/projects", icon: FolderKanban },
  { title: "Scan History", to: "/app/history", icon: History },
  { title: "CLI", to: "/app/cli", icon: Terminal },
  { title: "Settings", to: "/app/settings", icon: Settings },
] as const;

const THEMES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

const round =
  "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-[background-color,transform,box-shadow] duration-200 active:scale-90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring [&_svg]:size-4";

export function ThemeSwitcher({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className={cn("inline-flex items-center gap-0.5 rounded-full border border-border bg-background p-0.5", className)}>
      {THEMES.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          aria-label={`${label} theme`}
          title={label}
          onClick={() => setTheme(value)}
          className={cn(
            "flex h-6 flex-1 cursor-pointer items-center justify-center rounded-full px-2 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring",
            theme === value && "bg-accent text-foreground",
          )}
        >
          <Icon className="size-3.5" />
        </button>
      ))}
    </div>
  );
}

export function AppSidebar() {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const pathname = usePathname() ?? "/app";
  const { theme, setTheme } = useTheme();
  const close = () => setOpenMobile(false);

  const isActive = (to: string) => (to === "/app" ? pathname === "/app" || pathname === "/app/" : pathname.startsWith(to));
  const reportActive = pathname.startsWith("/app/reports");
  const scanActive = isActive("/app/new-scan") || pathname.startsWith("/app/live");

  return (
    <Sidebar collapsible="icon" className="border-none">
      <SidebarHeader className="app-drag h-10 justify-center px-3 select-none" style={collapsed ? undefined : { paddingLeft: "max(0.75rem, env(titlebar-area-x, 0px))" }}>
        <Link href="/app" onClick={close} className="app-no-drag flex w-fit items-center rounded-md focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring" aria-label="Probe overview">
          {collapsed ? <LogoMark /> : <Logo />}
        </Link>
      </SidebarHeader>

      <div className={cn("flex gap-1.5 px-2 pt-1.5", collapsed && "flex-col items-center")}>
        <button
          type="button"
          onClick={() => {
            close();
            emitShell("command");
          }}
          aria-label="Search"
          className={cn(round, "bg-sidebar-accent text-muted-foreground hover:text-foreground", !collapsed && "w-auto min-w-0 flex-1 justify-start gap-2 px-3.5 text-sm")}
        >
          <Search />
          {collapsed ? null : (
            <>
              <span className="flex-1 text-left">Search</span>
              <kbd className="font-mono text-[10px] opacity-70">⌘K</kbd>
            </>
          )}
        </button>
        <Link href="/app/new-scan" onClick={close} aria-label="New scan" title="New scan (N)" className={cn(round, "bg-foreground text-background shadow-soft hover:scale-105", scanActive && "ring-2 ring-primary ring-offset-2 ring-offset-sidebar")}>
          <Plus />
        </Link>
      </div>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu className="gap-0.5">
              {NAV_ITEMS.filter((item) => item.to !== "/app/new-scan" && item.to !== "/app/settings").map((item) => {
                const active = isActive(item.to) || (item.to === "/app/history" && reportActive);
                return (
                  <SidebarMenuItem key={item.to}>
                    <SidebarMenuButton asChild isActive={active} tooltip={item.title} className="h-9 rounded-xl px-2.5 transition-colors data-[active=true]:shadow-soft">
                      <Link href={item.to} onClick={close}>
                        <item.icon />
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className={cn("flex-row items-center gap-1.5 p-2", collapsed && "flex-col")}>
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Account and settings" className={cn(round, "border border-sidebar-border bg-background text-muted-foreground hover:text-foreground data-[state=open]:text-foreground data-[state=open]:shadow-lift")}>
            <User />
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-64 rounded-2xl p-1.5">
            <DropdownMenuLabel className="flex items-center gap-3 font-normal">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">D</span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">Demo workspace</span>
                <span className="block truncate text-xs text-muted-foreground">Not signed in</span>
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => emitShell("settings")}>
              <Settings /> Settings <DropdownMenuShortcut>Ctrl+,</DropdownMenuShortcut>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => emitShell("settings", "app")}>
              <Keyboard /> Keyboard shortcuts
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Theme</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(THEMES.find((t) => t.value === v)?.value ?? "system")}>
              {THEMES.map((t) => (
                <DropdownMenuRadioItem key={t.value} value={t.value} onSelect={(e) => e.preventDefault()}>
                  {t.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <div data-web-only>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/">
                  <ArrowUpRight /> Back to website
                </Link>
              </DropdownMenuItem>
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
        {collapsed ? null : <span className="flex-1 truncate px-1 text-xs text-muted-foreground">Demo workspace</span>}
        <button
          type="button"
          onClick={() => {
            close();
            emitShell("agent");
          }}
          aria-label="Show or hide the agent"
          title="Agent (⌘J)"
          className={cn(round, "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground")}
        >
          <Sparkles />
        </button>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
