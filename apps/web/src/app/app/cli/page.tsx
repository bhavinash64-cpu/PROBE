'use client';

import { BookOpen, GitBranch, Laptop, Lock, Settings2, Workflow } from 'lucide-react';
import { toast } from 'sonner';

import { CodeBlock, PageHeader, Panel } from '@/components/probe/primitives';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TerminalDemo } from '@/components/probe/terminal-demo';

const INSTALL = [
  { id: 'npm', command: 'npm install -g @probe/cli' },
  { id: 'pnpm', command: 'pnpm add -g @probe/cli' },
  { id: 'bun', command: 'bun add -g @probe/cli' },
];

const EXAMPLES = [
  { label: 'Scan a local dev server', code: 'probe scan http://localhost:3000' },
  { label: 'Mobile only, fail the build on high or critical issues', code: 'probe scan http://localhost:3000 --device mobile --fail-on high' },
  { label: 'Write a report file for CI', code: 'probe scan https://staging.your-app.com --output probe-report.json' },
];

const DOCS = [
  { title: 'Quickstart', body: 'Install, authenticate and run a first scan.', icon: BookOpen },
  { title: 'Command reference', body: 'Every command and flag.', icon: Settings2 },
  { title: 'CI integration', body: 'Run Probe on every pull request.', icon: Workflow },
  { title: 'Configuration file', body: 'Share scan settings with your team.', icon: GitBranch },
];

export default function CliPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="CLI" description="Run Probe from your terminal against localhost, preview deployments or CI builds." />
      <p className="rounded-lg border border-dashed border-border bg-surface px-4 py-3 text-xs text-muted-foreground">
        <span className="font-medium text-foreground">Preview of the CLI.</span> The package ships with the private beta. Commands and output below show the planned interface.
      </p>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <Panel className="p-5">
            <h2 className="text-sm font-semibold">1. Install</h2>
            <Tabs defaultValue="npm" className="mt-3">
              <TabsList>
                {INSTALL.map((i) => <TabsTrigger key={i.id} value={i.id}>{i.id}</TabsTrigger>)}
              </TabsList>
              {INSTALL.map((i) => (
                <TabsContent key={i.id} value={i.id}><CodeBlock code={i.command} label="Terminal" /></TabsContent>
              ))}
            </Tabs>
          </Panel>

          <Panel className="p-5">
            <h2 className="text-sm font-semibold">2. Run a scan</h2>
            <div className="mt-3 space-y-4">
              {EXAMPLES.map((e) => (
                <div key={e.code}>
                  <p className="mb-1.5 text-xs text-muted-foreground">{e.label}</p>
                  <CodeBlock code={e.code} label="Terminal" />
                </div>
              ))}
            </div>
          </Panel>
        </div>

        <div className="min-w-0 space-y-6">
          <TerminalDemo />
          <Panel className="p-5">
            <h2 className="text-sm font-semibold">How local scanning works</h2>
            <ul className="mt-3 space-y-4 text-sm">
              <li className="flex gap-3">
                <Laptop className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <p className="text-muted-foreground"><span className="font-medium text-foreground">The browser runs on your machine.</span> The CLI launches a headless browser locally, so it can reach localhost and private networks that a hosted scanner cannot.</p>
              </li>
              <li className="flex gap-3">
                <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <p className="text-muted-foreground"><span className="font-medium text-foreground">You choose what leaves it.</span> Findings are written to a local report file. Uploading a report to your Probe workspace is a separate, explicit step.</p>
              </li>
              <li className="flex gap-3">
                <Workflow className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <p className="text-muted-foreground"><span className="font-medium text-foreground">Built for pipelines.</span> A non-zero exit code when issues exceed your threshold lets CI block a release.</p>
              </li>
            </ul>
          </Panel>
        </div>
      </div>

      <section>
        <h2 className="text-sm font-semibold">Documentation</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {DOCS.map((d) => (
            <Button
              key={d.title}
              variant="outline"
              className="h-auto flex-col items-start gap-1 whitespace-normal p-4 text-left"
              onClick={() => toast.info(`${d.title} isn't published yet`, { description: 'Documentation goes live with the private beta.' })}
            >
              <span className="flex w-full items-center gap-2 text-sm font-medium">
                <d.icon className="text-muted-foreground" /> {d.title}
                <span className="ml-auto rounded border border-dashed border-border px-1.5 py-0.5 text-[10px] font-normal text-muted-foreground">Soon</span>
              </span>
              <span className="text-xs font-normal text-muted-foreground">{d.body}</span>
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}
