'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { type Address, encodeFunctionData, getAddress, isAddress } from 'viem';
import { useAccount } from 'wagmi';
import { forwarderAbi, machineAbi, nftAbi } from '@/lib/abis';
import { readClient } from '@/lib/client';
import { KNOWN_COLLECTIONS, type RoleName } from '@/lib/config';
import { fmt, parseIds, safeParse, short } from '@/lib/format';
import { getCollectionMeta, itemKey, type MachineData } from '@/lib/machine';
import { useTx } from './TxProvider';

type Check = { id: bigint; ok: boolean | null; why?: string };
type CollectionOption = { address: Address; name: string; inMachine: number };

/** Fixed list from config first, then any other collection currently found in the machine. */
function collectionOptions(data: MachineData): CollectionOption[] {
  const count = (a: string) => data.items.filter((i) => i.collection.toLowerCase() === a.toLowerCase()).length;
  const out: CollectionOption[] = KNOWN_COLLECTIONS.filter((c) => isAddress(c.address, { strict: false })).map((c) => ({ address: getAddress(c.address.toLowerCase()), name: c.name, inMachine: count(c.address) }));
  for (const c of Object.values(data.collections)) {
    if (!out.some((o) => o.address.toLowerCase() === c.address.toLowerCase())) out.push({ address: c.address, name: c.name, inMachine: count(c.address) });
  }
  return out;
}

