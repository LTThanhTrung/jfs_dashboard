'use client';

import { useMemo, useState } from 'react';
import { encodeFunctionData } from 'viem';
import { useAccount } from 'wagmi';
import { useItemMeta } from '@/hooks/useMachine';
import { forwarderAbi, machineAbi } from '@/lib/abis';
import type { RoleName } from '@/lib/config';
import { fmt, safeParse, units } from '@/lib/format';
import type { Item, MachineData } from '@/lib/machine';
import { ExplorerAddress } from './links';
import { useTx } from './TxProvider';

const MAX_UINT96 = 2n ** 96n;

export function Inventory({ data, roles }: { data: MachineData; roles?: Record<RoleName, boolean> }) {
  const { send, toast } = useTx();
  const { isConnected } = useAccount();
  const bb = data.buybackToken;
  const [tierFilter, setTierFilter] = useState<'all' | number>('all');
  const [search, setSearch] = useState('');
  const [showImages, setShowImages] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<Map<string, string>>(new Map());
  const [bulkPrice, setBulkPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const meta = useItemMeta(data.items, showImages).data ?? {};

  const byKey = useMemo(() => new Map(data.items.map((i) => [i.key, i])), [data.items]);
  // drop selections / edits for items that left the machine
  const sel = new Set([...selected].filter((k) => byKey.has(k)));
  // drafts hold raw input text; pending = drafts that parse to a new, valid (> 0) price
  const pending = new Map<string, bigint>();
  const invalid = new Set<string>();
  for (const [k, v] of drafts) {
    const it = byKey.get(k);
    if (!it || v.trim() === '') continue;
    const p = safeParse(v, bb.decimals);
    if (p === null || p <= 0n || p >= MAX_UINT96) invalid.add(k);
    else if (p !== it.override) pending.set(k, p);
  }

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.items.filter((it) => {
      if (tierFilter !== 'all' && it.tierId !== tierFilter) return false;
      if (!q) return true;
      const col = data.collections[it.collection.toLowerCase()];
      return (
        it.tokenId.toString().includes(q) ||
        it.collection.toLowerCase().includes(q) ||
        (col?.name ?? '').toLowerCase().includes(q) ||
        (meta[it.key]?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [data, tierFilter, search, meta]);

  const allChecked = list.length > 0 && list.every((it) => sel.has(it.key));
  const toggleAll = () => {
    const next = new Set(sel);
    list.forEach((it) => (allChecked ? next.delete(it.key) : next.add(it.key)));
    setSelected(next);
  };
  const toggle = (k: string) => {
    const next = new Set(sel);
    if (next.has(k)) next.delete(k);
    else next.add(k);
    setSelected(next);
  };

  const onPriceInput = (it: Item, v: string) => setDrafts((d) => new Map(d).set(it.key, v));

  const applyBulk = () => {
    const p = safeParse(bulkPrice, bb.decimals);
    if (!p || p <= 0n) return toast('err', 'Enter a price greater than 0');
    const next = new Map(drafts);
    sel.forEach((k) => next.set(k, bulkPrice.trim()));
    setDrafts(next);
  };

  async function applyPrices() {
    if (invalid.size) return toast('err', `Fix ${invalid.size} invalid price(s) first — prices must be greater than 0`);
    const rows = [...pending].map(([k, price]) => ({ it: byKey.get(k)!, price }));
    if (!rows.length) return;
    setBusy(true);
    let ok: boolean;
    if (rows.length === 1) {
      const { it, price } = rows[0];
      ok = await send({
        label: `Set price #${it.tokenId} → ${fmt(price, bb.decimals)} ${bb.symbol}`,
        to: data.address,
        data: encodeFunctionData({ abi: machineAbi, functionName: 'overrideBuybackBasePriceByNFT', args: [it.collection, it.tokenId, price] }),
      });
    } else {
      if (!data.forwarder) {
        setBusy(false);
        return toast('err', 'This machine has no trusted forwarder for batch calls');
      }
      ok = await send({
        label: `Batch set ${rows.length} prices`,
        to: data.forwarder,
        data: encodeFunctionData({
          abi: forwarderAbi,
          functionName: 'batchOverrideBuybackBasePriceByNFT',
          args: [rows.map(() => data.address), rows.map((r) => r.it.collection), rows.map((r) => r.it.tokenId), rows.map((r) => r.price), false],
        }),
      });
    }
    if (ok) setDrafts(new Map());
    setBusy(false);
  }

  async function removeItems(items: Item[]) {
    if (!items.length) return;
    const byTier = new Map<number, Item[]>();
    items.forEach((it) => byTier.set(it.tierId, [...(byTier.get(it.tierId) ?? []), it]));
    const tiers = [...byTier.keys()];
    const msg = `Remove ${items.length} item${items.length > 1 ? 's' : ''} from ${tiers.map((t) => `Tier ${t}`).join(', ')}?\n\nNFTs are sent to your connected wallet (${tiers.length} transaction${tiers.length > 1 ? 's' : ''}).`;
    if (!window.confirm(msg)) return;
    setBusy(true);
    for (const [tierId, its] of byTier) {
      const ok = await send({
        label: `Remove ${its.length} item(s) from Tier ${tierId}`,
        to: data.address,
        data: encodeFunctionData({
          abi: machineAbi,
          functionName: 'withdrawAssetsFromPack',
          args: [BigInt(tierId), its.map((it) => ({ collection: it.collection, standard: it.standard, erc1155Quantity: it.erc1155Quantity, tokenId: it.tokenId }))],
        }),
      });
      if (!ok) break;
      const next = new Set(sel);
      its.forEach((it) => next.delete(it.key));
      setSelected(next);
    }
    setBusy(false);
  }

  const lacksOperator = isConnected && roles && !roles.OPERATOR;
  const lacksAdmin = isConnected && roles && !roles.DEFAULT_ADMIN;

  return (
    <div className="card">
      <div className="hd"><h2>Items in machine</h2></div>
      <div className="toolbar">
        <select value={String(tierFilter)} onChange={(e) => setTierFilter(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
          <option value="all">All tiers</option>
          {data.tiers.map((t) => (
            <option key={t.id} value={t.id}>Tier {t.id} · {fmt(t.price, bb.decimals)} {bb.symbol}</option>
          ))}
        </select>
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, collection or token ID" />
        <label><input type="checkbox" checked={showImages} onChange={(e) => setShowImages(e.target.checked)} /> Images</label>
      </div>

      {sel.size > 0 && (
        <div className="actbar selBar">
          <b>{sel.size} selected</b>
          <div className="inline">
            <input value={bulkPrice} onChange={(e) => setBulkPrice(e.target.value)} placeholder="Price" style={{ width: 110 }} />
            <button className="btn sm" onClick={applyBulk}>Set price for selected</button>
          </div>
          <button className="btn danger sm" disabled={busy} onClick={() => removeItems([...sel].map((k) => byKey.get(k)!))}>Remove selected</button>
          <button className="btn ghost sm" onClick={() => setSelected(new Set())}>Clear</button>
          {lacksAdmin && <span className="hint">Removing items needs DEFAULT_ADMIN_ROLE</span>}
        </div>
      )}
      {(pending.size > 0 || invalid.size > 0) && (
        <div className="actbar editBar">
          <b>{pending.size} price change{pending.size === 1 ? '' : 's'} pending</b>
          {invalid.size > 0 && <span className="hint">{invalid.size} invalid (must be &gt; 0)</span>}
          <span className="muted small">{pending.size > 1 ? 'Sent as one batch tx via the trusted forwarder.' : 'Sent directly to the machine.'}</span>
          {lacksOperator && <span className="hint">Your wallet lacks OPERATOR_ROLE</span>}
          <div className="push">
            <button className="btn ghost sm" onClick={() => setDrafts(new Map())}>Discard</button>
            <button className="btn primary sm" disabled={busy || !pending.size} onClick={applyPrices}>Apply prices</button>
          </div>
        </div>
      )}

      <div className="tablewrap">
        <table className="invTable">
          <thead>
            <tr>
              <th style={{ width: 34 }}><input type="checkbox" checked={allChecked} onChange={toggleAll} /></th>
              <th>Item</th><th>Tier</th><th className="num">Tier price</th><th className="num">Override</th><th>New buyback price</th><th />
            </tr>
          </thead>
          <tbody>
            {!list.length && (
              <tr><td colSpan={7} className="empty">No items{data.items.length ? ' match the filter' : ' in the machine'}.</td></tr>
            )}
            {list.map((it) => {
              const col = data.collections[it.collection.toLowerCase()];
              const m = meta[it.key];
              const tier = data.tiers[it.tierId];
              const draft = drafts.get(it.key);
              const cur = it.override > 0n ? units(it.override, bb.decimals) : '';
              return (
                <tr key={it.key} className={sel.has(it.key) ? 'sel' : ''}>
                  <td><input type="checkbox" checked={sel.has(it.key)} onChange={() => toggle(it.key)} /></td>
                  <td>
                    <div className="thumbcell">
                      {showImages && (
                        <div className="thumb">
                          {(col?.symbol || col?.name || '').slice(0, 4)}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          {m?.image && <img src={m.image} alt="" loading="lazy" onError={(e) => e.currentTarget.remove()} />}
                        </div>
                      )}
                      <div>
                        <div className="iname">{m?.name || `${col?.name ?? 'NFT'} #${it.tokenId}`}</div>
                        <div className="small muted">
                          <ExplorerAddress address={it.collection} label={col?.name} /> · #{it.tokenId.toString()}
                          {it.standard === 1 && ` · ERC1155 ×${it.erc1155Quantity}`}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td><span className="chip">Tier {it.tierId}</span></td>
                  <td className="num muted">{fmt(tier.price, bb.decimals)}</td>
                  <td className="num">{it.override > 0n ? fmt(it.override, bb.decimals) : <span className="muted">—</span>}</td>
                  <td>
                    <div className={`priceIn ${invalid.has(it.key) ? 'invalid' : pending.has(it.key) ? 'dirty' : ''}`}>
                      <input
                        inputMode="decimal"
                        value={draft ?? cur}
                        placeholder={units(tier.price, bb.decimals)}
                        onChange={(e) => onPriceInput(it, e.target.value)}
                      />
                      <span>{bb.symbol}</span>
                    </div>
                  </td>
                  <td className="right">
                    <button className="btn ghost sm" disabled={busy} onClick={() => removeItems([it])}>Remove</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
