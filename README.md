# Stellar Risk Desk

Read only risk checker for Stellar accounts and assets, built for Stellar Hacks Full Orbit.

Anyone can issue an asset called USDC on Stellar. The code means nothing, the issuer is everything. Stellar Risk Desk checks the account, asset, issuer, trustlines, authorization flags, home domain, holder base, liquidity pools, and order book depth versus XLM, then returns a scored verdict with plain findings before you send value.

No wallet connect. No keys. No signing. No funds move. Data comes from the public Horizon testnet API.

## Live demo

https://commandku.github.io/stellar-risk-desk/

Click Load testnet USDC sample, then Run risk check.

## Run locally

```bash
git clone https://github.com/commandku/stellar-risk-desk.git
cd stellar-risk-desk
npm test
node bin/check.mjs --asset USDC --issuer GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
node bin/check.mjs --account GCVATIQJUJFGDL42GBZ2LLDIAYXDACU4CG4XS7BZOQURNOZ6ONGOWJRR
npm run demo
# open http://localhost:8080
```

Node 18 or newer. Zero dependencies.

## What it checks

Account mode:
- Account exists on testnet ledger
- XLM balance versus minimum reserve pressure
- Trustlines, authorized state, liquidity pool shares, subentries
- Home domain identity anchor
- Flags: auth required, auth revocable, auth immutable, clawback enabled
- Signers and thresholds, single key control warning
- Recent transaction history sample

Asset mode:
- Asset exists for the exact code plus issuer pair
- Authorized holder count and authorized supply
- Liquidity pool count and pool amount
- Issuer flags, clawback and freeze power
- Issuer account score and home domain
- Order book versus XLM, spread and top 20 bid and ask depth

## Scoring

Start at 100. Deduct for missing account or asset, tiny holder base, no liquidity pools, clawback, revocable auth, missing home domain, wide spread, thin bids, missing order book, no history, empty fresh account shape, and single signer control.

80 to 100 LOW RISK, 60 to 79 MEDIUM RISK, 40 to 59 HIGH RISK, below 40 VERY HIGH RISK.

Score is triage, not financial advice. Verify the issuer from the official source before sending value, because asset codes can be copied.

## Sample outputs

- `samples/usdc-testnet.json` real testnet USDC issuer, score 90
- `samples/fresh-account.json` fresh Friendbot account, unproven shape
- `samples/fake-asset.json` fake asset pair, score 5
- `samples/proof.json` testnet proof account and Friendbot transaction hash

## Testnet proof

Fresh testnet account `GCVATIQJUJFGDL42GBZ2LLDIAYXDACU4CG4XS7BZOQURNOZ6ONGOWJRR` funded by Friendbot, transaction `5a9ba40668866e0e637618a650e29c6d444b9eabe0772c30f1647f9fef2d1450`.

Explorer: https://stellar.expert/explorer/testnet/account/GCVATIQJUJFGDL42GBZ2LLDIAYXDACU4CG4XS7BZOQURNOZ6ONGOWJRR

Reproduce with `node scripts/friendbot-proof.mjs`. The script writes the secret seed only to a private local file outside the repo and never prints it.

## Structure

- `src/risk.mjs` shared scoring engine, browser and CLI use the same code
- `bin/check.mjs` command line checker, JSON output
- `index.html` static demo, calls Horizon directly from the browser
- `scripts/friendbot-proof.mjs` testnet proof account creator
- `samples/` saved outputs
- `test/smoke.mjs` smoke test

## Roadmap

- Mainnet mode toggle with the same read only engine
- stellar.toml parsing and issuer domain verification
- Soroban contract asset checks
- Watchlist alerts when issuer flags or liquidity change

## License

MIT
