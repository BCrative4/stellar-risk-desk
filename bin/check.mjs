#!/usr/bin/env node
import { fullCheck } from "../src/risk.mjs";

const args = process.argv.slice(2);
function flag(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}
if (args.includes("--help") || !args.length) {
  console.log([
    "Stellar Risk Desk, read only Horizon testnet check",
    "",
    "Usage:",
    "  node bin/check.mjs --account G...",
    "  node bin/check.mjs --asset USDC --issuer G...",
    "  node bin/check.mjs --account G... --asset USDC --issuer G...",
  ].join("\n"));
  process.exit(args.length ? 0 : 1);
}
const result = await fullCheck({
  account: flag("--account"),
  assetCode: flag("--asset"),
  assetIssuer: flag("--issuer"),
});
console.log(JSON.stringify(result, null, 2));
