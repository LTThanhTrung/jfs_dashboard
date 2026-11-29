'use client';

import { TantoConnectButton } from '@sky-mavis/tanto-widget';
import { type FormEvent, useEffect, useState } from 'react';
import { type Address, getAddress, isAddress } from 'viem';
import { useAccount, useSwitchChain } from 'wagmi';
import { CHAIN_ID, type RoleName } from '@/lib/config';
import { useTx } from './TxProvider';

type Props = {
  machine: Address;
  onMachineChange: (a: Address) => void;
  onRefresh: () => void;
  refreshing: boolean;
  roles?: Record<RoleName, boolean>;
};

export function Header({ machine, onMachineChange, onRefresh, refreshing, roles }: Props) {
  const [value, setValue] = useState<string>(machine);
  const { isConnected, chainId } = useAccount();
  const { switchChain } = useSwitchChain();
  const { toast } = useTx();
  useEffect(() => setValue(machine), [machine]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!isAddress(v)) return toast('err', 'Invalid contract address');
    onMachineChange(getAddress(v));
  };

  const granted = roles ? (Object.entries(roles) as [RoleName, boolean][]).filter(([, v]) => v).map(([k]) => k) : [];

  return (
    <header className="topbar">
      <div className="brand">
        <div className="logo" />
        Jin Fortune Spin <span className="muted">Admin</span>
      </div>
      <form className="machineForm" onSubmit={submit}>
        <input value={value} onChange={(e) => setValue(e.target.value)} spellCheck={false} placeholder="Machine contract address" />
        <button className="btn" type="submit">Load</button>
        <button className="btn ghost" type="button" onClick={onRefresh} title="Refresh" disabled={refreshing}>
          {refreshing ? '…' : '↻'}
        </button>
      </form>
      <div className="walletBox">
        {isConnected && (
          <div className="roles">
            {granted.length ? granted.map((r) => <span key={r} className="chip ok">{r}</span>) : roles && <span className="chip warn">no roles</span>}
          </div>
        )}
        {isConnected && chainId !== CHAIN_ID && (
          <button className="chip err asBtn" onClick={() => switchChain({ chainId: CHAIN_ID })}>Wrong network · switch</button>
        )}
        <TantoConnectButton label="Connect Ronin Wallet" />
      </div>
    </header>
  );
}
