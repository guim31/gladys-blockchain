// Configuration parsing: addresses with their names, defaults, limits.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, MAX_ADDRESSES, normalizeConfig, parseAddresses } from '../src/config.js';
import { GENESIS, P2SH, SEGWIT, forgeAddress } from './helpers/world.js';

test('addresses with a name before or after, or none', () => {
  const { addresses, invalid, dropped } = parseAddresses(
    `Savings: ${SEGWIT}; ${P2SH} Donations\n${GENESIS} ; Cold wallet = ${SEGWIT.toUpperCase()}`,
  );
  assert.deepEqual(addresses, [
    { address: SEGWIT, name: 'Savings' },
    { address: P2SH, name: 'Donations' },
    { address: GENESIS, name: null },
  ]);
  assert.deepEqual(invalid, []);
  assert.equal(dropped, 0);
});

test('an entry without a valid address is reported, the others kept', () => {
  const { addresses, invalid } = parseAddresses(
    `Typo: ${GENESIS.slice(0, -1)}b; ${P2SH}; nothing here`,
  );
  assert.deepEqual(addresses, [{ address: P2SH, name: null }]);
  assert.deepEqual(invalid, [`Typo: ${GENESIS.slice(0, -1)}b`, 'nothing here']);
});

test('20 addresses at most, a duplicate counted once, a long name cut', () => {
  const many = Array.from({ length: 23 }, (_, n) => forgeAddress(n));
  const { addresses, dropped } = parseAddresses([many[0], ...many].join('; '));
  assert.equal(addresses.length, MAX_ADDRESSES);
  assert.equal(dropped, 3);
  const [named] = parseAddresses(`${'x'.repeat(60)}: ${GENESIS}`).addresses;
  assert.equal(named.name.length, 40);
});

test('defaults, and values outside the lists fall back on them', () => {
  assert.deepEqual(normalizeConfig({}), {
    addresses: [],
    invalidAddresses: [],
    droppedAddresses: 0,
    currency: 'EUR',
    refreshMinutes: 10,
    language: 'fr',
  });
  const config = normalizeConfig({
    addresses: GENESIS,
    currency: 'XYZ',
    refresh_interval: '1',
    language: 'it',
  });
  assert.equal(config.currency, DEFAULT_CONFIG.currency);
  assert.equal(config.refreshMinutes, 10);
  assert.equal(config.language, 'fr');
  assert.equal(normalizeConfig({ refresh_interval: '60', currency: 'JPY' }).refreshMinutes, 60);
});
