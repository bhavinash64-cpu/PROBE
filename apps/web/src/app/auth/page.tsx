'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Laptop } from 'lucide-react';
import { toast } from 'sonner';

import { ProbeMark } from '@/components/probe/logo';
import { clearSignedOutFlag, saveOperatorSession } from '@/lib/probe/session';
import { cn } from '@/lib/utils';

export default function AuthPage() {
  const router = useRouter();
  const [tab, setTab] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      toast.error('Enter a valid email address.');
      return;
    }
    const resolvedName =
      tab === 'signup' && name.trim()
        ? name.trim()
        : cleanEmail.split('@')[0]?.replace(/[._-]/g, ' ') || 'Operator';
    clearSignedOutFlag();
    saveOperatorSession({
      name: resolvedName.charAt(0).toUpperCase() + resolvedName.slice(1),
      email: cleanEmail,
      mode: 'local',
      signedInAt: new Date().toISOString(),
    });
    toast.success(tab === 'signup' ? 'Workspace profile created' : `Welcome back, ${resolvedName}`);
    router.replace('/app');
  }

  function continueAsGuest() {
    clearSignedOutFlag();
    saveOperatorSession({
      name: 'Local Operator',
      email: 'local@probe.dev',
      mode: 'guest',
      signedInAt: new Date().toISOString(),
    });
    router.replace('/app');
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-6 py-12 text-foreground">
      <div className="w-full max-w-[380px] space-y-8">
        {/* Whisper-quiet brand header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="flex size-11 items-center justify-center rounded-xl border border-border bg-card shadow-soft">
            <ProbeMark size={22} accentDot className="text-foreground" />
          </div>
          <div>
            <h1 className="text-[24px] font-semibold tracking-tight text-foreground">
              {tab === 'signin' ? 'Welcome back' : 'Create your workspace'}
            </h1>
            <p className="mt-1 text-[13px] text-muted-foreground">
              Find what breaks before your users do.
            </p>
          </div>
        </div>

        {/* Mode toggle */}
        <div className="grid grid-cols-2 rounded-full border border-border bg-secondary/70 p-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('signin')}
            className={cn(
              'h-8 cursor-pointer rounded-full font-medium transition-all',
              tab === 'signin' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={() => setTab('signup')}
            className={cn(
              'h-8 cursor-pointer rounded-full font-medium transition-all',
              tab === 'signup' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            Sign up
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {tab === 'signup' && (
            <div className="space-y-1.5">
              <label htmlFor="auth-name" className="text-xs font-medium text-foreground">
                Name
              </label>
              <input
                id="auth-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="h-11 w-full rounded-xl border border-border bg-card px-3.5 text-sm text-foreground outline-hidden focus:border-primary transition-colors"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="text-xs font-medium text-foreground">
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              className="h-11 w-full rounded-xl border border-border bg-card px-3.5 text-sm text-foreground outline-hidden focus:border-primary transition-colors"
            />
          </div>

          <button
            type="submit"
            className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-foreground text-sm font-medium text-background hover:opacity-90 transition-opacity"
          >
            {tab === 'signin' ? 'Continue' : 'Create profile'}
            <ArrowRight className="size-4" />
          </button>
        </form>

        <div className="relative flex items-center">
          <div className="h-px flex-1 bg-border" />
          <span className="px-3 text-[11px] text-muted-foreground">or</span>
          <div className="h-px flex-1 bg-border" />
        </div>

        <button
          type="button"
          onClick={continueAsGuest}
          className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-card text-sm font-medium text-foreground hover:bg-secondary/70 transition-colors"
        >
          <Laptop className="size-4 text-muted-foreground" />
          Continue in Local Mode
        </button>

        <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
          Local workspace session only — cloud OAuth &amp; team billing are coming in a later release. No credentials leave your machine.
        </p>
      </div>
    </div>
  );
}
