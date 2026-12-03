// The `balances` widget: valid for the core, names of Gladys, settings, cap.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { WIDGET_KEY } from '../src/monitor.js';
import { MAX_ITEMS } from '../src/widgets.js';
import {
  SEGWIT,
  createAll,
  createApi,
  createWorld,
  deviceOf,
  forgeAddress,
} from './helpers/world.js';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

async function content(w, options) {
  const ack = await w.fake.widgetGet(WIDGET_KEY, options);
  assert.equal(ack.success, true);
  const value = ack.data.content;
  assert.deepEqual(validateWidgetContent(value), []);
  return value;
}

const plain = (text) => text.replace(/[\u00a0\u202f]/g, ' ');

test('one row per address and the total, the source in the footer', async (t) => {
  const w = await world(t);
  const { components } = await content(w, { language: 'fr' });
  assert.equal(components.length, 2);
  const [list, caption] = components;
  assert.deepEqual(
    list.items.map((item) => [item.title, plain(item.subtitle)]),
    [
      ['Genesis', '107,73288423 BTC · 5 559 588,89 €'],
      ['Bitcoin 3J98t1…WNLy', '0 BTC · 0,00 €'],
      ['Wiki', '0,18269271 BTC · 9 427,91 €'],
      ['Total des adresses Bitcoin', '107,91557694 BTC · 5 569 016,80 €'],
    ],
  );
  const wiki = list.items[2];
  assert.equal(
    wiki.description,
    `${SEGWIT}\nTransactions : 130\nDernière transaction : 24/11/2026 22:08`,
  );
  assert.equal(wiki.links[0].url, `https://www.blockchain.com/explorer/addresses/btc/${SEGWIT}`);
  assert.match(caption.text, /^Blockchain\.com · 03\/12\/2026 \d\d:\d\d$/);
});

test('the names given in Gladys, and a refresh when one changes', async (t) => {
  const w = await world(t);
  await createAll(w);
  const device = { ...deviceOf(w, SEGWIT), name: 'My savings' };
  const before = w.fake.widgetRefreshes.length;
  w.clock.advance(60000);
  await w.fake.deviceUpdated(device);
  assert.equal(w.fake.widgetRefreshes.length, before + 1);
  const { components } = await content(w, { language: 'en' });
  assert.equal(components[0].items[2].title, 'My savings');
});

test('the settings hide the value and the total', async (t) => {
  const w = await world(t);
  const { components } = await content(w, {
    language: 'en',
    settings: { show_value: false, show_total: false },
  });
  assert.deepEqual(
    components[0].items.map((item) => item.subtitle),
    ['107.73288423 BTC', '0 BTC', '0.18269271 BTC'],
  );
});

test('more than 8 rows: 7 addresses and the total, the footer says so', async (t) => {
  const addresses = Array.from({ length: 10 }, (_, n) => forgeAddress(n)).join('; ');
  const w = await world(t, { config: { addresses, language: 'en' } });
  const { components } = await content(w, { language: 'en' });
  assert.equal(components[0].items.length, MAX_ITEMS);
  assert.equal(components[0].items.at(-1).title, 'Bitcoin addresses total');
  assert.match(components[1].text, / · 7\/10 shown$/);
});

test('nothing to show: no address, or waiting for the sources', async (t) => {
  const empty = await world(t, { config: {} });
  assert.deepEqual((await content(empty, { language: 'de' })).components[0], {
    type: 'text',
    variant: 'heading',
    text: 'Keine Adresse verfolgt',
  });
  const api = createApi();
  api.blockchainDown = 503;
  api.mempoolDown = 503;
  const down = await world(t, { api });
  assert.equal(
    (await content(down, { language: 'es' })).components[0].text,
    'Esperando los saldos…',
  );
});
