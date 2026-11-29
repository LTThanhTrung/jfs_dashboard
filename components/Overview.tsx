'use client';

import { fmt, fmtDuration } from '@/lib/format';
import type { MachineData } from '@/lib/machine';

function Stat({ label, value, sub }: { label: string; value: React.ReactNode; sub?: React.ReactNode }) {
  return (
    <div className="stat">
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

export function Stats({ data }: { data: MachineData }) {
  const { pack, tiers, items, paymentToken: pay, buybackToken: bb } = data;
  const ev = tiers.reduce((a, t) => a + t.price * BigInt(t.ratio), 0n) / 10000n;
  const rtp = pack.unitPrice ? Number((ev * 10000n) / pack.unitPrice) / 100 : 0;
  const act = new Date(pack.activationTime * 1000);
  const status = data.paused ? (
    <span className="chip err">Paused</span>
  ) : act > new Date() ? (
    <span className="chip warn">Not active yet</span>
  ) : (
    <span className="chip ok">Live</span>
  );
  return (
    <div className="stats">
      <Stat label="Spin price" value={<>{fmt(pack.unitPrice, pay.decimals)} <small>{pay.symbol}</small></>} />
      <Stat label="Status" value={status} sub={`Activation ${act.toLocaleString()}`} />
      <Stat label="Items in machine" value={items.length} sub={`${tiers.length} tiers`} />
      <Stat
        label="Expected payout / spin"
        value={<>{fmt(ev, bb.decimals, 2)} <small>{bb.symbol}</small></>}
        sub={`${rtp.toFixed(2)}% of spin price`}
      />
      <Stat
        label="Buyback"
        value={pack.buybackEnabled ? `${pack.buybackStartRatio / 100}% → ${pack.buybackEndRatio / 100}%` : 'Disabled'}
        sub={pack.buybackEnabled ? `expires after ${fmtDuration(pack.buybackExpiration)}` : undefined}
      />
    </div>
  );
}

export function TierTable({ data }: { data: MachineData }) {
  const bb = data.buybackToken;
  return (
    <div className="card">
      <div className="hd"><h2>Reward tiers</h2></div>
      <table className="tierTable">
        <thead>
          <tr><th>Tier</th><th className="num">Price</th><th className="num">Odds</th><th /><th className="num">Stock</th></tr>
        </thead>
        <tbody>
          {data.tiers.map((t) => {
            const n = data.items.filter((i) => i.tierId === t.id).length;
            const cls = n === 0 && t.ratio > 0 ? 'err' : n < 3 ? 'warn' : 'ok';
            return (
              <tr key={t.id}>
                <td>Tier {t.id}</td>
                <td className="num">{fmt(t.price, bb.decimals)} {bb.symbol}</td>
                <td className="num">{(t.ratio / 100).toFixed(2)}%</td>
                <td><div className="bar"><span style={{ width: `${Math.max(0.5, t.ratio / 100)}%` }} /></div></td>
                <td className="num"><span className={`chip ${cls}`}>{n} item{n === 1 ? '' : 's'}</span></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
