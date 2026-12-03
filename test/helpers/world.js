// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, fake Blockchain.com and
// mempool.space APIs serving the answers recorded in test/fixtures (on
// 03/12/2026), a manual clock, a temporary /data, and the integration wired
// on top through registerHandlers. Nothing touches the network.
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { Store } from '../../src/store.js';

process.env.LOG_LEVEL ??= 'silent';
process.env.TZ = 'Europe/Paris';

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

// Public, well-known addresses (the genesis block reward, the examples of
// the Bitcoin wiki and of BIP 173), recorded on 03/12/2026.
export const GENESIS = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa';
export const P2SH = '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy';
export const SEGWIT = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
export const RECORDED = [GENESIS, P2SH, SEGWIT];

// A valid address (a BIP 173 example), served by the fakes as never used.
export const UNUSED = 'bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4';

const sha256 = (bytes) => createHash('sha256').update(bytes).digest();

/** A valid legacy address made up from a number (Base58Check of a fake hash). */
export function forgeAddress(n) {
  const payload = Buffer.alloc(21);
  payload.fill(0x5a, 1);
  payload.writeUInt32BE(n + 1, 17);
  const bytes = Buffer.concat([payload, sha256(sha256(payload)).subarray(0, 4)]);
  const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  let value = BigInt(`0x${bytes.toString('hex')}`);
  let text = '';
  while (value > 0n) {
    text = alphabet[Number(value % 58n)] + text;
    value /= 58n;
  }
  for (const byte of bytes) {
    if (byte !== 0) {
      break;
    }
    text = `1${text}`;
  }
  return text;
}

// The answers were recorded around 09:59 Paris time.
export const START = Date.parse('2026-12-03T09:00:00Z');

const json = (status, body) => ({
  status,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
});

/**
 * Fake Blockchain.com and mempool.space. `api.blockchainDown` and
 * `api.mempoolDown`: 'network' (connection refused), a status (429, 503) or
 * false. `api.balance(address, sats, txCount)` changes an address on both.
 */
export function createApi() {
  const multi = fixture('blockchain/multiaddr.json');
  const raw = new Map(RECORDED.map((a) => [a, fixture(`blockchain/rawaddr-${a}.json`)]));
  const mempool = new Map(RECORDED.map((a) => [a, fixture(`mempool/address-${a}.json`)]));
  const mempoolTxs = new Map(RECORDED.map((a) => [a, fixture(`mempool/txs-${a}.json`)]));
  const ticker = fixture('blockchain/ticker.json');
  const prices = fixture('mempool/prices.json');
  const empty = (address) => ({
    address,
    final_balance: 0,
    n_tx: 0,
    total_received: 0,
    total_sent: 0,
  });
  const addEmpty = (address) => {
    multi.addresses.push(empty(address));
    raw.set(address, { ...empty(address), txs: [] });
    mempool.set(address, {
      address,
      chain_stats: {
        funded_txo_count: 0,
        funded_txo_sum: 0,
        spent_txo_count: 0,
        spent_txo_sum: 0,
        tx_count: 0,
      },
      mempool_stats: {
        funded_txo_count: 0,
        funded_txo_sum: 0,
        spent_txo_count: 0,
        spent_txo_sum: 0,
        tx_count: 0,
      },
    });
    mempoolTxs.set(address, []);
  };
  addEmpty(UNUSED);
  for (let n = 0; n < 25; n += 1) {
    addEmpty(forgeAddress(n));
  }

  const api = {
    blockchainDown: false,
    mempoolDown: false,
    requests: [],

    /** A new transaction: balance and count of an address on both sources, at `time` (ms). */
    balance(address, sats, txCount, time) {
      const entry = multi.addresses.find((item) => item.address === address);
      entry.final_balance = sats;
      entry.n_tx = txCount;
      const stats = mempool.get(address);
      stats.chain_stats.funded_txo_sum = sats + stats.chain_stats.spent_txo_sum;
      stats.chain_stats.tx_count = txCount;
      if (time !== undefined) {
        raw.get(address).txs = [{ hash: 'f'.repeat(64), time: time / 1000, result: 0 }];
        mempoolTxs.set(address, [
          { txid: 'f'.repeat(64), status: { confirmed: true, block_time: time / 1000 } },
        ]);
      }
    },

    async fetch(input, init = {}) {
      const url = new URL(input);
      api.requests.push({ url, headers: init.headers ?? {} });
      const down = url.hostname === 'blockchain.info' ? api.blockchainDown : api.mempoolDown;
      if (down === 'network') {
        throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
      }
      if (down) {
        return json(down, 'Too Many Requests');
      }
      const path = url.pathname;
      if (url.hostname === 'blockchain.info') {
        if (path === '/multiaddr') {
          const asked = url.searchParams.get('active').split('|');
          if (asked.some((address) => !multi.addresses.some((e) => e.address === address))) {
            return json(400, fixture('blockchain/invalid-address.json'));
          }
          return json(200, {
            ...multi,
            addresses: multi.addresses.filter((entry) => asked.includes(entry.address)),
          });
        }
        if (path === '/ticker') {
          return json(200, ticker);
        }
        const address = path.split('/').pop();
        return raw.has(address)
          ? json(200, raw.get(address))
          : json(404, { error: 'not-found-or-invalid-arg' });
      }
      if (path === '/api/v1/prices') {
        return json(200, prices);
      }
      const match = /^\/api\/address\/([^/]+)(\/txs)?$/.exec(path);
      if (match && mempool.has(match[1])) {
        return json(200, match[2] ? mempoolTxs.get(match[1]) : mempool.get(match[1]));
      }
      return json(400, 'Invalid Bitcoin address');
    },

    /** Requests made so far to one host, as "path?query". */
    calls(host) {
      return api.requests
        .filter(({ url }) => url.hostname === host)
        .map(({ url }) => `${url.pathname}${url.search}`);
    },
  };
  return api;
}

