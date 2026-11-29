'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { type Address, getAddress, isAddress } from 'viem';
import { useAccount } from 'wagmi';
import { useMachineData, useRoles } from '@/hooks/useMachine';
import { getReadRpcUrl, setReadRpcUrl } from '@/lib/client';
import { DEFAULT_MACHINE, DEFAULT_RPC } from '@/lib/config';
import { errorMessage } from '@/lib/errors';
import { AddItems } from './AddItems';
import { Funds } from './Funds';
import { Header } from './Header';
import { Inventory } from './Inventory';
import { ExplorerAddress, ExplorerTx } from './links';
import { Stats, TierTable } from './Overview';
import { useTx } from './TxProvider';

const MACHINE_KEY = 'jin.machine';

function initialMachine(): Address {
  const q = new URLSearchParams(window.location.search).get('machine');
  if (q && isAddress(q)) return getAddress(q);
  try {
    const s = window.localStorage.getItem(MACHINE_KEY);
    if (s && isAddress(s)) return getAddress(s);
  } catch {}
  return DEFAULT_MACHINE;
}

export default function Dashboard() {
  const [machine, setMachine] = useState<Address>(initialMachine);
  const [tab, setTab] = useState<'add' | 'funds'>('add');
  const { address } = useAccount();
  const queryClient = useQueryClient();
  const machineQ = useMachineData(machine);
  const roles = useRoles(machine, address).data;
  const { log } = useTx();
  const data = machineQ.data;

  useEffect(() => {
    try {
      window.localStorage.setItem(MACHINE_KEY, machine);
    } catch {}
  }, [machine]);

  const rpc = getReadRpcUrl();
  const changeRpc = () => {
    const v = window.prompt('Read RPC URL (e.g. a Sky Mavis API-gateway URL with your key). Leave empty for the default.', rpc === DEFAULT_RPC ? '' : rpc);
    if (v === null) return;
    setReadRpcUrl(v.trim() || null);
    window.location.reload();
  };

  return (
    <>
      <Header
        machine={machine}
        onMachineChange={setMachine}
        onRefresh={() => queryClient.invalidateQueries()}
        refreshing={machineQ.isFetching}
        roles={roles}
      />
      <main>
        <div className="subh">
          Ronin Mainnet · Machine <ExplorerAddress address={machine} label={machine} />
          {machineQ.dataUpdatedAt > 0 && <> · Updated {new Date(machineQ.dataUpdatedAt).toLocaleTimeString()}</>}
          {' · '}RPC <span className="mono">{rpc.replace(/(apikey=)[^&]+/i, '$1•••')}</span>{' '}
          <button className="link" onClick={changeRpc}>change</button>
        </div>

        {machineQ.isError && (
          <div className="banner err">
            Failed to load machine: {errorMessage(machineQ.error)}{' '}
            <button className="link" onClick={() => machineQ.refetch()}>Retry</button>
          </div>
        )}
        {!data && machineQ.isLoading && <div className="banner">Loading on-chain data…</div>}

        {data && (
          <>
            <Stats data={data} />
            <div className="grid">
              <div className="col">
                <Inventory key={data.address} data={data} roles={roles} />
                {log.length > 0 && (
                  <div className="card">
                    <div className="hd"><h2>Activity (this session)</h2></div>
                    <table>
                      <thead><tr><th>Time</th><th>Action</th><th>Status</th><th>Tx</th></tr></thead>
                      <tbody>
                        {log.map((t) => (
                          <tr key={t.id}>
                            <td className="muted">{t.time.toLocaleTimeString()}</td>
                            <td>{t.label}</td>
                            <td>
                              <span className={`st ${t.status.replace(/\s/g, '-')}`}>{t.status}</span>
                              {t.error && <div className="small errtxt">{t.error}</div>}
                            </td>
                            <td>{t.hash && <ExplorerTx hash={t.hash} />}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <div className="col">
                <TierTable data={data} />
                <div className="card">
                  <div className="tabs">
                    <button className={tab === 'add' ? 'on' : ''} onClick={() => setTab('add')}>Add items</button>
                    <button className={tab === 'funds' ? 'on' : ''} onClick={() => setTab('funds')}>Funds</button>
                  </div>
                  {tab === 'add' ? <AddItems key={data.address} data={data} roles={roles} /> : <Funds key={data.address} data={data} roles={roles} />}
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </>
  );
}
