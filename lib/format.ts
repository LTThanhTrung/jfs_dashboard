import { formatUnits, parseUnits } from 'viem';

export const short = (a?: string | null) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '');

/** Human amount with thousands separators, trimmed to `max` decimals. */
export function fmt(v: bigint, decimals = 18, max = 4) {
  const [i, f = ''] = formatUnits(v, decimals).split('.');
  const ff = f.slice(0, max).replace(/0+$/, '');
  return BigInt(i).toLocaleString('en-US') + (ff ? `.${ff}` : '');
}

/** Plain decimal string suitable for an input field (no separators). */
export const units = (v: bigint, decimals = 18) => formatUnits(v, decimals);

export function safeParse(v: string, decimals = 18): bigint | null {
  const s = v.trim();
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') return null;
  try {
    return parseUnits(s, decimals);
  } catch {
    return null;
  }
}

export function fmtDuration(seconds: number) {
  if (seconds % 86400 === 0) return `${seconds / 86400}d`;
  if (seconds % 3600 === 0) return `${seconds / 3600}h`;
  return `${Math.round(seconds / 60)}m`;
}

/** Parse "7076, 8590 8594\n100-120" into unique token ids. */
export function parseIds(text: string) {
  const out: bigint[] = [];
  const errors: string[] = [];
  for (const tok of text.split(/[\s,;]+/).filter(Boolean)) {
    const range = tok.match(/^(\d+)-(\d+)$/);
    if (range) {
      const a = BigInt(range[1]);
      const b = BigInt(range[2]);
      if (b < a || b - a > 500n) {
        errors.push(tok);
        continue;
      }
      for (let x = a; x <= b; x++) out.push(x);
    } else if (/^\d+$/.test(tok)) out.push(BigInt(tok));
    else errors.push(tok);
  }
  const ids = [...new Set(out.map(String))].map(BigInt);
  return { ids, errors };
}

export const ipfs = (u: string) =>
  u.startsWith('ipfs://') ? `https://ipfs.io/ipfs/${u.slice(7).replace(/^ipfs\//, '')}` : u;
