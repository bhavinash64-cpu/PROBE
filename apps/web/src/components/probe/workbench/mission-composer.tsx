"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUp, ChevronDown, Globe, Layers, ListChecks, Plus } from "lucide-react";

import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CATEGORIES, CATEGORY_FLAG, CATEGORY_LABEL, DEPTHS } from "@/lib/probe/constants";
import { stripScheme } from "@/lib/probe/format";
import type { CategoryKey, ScanDepth } from "@/lib/probe/types";
import { validateScanUrl } from "@/lib/probe/url";
import { cn } from "@/lib/utils";

const chip =
  "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring data-[state=open]:bg-accent data-[state=open]:text-foreground [&_svg]:size-3.5";

/** The "tell the agent what to check" box. The large version also picks depth and which areas to check. */
export function MissionComposer({ size = "sm", suggestions = [], className }: { size?: "sm" | "lg"; suggestions?: string[]; className?: string }) {
  const id = useId();
  const router = useRouter();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [depth, setDepth] = useState<ScanDepth>("standard");
  const [areas, setAreas] = useState<CategoryKey[]>(CATEGORIES);
  const large = size === "lg";

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const result = validateScanUrl(value);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const flags = `dm${CATEGORIES.filter((c) => areas.includes(c)).map((c) => CATEGORY_FLAG[c]).join("")}`;
    router.push(`/app/live?url=${encodeURIComponent(result.url)}&flags=${encodeURIComponent(flags)}&depth=${encodeURIComponent(depth)}`);
  };

  const toggleArea = (key: CategoryKey) => setAreas((prev) => (prev.includes(key) ? (prev.length > 1 ? prev.filter((k) => k !== key) : prev) : [...prev, key]));

  const field = (
    <>
      <label htmlFor={id} className="sr-only">
        Website address to check
      </label>
      <input
        id={id}
        value={value}
        onChange={(e) => {
          setValue(e.target.value);
          setError(null);
        }}
        inputMode="url"
        autoComplete="url"
        spellCheck={false}
        placeholder={large ? "Paste a site address and Probe gets to work…" : "Paste a site address…"}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn("min-w-0 flex-1 bg-transparent outline-hidden placeholder:text-muted-foreground", large ? "text-base" : "text-sm")}
      />
    </>
  );
  const send = (
    <button
      type="submit"
      aria-label="Start checking this site"
      className={cn(
        "flex shrink-0 cursor-pointer items-center justify-center rounded-full bg-primary text-primary-foreground transition-transform hover:scale-105 active:scale-90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
        large ? "size-9" : "size-8",
        !value.trim() && "opacity-50",
      )}
    >
      <ArrowUp className="size-4" />
    </button>
  );

  return (
    <div className={className}>
      <form onSubmit={submit} noValidate>
        {large ? (
          <div className="rounded-3xl bg-border p-px text-left shadow-lift transition-shadow focus-within:border-glow">
            <div className="glass rounded-[calc(var(--radius-3xl)-1px)] bg-card">
              <div className="flex items-center gap-3 px-4 pt-4 pb-2">
                <Globe className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                {field}
              </div>
              <div className="flex items-center gap-1 px-2.5 pb-2.5">
                <Link href={value ? `/app/new-scan?url=${encodeURIComponent(value)}` : "/app/new-scan"} className={chip} aria-label="All scan options">
                  <Plus />
                </Link>
                <DropdownMenu>
                  <DropdownMenuTrigger className={chip}>
                    <Layers /> {DEPTHS.find((d) => d.value === depth)?.label} <ChevronDown className="opacity-60" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-64">
                    <DropdownMenuLabel>How deep to go</DropdownMenuLabel>
                    <DropdownMenuRadioGroup value={depth} onValueChange={(v) => setDepth(DEPTHS.find((d) => d.value === v)?.value ?? "standard")}>
                      {DEPTHS.map((d) => (
                        <DropdownMenuRadioItem key={d.value} value={d.value} className="items-start">
                          <span>
                            <span className="block text-sm">{d.label}</span>
                            <span className="block text-xs text-muted-foreground">{d.hint}</span>
                          </span>
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger className={chip}>
                    <ListChecks /> <span className="hidden sm:inline">{areas.length === CATEGORIES.length ? "All checks" : `${areas.length} of ${CATEGORIES.length} checks`}</span>
                    <span className="sm:hidden">{areas.length}/{CATEGORIES.length}</span> <ChevronDown className="opacity-60" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56">
                    <DropdownMenuLabel>What to check</DropdownMenuLabel>
                    {CATEGORIES.map((key) => (
                      <DropdownMenuCheckboxItem key={key} checked={areas.includes(key)} onCheckedChange={() => toggleArea(key)} onSelect={(e) => e.preventDefault()}>
                        {CATEGORY_LABEL[key]}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <span className="ml-auto">{send}</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-border p-px shadow-soft transition-shadow focus-within:border-glow focus-within:shadow-lift">
            <div className="flex h-11 items-center gap-2 rounded-[calc(var(--radius-2xl)-1px)] bg-card pl-3 pr-1.5">
              <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              {field}
              {send}
            </div>
          </div>
        )}
        {error ? (
          <p id={`${id}-error`} role="alert" className="mt-2 text-left text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </form>
      {large && suggestions.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          {suggestions.map((url) => (
            <button
              key={url}
              type="button"
              onClick={() => {
                setValue(url);
                setError(null);
              }}
              className="glass cursor-pointer rounded-full border border-border px-3 py-1 font-mono text-xs text-muted-foreground transition-[color,border-color,transform] hover:-translate-y-0.5 hover:border-primary/40 hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring"
            >
              {stripScheme(url)}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
