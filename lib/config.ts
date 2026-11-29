import { type Address, getAddress, keccak256, toHex, zeroAddress, zeroHash } from 'viem';

export const CHAIN_ID = 2020;
export const EXPLORER = 'https://explorer.roninchain.com';
export const DEFAULT_RPC = 'https://api.roninchain.com/rpc';
export const RPC_URL = process.env.NEXT_PUBLIC_RONIN_RPC_URL || DEFAULT_RPC;

export const DEFAULT_MACHINE = getAddress(
  process.env.NEXT_PUBLIC_MACHINE_ADDRESS || '0x7962c19767f10df016f1f7154b5fe286e502e023',
);
export const WRON: Address = '0xe514d9DEB7966c8BE0ca922de8a064264eA6bcd4';
export const NATIVE: Address = zeroAddress;

export const WALLETCONNECT_PROJECT_ID = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID || '';
export const WAYPOINT_CLIENT_ID = process.env.NEXT_PUBLIC_WAYPOINT_CLIENT_ID || '';

const role = (name: string) => keccak256(toHex(name));
export const ROLES = {
  DEFAULT_ADMIN: zeroHash,
  OPERATOR: role('OPERATOR_ROLE'),
  DEPOSITOR: role('DEPOSITOR_ROLE'),
  PAUSER: role('PAUSER_ROLE'),
} as const;
export type RoleName = keyof typeof ROLES;
export const ROLE_NAME: Record<string, RoleName> = Object.fromEntries(
  Object.entries(ROLES).map(([k, v]) => [v, k as RoleName]),
);

/** Which on-chain role each action needs (discovered by simulating against mainnet). */
export const ACTION_ROLE = {
  setPrice: 'OPERATOR',
  depositItems: 'DEPOSITOR',
  removeItems: 'DEFAULT_ADMIN',
  withdrawFunds: 'DEFAULT_ADMIN',
} as const satisfies Record<string, RoleName>;

export type KnownCollection = { address: Address; name: string };

/**
 * Collections that always appear in the "Add items" dropdown, even when none of their tokens are
 * currently in the machine. Collections found on-chain in the machine are merged in automatically,
 * so this list only needs the ones you want to keep available. Token standard (ERC721/1155) is
 * detected on-chain via supportsInterface, so it isn't stored here.
 */
export const KNOWN_COLLECTIONS: KnownCollection[] = [
  { address: '0x4C249bB5434c0638279f8e5dc54f732777F624ff', name: 'Ronmillio' },
  { address: '0xCcF604511C5D2B5c3fD61adFBA3950d0d2890862', name: 'PewPewBarracks' },
  { address: '0xa3daA6Ccbe9aBc148Eb503C9c12b1220E1A9cA36', name: 'RRF Village Genesis Land' },
  { address: '0x810B6d1374ac7BA0E83612E7d49F49A13f1de019', name: 'Ronkeverse' },
];
