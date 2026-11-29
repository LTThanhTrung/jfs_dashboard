import { type Address, BaseError, getAddress, zeroAddress } from 'viem';
import { erc20Abi, machineAbi, nftAbi } from './abis';
import { readClient } from './client';
import { NATIVE, ROLES, type RoleName } from './config';

export type TokenMeta = { address: Address; symbol: string; decimals: number; native: boolean };
export type CollectionMeta = { address: Address; name: string; symbol: string; standard: 0 | 1 };
export type Item = {
  key: string;
  tierId: number;
  collection: Address;
  standard: number;
  erc1155Quantity: bigint;
  tokenId: bigint;
  override: bigint;
};
export type Tier = { id: number; price: bigint; ratio: number };
export type Pack = {
  paymentToken: Address;
  unitPrice: bigint;
  activationTime: number;
  buybackExpiration: number;
  buybackStartRatio: number;
  buybackEndRatio: number;
  buybackEnabled: boolean;
  buybackToken: Address;
};
export type MachineData = {
  address: Address;
  pack: Pack;
  tiers: Tier[];
  paused: boolean;
  forwarder: Address | null;
  items: Item[];
  collections: Record<string, CollectionMeta>;
  paymentToken: TokenMeta;
  buybackToken: TokenMeta;
};

export const itemKey = (collection: string, tokenId: bigint) => `${collection.toLowerCase()}:${tokenId}`;

const MC_BATCH = 8_192;

const tokenCache = new Map<string, TokenMeta>();
export async function getTokenMeta(address: Address): Promise<TokenMeta> {
  const k = address.toLowerCase();
  if (k === NATIVE) return { address: NATIVE, symbol: 'RON', decimals: 18, native: true };
  const hit = tokenCache.get(k);
  if (hit) return hit;
  const [symbol, decimals] = await readClient.multicall({
    allowFailure: true,
    contracts: [
      { address, abi: erc20Abi, functionName: 'symbol' },
      { address, abi: erc20Abi, functionName: 'decimals' },
    ],
  });
  const meta: TokenMeta = {
    address: getAddress(address),
    symbol: symbol.status === 'success' ? symbol.result : 'TOKEN',
    decimals: decimals.status === 'success' ? Number(decimals.result) : 18,
    native: false,
  };
  tokenCache.set(k, meta);
  return meta;
}

const collectionCache = new Map<string, CollectionMeta>();
export async function getCollectionMeta(address: Address): Promise<CollectionMeta> {
  const k = address.toLowerCase();
  const hit = collectionCache.get(k);
  if (hit) return hit;
  const [name, symbol, is721, is1155] = await readClient.multicall({
    allowFailure: true,
    contracts: [
      { address, abi: nftAbi, functionName: 'name' },
      { address, abi: nftAbi, functionName: 'symbol' },
      { address, abi: nftAbi, functionName: 'supportsInterface', args: ['0x80ac58cd'] },
      { address, abi: nftAbi, functionName: 'supportsInterface', args: ['0xd9b67a26'] },
    ],
  });
  const ok = <T,>(r: { status: string; result?: T }) => (r.status === 'success' ? (r.result as T) : undefined);
  const meta: CollectionMeta = {
    address: getAddress(address),
    name: ok(name) || `${address.slice(0, 6)}…${address.slice(-4)}`,
    symbol: ok(symbol) || '',
    standard: ok(is1155) && !ok(is721) ? 1 : 0,
  };
  collectionCache.set(k, meta);
  return meta;
}

