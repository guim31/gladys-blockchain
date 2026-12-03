// -----------------------------------------------------------------------------
// Clients of the two public APIs, read without any key or account:
//
//   - Blockchain.com (blockchain.info), the main source:
//       multiaddr?active=a|b&n=0   balances and transaction counts of every
//                                  address in one request (n=0: no transaction
//                                  list), in an order of its own;
//       rawaddr/<address>?limit=1  the last transaction of one address (its
//                                  time, first seen for an unconfirmed one);
//       ticker                     the bitcoin price in about 30 currencies.
//   - mempool.space, the fallback when Blockchain.com does not answer:
//       api/address/<address>      balance (confirmed + mempool) and count;
//       api/address/<address>/txs  the last transactions (block time);
//       api/v1/prices              the bitcoin price in 7 currencies.
//
// Amounts stay integers of satoshis here; the conversion to BTC is the
// caller's. Recorded answers: test/fixtures/{blockchain,mempool}.
// -----------------------------------------------------------------------------

export const SOURCES = { BLOCKCHAIN: 'blockchain', MEMPOOL: 'mempool' };
export const SOURCE_NAMES = { blockchain: 'Blockchain.com', mempool: 'mempool.space' };

export const BLOCKCHAIN_API = 'https://blockchain.info';
export const MEMPOOL_API = 'https://mempool.space/api';
export const EXPLORER = 'https://www.blockchain.com/explorer/addresses/btc';

const USER_AGENT = 'gladys-blockchain (+https://github.com/guim31/gladys-blockchain)';
const TIMEOUT_MS = 20000;

/** A source that did not answer as expected. `refused`: HTTP 429 (rate limit). */
export class SourceError extends Error {
  constructor(source, message, { status = null } = {}) {
    super(`${SOURCE_NAMES[source]}: ${message}`);
    this.source = source;
    this.status = status;
    this.refused = status === 429;
  }
}

/** One address the source says is not valid (HTTP 400). */
export class InvalidAddressError extends SourceError {
  constructor(source, address) {
    super(source, 'invalid address', { status: 400 });
    this.address = address;
  }
}

async function getJson(fetchImpl, source, url) {
  let response;
  try {
    response = await fetchImpl(url, {
      headers: { accept: 'application/json', 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const reason = err?.name === 'TimeoutError' ? 'no answer' : 'cannot be reached';
    throw new SourceError(source, reason);
  }
  const text = await response.text().catch(() => '');
  if (response.status !== 200) {
    throw new SourceError(source, `answered HTTP ${response.status}`, { status: response.status });
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new SourceError(source, 'answered something else than JSON');
  }
}

const isCount = (value) => Number.isSafeInteger(value) && value >= 0;

// --- Blockchain.com ----------------------------------------------------------

/**
 * Balances of every address, one request.
 * @returns {Promise<Map<string, { sats: number, txCount: number }>>}
 */
export async function blockchainBalances(fetchImpl, addresses) {
  const url = `${BLOCKCHAIN_API}/multiaddr?active=${addresses.join('|')}&n=0`;
  const body = await getJson(fetchImpl, SOURCES.BLOCKCHAIN, url);
  const result = new Map();
  for (const entry of Array.isArray(body?.addresses) ? body.addresses : []) {
    if (isCount(entry?.final_balance) && isCount(entry?.n_tx)) {
      // Blockchain.com answers Bech32 addresses lowercase, as we store them.
      result.set(entry.address, { sats: entry.final_balance, txCount: entry.n_tx });
    }
  }
  const missing = addresses.filter((address) => !result.has(address));
  if (missing.length > 0) {
    throw new SourceError(SOURCES.BLOCKCHAIN, `no balance for ${missing.length} address(es)`);
  }
  return result;
}

/** Time of the last transaction of an address, in ms; null for an address never used. */
export async function blockchainLastTransaction(fetchImpl, address) {
  const url = `${BLOCKCHAIN_API}/rawaddr/${address}?limit=1`;
  const body = await getJson(fetchImpl, SOURCES.BLOCKCHAIN, url);
  const tx = Array.isArray(body?.txs) ? body.txs[0] : undefined;
  if (tx === undefined) {
    return null;
  }
  if (!isCount(tx.time)) {
    throw new SourceError(SOURCES.BLOCKCHAIN, 'transaction without time');
  }
  return tx.time * 1000;
}

/** Price of one bitcoin in a currency (ISO code), from the ticker. */
export async function blockchainPrice(fetchImpl, currency) {
  const body = await getJson(fetchImpl, SOURCES.BLOCKCHAIN, `${BLOCKCHAIN_API}/ticker`);
  const price = body?.[currency]?.last;
  if (typeof price !== 'number' || !(price > 0)) {
    throw new SourceError(SOURCES.BLOCKCHAIN, `no ${currency} price`);
  }
  return price;
}

// --- mempool.space -----------------------------------------------------------

/** Balance of one address (confirmed and unconfirmed, like Blockchain.com). */
export async function mempoolBalance(fetchImpl, address) {
  let body;
  try {
    body = await getJson(fetchImpl, SOURCES.MEMPOOL, `${MEMPOOL_API}/address/${address}`);
  } catch (err) {
    throw err.status === 400 ? new InvalidAddressError(SOURCES.MEMPOOL, address) : err;
  }
  const chain = body?.chain_stats;
  const pool = body?.mempool_stats;
  const counts = [
    chain?.funded_txo_sum,
    chain?.spent_txo_sum,
    chain?.tx_count,
    pool?.funded_txo_sum,
    pool?.spent_txo_sum,
    pool?.tx_count,
  ];
  if (!counts.every(isCount)) {
    throw new SourceError(SOURCES.MEMPOOL, 'unexpected address answer');
  }
  return {
    sats: chain.funded_txo_sum - chain.spent_txo_sum + pool.funded_txo_sum - pool.spent_txo_sum,
    txCount: chain.tx_count + pool.tx_count,
  };
}

/** Time of the last transaction, in ms (`now` for one still in the mempool); null if none. */
export async function mempoolLastTransaction(fetchImpl, address, now) {
  const body = await getJson(fetchImpl, SOURCES.MEMPOOL, `${MEMPOOL_API}/address/${address}/txs`);
  if (!Array.isArray(body)) {
    throw new SourceError(SOURCES.MEMPOOL, 'unexpected transactions answer');
  }
  const tx = body[0];
  if (tx === undefined) {
    return null;
  }
  if (tx.status?.confirmed !== true) {
    // mempool.space gives no time to an unconfirmed transaction: seen now.
    return now;
  }
  if (!isCount(tx.status.block_time)) {
    throw new SourceError(SOURCES.MEMPOOL, 'transaction without time');
  }
  return tx.status.block_time * 1000;
}

/** Price of one bitcoin in a currency (USD, EUR, GBP, CAD, CHF, AUD, JPY). */
export async function mempoolPrice(fetchImpl, currency) {
  const body = await getJson(fetchImpl, SOURCES.MEMPOOL, `${MEMPOOL_API}/v1/prices`);
  const price = body?.[currency];
  if (typeof price !== 'number' || !(price > 0)) {
    throw new SourceError(SOURCES.MEMPOOL, `no ${currency} price`);
  }
  return price;
}
