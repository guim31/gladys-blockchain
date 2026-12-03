// The refresh cycle: devices, states, fallback on mempool.space, scene
// triggers, persistence under /data, and the container's own timer.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TRIGGERS, WIDGET_KEY } from '../src/monitor.js';
import {
  GENESIS,
  P2SH,
  SEGWIT,
  createAll,
  createApi,
  createClock,
  createWorld,
  cycle,
  deviceOf,
  featureId,
  forgeAddress,
} from './helpers/world.js';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const DAY = Date.parse('2026-12-03T11:30:00Z');

test('the devices are discovered at once, from the configuration', async (t) => {
  const w = await world(t);
  assert.deepEqual(
    w.fake.discoveredDevices.map((device) => device.name),
    ['Genesis', 'Bitcoin 3J98t1…WNLy', 'Wiki', 'Total des adresses Bitcoin'],
  );
  assert.ok(deviceOf(w, 'all'), 'the total device');
  // Nothing is created yet: no state published.
  assert.deepEqual(w.fake.states, []);
});

test('one address: no total device', async (t) => {
  const w = await world(t, { config: { addresses: SEGWIT } });
  assert.deepEqual(
    w.fake.discoveredDevices.map((device) => device.name),
    ['Bitcoin bc1qar…5mdq'],
  );
});

test('creating a device publishes all its states, and refreshes the widget', async (t) => {
  const w = await world(t);
  await createAll(w);
  const segwit = deviceOf(w, SEGWIT);
  assert.equal(w.fake.lastState(featureId(segwit, 'balance')), 0.18269271);
  assert.equal(w.fake.lastState(featureId(segwit, 'value')), 9427.91);
  assert.equal(w.fake.lastState(featureId(segwit, 'transactions')), 130);
  assert.equal(w.fake.lastState(featureId(segwit, 'last_transaction')), '24/11/2026 22:08');
  const total = deviceOf(w, 'all');
  assert.equal(w.fake.lastState(featureId(total, 'balance')), 107.91557694);
  assert.equal(w.fake.lastState(featureId(total, 'value')), 5569016.8);
  assert.ok(w.fake.widgetRefreshes.includes(WIDGET_KEY));
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
});

test('one multiaddr request per cycle; the last transaction only read when the count moves', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  const first = api.calls('blockchain.info');
  assert.deepEqual(first.filter((call) => call.startsWith('/rawaddr')).length, 3);
  await cycle(w);
  await cycle(w);
  const later = api.calls('blockchain.info').slice(first.length);
  assert.deepEqual(later, [
    `/multiaddr?active=${GENESIS}|${P2SH}|${SEGWIT}&n=0`,
    '/ticker',
    `/multiaddr?active=${GENESIS}|${P2SH}|${SEGWIT}&n=0`,
    '/ticker',
  ]);
  api.balance(SEGWIT, 18269271 + 50000, 131, DAY);
  await cycle(w);
  assert.equal(api.calls('blockchain.info').at(-1), `/rawaddr/${SEGWIT}?limit=1`);
  assert.equal(api.calls('mempool.space').length, 0);
});

test('funds received and sent fire their triggers, with their data', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  await createAll(w);
  assert.deepEqual(w.fake.sceneEvents, [], 'the first reading is the starting point');
  api.balance(SEGWIT, 18269271 + 1500000, 131, DAY);
  await cycle(w);
  api.balance(SEGWIT, 18269271 + 500000, 132, DAY + 60000);
  await cycle(w);
  await cycle(w);
  const device = deviceOf(w, SEGWIT).external_id;
  // Intl separates thousands and units with narrow no-break spaces.
  const events = w.fake.sceneEvents.map(({ key, data }) => ({
    key,
    data: { ...data, text: data.text.replace(/[\u00a0\u202f]/g, ' ') },
  }));
  assert.deepEqual(events, [
    {
      key: TRIGGERS.RECEIVED,
      data: {
        device,
        name: 'Wiki',
        address: SEGWIT,
        amount: 0.015,
        balance: 0.19769271,
        amount_value: 774.08,
        currency: 'EUR',
        text: 'Wiki a reçu 0,015 BTC (774,08 €). Solde : 0,19769271 BTC.',
      },
    },
    {
      key: TRIGGERS.SENT,
      data: {
        device,
        name: 'Wiki',
        address: SEGWIT,
        amount: 0.01,
        balance: 0.18769271,
        amount_value: 516.05,
        currency: 'EUR',
        text: 'Wiki a envoyé 0,01 BTC (516,05 €). Solde : 0,18769271 BTC.',
      },
    },
  ]);
  assert.equal(
    w.fake.lastState(featureId(deviceOf(w, SEGWIT), 'last_transaction')),
    '03/12/2026 12:31',
  );
  assert.equal(w.fake.lastState(featureId(deviceOf(w, SEGWIT), 'transactions')), 132);
});