export async function loadMachine(address: Address): Promise<MachineData> {
  const m = { address, abi: machineAbi } as const;
  const [pack, tiers, paused, forwarder] = await readClient.multicall({
    allowFailure: true,
    batchSize: MC_BATCH,
    contracts: [
      { ...m, functionName: 'getMysteryPack' },
      { ...m, functionName: 'getRewardTiers' },
      { ...m, functionName: 'paused' },
      { ...m, functionName: 'trustedForwarder' },
    ],
  });
  if (pack.status !== 'success' || tiers.status !== 'success') {
    // allowFailure also swallows transport errors (e.g. RPC rate limits), so tell those apart from a wrong address
    const err = pack.status === 'failure' ? pack.error : tiers.error;
    const transport =
      err instanceof BaseError &&
      (err.walk((e) => /HttpRequestError|RpcRequestError|TimeoutError|LimitExceeded/.test((e as Error).name)) as BaseError | null);
    if (transport) throw new Error(`RPC error: ${transport.shortMessage.replace(/\.$/, '')}. The public RPC may be rate-limiting; retry or set your own RPC.`);
    throw new Error('This address is not a Fortune Spin machine (getMysteryPack/getRewardTiers failed)');
  }
  const p = pack.result;
  const tierList: Tier[] = tiers.result.map((t, i) => ({ id: i, price: t.price, ratio: Number(t.ratio) }));

  const perTier = await readClient.multicall({
    allowFailure: true,
    batchSize: MC_BATCH,
    contracts: tierList.map((t) => ({ ...m, functionName: 'getAvailableAssetsInTier', args: [BigInt(t.id)] }) as const),
  });
  const raw: Omit<Item, 'override'>[] = [];
  perTier.forEach((r, tierId) => {
    if (r.status !== 'success') return;
    for (const it of r.result) {
      const collection = getAddress(it.collection);
      raw.push({
        key: itemKey(collection, it.tokenId),
        tierId,
        collection,
        standard: Number(it.standard),
        erc1155Quantity: it.erc1155Quantity,
        tokenId: it.tokenId,
      });
    }
  });

  const overrides = raw.length
    ? await readClient.multicall({
        allowFailure: true,
        batchSize: MC_BATCH,
        contracts: raw.map((it) => ({ ...m, functionName: 'getNFTPriceOverride', args: [it.collection, it.tokenId] }) as const),
      })
    : [];
  const items: Item[] = raw.map((it, i) => ({
    ...it,
    override: overrides[i]?.status === 'success' ? (overrides[i].result as bigint) : 0n,
  }));

  const collections: Record<string, CollectionMeta> = {};
  for (const c of [...new Set(items.map((i) => i.collection))]) {
    collections[c.toLowerCase()] = await getCollectionMeta(c);
  }
  const [paymentToken, buybackToken] = await Promise.all([getTokenMeta(p.paymentToken), getTokenMeta(p.buybackToken)]);

  return {
    address,
    pack: {
      paymentToken: p.paymentToken,
      unitPrice: p.unitPrice,
      activationTime: Number(p.activationTime),
      buybackExpiration: Number(p.buybackExpiration),
      buybackStartRatio: Number(p.buybackStartRatio),
      buybackEndRatio: Number(p.buybackEndRatio),
      buybackEnabled: p.buybackEnabled,
      buybackToken: p.buybackToken,
    },
    tiers: tierList,
    paused: paused.status === 'success' ? paused.result : false,
    forwarder: forwarder.status === 'success' && forwarder.result !== zeroAddress ? forwarder.result : null,
    items,
    collections,
    paymentToken,
    buybackToken,
  };
}

export async function loadRoles(machine: Address, account: Address): Promise<Record<RoleName, boolean>> {
  const names = Object.keys(ROLES) as RoleName[];
  const res = await readClient.multicall({
    allowFailure: true,
    contracts: names.map((n) => ({ address: machine, abi: machineAbi, functionName: 'hasRole', args: [ROLES[n], account] }) as const),
  });
  return Object.fromEntries(names.map((n, i) => [n, res[i].status === 'success' && res[i].result === true])) as Record<
    RoleName,
    boolean
  >;
}

export type ItemMeta = { name?: string; image?: string };

/** Best-effort NFT metadata (tokenURI → JSON). Many metadata hosts block CORS; failures just return {}. */
export async function loadItemMeta(items: Item[]): Promise<Record<string, ItemMeta>> {
  if (!items.length) return {};
  const uris = await readClient.multicall({
    allowFailure: true,
    batchSize: MC_BATCH,
    contracts: items.map(
      (it) =>
        ({
          address: it.collection,
          abi: nftAbi,
          functionName: it.standard === 1 ? 'uri' : 'tokenURI',
          args: [it.tokenId],
        }) as const,
    ),
  });
  const { ipfs } = await import('./format');
  const out: Record<string, ItemMeta> = {};
  let idx = 0;
  const worker = async () => {
    while (idx < items.length) {
      const i = idx++;
      const r = uris[i];
      if (r.status !== 'success') continue;
      const it = items[i];
      const uri = (r.result as string).replace('{id}', it.tokenId.toString(16).padStart(64, '0'));
      try {
        const j = await fetch(ipfs(uri), { signal: AbortSignal.timeout(8000) }).then((res) => res.json());
        out[it.key] = { name: j.name, image: j.image ? ipfs(j.image) : j.image_url };
      } catch {
        /* CORS / offline metadata host */
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return out;
}
