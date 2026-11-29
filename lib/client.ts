import { createPublicClient, http } from 'viem';
import { ronin } from 'viem/chains';
import { RPC_URL } from './config';

const STORAGE_KEY = 'jin.rpc';

/** Read RPC: ?rpc= query param > saved override > env > public endpoint. */
export function getReadRpcUrl(): string {
  if (typeof window === 'undefined') return RPC_URL;
  const q = new URLSearchParams(window.location.search).get('rpc');
  if (q) return q;
  try {
    return window.localStorage.getItem(STORAGE_KEY) || RPC_URL;
  } catch {
    return RPC_URL;
  }
}

export function setReadRpcUrl(url: string | null) {
  try {
    if (url) window.localStorage.setItem(STORAGE_KEY, url);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {}
}

// The public Ronin RPC rejects JSON-RPC batches of more than 3 calls, so HTTP batching stays off
// and bulk reads go through Multicall3 instead.
export const readClient = createPublicClient({
  chain: ronin,
  transport: http(getReadRpcUrl(), { batch: false, retryCount: 3, retryDelay: 400 }),
  batch: { multicall: false },
});

export type ReadClient = typeof readClient;
