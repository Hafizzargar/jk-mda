'use client';

import { Suspense } from 'react';
import { AiDraftsWorkspace } from '@/components/newsroom/AiDraftsWorkspace';

export default function AIDraftsApprovalPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center p-8 text-sm text-slate-400 font-mono">
          Loading AI Queue &amp; History...
        </div>
      }
    >
      <AiDraftsWorkspace defaultTab="latest" />
    </Suspense>
  );
}
