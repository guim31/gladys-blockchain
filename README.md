# Blockchain.com for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com) that follows the **balance of
Bitcoin addresses**: balance in BTC, value in your currency, number of transactions and date of the last
one, from the public API of [Blockchain.com](https://www.blockchain.com), with
[mempool.space](https://mempool.space) as a fallback. No account, no API key.

**Read-only**: only public addresses are used; the integration never asks for a private key, a seed phrase
or a wallet file, and cannot send anything. Not affiliated with Blockchain.com.

It only follows addresses. For fees, mempool, blocks and network data, see
[Bitcoin Monitor](https://github.com/Checconio/gladys-bitcoin-monitor): both can run side by side.

## Features

- One device per address (20 at most), named as you like: balance (BTC), value (EUR, USD, GBP, CHF, CAD, AUD
  or JPY), transactions, last transaction; a total device when you follow several addresses.
- Every mainnet address type: legacy (`1…`), P2SH (`3…`), SegWit (`bc1q…`), Taproot (`bc1p…`), checksum
  verified so that a typo in one address does not hide the others.
- Scene triggers **funds received** and **funds sent**, with the amount, the new balance and a ready-made
  sentence; they also fire for a movement made while Gladys was stopped.
- Scene action **read a balance** (an address or the total), as a sentence and numbers.
- Dashboard widget **Bitcoin balances**: every address and the total, with a link to the explorer.
- Texts in English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.1 or later.
- Internet access from the Gladys host (`blockchain.info`, `mempool.space`).

## Installation

1. In Gladys, open **Integrations → Install from GitHub** and enter
   `https://github.com/guim31/gladys-blockchain` (or install it from the catalog once it is listed).
2. In **Configuration**, list the addresses to follow, each with an optional name
   (`Savings: bc1q…; Donations: 3J98…`), choose the currency, then save. **Show the balances now** checks
   them.
3. Open the **Discover** tab and add the devices you want.

The user guide is in [`docs/en.md`](docs/en.md) ([français](docs/fr.md), [Deutsch](docs/de.md),
[español](docs/es.md)); Gladys links it from the Configuration screen.

## How it works

Every 5 to 60 minutes (10 by default), the container reads every address in one Blockchain.com `multiaddr`
request, the bitcoin price from its `ticker`, and the last transaction (`rawaddr?limit=1`) of the addresses
whose transaction count changed. When Blockchain.com does not answer, mempool.space serves the balances, the
transactions and the price; after a refusal (HTTP 429) Blockchain.com is left alone for an hour.

The last balance of each address is kept in the data volume (`/data/blockchain.json`): a change fires the
trigger, also after a restart. When the source changes between two readings, the new reading is a new
starting point (the two sources may count unconfirmed transactions or the first block slightly differently).

## Privacy and limits

- The followed addresses are sent to Blockchain.com (and mempool.space) at each reading: these services can
  link them to your public IP address.
- No xpub, no testnet, no other cryptocurrency.
- Unconfirmed transactions count: a replaced or dropped one moves the balance back.
- The rate limits of both public APIs are respected: two requests per reading (5 minutes at the most), plus 3
  spaced-out last-transaction lookups at most.
- Prices and balances are for information only.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the fake Gladys of the SDK and fake APIs serving answers recorded on 03/12/2026
(`test/fixtures`); they never touch the network. See [`CLAUDE.md`](CLAUDE.md) for the project rules.

## Credits

- [Blockchain.com](https://www.blockchain.com) and [mempool.space](https://mempool.space) for their free
  public APIs.
- The address checks follow BIP 173 and BIP 350 (Bech32 and Bech32m), whose test vectors are reused in
  `test/address.test.js`.
- Started from the official
  [JavaScript integration template](https://github.com/GladysAssistant/integration-template-js).
- The cover uses the logo of Blockchain.com from its
  [constellation](https://github.com/blockchain/constellation) design system (MIT), a trademark of its
  owner, to identify the service.

## License

[Apache-2.0](LICENSE). Not affiliated with Blockchain.com.
