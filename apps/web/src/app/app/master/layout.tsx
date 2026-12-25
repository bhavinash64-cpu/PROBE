import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import { getMasterSession } from '@/lib/server/master-auth';

export const dynamic = 'force-dynamic';

export default async function MasterLayout({ children }: { children: ReactNode }) {
  const session = await getMasterSession();
  if (!session) {
    redirect('/master');
  }
  return <>{children}</>;
}
