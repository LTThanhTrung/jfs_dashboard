'use client';

import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from 'react';
import type { Address, Hex } from 'viem';
import { useAccount, useSendTransaction, useSwitchChain } from 'wagmi';
import { readClient } from '@/lib/client';
import { CHAIN_ID } from '@/lib/config';
import { errorMessage } from '@/lib/errors';
import { ExplorerTx } from './links';

export type TxStatus = 'simulating' | 'awaiting signature' | 'pending' | 'confirmed' | 'failed';
export type TxEntry = { id: number; label: string; status: TxStatus; hash?: Hex; error?: string; time: Date };
type Toast = { id: number; kind: 'ok' | 'err' | 'info'; content: ReactNode };
export type TxRequest = { label: string; to: Address; data: Hex; value?: bigint };

type Ctx = {
  send: (req: TxRequest) => Promise<boolean>;
  log: TxEntry[];
  toast: (kind: Toast['kind'], content: ReactNode, ms?: number) => void;
};
const TxContext = createContext<Ctx | null>(null);

export function useTx() {
  const ctx = useContext(TxContext);
  if (!ctx) throw new Error('useTx must be used within TxProvider');
  return ctx;
}

export function TxProvider({ children }: { children: ReactNode }) {
  const { address, chainId } = useAccount();
  const { sendTransactionAsync } = useSendTransaction();
  const { switchChainAsync } = useSwitchChain();
  const queryClient = useQueryClient();
  const [log, setLog] = useState<TxEntry[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);

  const toast = useCallback((kind: Toast['kind'], content: ReactNode, ms = 6000) => {
    const id = ++seq.current;
    setToasts((t) => [...t, { id, kind, content }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), ms);
  }, []);

  const update = (id: number, patch: Partial<TxEntry>) =>
    setLog((l) => l.map((e) => (e.id === id ? { ...e, ...patch } : e)));

  /**
   * Simulate with eth_call first (so missing roles / contract errors show as readable messages
   * before the wallet prompt), then sign with the connected wallet and wait for the receipt.
   * Resolves true on success, false on any failure (already surfaced to the user).
   */
  const send = useCallback(
    async ({ label, to, data, value = 0n }: TxRequest) => {
      if (!address) {
        toast('err', 'Connect a wallet first');
        return false;
      }
      const id = ++seq.current;
      setLog((l) => [{ id, label, status: 'simulating', time: new Date() }, ...l]);
      try {
        try {
          await readClient.call({ account: address, to, data, value });
        } catch (e) {
          throw new Error(`Simulation failed: ${errorMessage(e)}`);
        }
        if (chainId !== CHAIN_ID) await switchChainAsync({ chainId: CHAIN_ID });
        update(id, { status: 'awaiting signature' });
        const hash = await sendTransactionAsync({ to, data, value, chainId: CHAIN_ID });
        update(id, { status: 'pending', hash });
        const rc = await readClient.waitForTransactionReceipt({ hash, timeout: 180_000 });
        if (rc.status !== 'success') throw new Error('Transaction reverted');
        update(id, { status: 'confirmed' });
        toast('ok', <>✓ {label} confirmed · <ExplorerTx hash={hash} /></>, 8000);
        return true;
      } catch (e) {
        const msg = e instanceof Error && e.message.startsWith('Simulation failed') ? e.message : errorMessage(e);
        update(id, { status: 'failed', error: msg });
        toast('err', `✗ ${label}: ${msg}`, 10000);
        return false;
      } finally {
        queryClient.invalidateQueries();
      }
    },
    [address, chainId, sendTransactionAsync, switchChainAsync, queryClient, toast],
  );

  return (
    <TxContext.Provider value={{ send, log, toast }}>
      {children}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.content}
          </div>
        ))}
      </div>
    </TxContext.Provider>
  );
}
