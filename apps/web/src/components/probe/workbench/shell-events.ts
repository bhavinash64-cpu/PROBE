import { useEffect } from "react";

/** Lets any part of the workbench ask the shell to open search, settings or the agent panel. */
export type ShellEvent = "command" | "agent" | "settings";

export function emitShell(name: ShellEvent, detail?: string) {
  window.dispatchEvent(new CustomEvent(`probe:${name}`, { detail }));
}

export function useShellEvent(name: ShellEvent, handler: (detail?: string) => void) {
  useEffect(() => {
    const listener = (e: Event) => handler(e instanceof CustomEvent && typeof e.detail === "string" ? e.detail : undefined);
    window.addEventListener(`probe:${name}`, listener);
    return () => window.removeEventListener(`probe:${name}`, listener);
  }, [name, handler]);
}