/** A manual clock. */
export function createClock(start = START) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

/** The configuration text of addresses: `[name, address]` pairs or bare addresses. */
export const addressesText = (...entries) =>
  entries.map((entry) => (Array.isArray(entry) ? `${entry[0]}: ${entry[1]}` : entry)).join('; ');

export const DEFAULT_ADDRESSES = addressesText(['Genesis', GENESIS], P2SH, ['Wiki', SEGWIT]);

/**
 * @param {object} [options]
 * @param {object} [options.config] raw integration config
 * @param {Array} [options.devices] devices already created in Gladys
 * @param {object} [options.api] from createApi
 * @param {boolean} [options.connect]
 */
export async function createWorld({
  config = { addresses: DEFAULT_ADDRESSES },
  devices = [],
  api = createApi(),
  connect = true,
  clock = createClock(),
  timers = false,
  timings,
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-blockchain-')),
} = {}) {
  const gladys = createFakeGladys({ config, devices });
  const store = new Store(dataDir);
  const app = registerHandlers(gladys, {
    store,
    fetch: api.fetch,
    timers,
    now: clock.now,
    timings,
  });
  if (connect) {
    await gladys.connect();
    await app.ready;
    await app.monitor.running;
  }
  return { gladys, fake: gladys.fake, app, monitor: app.monitor, api, clock, store, dataDir };
}

/** Create every discovered device in Gladys, as the user would. */
export async function createAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(device);
  }
  return world.fake.discoveredDevices;
}

/** The discovered device of an address (or of the total, with `total`). */
export const deviceOf = (world, address) =>
  world.fake.discoveredDevices.find((device) => device.external_id.endsWith(`:${address}`));

/** External id of one feature of a device. */
export const featureId = (device, key) =>
  device.features.find((feature) => feature.external_id.endsWith(`:${key}`))?.external_id;

/** Run one refresh cycle, `minutes` later. */
export async function cycle(world, minutes = 10) {
  world.clock.advance(minutes * 60 * 1000);
  await world.monitor.runCycle();
}

/**
 * Capture the integration's log lines at `level` and above (LOG_LEVEL is read
 * at every call). Returns the lines as `{ level, text }`.
 */
export function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  const lines = [];
  const record = (...args) => {
    const text = args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(' ');
    const match = /^\[[^\]]+\] \[(\w+)\]/.exec(text);
    lines.push({ level: match ? match[1].toLowerCase() : 'raw', text });
  };
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  return lines;
}
