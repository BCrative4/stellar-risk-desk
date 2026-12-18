// Stellar Risk Desk core logic.
// Read only. Uses Horizon testnet public API. No keys, no signing, no funds.
export const HORIZON = "https://horizon-testnet.stellar.org";

export function isAccountId(value) {
  return typeof value === "string" && /^G[A-Z2-7]{55}$/.test(value.trim());
}

export function isAssetCode(value) {
  return typeof value === "string" && /^[A-Za-z0-9]{1,12}$/.test(value.trim());
}

async function getJson(path) {
  const res = await fetch(HORIZON + path, { headers: { accept: "application/json" } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error("Horizon " + res.status + " for " + path);
  return res.json();
}

function finding(list, points, label, detail) {
  list.push({ points, label, detail });
}

function verdictFor(score) {
  if (score >= 80) return "LOW RISK";
  if (score >= 60) return "MEDIUM RISK";
  if (score >= 40) return "HIGH RISK";
  return "VERY HIGH RISK";
}

export async function checkAccount(accountId) {
  const id = String(accountId || "").trim().toUpperCase();
  const findings = [];
  let score = 100;
  if (!isAccountId(id)) {
    return { kind: "account", input: id, exists: false, score: 0, verdict: "VERY HIGH RISK",
      findings: [{ points: -100, label: "Bad account format", detail: "Account id must start with G and be 56 characters." }] };
  }
  const account = await getJson("/accounts/" + id);
  if (!account) {
    return { kind: "account", input: id, exists: false, score: 5, verdict: "VERY HIGH RISK",
      findings: [{ points: -95, label: "Account not found on testnet", detail: "No ledger entry. It may be unfunded, wrong network, or fake." }] };
  }
  const balances = account.balances || [];
  const native = balances.find((b) => b.asset_type === "native");
  const trustlines = balances.filter((b) => b.asset_type !== "native" && b.asset_type !== "liquidity_pool_shares");
  const lpShares = balances.filter((b) => b.asset_type === "liquidity_pool_shares");
  const xlm = native ? Number(native.balance) : 0;

  if (xlm < 2) { score -= 25; finding(findings, -25, "Very low XLM", "Balance " + xlm + " XLM. Near minimum reserve, hard to operate."); }
  else if (xlm < 10) { score -= 10; finding(findings, -10, "Low XLM", "Balance " + xlm + " XLM."); }
  else finding(findings, 0, "XLM balance ok", xlm + " XLM.");

  if (!account.home_domain) { score -= 10; finding(findings, -10, "No home domain", "No stellar.toml identity anchor. Harder to verify who runs this account."); }
  else finding(findings, 0, "Home domain set", account.home_domain);

  const flags = account.flags || {};
  if (flags.auth_clawback_enabled) { score -= 20; finding(findings, -20, "Clawback enabled", "Issuer can claw back issued assets from holders."); }
  if (flags.auth_revocable) { score -= 10; finding(findings, -10, "Auth revocable", "Issuer can revoke trustline authorization and freeze balances."); }
  if (flags.auth_required) { score -= 5; finding(findings, -5, "Auth required", "Holders need issuer approval before holding the asset."); }
  if (flags.auth_immutable) finding(findings, 0, "Auth immutable", "Issuer flags are locked. Good sign for holders.");

  const signers = account.signers || [];
  const thresholds = account.thresholds || {};
  if (signers.length > 1) finding(findings, 0, "Multiple signers", signers.length + " signers. Check weights before trusting.");
  if ((thresholds.high_threshold || 0) === 0 && signers.length <= 1) {
    score -= 5; finding(findings, -5, "Single signer, zero high threshold", "One key controls everything. Key loss or theft is total.");
  }

  if (trustlines.length === 0 && (account.subentry_count || 0) === 0) {
    score -= 10; finding(findings, -10, "Empty fresh account shape", "No trustlines and no subentries. Treat as unproven until history builds.");
  }

  const unauthorized = trustlines.filter((b) => b.is_authorized === false);
  if (unauthorized.length) { score -= 10; finding(findings, -10, "Unauthorized trustlines", unauthorized.length + " trustline(s) not authorized by issuer."); }

  let recentTx = [];
  try {
    const tx = await getJson("/accounts/" + id + "/transactions?limit=10&order=desc");
    recentTx = (tx && tx._embedded && tx._embedded.records) || [];
  } catch { recentTx = []; }
  if (recentTx.length === 0) { score -= 15; finding(findings, -15, "No transaction history", "Fresh or dormant account. No track record to judge."); }
  else finding(findings, 0, "Recent activity", recentTx.length + " recent transactions sampled, latest " + (recentTx[0].created_at || "unknown") + ".");

  score = Math.max(0, Math.min(100, score));
  return {
    kind: "account", input: id, exists: true, score, verdict: verdictFor(score),
    summary: {
      xlmBalance: xlm,
      trustlineCount: trustlines.length,
      liquidityPoolShares: lpShares.length,
      subentryCount: account.subentry_count,
      homeDomain: account.home_domain || null,
      flags, thresholds,
      signerCount: signers.length,
      lastModified: account.last_modified_time || null,
      trustlines: trustlines.map((b) => ({ asset: b.asset_code, issuer: b.asset_issuer, balance: b.balance, limit: b.limit, authorized: b.is_authorized !== false })),
    },
    findings,
  };
}

export async function checkAsset(codeRaw, issuerRaw) {
  const code = String(codeRaw || "").trim().toUpperCase();
  const issuer = String(issuerRaw || "").trim().toUpperCase();
  const findings = [];
  let score = 100;
  if (!isAssetCode(code) || !isAccountId(issuer)) {
    return { kind: "asset", input: code + ":" + issuer, exists: false, score: 0, verdict: "VERY HIGH RISK",
      findings: [{ points: -100, label: "Bad asset format", detail: "Need asset code 1 to 12 chars and issuer account starting with G." }] };
  }
  const assetPage = await getJson("/assets?asset_code=" + encodeURIComponent(code) + "&asset_issuer=" + issuer);
  const records = (assetPage && assetPage._embedded && assetPage._embedded.records) || [];
  const asset = records[0];
  if (!asset) {
    return { kind: "asset", input: code + ":" + issuer, exists: false, score: 5, verdict: "VERY HIGH RISK",
      findings: [{ points: -95, label: "Asset not found on testnet", detail: "No trustlines or no such issuer pair. Classic fake token shape." }] };
  }
  const holders = (asset.accounts && asset.accounts.authorized) || 0;
  const supply = Number((asset.balances && asset.balances.authorized) || 0);
  const pools = asset.num_liquidity_pools || 0;
  const poolAmount = Number(asset.liquidity_pools_amount || 0);

  if (holders < 10) { score -= 30; finding(findings, -30, "Tiny holder base", holders + " authorized holders. Easy to fake, hard to exit."); }
  else if (holders < 100) { score -= 15; finding(findings, -15, "Small holder base", holders + " authorized holders."); }
  else finding(findings, 0, "Holder base", holders + " authorized holders.");

  if (pools === 0) { score -= 25; finding(findings, -25, "No liquidity pools", "No AMM pool holds this asset. Exit may be impossible."); }
  else finding(findings, 0, "Liquidity pools", pools + " pools, pool amount " + poolAmount + " " + code + ".");

  const flags = asset.flags || {};
  if (flags.auth_clawback_enabled) { score -= 20; finding(findings, -20, "Clawback enabled", "Issuer can claw back your balance."); }
  if (flags.auth_revocable) { score -= 10; finding(findings, -10, "Auth revocable", "Issuer can freeze your trustline."); }
  if (flags.auth_required) { score -= 5; finding(findings, -5, "Auth required", "You need issuer approval to hold."); }
  if (flags.auth_immutable) finding(findings, 0, "Auth immutable", "Issuer cannot change flags later.");

  // Issuer account check reuses account logic, lighter weight.
  const issuerCheck = await checkAccount(issuer);
  if (!issuerCheck.exists) { score -= 30; finding(findings, -30, "Issuer account missing", "Issuer has no ledger entry."); }
  else if (!issuerCheck.summary.homeDomain) { score -= 10; finding(findings, -10, "Issuer has no home domain", "No stellar.toml to verify the issuer identity."); }
  else finding(findings, 0, "Issuer home domain", issuerCheck.summary.homeDomain);

  // Order book depth versus XLM.
  let book = null;
  try {
    const type = code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12";
    book = await getJson("/order_book?selling_asset_type=" + type + "&selling_asset_code=" + encodeURIComponent(code) +
      "&selling_asset_issuer=" + issuer + "&buying_asset_type=native&limit=20");
  } catch { book = null; }
  let spreadPct = null, bidDepth = 0, askDepth = 0;
  if (book && book.bids && book.asks && book.bids.length && book.asks.length) {
    const bestBid = Number(book.bids[0].price);
    const bestAsk = Number(book.asks[0].price);
    bidDepth = book.bids.reduce((s, b) => s + Number(b.amount), 0);
    askDepth = book.asks.reduce((s, a) => s + Number(a.amount), 0);
    if (bestBid > 0) spreadPct = ((bestAsk - bestBid) / bestBid) * 100;
    if (spreadPct !== null && spreadPct > 20) { score -= 15; finding(findings, -15, "Wide spread", "Spread " + spreadPct.toFixed(1) + "% versus XLM. Selling hurts."); }
    else if (spreadPct !== null) finding(findings, 0, "Spread versus XLM", spreadPct.toFixed(2) + "%.");
    if (bidDepth < 100) { score -= 10; finding(findings, -10, "Thin bids", "Top 20 bids total " + bidDepth.toFixed(2) + " " + code + "."); }
  } else {
    score -= 15; finding(findings, -15, "No order book versus XLM", "No live bids and asks. Price discovery is missing.");
  }

  score = Math.max(0, Math.min(100, score));
  return {
    kind: "asset", input: code + ":" + issuer, exists: true, score, verdict: verdictFor(score),
    summary: {
      assetCode: code, issuer, holders, supplyAuthorized: supply,
      liquidityPools: pools, liquidityPoolAmount: poolAmount,
      claimableBalances: asset.num_claimable_balances || 0,
      flags,
      issuerHomeDomain: issuerCheck.exists ? issuerCheck.summary.homeDomain : null,
      issuerScore: issuerCheck.score,
      orderBook: { spreadPct, bidDepthTop20: bidDepth, askDepthTop20: askDepth },
    },
    findings,
  };
}

export async function fullCheck({ account, assetCode, assetIssuer } = {}) {
  const parts = [];
  if (account) parts.push(await checkAccount(account));
  if (assetCode && assetIssuer) parts.push(await checkAsset(assetCode, assetIssuer));
  if (!parts.length) throw new Error("Give account, or asset code plus issuer.");
  const score = Math.round(parts.reduce((s, p) => s + p.score, 0) / parts.length);
  return {
    tool: "Stellar Risk Desk",
    network: "testnet",
    horizon: HORIZON,
    checkedAt: new Date().toISOString(),
    score, verdict: verdictFor(score),
    note: "Read only Horizon check. Not financial advice. Verify issuer from official source before sending value.",
    parts,
  };
}
