// Creates a fresh testnet account via Friendbot and saves public proof.
// Secret seed is written only to a private local file outside the repo, never printed.
import { generateKeyPairSync } from "node:crypto";
import { writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function base32(buf) {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
function crc16(buf) {
  let crc = 0;
  for (const byte of buf) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
    crc &= 0xffff;
  }
  return crc;
}
function strKey(version, payload) {
  const body = Buffer.concat([Buffer.from([version]), payload]);
  const crc = crc16(body);
  return base32(Buffer.concat([body, Buffer.from([crc & 0xff, crc >> 8])]));
}

const { publicKey, privateKey } = generateKeyPairSync("ed25519");
const pubJwk = publicKey.export({ format: "jwk" });
const privJwk = privateKey.export({ format: "jwk" });
const pubRaw = Buffer.from(pubJwk.x, "base64url");
const seedRaw = Buffer.from(privJwk.d, "base64url");
const accountId = strKey(48, pubRaw);   // G...
const secret = strKey(144, seedRaw);    // S...

const privatePath = join(homedir(), "workspace", ".stellar-risk-desk-testnet-secret.json");
writeFileSync(privatePath, JSON.stringify({ accountId, secret, network: "testnet", note: "Testnet only. No mainnet value." }, null, 2), { mode: 0o600 });

const res = await fetch("https://friendbot.stellar.org/?addr=" + accountId);
const body = await res.json().catch(() => ({}));
if (!res.ok) { console.error("Friendbot failed", res.status, JSON.stringify(body).slice(0, 500)); process.exit(1); }

const proof = {
  network: "testnet",
  accountId,
  friendbotTransactionHash: body.hash || null,
  ledger: body.ledger || null,
  createdAt: new Date().toISOString(),
  explorer: "https://stellar.expert/explorer/testnet/account/" + accountId,
  horizon: "https://horizon-testnet.stellar.org/accounts/" + accountId,
  note: "Fresh account funded by Friendbot. Secret seed stored only in private local file outside repo, never committed.",
};
mkdirSync(new URL("../samples", import.meta.url), { recursive: true });
writeFileSync(new URL("../samples/proof.json", import.meta.url), JSON.stringify(proof, null, 2));
console.log(JSON.stringify(proof, null, 2));
