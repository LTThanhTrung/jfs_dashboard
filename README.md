# Jin Fortune Spin · Admin

Next.js dashboard for the Jin Fortune Spin machine on Ronin. You can add and remove items, adjust buyback prices, and deposit or withdraw funds.
Wallet connection uses Sky Mavis' **Tanto widget** (`@sky-mavis/tanto-widget`, built on wagmi + viem). It supports Ronin Wallet
(extension and in-app browser), Ronin Wallet mobile through WalletConnect, and Waypoint when a client id is set.

## Run

```bash
cp .env.example .env.local   # optional, defaults work
npm install
npm run dev                  # http://localhost:3000
# or: npm run build && npm start
```

## What it does

| Action | Contract call | Role needed |
|---|---|---|
| Set one buyback price | `machine.overrideBuybackBasePriceByNFT(collection, tokenId, price)` | OPERATOR |
| Set several prices (one tx) | `forwarder.batchOverrideBuybackBasePriceByNFT(packs[], collections[], tokenIds[], prices[], false)` | OPERATOR |
| Add items | `machine.depositAssetsToPack(tierId, items[])` (needs `setApprovalForAll(machine)` on the collection) | DEPOSITOR |
| Remove items | `machine.withdrawAssetsFromPack(tierId, items[])` (NFTs go to the caller) | DEFAULT_ADMIN |
| Deposit funds | `machine.depositFunds(machine, token, amount)` (`msg.value` for RON) | none |
| Withdraw funds | `machine.withdrawFunds(machine, recipient, token, amount)` | DEFAULT_ADMIN |

The forwarder is read from `machine.trustedForwarder()` (`0xF0cfEE64…4E279` for Jin). Every transaction is simulated with
`eth_call` before the wallet prompt, so a missing role or contract error shows as a readable message
(e.g. `Missing role OPERATOR`, `InsufficientFunds`). Buyback prices must be greater than 0 (`InvalidPrice`).

## Notes

- The public Ronin RPC only accepts JSON-RPC batches of 3 calls or fewer and is rate-limited. Bulk reads go through Multicall3. For heavier use,
  set `NEXT_PUBLIC_RONIN_RPC_URL` (or click **change** next to RPC in the UI) to a Sky Mavis API-gateway URL.
- Switch machines with the address bar at the top or `?machine=0x…`.
- The "Add items" collection list comes from `KNOWN_COLLECTIONS` in `lib/config.ts`, plus any collection currently in the machine.
- See `CLAUDE.md` for architecture, verified contract details and conventions.
- NFT images come from each collection's metadata host. Hosts that block CORS fall back to a text label.

## Layout

```
app/            layout, page (renders the client-only app), globals.css
components/     AppRoot (providers), Dashboard, Header, Overview, Inventory, AddItems, Funds, TxProvider
hooks/          react-query hooks for machine data, roles, metadata
lib/            abis, config, viem read client, machine loaders, revert decoding, formatting, wagmi/Tanto config
```
