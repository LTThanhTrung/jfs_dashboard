import { EXPLORER } from '@/lib/config';
import { short } from '@/lib/format';

export function ExplorerAddress({ address, label }: { address: string; label?: string }) {
  return (
    <a className="mono" href={`${EXPLORER}/address/${address}`} target="_blank" rel="noopener noreferrer">
      {label ?? short(address)}
    </a>
  );
}

export function ExplorerTx({ hash }: { hash: string }) {
  return (
    <a className="mono" href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noopener noreferrer">
      {short(hash)}
    </a>
  );
}
