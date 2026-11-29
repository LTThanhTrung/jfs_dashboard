# CLAUDE.md

Guidance for Claude (and humans) working in this repo.

## What this is

An admin dashboard for the **Jin Fortune Spin** machine, a "mystery pack" (spin) contract on **Ronin mainnet (chain 2020)**.
Operators use it to:

- add NFTs to a reward tier and remove them
- set per-NFT buyback prices, one at a time or in a batch
- deposit and withdraw the machine's funds (RON, WRON or any ERC20)

Next.js 15 App Router · React 19 · TypeScript · wagmi 2 + viem 2 · TanStack Query 5 ·
`@sky-mavis/tanto-widget` handles the wallet connection (Ronin Wallet extension, Ronin Wallet mobile via WalletConnect, and Waypoint when configured).

## Commands

```bash
yarn            # install (yarn.lock is the lockfile in use; package-lock.json is left over from the initial scaffold)
yarn dev        # http://localhost:3000
yarn build      # production build, also type-checks
yarn typecheck  # tsc --noEmit
```

Config is via `.env.local` (see `.env.example`): `NEXT_PUBLIC_MACHINE_ADDRESS`, `NEXT_PUBLIC_RONIN_RPC_URL`,
`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `NEXT_PUBLIC_WAYPOINT_CLIENT_ID`. All are optional.

## Layout

```
app/
  layout.tsx, page.tsx      page renders <ClientOnly/>; nothing is server-rendered
  globals.css               all styling (plain CSS, dark theme, no Tailwind)
components/
  ClientOnly.tsx            next/dynamic(ssr:false) wrapper; wallet SDKs touch window at import
  AppRoot.tsx               WagmiProvider → QueryClientProvider → TantoProvider → TxProvider → Dashboard
  Dashboard.tsx             machine address state (?machine= / localStorage / env), layout, tabs, activity log
  Header.tsx                machine address form, role chips, wrong-network switch, TantoConnectButton
  Overview.tsx              <Stats/> (spin price, status, expected payout) and <TierTable/>
  Inventory.tsx             item table: filter/search, select → remove, inline price edits → apply
  AddItems.tsx              deposit form: tier, collection, token ids, ownership/approval checks, optional price
  Funds.tsx                 token picker, machine balance, deposit / withdraw
  TxProvider.tsx            useTx(): send() pipeline, session tx log, toasts
  links.tsx                 explorer links
hooks/useMachine.ts         react-query hooks: useMachineData, useRoles, useItemMeta
lib/
  config.ts                 chain/explorer/RPC constants, default machine, ROLES, ACTION_ROLE, KNOWN_COLLECTIONS
  abis.ts                   human-readable ABIs (viem parseAbi): machine, forwarder, nft, erc20, token errors
  client.ts                 viem readClient (read-only RPC; override via ?rpc= or localStorage 'jin.rpc')
  wagmi.ts                  Tanto getDefaultConfig → wagmi config
  machine.ts                loadMachine / loadRoles / loadItemMeta + token & collection metadata caches
  errors.ts                 decodeRevert() / errorMessage(): readable revert reasons
  format.ts                 fmt/units/safeParse, parseIds ("1, 2 5-9"), ipfs gateway