test('Blockchain.com down: balances from mempool.space, no trigger at the switch', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  await createAll(w);
  api.blockchainDown = 503;
  await cycle(w);
  const balances = api.calls('mempool.space').filter((c) => /^\/api\/address\/\w+$/.test(c));
  assert.equal(balances.length, 3);
  // mempool.space does not count the genesis reward: a new starting point, not a movement.
  assert.equal(w.fake.lastState(featureId(deviceOf(w, GENESIS), 'balance')), 57.72252135);
  assert.deepEqual(w.fake.sceneEvents, []);
  assert.equal(w.fake.lastState(featureId(deviceOf(w, SEGWIT), 'value')), 9453.25);
  assert.equal(w.fake.connectionStatus.connected, true);
  assert.match(w.fake.connectionStatus.message.fr, /lus sur mempool\.space/);
  // A movement seen on mempool.space fires.
  api.balance(SEGWIT, 18269271 + 1000, 131, DAY);
  await cycle(w);
  assert.deepEqual(
    w.fake.sceneEvents.map((event) => [event.key, event.data.amount]),
    [[TRIGGERS.RECEIVED, 0.00001]],
  );
  // Back on Blockchain.com: the status says so.
  api.blockchainDown = false;
  await cycle(w);
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
});

test('a refusal of Blockchain.com pauses it for an hour', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  api.blockchainDown = 429;
  await cycle(w);
  const refused = api.calls('blockchain.info').length;
  api.blockchainDown = false;
  for (let i = 0; i < 5; i += 1) {
    await cycle(w);
  }
  assert.equal(api.calls('blockchain.info').length, refused, 'left alone for an hour');
  await cycle(w);
  assert.ok(api.calls('blockchain.info').length > refused, 'asked again after the hour');
});

test('both sources down: the last balances are kept, the status says it', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  await createAll(w);
  const before = w.fake.states.length;
  api.blockchainDown = 'network';
  api.mempoolDown = 503;
  await cycle(w);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /Neither Blockchain\.com nor mempool\.space/);
  assert.equal(w.fake.lastState(featureId(deviceOf(w, SEGWIT), 'balance')), 0.18269271);
  assert.equal(w.fake.states.length, before, 'nothing new published');
  api.blockchainDown = false;
  api.mempoolDown = false;
  await cycle(w);
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
});

test('no price: the balances still arrive, the value waits', async (t) => {
  const api = createApi();
  const original = api.fetch;
  api.fetch = async (input, init) =>
    /ticker|prices/.test(String(input))
      ? { status: 500, text: async () => '' }
      : original(input, init);
  const w = await world(t, { api, config: { addresses: SEGWIT } });
  await createAll(w);
  const segwit = deviceOf(w, SEGWIT);
  assert.equal(w.fake.lastState(featureId(segwit, 'balance')), 0.18269271);
  assert.equal(w.fake.lastState(featureId(segwit, 'value')), undefined);
  assert.equal(w.fake.connectionStatus.connected, true);
  assert.match(w.fake.connectionStatus.message.fr, /Pas de cours du bitcoin/);
});

test('a movement made while stopped fires at the next start, and only once', async (t) => {
  const api = createApi();
  const first = await createWorld({ api });
  await first.app.stop();
  api.balance(P2SH, 2500, 760, DAY);
  const second = await world(t, { api, dataDir: first.dataDir, clock: createClock(DAY) });
  assert.deepEqual(
    second.fake.sceneEvents.map((event) => [event.key, event.data.address, event.data.amount]),
    [[TRIGGERS.RECEIVED, P2SH, 0.000025]],
  );
  await second.app.stop();
  const third = await world(t, { api, dataDir: first.dataDir, clock: createClock(DAY) });
  assert.deepEqual(third.fake.sceneEvents, []);
  const saved = JSON.parse(await readFile(join(first.dataDir, 'blockchain.json'), 'utf8'));
  assert.deepEqual(saved.addresses[P2SH], {
    sats: 2500,
    txCount: 760,
    source: 'blockchain',
    lastTxAt: DAY,
  });
});

test('a trigger Gladys did not take fires at the next cycle', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  api.balance(SEGWIT, 1, 131, DAY);
  const original = w.gladys.publishSceneEvent.bind(w.gladys);
  let refuse = true;
  w.gladys.publishSceneEvent = async (...args) => {
    if (refuse) {
      throw new Error('HTTP 503');
    }
    return original(...args);
  };
  await cycle(w);
  assert.deepEqual(w.fake.sceneEvents, []);
  refuse = false;
  await cycle(w);
  assert.deepEqual(
    w.fake.sceneEvents.map((event) => event.key),
    [TRIGGERS.SENT],
  );
  await cycle(w);
  assert.equal(w.fake.sceneEvents.length, 1);
});

