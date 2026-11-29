'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { type Address, encodeFunctionData, getAddress, isAddress, parseEther } from 'viem';
import { useAccount } from 'wagmi';
import { erc20Abi, machineAbi } from '@/lib/abis';
import { readClient } from '@/lib/client';
import { NATIVE, type RoleName, WRON } from '@/lib/config';
import { fmt, safeParse, short, units } from '@/lib/format';
import { getTokenMeta, type MachineData } from '@/lib/machine';
import { useTx } from './TxProvider';

const GAS_BUFFER = parseEther('0.05');

export function Funds({ data, roles }: { data: MachineData; roles?: Record<RoleName, boolean> }) {
  const { address: account } = useAccount();
  const { send, toast } = useTx();
  const [choice, setChoice] = useState<string>(NATIVE);
  const [custom, setCustom] = useState('');
  const [depAmt, setDepAmt] = useState('');
  const [wdAmt, setWdAmt] = useState('');
  const [wdTo, setWdTo] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (account && !wdTo) setWdTo(account);
  }, [account, wdTo]);

  const token: Address | null = choice === 'custom' ? (isAddress(custom.trim()) ? getAddress(custom.trim()) : null) : (choice as Address);

  const bal = useQuery({
    queryKey: ['funds', data.address, token, account],
    enabled: !!token,
    refetchInterval: 30_000,
    queryFn: async () => {
      const meta = await getTokenMeta(token!);
      const [machine, wallet] = await Promise.all([
        readClient.readContract({ address: data.address, abi: machineAbi, functionName: 'getWithdrawableBalance', args: [data.address, token!] }),
        account
          ? meta.native
            ? readClient.getBalance({ address: account })
            : readClient.readContract({ address: token!, abi: erc20Abi, functionName: 'balanceOf', args: [account] })
          : Promise.resolve(null),
      ]);
      return { meta, machine, wallet };
    },
  });
  const b = bal.data;
  const sym = b?.meta.symbol ?? '';

  async function deposit() {
    if (!b || !token) return;
    const amt = safeParse(depAmt, b.meta.decimals);
    if (!amt || amt <= 0n) return toast('err', 'Enter an amount');
    setBusy(true);
    if (!b.meta.native && account) {
      const allowance = await readClient.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [account, data.address] });
      if (allowance < amt) {
        const ok = await send({
          label: `Approve ${fmt(amt, b.meta.decimals)} ${sym}`,
          to: token,
          data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [data.address, amt] }),
        });
        if (!ok) return setBusy(false);
      }
    }
    const ok = await send({
      label: `Deposit ${fmt(amt, b.meta.decimals)} ${sym}`,
      to: data.address,
      // funds are accounted under the machine itself (getWithdrawableBalance(machine, token))
      data: encodeFunctionData({ abi: machineAbi, functionName: 'depositFunds', args: [data.address, token, amt] }),
      value: b.meta.native ? amt : 0n,
    });
    if (ok) setDepAmt('');
    setBusy(false);
  }

  async function withdraw() {
    if (!b || !token) return;
    const amt = safeParse(wdAmt, b.meta.decimals);
    if (!amt || amt <= 0n) return toast('err', 'Enter an amount');
    if (!isAddress(wdTo.trim())) return toast('err', 'Invalid recipient');
    const to = getAddress(wdTo.trim());
    if (!window.confirm(`Withdraw ${fmt(amt, b.meta.decimals)} ${sym} from the machine to ${to}?`)) return;
    setBusy(true);
    const ok = await send({
      label: `Withdraw ${fmt(amt, b.meta.decimals)} ${sym} → ${short(to)}`,
      to: data.address,
      data: encodeFunctionData({ abi: machineAbi, functionName: 'withdrawFunds', args: [data.address, to, token, amt] }),
    });
    if (ok) setWdAmt('');
    setBusy(false);
  }

  return (
    <div className="bd">
      <label className="field">
        <span>Token</span>
        <select value={choice} onChange={(e) => setChoice(e.target.value)}>
          <option value={NATIVE}>RON (native)</option>
          <option value={WRON}>WRON</option>
          <option value="custom">Other ERC20…</option>
        </select>
      </label>
      {choice === 'custom' && (
        <label className="field">
          <span>ERC20 address</span>
          <input className="mono" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="0x…" spellCheck={false} />
        </label>
      )}
      <div className="balbox">
        <div className="muted small">Machine withdrawable balance</div>
        <div className="v">{b ? <>{fmt(b.machine, b.meta.decimals)} <small>{sym}</small></> : token ? '…' : <span className="muted small">Enter a token address</span>}</div>
        <div className="muted small">Your wallet: {b?.wallet != null ? `${fmt(b.wallet, b.meta.decimals)} ${sym}` : '—'}</div>
      </div>

      <div className="sect">
        <h3>Deposit</h3>
        <div className="inline mb">
          <input value={depAmt} onChange={(e) => setDepAmt(e.target.value)} placeholder="Amount" />
          <span className="muted">{sym}</span>
          <button
            className="btn ghost sm"
            onClick={() => b?.wallet != null && setDepAmt(units(b.meta.native && b.wallet > GAS_BUFFER ? b.wallet - GAS_BUFFER : b.wallet, b.meta.decimals))}
          >
            Max
          </button>
        </div>
        <button className="btn primary wide" disabled={busy || !b || !account} onClick={deposit}>Deposit to machine</button>
      </div>

      <div className="sect">
        <h3>Withdraw</h3>
        {account && roles && !roles.DEFAULT_ADMIN && <div className="mb"><span className="chip warn">Withdrawing needs DEFAULT_ADMIN_ROLE</span></div>}
        <div className="inline mb">
          <input value={wdAmt} onChange={(e) => setWdAmt(e.target.value)} placeholder="Amount" />
          <span className="muted">{sym}</span>
          <button className="btn ghost sm" onClick={() => b && setWdAmt(units(b.machine, b.meta.decimals))}>Max</button>
        </div>
        <label className="field">
          <span>Recipient</span>
          <input className="mono" value={wdTo} onChange={(e) => setWdTo(e.target.value)} placeholder="0x…" spellCheck={false} />
        </label>
        <button className="btn danger wide" disabled={busy || !b || !account} onClick={withdraw}>Withdraw from machine</button>
      </div>
    </div>
  );
}