```

## Contract facts (verified on mainnet; don't re-derive)

- **Machine**: `0x7962c19767f10df016f1f7154b5fe286e502e023`. Payment and buyback token are native RON (`address(0)`).
  Tiers are indexed `0..n-1` from `getRewardTiers()`, with `ratio` in basis points (sum 10000).
- **Trusted forwarder / batch helper**: `machine.trustedForwarder()` = `0xF0cfEE647203bf72A6D8d22878C47AC53bd4E279`.
  This is an ERC-2771 forwarder (proxy). It appends `msg.sender`, so the caller still needs the role on the machine.
  - `batchOverrideBuybackBasePriceByNFT(address[] packs, address[] collections, uint256[] tokenIds, uint96[] prices, bool allowFailure)`,
    selector `0x603e5978`. Always pass `allowFailure = false`; with `true`, failed calls are silently skipped.
  - On failure it reverts with `0xd6591e45(address target, bytes callData, bytes returnData)`. `decodeRevert` unwraps this.
- **Roles** (`hasRole`): `DEFAULT_ADMIN` (`0x00…`), `OPERATOR_ROLE`, `DEPOSITOR_ROLE`, `PAUSER_ROLE`.

| Action | Call | Role |
|---|---|---|
| set price | `overrideBuybackBasePriceByNFT(collection, tokenId, uint96 price)` | OPERATOR |
| add items | `depositAssetsToPack(tierId, NFTItem[])` (collection must `setApprovalForAll(machine)`) | DEPOSITOR |
| remove items | `withdrawAssetsFromPack(tierId, NFTItem[])`, NFTs go to `msg.sender` | DEFAULT_ADMIN |
| deposit funds | `depositFunds(account = machine, token, amount)` + `msg.value` for RON | none |
| withdraw funds | `withdrawFunds(account = machine, recipient, token, amount)` | DEFAULT_ADMIN |

- Funds are accounted under the **machine's own address**: `getWithdrawableBalance(machine, token)`. Always pass the machine as `account`.
- `NFTItem = { collection, standard (0 = ERC721, 1 = ERC1155), erc1155Quantity (0 for ERC721), tokenId }`.
- A price of **0 reverts with `InvalidPrice`**, so an override can't be "cleared". The UI rejects prices ≤ 0.
- Reference txs: batch price `0x5605a0de…8177`, deposit items `0x6988e395…3ed7`, withdraw funds `0x079f029c…30fb`.

## Conventions

- **Every write goes through `useTx().send({ label, to, data, value })`**. It simulates with `readClient.call` (from the connected
  account), switches to chain 2020 if needed, sends through wagmi, waits for the receipt, logs to the activity table and invalidates
  all queries. Don't call `sendTransaction` directly from components.
- Build calldata with viem `encodeFunctionData` against the ABIs in `lib/abis.ts`. To support a new function or error, add its
  human-readable signature there. Machine errors must be in `machineAbi` for `decodeRevert` to name them.
- **Reads**: use `readClient` and prefer `readClient.multicall(...)` (Multicall3 at `0xcA11…CA11`) for anything per-item.
  The public RPC `https://api.roninchain.com/rpc` **rejects JSON-RPC batches larger than 3** ("Too many requests", HTTP 400) and
  **caps `eth_getLogs` at 200 blocks**. That's why HTTP batching is off and there's no event-history view.
- Amounts are `bigint` everywhere. Format with `fmt()` for display and `units()` for input values, and parse with `safeParse()`.
- Use viem, not ethers.
- The app is client-only (`ClientOnly` + `ssr:false`). Keep wallet/wagmi imports out of server components.

## Gotchas

- `@sky-mavis/tanto-widget@0.0.5` requires **wagmi 2.x**. Don't upgrade to wagmi 3.
- TypeScript is pinned to 5.x (Next 15 tooling).
- `next.config.mjs` stubs optional deps that break the webpack build: `pino-pretty`, `lokijs`, `encoding` (WalletConnect) and
  `@x402/*` (wagmi's Base Account connector). If a new "Module not found" shows up from a wallet dependency, alias it to `false` there.
- Tanto finds Ronin Wallet through **EIP-6963** (`rdns: com.roninchain.wallet`), with `window.ronin.provider` as a fallback.
  An already-authorised wallet auto-reconnects on load.
- NFT metadata (`tokenURI` → JSON) is best-effort. Several hosts block CORS (e.g. Ronkeverse S3), and the UI falls back to a text label.

## Common tasks

- **Add a collection to the "Add items" dropdown**: append `{ address, name }` to `KNOWN_COLLECTIONS` in `lib/config.ts`.
  Collections currently in the machine are merged in automatically, and ERC721/1155 is detected on-chain.
- **Point at another machine**: set `NEXT_PUBLIC_MACHINE_ADDRESS`, use `?machine=0x…`, or use the address bar in the header.
  Any contract with the same MysteryPack ABI works.
- **Add a new admin action**: add the signature to `lib/abis.ts`, add its role to `ACTION_ROLE` in `lib/config.ts`, build the UI in a
  component, and call `send()`. Show a role hint when `roles?.<ROLE> === false`, the same way the existing panels do.

## Testing without signing

There's no test suite. The working approach is a headless browser (Playwright) against `yarn build && yarn start` with a
mock wallet injected before page scripts run:

- Set `window.ronin = { provider }` **and** announce it via `eip6963:announceProvider` with `rdns: 'com.roninchain.wallet'`.
- The mock `request()` returns the admin account for `eth_accounts`/`eth_requestAccounts`, `0x7e4` for `eth_chainId`, and forwards
  other reads to the RPC. For `eth_sendTransaction`, record `params[0]` and throw `{ code: 4001 }` so nothing is broadcast.
- Use the admin `0xc105015b2baa62854dee5cb919ef60c811d9a632` (has all roles) to test the happy path. Use any other address to
  confirm that simulation surfaces `Missing role …`.
- Compare recorded calldata to the reference txs. The withdraw-funds calldata should be byte-identical to `0x079f029c…`.
