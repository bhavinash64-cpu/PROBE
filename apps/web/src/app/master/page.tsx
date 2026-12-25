'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, KeyRound, Loader2, Lock, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';

import { ProbeLogo } from '@/components/probe/logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function MasterUnlockPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [passcode, setPasscode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/master/auth', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { authenticated?: boolean }) => {
        if (d.authenticated) {
          router.replace('/app/master');
          return;
        }
        setChecking(false);
      })
      .catch(() => setChecking(false));
  }, [router]);

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!passcode.trim()) {
      setError('Enter your founder master passcode.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/master/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), passcode: passcode.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as { authenticated?: boolean; message?: string };
      if (!res.ok || !json.authenticated) {
        setError(json.message ?? 'Invalid founder passcode.');
        return;
      }
      window.dispatchEvent(new Event('probe-master-changed'));
      toast.success('Founder Master Console unlocked');
      router.replace('/app/master');
    } catch {
      setError('Network error while verifying credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-[400px] space-y-6 rounded-2xl border border-border-strong/75 milky-glass p-7 shadow-lift">
        <div className="flex items-center justify-between">
          <ProbeLogo size={22} />
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/80 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <Lock className="size-3 text-primary" /> Founder Vault
          </span>
        </div>

        <div className="space-y-1.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-foreground">
            Master Console Access
          </h1>
          <p className="text-[13px] text-muted-foreground leading-relaxed">
            Private telemetry for member counts, Neon PG usage, multi-key AI pools, token spend, and live errors.
          </p>
        </div>

        <form onSubmit={(e) => void handleUnlock(e)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="master-email" className="text-xs font-medium">
              Founder Email
            </Label>
            <Input
              id="master-email"
              type="email"
              required
              autoComplete="email"
              placeholder="founder@domain.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="h-10 font-mono text-xs"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="master-passcode" className="text-xs font-medium">
              Master Passcode
            </Label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground" />
              <Input
                id="master-passcode"
                type="password"
                required
                autoFocus
                autoComplete="current-password"
                placeholder="Enter secret master passcode"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                className="h-10 pl-9 font-mono text-xs"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}

          <Button type="submit" disabled={submitting} className="w-full h-10 rounded-full gap-2">
            {submitting ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
            <span>{submitting ? 'Verifying…' : 'Unlock Master Console'}</span>
            {!submitting && <ArrowRight className="size-3.5" />}
          </Button>
        </form>

        <p className="text-center font-mono text-[10.5px] text-muted-foreground">
          Protected by HMAC-SHA256 HttpOnly session · Rate-limited 5 tries / 15m
        </p>
      </div>
    </div>
  );
}
