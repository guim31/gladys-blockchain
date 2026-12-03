// The API clients, on the recorded answers (test/fixtures) and on failures.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  InvalidAddressError,
  SourceError,
  blockchainBalances,
  blockchainLastTransaction,
  blockchainPrice,
  mempoolBalance,
  mempoolLastTransaction,
  mempoolPrice,
} from '../src/sources.js';
import { GENESIS, P2SH, SEGWIT, UNUSED, createApi } from './helpers/world.js';

test('Blockchain.com: every balance in one request, whatever its order', async () => {
  const api = createApi();
  const balances = await blockchainBalances(api.fetch, [SEGWIT, GENESIS, P2SH]);
  assert.deepEqual(Object.fromEntries(balances), {
    [GENESIS]: { sats: 10773288423, txCount: 67640 },
    [P2SH]: { sats: 0, txCount: 759 },
    [SEGWIT]: { sats: 18269271, txCount: 130 },
  });
  assert.deepEqual(api.calls('blockchain.info'), [
    `/multiaddr?active=${SEGWIT}|${GENESIS}|${P2SH}&n=0`,
  ]);
  assert.match(api.requests[0].headers['user-agent'], /^gladys-blockchain/);
});

test('Blockchain.com: last transaction, price, an unused address', async () => {
  const api = createApi();
  assert.equal(
    await blockchainLastTransaction(api.fetch, P2SH),
    Date.parse('2026-11-19T13:51:23Z'),
  );
  assert.equal(await blockchainLastTransaction(api.fetch, UNUSED), null);
  assert.equal(await blockchainPrice(api.fetch, 'EUR'), 51605.31);
  await assert.rejects(blockchainPrice(api.fetch, 'XYZ'), /no XYZ price/);
});

test('Blockchain.com: a refusal, an outage, an invalid address are SourceErrors', async () => {
  const api = createApi();
  api.blockchainDown = 429;
  await assert.rejects(blockchainBalances(api.fetch, [GENESIS]), (err) => {
    assert.ok(err instanceof SourceError);
    assert.equal(err.refused, true);
    assert.equal(err.message, 'Blockchain.com: answered HTTP 429');
    return true;
  });
  api.blockchainDown = 'network';
  await assert.rejects(blockchainBalances(api.fetch, [GENESIS]), /cannot be reached/);
  api.blockchainDown = false;
  await assert.rejects(
    blockchainBalances(api.fetch, [GENESIS, '1BoatSLRHtKNngkdXEeobR76b53LETtpyZ']),
    /HTTP 400/,
  );
});

test('mempool.space: balance with the mempool, last transaction, price', async () => {
  const api = createApi();
  assert.deepEqual(await mempoolBalance(api.fetch, SEGWIT), { sats: 18269271, txCount: 130 });
  assert.deepEqual(await mempoolBalance(api.fetch, P2SH), { sats: 0, txCount: 759 });
  assert.equal(
    await mempoolLastTransaction(api.fetch, P2SH, 0),
    Date.parse('2026-11-19T14:29:50Z'),
  );
  assert.equal(await mempoolLastTransaction(api.fetch, UNUSED, 0), null);
  assert.equal(await mempoolPrice(api.fetch, 'EUR'), 51744);
  await assert.rejects(mempoolBalance(api.fetch, 'nope'), InvalidAddressError);
});

test('mempool.space: an unconfirmed transaction is dated now', async () => {
  const fetchImpl = async () => ({
    status: 200,
    text: async () => JSON.stringify([{ txid: 'a', status: { confirmed: false } }]),
  });
  assert.equal(await mempoolLastTransaction(fetchImpl, SEGWIT, 1234), 1234);
});

test('a body that is not JSON is a SourceError', async () => {
  const fetchImpl = async () => ({ status: 200, text: async () => '<html>' });
  await assert.rejects(mempoolPrice(fetchImpl, 'EUR'), /something else than JSON/);
});
