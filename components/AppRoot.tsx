'use client';

import { TantoProvider } from '@sky-mavis/tanto-widget';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { WagmiProvider } from 'wagmi';
import { CHAIN_ID } from '@/lib/config';
import { wagmiConfig } from '@/lib/wagmi';
import Dashboard from './Dashboard';
import { TxProvider } from './TxProvider';

export default function AppRoot() {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <TantoProvider theme="dark" config={{ initialChainId: CHAIN_ID, hideConnectSuccessPrompt: true }}>
          <TxProvider>
            <Dashboard />
          </TxProvider>
        </TantoProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
