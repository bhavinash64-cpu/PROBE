import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const STEPS = [
  { browser: "Chrome or Edge on Windows and Mac", how: "Open this app's published address, then choose the install icon at the right end of the address bar, or the browser menu → “Install Probe”." },
  { browser: "Safari on Mac", how: "Open this app's published address, then choose File → “Add to Dock”." },
];

/** Installs Probe as a desktop app with its own window and icon. Hidden once installed. */
export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [help, setHelp] = useState(false);

  useEffect(() => {
    setInstalled(window.matchMedia("(display-mode: standalone), (display-mode: window-controls-overlay)").matches);
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
      toast.success("Probe is installed. Open it from your dock or Start menu.");
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  const install = async () => {
    if (!prompt) {
      setHelp(true);
      return;
    }
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (choice.outcome === "accepted") setPrompt(null);
  };

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={() => void install()} className="hidden md:inline-flex">
        <Download /> Install app
      </Button>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Install Probe on your computer</DialogTitle>
            <DialogDescription>Probe installs from your browser. It then opens in its own window with its own icon, like any other app.</DialogDescription>
          </DialogHeader>
          <ul className="space-y-3">
            {STEPS.map((s) => (
              <li key={s.browser} className="rounded-lg border border-border bg-muted/40 p-3">
                <p className="text-sm font-medium">{s.browser}</p>
                <p className="mt-1 text-sm text-muted-foreground">{s.how}</p>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">Installing isn't available inside an embedded preview. Open the app in its own browser tab first.</p>
        </DialogContent>
      </Dialog>
    </>
  );
}
