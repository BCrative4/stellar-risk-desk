import assert from "node:assert";
import { isAccountId, isAssetCode, checkAsset } from "../src/risk.mjs";

assert.equal(isAccountId("GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"), true);
assert.equal(isAccountId("not an account"), false);
assert.equal(isAssetCode("USDC"), true);
assert.equal(isAssetCode("way too long code!!"), false);
const bad = await checkAsset("USDC", "GBAD");
assert.equal(bad.score, 0);
console.log("smoke ok");
