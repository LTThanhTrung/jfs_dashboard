import { BaseError, decodeAbiParameters, decodeErrorResult, type Hex } from 'viem';
import { FORWARDER_CALL_FAILED, machineAbi, tokenErrorsAbi } from './abis';
import { ROLE_NAME } from './config';
import { fmt, short } from './format';

const allErrors = [...machineAbi, ...tokenErrorsAbi].filter((x) => x.type === 'error');

/** Turn raw revert data into a readable message. */
export function decodeRevert(data?: Hex | null): string {
  if (!data || data === '0x') return 'Reverted without a reason';
  try {
    if (data.startsWith(FORWARDER_CALL_FAILED)) {
      const [target, , ret] = decodeAbiParameters(
        [{ type: 'address' }, { type: 'bytes' }, { type: 'bytes' }],
        `0x${data.slice(10)}`,
      );
      return `Batch call to ${short(target)} failed → ${decodeRevert(ret)}`;
    }
    if (data.startsWith('0x08c379a0')) {
      return decodeAbiParameters([{ type: 'string' }], `0x${data.slice(10)}`)[0];
    }
    const e = decodeErrorResult({ abi: allErrors, data });
    const args = (e.args ?? []) as readonly unknown[];
    if (e.errorName === 'AccessControlUnauthorizedAccount') {
      return `Missing role ${ROLE_NAME[args[1] as string] ?? args[1]} for ${short(args[0] as string)}`;
    }
    if (e.errorName === 'InsufficientFunds') {
      return `InsufficientFunds (available ${fmt(args[0] as bigint)}, required ${fmt(args[1] as bigint)})`;
    }
    return args.length ? `${e.errorName}(${args.map(String).join(', ')})` : e.errorName;
  } catch {
    return `Unknown error ${data.slice(0, 10)}`;
  }
}

function findRevertData(err: unknown): Hex | undefined {
  let found: Hex | undefined;
  const check = (x: unknown) => {
    const d = (x as { data?: unknown })?.data;
    if (typeof d === 'string' && d.startsWith('0x') && d.length >= 10) found = d as Hex;
    else if (typeof (d as { data?: unknown })?.data === 'string') found = (d as { data: Hex }).data;
    return !!found;
  };
  if (err instanceof BaseError) err.walk(check);
  else check(err);
  return found;
}

export function errorMessage(err: unknown): string {
  const data = findRevertData(err);
  if (data) return decodeRevert(data);
  const e = err as { name?: string; code?: number; shortMessage?: string; message?: string; details?: string };
  if (e?.name === 'UserRejectedRequestError' || e?.code === 4001 || /user (rejected|denied)/i.test(e?.message ?? '')) {
    return 'Rejected in wallet';
  }
  return e?.shortMessage || e?.details || e?.message || String(err);
}
