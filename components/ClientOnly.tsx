'use client';

import dynamic from 'next/dynamic';

// Wallet SDKs touch `window` at import time, so the whole app renders client-side only.
const AppRoot = dynamic(() => import('./AppRoot'), {
  ssr: false,
  loading: () => <div className="boot">Loading…</div>,
});

export default function ClientOnly() {
  return <AppRoot />;
}
