// The scene action `read_balance` and the configuration action `check_now`:
// a success is returned (green in Gladys), a failure thrown with its four
// languages (red).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG_ACTION, SCENE_ACTIONS } from '../src/actions.js';
import { P2SH, SEGWIT, createApi, createWorld, deviceOf } from './helpers/world.js';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

test('read_balance: the balance of an address, as a sentence and numbers', async (t) => {
  const w = await world(t);
  const ack = await w.fake.sceneAction(SCENE_ACTIONS.BALANCE, {
    device: deviceOf(w, SEGWIT).external_id,
  });
  assert.equal(ack.success, true);
  assert.equal(plain(ack.data.outputs.text), 'Wiki : 0,18269271 BTC (9 427,91 €).');
  assert.equal(ack.data.outputs.balance, 0.18269271);
  assert.equal(ack.data.outputs.value, 9427.91);
  assert.equal(ack.data.outputs.currency, 'EUR');
});

test('read_balance: the total', async (t) => {
  const w = await world(t, { config: { addresses: `${SEGWIT}; ${P2SH}`, language: 'en' } });
  const ack = await w.fake.sceneAction(SCENE_ACTIONS.BALANCE, {
    device: deviceOf(w, 'all').external_id,
  });
  assert.equal(ack.success, true);
  assert.equal(
    plain(ack.data.outputs.text),
    'Bitcoin addresses total: 0.18269271 BTC (€9,427.91).',
  );
});

test('read_balance: a device of another integration fails in red, in four languages', async (t) => {
  const w = await world(t);
  const ack = await w.fake.sceneAction(SCENE_ACTIONS.BALANCE, { device: 'ext:other:thing' });
  assert.equal(ack.success, false);
  assert.equal(ack.error.fr, "Cet appareil n'est pas une adresse suivie par l'intégration.");
  assert.ok(ack.error.de && ack.error.es && ack.error.en);
});

test('read_balance: nothing read and both sources down fails', async (t) => {
  const api = createApi();
  api.blockchainDown = 503;
  api.mempoolDown = 'network';
  const w = await world(t, { api });
  const ack = await w.fake.sceneAction(SCENE_ACTIONS.BALANCE, {
    device: deviceOf(w, SEGWIT).external_id,
  });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /Ni Blockchain\.com ni mempool\.space/);
});

test('check_now: every balance and the source, in the four languages', async (t) => {
  const w = await world(t);
  const ack = await w.fake.action(CONFIG_ACTION);
  assert.equal(ack.success, true);
  assert.deepEqual(Object.keys(ack.data.message), ['en', 'fr', 'de', 'es']);
  assert.match(plain(ack.data.message.fr), /^Genesis : 107,73288423 BTC \(5 559 588,89 €\)\./);
  assert.match(ack.data.message.en, /\(Blockchain\.com, \d\d:\d\d\)$/);
});

test('check_now: no address, or no source, fails in red', async (t) => {
  const empty = await world(t, { config: {} });
  const none = await empty.fake.action(CONFIG_ACTION);
  assert.equal(none.success, false);
  assert.match(none.error.fr, /Aucune adresse à suivre/);

  const api = createApi();
  const w = await world(t, { api });
  api.blockchainDown = 429;
  api.mempoolDown = 503;
  const down = await w.fake.action(CONFIG_ACTION);
  assert.equal(down.success, false);
  assert.match(down.error.es, /Ni Blockchain\.com ni mempool\.space responden/);
});

test('read_balance: sources down after a reading fails rather than read an old balance', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  api.blockchainDown = 503;
  api.mempoolDown = 503;
  w.clock.advance(11 * 60 * 1000);
  const ack = await w.fake.sceneAction(SCENE_ACTIONS.BALANCE, {
    device: deviceOf(w, SEGWIT).external_id,
  });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /Ni Blockchain\.com ni mempool\.space/);
});