function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function AddItems({ data, roles }: { data: MachineData; roles?: Record<RoleName, boolean> }) {
  const { address: account } = useAccount();
  const { send, toast } = useTx();
  const bb = data.buybackToken;
  const known = useMemo(() => collectionOptions(data), [data]);

  const [tier, setTier] = useState(0);
  const [colChoice, setColChoice] = useState<string>(known[0]?.address ?? 'custom');
  const [custom, setCustom] = useState('');
  const [idsText, setIdsText] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (colChoice !== 'custom' && !known.some((c) => c.address === colChoice)) setColChoice(known[0]?.address ?? 'custom');
  }, [known, colChoice]);

  const colAddr = colChoice === 'custom' ? custom.trim() : colChoice;
  const parsed = parseIds(useDebounced(idsText));
  const quantity = BigInt(/^\d+$/.test(qty) && qty !== '0' ? qty : '1');

  const check = useQuery({
    queryKey: ['addCheck', data.address, colAddr, account, parsed.ids.join(','), quantity.toString(), data.items.length],
    enabled: isAddress(colAddr) && parsed.ids.length > 0,
    queryFn: async () => {
      const col = await getCollectionMeta(getAddress(colAddr));
      const inMachine = new Set(data.items.map((i) => i.key));
      let approved: boolean | null = null;
      let results: (unknown | null)[] = [];
      if (account) {
        const [appr, res] = await Promise.all([
          readClient
            .readContract({ address: col.address, abi: nftAbi, functionName: 'isApprovedForAll', args: [account, data.address] })
            .catch(() => false),
          readClient.multicall({
            allowFailure: true,
            batchSize: 8192,
            contracts: parsed.ids.map((id) =>
              col.standard === 1
                ? ({ address: col.address, abi: nftAbi, functionName: 'balanceOf', args: [account, id] } as const)
                : ({ address: col.address, abi: nftAbi, functionName: 'ownerOf', args: [id] } as const),
            ),
          }),
        ]);
        approved = appr === true;
        results = res.map((r) => (r.status === 'success' ? r.result : null));
      }
      const rows: Check[] = parsed.ids.map((id, j) => {
        if (col.standard === 0 && inMachine.has(itemKey(col.address, id))) return { id, ok: false, why: 'already in machine' };
        if (!account) return { id, ok: null, why: 'connect wallet to verify' };
        const r = results[j];
        if (r === null || r === undefined) return { id, ok: false, why: 'does not exist' };
        if (col.standard === 1) return (r as bigint) >= quantity ? { id, ok: true } : { id, ok: false, why: `balance ${r}` };
        return (r as Address).toLowerCase() === account.toLowerCase() ? { id, ok: true } : { id, ok: false, why: `owned by ${short(r as string)}` };
      });
      return { col, approved, rows };
    },
  });

  const c = check.data;
  const bad = c?.rows.filter((r) => r.ok === false) ?? [];
  const canSubmit = !!account && !!c && parsed.ids.length > 0 && bad.length === 0 && c.approved === true && !busy;

  async function approve() {
    if (!c) return;
    setBusy(true);
    await send({
      label: `Approve machine for ${c.col.name}`,
      to: c.col.address,
      data: encodeFunctionData({ abi: nftAbi, functionName: 'setApprovalForAll', args: [data.address, true] }),
    });
    setBusy(false);
  }

  async function deposit() {
    if (!c) return;
    let p: bigint | null = null;
    if (price.trim()) {
      p = safeParse(price, bb.decimals);
      if (!p || p <= 0n) return toast('err', 'Price must be greater than 0');
    }
    const ids = parsed.ids;
    const q = c.col.standard === 1 ? quantity : 0n;
    setBusy(true);
    const ok = await send({
      label: `Deposit ${ids.length} ${c.col.name} → Tier ${tier}`,
      to: data.address,
      data: encodeFunctionData({
        abi: machineAbi,
        functionName: 'depositAssetsToPack',
        args: [BigInt(tier), ids.map((id) => ({ collection: c.col.address, standard: c.col.standard, erc1155Quantity: q, tokenId: id }))],
      }),
    });
    if (ok && p !== null) {
      if (ids.length === 1) {
        await send({
          label: `Set price ${fmt(p, bb.decimals)} ${bb.symbol} on #${ids[0]}`,
          to: data.address,
          data: encodeFunctionData({ abi: machineAbi, functionName: 'overrideBuybackBasePriceByNFT', args: [c.col.address, ids[0], p] }),
        });
      } else if (data.forwarder) {
        await send({
          label: `Set price ${fmt(p, bb.decimals)} ${bb.symbol} on ${ids.length} new items`,
          to: data.forwarder,
          data: encodeFunctionData({
            abi: forwarderAbi,
            functionName: 'batchOverrideBuybackBasePriceByNFT',
            args: [ids.map(() => data.address), ids.map(() => c.col.address), ids, ids.map(() => p!), false],
          }),
        });
      }
    }
    if (ok) {
      setIdsText('');
      setPrice('');
    }
    setBusy(false);
  }

  return (
    <div className="bd">
      {account && roles && !roles.DEPOSITOR && <div className="mb"><span className="chip warn">Your wallet lacks DEPOSITOR_ROLE</span></div>}
      <label className="field">
        <span>Tier</span>
        <select value={tier} onChange={(e) => setTier(Number(e.target.value))}>
          {data.tiers.map((t) => (
            <option key={t.id} value={t.id}>Tier {t.id} · {fmt(t.price, bb.decimals)} {bb.symbol} · {(t.ratio / 100).toFixed(2)}%</option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Collection</span>
        <select value={colChoice} onChange={(e) => setColChoice(e.target.value)}>
          {known.map((k) => (
            <option key={k.address} value={k.address}>
              {k.name} ({short(k.address)}){k.inMachine ? ` · ${k.inMachine} in machine` : ''}
            </option>
          ))}
          <option value="custom">Other collection…</option>
        </select>
      </label>
      {colChoice === 'custom' && (
        <label className="field">
          <span>Collection address</span>
          <input className="mono" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="0x…" spellCheck={false} />
        </label>
      )}
      <label className="field">
        <span>Token IDs</span>
        <textarea value={idsText} onChange={(e) => setIdsText(e.target.value)} placeholder={'7076, 8590 8594\n100-120'} />
      </label>
      {c?.col.standard === 1 && (
        <label className="field">
          <span>ERC1155 quantity per token</span>
          <input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
        </label>
      )}
      <label className="field">
        <span>Buyback price override (optional)</span>
        <div className="inline">
          <input value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Use tier price" />
          <span className="muted">{bb.symbol}</span>
        </div>
      </label>

      <div className="checks">
        {colChoice === 'custom' && custom && !isAddress(custom.trim()) && <div className="errtxt">Invalid collection address</div>}
        {!parsed.ids.length && !idsText.trim() && (
          <div className="muted">Enter token IDs, e.g. <code>7076, 8590</code> or ranges <code>100-120</code>.</div>
        )}
        {check.isFetching && <div className="muted">Checking ownership &amp; approval…</div>}
        {c && !check.isFetching && parsed.ids.length > 0 && (
          <>
            <div><b>{c.col.name}</b> · {c.col.standard === 1 ? 'ERC1155' : 'ERC721'} · {parsed.ids.length} token{parsed.ids.length > 1 ? 's' : ''}</div>
            {c.approved === true && <div className="okline">✓ Machine is approved to transfer this collection</div>}
            {c.approved === false && <div className="warnline">Machine is not approved for this collection. Approve it first</div>}
            {bad.length > 0 ? (
              <div className="errtxt">
                {bad.length} problem{bad.length > 1 ? 's' : ''}: {bad.slice(0, 12).map((r) => `#${r.id} (${r.why})`).join(', ')}
                {bad.length > 12 ? '…' : ''}
              </div>
            ) : (
              account && <div className="okline">✓ You hold all tokens</div>
            )}
            {parsed.ids.length > 50 && <div className="warnline">Large batch: if gas estimation fails, split it into smaller groups.</div>}
          </>
        )}
        {parsed.errors.length > 0 && <div className="errtxt">Ignored: {parsed.errors.join(', ')}</div>}
      </div>

      <div className="row">
        {account && c?.approved === false && (
          <button className="btn" disabled={busy} onClick={approve}>Approve collection</button>
        )}
        <button className="btn primary" disabled={!canSubmit} onClick={deposit}>Deposit items</button>
      </div>
      <p className="muted small note">
        NFTs are transferred from your connected wallet. Setting a price sends a second transaction after the deposit confirms.
      </p>
    </div>
  );
}