test('a new currency changes the unit of the value and the value itself', async (t) => {
  const w = await world(t);
  await createAll(w);
  const unitOf = () =>
    deviceOf(w, SEGWIT).features.find((feature) => feature.external_id.endsWith(':value')).unit;
  assert.equal(unitOf(), 'euro');
  await w.fake.configUpdated({ addresses: w.fake.config.addresses, currency: 'USD' });
  assert.equal(unitOf(), 'dollar');
  assert.equal(w.fake.lastState(featureId(deviceOf(w, SEGWIT), 'value')), 10202.74);
  await w.fake.configUpdated({ addresses: w.fake.config.addresses, currency: 'CHF' });
  assert.equal(unitOf(), undefined);
});

test('an address removed from the configuration is forgotten', async (t) => {
  const w = await world(t);
  await w.fake.configUpdated({ addresses: SEGWIT });
  assert.deepEqual(
    w.fake.discoveredDevices.map((device) => device.name),
    ['Bitcoin bc1qar…5mdq'],
  );
  assert.deepEqual([...w.monitor.readings.keys()], [SEGWIT]);
  assert.deepEqual(Object.keys(w.monitor.data.addresses), [SEGWIT]);
});

test('invalid entries and no address at all are said in the status', async (t) => {
  const w = await world(t, { config: { addresses: `Typo: 1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb` } });
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.fr, /Aucune adresse à suivre/);
  assert.match(w.fake.connectionStatus.message.fr, /non valide, ignorée : Typo/);
});

test('the container reads on its own timer, without Gladys polling', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const api = createApi();
  const clock = createClock();
  const w = await world(t, { api, clock, timers: true, config: { addresses: SEGWIT } });
  await createAll(w);
  api.balance(SEGWIT, 42, 131, DAY);
  clock.advance(10 * 60 * 1000);
  t.mock.timers.tick(10 * 60 * 1000);
  await w.monitor.running;
  assert.equal(w.fake.lastState(featureId(deviceOf(w, SEGWIT), 'balance')), 4.2e-7);
});

test('a Gladys polling anyway gets an answer, without extra requests', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  await createAll(w);
  const count = api.requests.length;
  await w.fake.poll(deviceOf(w, SEGWIT));
  assert.equal(api.requests.length, count, 'the last cycle is recent');
  w.clock.advance(6 * 60 * 1000);
  await w.fake.poll(deviceOf(w, SEGWIT));
  assert.ok(api.requests.length > count);
});

test('last transactions: 3 lookups per cycle at most, the others at the next cycles', async (t) => {
  const api = createApi();
  const addresses = Array.from({ length: 5 }, (_, n) => forgeAddress(n));
  const w = await world(t, { api, config: { addresses: addresses.join('; ') } });
  await createAll(w);
  for (const address of addresses) {
    api.balance(address, 1000, 1, DAY);
  }
  const lookups = () => api.calls('blockchain.info').filter((c) => c.startsWith('/rawaddr')).length;
  await cycle(w);
  assert.equal(lookups(), 3);
  const dated = () =>
    addresses.filter((a) => w.fake.lastState(featureId(deviceOf(w, a), 'last_transaction')));
  assert.equal(dated().length, 3);
  await cycle(w);
  assert.equal(lookups(), 5);
  assert.equal(dated().length, 5);
  await cycle(w);
  assert.equal(lookups(), 5, 'known counts are not looked up again');
});

test('a refusal on a last-transaction lookup pauses Blockchain.com too', async (t) => {
  const api = createApi();
  const w = await world(t, { api, config: { addresses: SEGWIT } });
  const original = api.fetch;
  api.fetch = async (input, init) =>
    String(input).includes('/rawaddr/')
      ? { status: 429, text: async () => 'Too Many Requests' }
      : original(input, init);
  w.monitor.fetch = api.fetch;
  api.balance(SEGWIT, 5, 131, DAY);
  await cycle(w);
  const count = api.calls('blockchain.info').length;
  await cycle(w);
  assert.equal(api.calls('blockchain.info').length, count, 'left alone');
  assert.ok(api.calls('mempool.space').length > 0, 'mempool.space serves meanwhile');
});

test('a status Gladys did not take is sent again at the next cycle', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  const original = w.gladys.setConnectionStatus.bind(w.gladys);
  w.gladys.setConnectionStatus = async () => {
    throw new Error('HTTP 503');
  };
  api.blockchainDown = 503;
  await cycle(w);
  w.gladys.setConnectionStatus = original;
  await cycle(w);
  assert.match(w.fake.connectionStatus.message.en, /balances are read on mempool\.space/);
});

test('an invalid entry is clipped in the status, never echoed in full', async (t) => {
  const secret = 'abandon ability able about above absent absorb abstract absurd abuse';
  const w = await world(t, { config: { addresses: `${secret}; ${SEGWIT}` } });
  const message = w.fake.connectionStatus.message.en;
  assert.ok(!message.includes(secret));
  assert.match(message, /abandon ability…/);
});
