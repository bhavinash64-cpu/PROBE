'use client';

import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { SettingsPanel, isSettingsSection } from '@/components/probe/settings-panel';

function SettingsInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tab = searchParams?.get('tab') ?? undefined;
  const section = isSettingsSection(tab) ? tab : 'appearance';

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <SettingsPanel
        section={section}
        onSection={(next) =>
          router.replace(next === 'appearance' ? '/app/settings' : `/app/settings?tab=${next}`)
        }
        className="overflow-hidden rounded-3xl border border-border md:min-h-[32rem]"
      />
    </div>
  );
}

export default function SettingsPage() {
  return (
    <Suspense fallback={<div className="py-12 text-center text-sm text-muted-foreground">Loading settings…</div>}>
      <SettingsInner />
    </Suspense>
  );
}
