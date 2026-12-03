// -----------------------------------------------------------------------------
// What the integration writes to `docker logs`: at info, only the lifecycle
// (the start, a movement, a source lost and back, a user action), never one
// line per refresh cycle; a failure that repeats at every cycle is logged
// once, plus one line when it is over. Never a full address.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SEGWIT, captureLogs, createAll, createApi, createWorld, cycle } from './helpers/world.js';

const strip = (line) => line.text.replace(/^\[[^\]]+\] /, '');

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

test('the start is one info line', async (t) => {
  const lines = captureLogs(t, 'info');
  await world(t);
  assert.deepEqual(lines.map(strip), [
    '[INFO] [blockchain] Started: 3 address(es) read every 10 min',
  ]);
});

test('normal refresh cycles write nothing at info', async (t) => {
  const w = await world(t);
  await createAll(w);
  const lines = captureLogs(t, 'info');
  for (let i = 0; i < 4; i += 1) {
    await cycle(w);
  }
  assert.deepEqual(lines, []);
});

test('a movement is one info line, with a shortened address', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  const lines = captureLogs(t, 'info');
  api.balance(SEGWIT, 1, 131);
  await cycle(w);
  await cycle(w);
  assert.deepEqual(lines.map(strip), ['[INFO] [blockchain] Sent: bc1qar…5mdq']);
});

test('a source down at every cycle: one warning, then one line at recovery', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  const lines = captureLogs(t, 'info');
  api.blockchainDown = 503;
  for (let i = 0; i < 4; i += 1) {
    await cycle(w);
  }
  api.mempoolDown = 'network';
  for (let i = 0; i < 3; i += 1) {
    await cycle(w);
  }
  api.blockchainDown = false;
  api.mempoolDown = false;
  await cycle(w);
  assert.deepEqual(lines.map(strip), [
    '[WARN] [blockchain] Blockchain.com: answered HTTP 503: mempool.space is used',
    '[WARN] [blockchain] mempool.space: cannot be reached: the last balances are kept',
    '[INFO] [blockchain] Blockchain.com answers again',
    '[INFO] [blockchain] Balances are read again',
  ]);
  assert.ok(lines.every((line) => !line.text.includes(SEGWIT)));
});

test('a configuration problem is said at the start, without the entries', async (t) => {
  const lines = captureLogs(t, 'info');
  await world(t, { config: { addresses: 'my private key' } });
  assert.deepEqual(lines.map(strip), [
    '[WARN] [blockchain] No address to follow',
    '[WARN] [blockchain] Not a valid Bitcoin address, ignored: 1 entry(ies)',
    '[INFO] [blockchain] Started: 0 address(es) read every 10 min',
  ]);
});
