// -----------------------------------------------------------------------------
// The monitor: reads the balances of the followed addresses, publishes the
// devices and their states, fires the scene triggers and serves the widget and
// the actions.
//
// Cadence: one cycle every `refresh_interval` minutes (5 at least):
//   - one Blockchain.com `multiaddr` request for every address at once; if it
//     fails, one mempool.space request per address, spaced out;
//   - one price request (ticker), from the same source first;
//   - one request per address whose transaction count changed, for the time
//     of its last transaction (known counts are kept under /data).
// A refusal of Blockchain.com (HTTP 429) pauses it for an hour: mempool.space
// serves meanwhile.
//
// Triggers `funds_received` / `funds_sent`: the balance of an address went up
// or down since the last reading of the same source. The two sources may not
// count exactly alike (unconfirmed transactions, coinbase outputs): when the
// source changes, the new reading is a new starting point, without trigger.
// The last balances are kept under /data, so a movement made while the
// integration was stopped fires at the next start, and nothing fires twice.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { shortAddress } from './address.js';
import {
  addressIds,
  addressName,
  buildAddressDevice,
  buildTotalDevice,
  totalIds,
} from './device.js';
import {
  InvalidAddressError,
  SOURCES,
  SOURCE_NAMES,
  blockchainBalances,
  blockchainLastTransaction,
  blockchainPrice,
  mempoolBalance,
  mempoolLastTransaction,
  mempoolPrice,
} from './sources.js';
import {
  NAMES,
  PHRASES,
  STATUS,
  formatBtc,
  formatDate,
  formatMoney,
  join,
  render,
  toBtc,
} from './texts.js';

const logger = createLogger({ name: 'blockchain' });

export const WIDGET_KEY = 'balances';
export const TRIGGERS = { RECEIVED: 'funds_received', SENT: 'funds_sent' };

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

export const DEFAULT_TIMINGS = {
  heartbeatMs: 12 * HOUR,
  // After a 429 of Blockchain.com, it is left alone this long.
  blockchainPauseMs: HOUR,
  // Between two requests of one cycle to the same source (mempool.space
  // balances, last transactions).
  spacingMs: 2000,
  // Last transactions read per cycle at most; the others wait for the next
  // cycles (20 new addresses are dated within 7 cycles).
  maxLookups: 3,
  // requestWidgetRefresh is rate-limited to one call every 10 s by the core.
  widgetRefreshMs: 10000,
};

const round2 = (value) => Math.round(value * 100) / 100;

export class Monitor {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK fake)
   * @param {object} options.store see src/store.js
   * @param {Function} [options.fetch] fetch
   * @param {boolean} [options.timers] false: no background timer (tests drive the cycles)
   * @param {Function} [options.now] clock in ms
   * @param {object} [options.timings] overrides of DEFAULT_TIMINGS
   */
  constructor({ gladys, store, fetch: fetchImpl, timers = true, now, timings }) {
    this.gladys = gladys;
    this.store = store;
    this.fetch = fetchImpl ?? ((...args) => fetch(...args));
    this.timers = timers;
    this.now = now ?? (() => Date.now());
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.config = null;
    this.data = emptyData();
    // address -> { sats, txCount, lastTxAt, source, readAt }
    this.readings = new Map();
    // { value, currency, source, readAt } or null
    this.price = null;
    // Source of the balances of the last cycle, null when none answered.
    this.source = null;
    this.lastSuccessAt = null;
    this.lastCycleAt = -Infinity;
    this.lookups = 0;
    this.blockchainPausedUntil = -Infinity;
    this.discovered = null;
    this.statusMessage = undefined;
    this.cycleTimer = null;
    this.running = null;
    this.lastRefreshAt = -Infinity;
    this.refreshTimer = null;
    this.signature = null;
    this.stopped = false;
    // Keys of the failures already logged, so a repeated one is not logged again.
    this.failing = new Set();
  }

  /** Log a failure once (warn or error), then at debug until `recovered(key)`. */
  failed(key, level, message, err) {
    const details = err ? [message, err] : [message];
    if (this.failing.has(key)) {
      logger.debug(...details);
      return;
    }
    this.failing.add(key);
    logger[level](...details);
  }

  /** One line when a failure logged by `failed(key)` is over. */
  recovered(key, message) {
    if (this.failing.delete(key)) {
      logger.info(message);
    }
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    this.config = config;
    const saved = await this.store.load();
    if (saved?.version === 1 && saved.addresses && typeof saved.addresses === 'object') {
      this.data = { ...emptyData(), addresses: saved.addresses };
    }
    this.warnAboutConfig();
    logger.info(
      `Started: ${config.addresses.length} address(es) read every ${config.refreshMinutes} min`,
    );
    this.schedule();
    await this.publishDiscovered();
    this.runCycle();
  }

  /** Reconnection: Gladys may have restarted, publish everything again. */
  async resync(config) {
    this.config = config;
    this.discovered = null;
    await this.publishDiscovered();
    this.statusMessage = undefined;
    await this.updateConnectionStatus();
    this.gladys.forgetPublishedStates?.();
    await this.publishStates();
    this.requestRefresh();
  }

  async reconfigure(config) {
    await this.running;
    const currencyChanged = this.config?.currency !== config.currency;
    this.config = config;
    for (const address of this.readings.keys()) {
      if (!config.addresses.some((entry) => entry.address === address)) {
        this.readings.delete(address);
      }
    }
    if (currencyChanged) {
      this.price = null;
    }
    logger.info('Configuration saved');
    this.warnAboutConfig();
    // Names, language or currency (the unit of the value) may have changed.
    this.discovered = null;
    this.schedule();
    await this.runCycle();
    this.requestRefresh();
  }

  async stop() {
    this.stopped = true;
    clearInterval(this.cycleTimer);
    clearTimeout(this.refreshTimer);
    this.cycleTimer = null;
    await this.running?.catch(() => {});
    await this.store.flush();
  }

  schedule() {
    if (!this.timers || this.stopped) {
      return;
    }
    clearInterval(this.cycleTimer);
    this.cycleTimer = setInterval(() => this.runCycle(), this.config.refreshMinutes * MINUTE);
    this.cycleTimer.unref?.();
  }

  warnAboutConfig() {
    const { addresses, invalidAddresses, droppedAddresses } = this.config;
    if (addresses.length === 0) {
      logger.warn('No address to follow');
    }
    if (invalidAddresses.length > 0) {
      logger.warn(`Not a valid Bitcoin address, ignored: ${invalidAddresses.length} entry(ies)`);
    }
    if (droppedAddresses > 0) {
      logger.warn(`${droppedAddresses} address(es) beyond the limit ignored`);
    }
  }

  // --- Lookups -----------------------------------------------------------------

  /** Whether the total device exists: two addresses at least. */
  hasTotal() {
    return this.config.addresses.length >= 2;
  }

  /** The configured entry of a device external id, `{ total: true }`, or null. */
  entryOf(externalId) {
    if (!externalId) {
      return null;
    }
    if (this.hasTotal() && totalIds(this.gladys).device === externalId) {
      return { total: true };
    }
    return (
      this.config.addresses.find(
        (entry) => addressIds(this.gladys, entry.address).device === externalId,
      ) ?? null
    );
  }

  isCreated(externalId) {
    return (this.gladys.devices ?? []).some((device) => device.external_id === externalId);
  }

  /** The name the user gave the device in Gladys, else the one of the configuration. */
  displayName(entry) {
    const id = entry.total
      ? totalIds(this.gladys).device
      : addressIds(this.gladys, entry.address).device;
    const created = (this.gladys.devices ?? []).find((device) => device.external_id === id);
    if (created?.name) {
      return created.name;
    }
    return entry.total ? NAMES[this.config.language].total : addressName(entry);
  }

  /** The total of every address, or null while one of them is not read. */
  total() {
    if (!this.hasTotal()) {
      return null;
    }
    let sats = 0;
    for (const { address } of this.config.addresses) {
      const reading = this.readings.get(address);
      if (!reading) {
        return null;
      }
      sats += reading.sats;
    }
    return { sats };
  }

  /** Value of an amount in the configured currency, or null without a price. */
  valueOf(sats) {
    if (!this.price || this.price.currency !== this.config.currency) {
      return null;
    }
    return round2(toBtc(sats) * this.price.value);
  }

  // --- Cycles ------------------------------------------------------------------

  runCycle() {
    if (this.running || this.stopped) {
      return this.running;
    }
    this.running = this.cycle()
      .catch((err) => this.failed('cycle', 'error', 'Refresh cycle failed', err))
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  async cycle() {
    const now = this.now();
    this.lastCycleAt = now;
    const addresses = this.config.addresses.map((entry) => entry.address);
    const events = [];
    if (addresses.length > 0) {
      const balances = await this.readBalances(addresses, now);
      if (balances) {
        await this.readPrice(now);
        this.lookups = 0;
        for (const [address, balance] of balances.result) {
          await this.accept(address, balance, balances.source, events);
        }
        this.lastSuccessAt = this.now();
      }
    }
    // Addresses removed from the configuration are forgotten.
    for (const address of Object.keys(this.data.addresses)) {
      if (!addresses.includes(address)) {
        delete this.data.addresses[address];
      }
    }
    logger.debug(`Refresh cycle: source ${this.source}, ${events.length} scene event(s)`);
    this.recovered('cycle', 'Refresh cycles work again');
    await this.publishDiscovered();
    await this.publishStates();
    await this.fireAll(events);
    this.store.save(this.data);
    await this.updateConnectionStatus();
    const signature = JSON.stringify([
      [...this.readings].map(([address, r]) => [address, r.sats, r.txCount, r.lastTxAt]),
      this.price?.value,
      this.source,
    ]);
    if (signature !== this.signature) {
      this.signature = signature;
      this.requestRefresh();
    }
  }

  /** Balances from Blockchain.com, else from mempool.space; null if neither answers. */
  async readBalances(addresses, now) {
    if (now >= this.blockchainPausedUntil) {
      try {
        const result = await blockchainBalances(this.fetch, addresses);
        this.recovered('blockchain', 'Blockchain.com answers again');
        this.recovered('sources', 'Balances are read again');
        this.source = SOURCES.BLOCKCHAIN;
        return { source: SOURCES.BLOCKCHAIN, result };
      } catch (err) {
        if (err.refused) {
          this.blockchainPausedUntil = now + this.timings.blockchainPauseMs;
        }
        this.failed('blockchain', 'warn', `${err.message}: mempool.space is used`);
      }
    }
    try {
      const result = new Map();
      for (const [index, address] of addresses.entries()) {
        if (index > 0 && this.timers) {
          await sleep(this.timings.spacingMs);
        }
        try {
          result.set(address, await mempoolBalance(this.fetch, address));
        } catch (err) {
          if (!(err instanceof InvalidAddressError)) {
            throw err;
          }
          this.failed(`invalid:${address}`, 'warn', `${err.message}: ${shortAddress(address)}`);
        }
      }
      this.recovered('sources', 'Balances are read again');
      this.source = SOURCES.MEMPOOL;
      return { source: SOURCES.MEMPOOL, result };
    } catch (err) {
      this.source = null;
      this.failed('sources', 'warn', `${err.message}: the last balances are kept`);
      return null;
    }
  }

  /** The sources in their order of the moment: Blockchain.com first unless paused. */
  sourceOrder(now) {
    return now >= this.blockchainPausedUntil
      ? [SOURCES.BLOCKCHAIN, SOURCES.MEMPOOL]
      : [SOURCES.MEMPOOL];
  }

  async readPrice(now) {
    const { currency } = this.config;
    for (const source of this.sourceOrder(now)) {
      try {
        const read = source === SOURCES.BLOCKCHAIN ? blockchainPrice : mempoolPrice;
        const value = await read(this.fetch, currency);
        this.price = { value, currency, source, readAt: this.now() };
        this.recovered('price', 'The bitcoin price is read again');
        return;
      } catch (err) {
        logger.debug(`Price: ${err.message}`);
      }
    }
    this.failed('price', 'warn', `No ${currency} price from either source`);
  }

  /**
   * Time of the last transaction, from `source` first; undefined if unknown or
   * left for a later cycle (lookups are capped and spaced out).
   */
  async readLastTransaction(address, source) {
    if (this.lookups >= this.timings.maxLookups) {
      return undefined;
    }
    if (this.lookups > 0 && this.timers) {
      await sleep(this.timings.spacingMs);
    }
    this.lookups += 1;
    const order = [source, ...this.sourceOrder(this.now()).filter((other) => other !== source)];
    for (const from of order) {
      if (from === SOURCES.BLOCKCHAIN && this.now() < this.blockchainPausedUntil) {
        continue;
      }
      try {
        return from === SOURCES.BLOCKCHAIN
          ? await blockchainLastTransaction(this.fetch, address)
          : await mempoolLastTransaction(this.fetch, address, this.now());
      } catch (err) {
        if (err.refused && from === SOURCES.BLOCKCHAIN) {
          this.blockchainPausedUntil = this.now() + this.timings.blockchainPauseMs;
        }
        logger.debug(`Last transaction of ${shortAddress(address)}: ${err.message}`);
      }
    }
    return undefined;
  }

  /** A new balance: kept, and a movement collected in `events`. */
  async accept(address, { sats, txCount }, source, events) {
    this.recovered(`invalid:${address}`, `${shortAddress(address)} is read again`);
    const previous = this.data.addresses[address];
    let lastTxAt = previous?.txCount === txCount ? previous.lastTxAt : undefined;
    if (lastTxAt === undefined || lastTxAt === null) {
      lastTxAt = txCount === 0 ? null : await this.readLastTransaction(address, source);
    }
    const record = { sats, txCount, source, ...(lastTxAt === undefined ? {} : { lastTxAt }) };
    this.data.addresses[address] = record;
    // lastTxAt: a time, null for an address never used, undefined while unknown.
    // A lookup left for a later cycle keeps showing the previous date meanwhile.
    const shown = lastTxAt === undefined ? (previous?.lastTxAt ?? undefined) : lastTxAt;
    this.readings.set(address, { ...record, lastTxAt: shown, readAt: this.now() });
    if (previous && previous.source === source && previous.sats !== sats) {
      events.push({
        key: sats > previous.sats ? TRIGGERS.RECEIVED : TRIGGERS.SENT,
        address,
        sats,
        delta: Math.abs(sats - previous.sats),
        previous,
      });
    }
  }

  // --- Scene events ------------------------------------------------------------

  async fireAll(events) {
    for (const event of events) {
      if (!(await this.fire(event))) {
        // Not sent: the previous balance is kept, the movement fires next time.
        this.data.addresses[event.address] = event.previous;
      }
    }
  }

  async fire({ key, address, sats, delta }) {
    const entry = this.config.addresses.find((item) => item.address === address);
    const data = this.eventData(key, entry, sats, delta);
    logger.info(`${key === TRIGGERS.RECEIVED ? 'Received' : 'Sent'}: ${shortAddress(address)}`);
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.recovered('scene', 'Scene triggers work again');
      return true;
    } catch (err) {
      this.failed('scene', 'warn', `Firing the scene trigger failed: ${err.message}`);
      return false;
    }
  }

  /** The flat data of a scene event (fields, then variables of the manifest). */
  eventData(key, entry, sats, delta) {
    const { language, currency } = this.config;
    const value = this.valueOf(delta);
    const phrases = PHRASES[language];
    const params = {
      name: this.displayName(entry),
      amount:
        formatBtc(delta, language) +
        (value === null ? '' : ` (${formatMoney(value, currency, language)})`),
      balance: formatBtc(sats, language),
    };
    return {
      device: addressIds(this.gladys, entry.address).device,
      name: params.name,
      address: entry.address,
      amount: toBtc(delta),
      balance: toBtc(sats),
      amount_value: value ?? 0,
      currency,
      text: (key === TRIGGERS.RECEIVED ? phrases.received : phrases.sent)(params),
    };
  }

  // --- Devices and states --------------------------------------------------------

  devices() {
    const { addresses, currency, language } = this.config;
    const devices = addresses.map((entry) =>
      buildAddressDevice(this.gladys, entry, currency, language),
    );
    if (this.hasTotal()) {
      devices.push(buildTotalDevice(this.gladys, currency, language));
    }
    return devices;
  }

  async publishDiscovered() {
    if (!this.config) {
      return;
    }
    const devices = this.devices();
    const signature = JSON.stringify(devices);
    if (signature === this.discovered) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discovered = signature;
      this.recovered('discovery', 'Publishing the devices works again');
    } catch (err) {
      this.failed('discovery', 'warn', `Publishing the devices failed: ${err.message}`);
    }
  }

  statesOf(ids, sats, reading) {
    const states = [{ device_feature_external_id: ids.balance, state: toBtc(sats) }];
    const value = this.valueOf(sats);
    if (value !== null) {
      states.push({ device_feature_external_id: ids.value, state: value });
    }
    if (reading) {
      states.push({ device_feature_external_id: ids.transactions, state: reading.txCount });
      if (typeof reading.lastTxAt === 'number') {
        states.push({
          device_feature_external_id: ids.last_transaction,
          text: formatDate(reading.lastTxAt, this.config.language),
        });
      }
    }
    return states;
  }

  async publishStates() {
    const states = [];
    for (const { address } of this.config.addresses) {
      const ids = addressIds(this.gladys, address);
      const reading = this.readings.get(address);
      if (reading && this.isCreated(ids.device)) {
        states.push(...this.statesOf(ids, reading.sats, reading));
      }
    }
    const total = this.total();
    const ids = totalIds(this.gladys);
    if (total && this.isCreated(ids.device)) {
      states.push(...this.statesOf(ids, total.sats, null));
    }
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: this.timings.heartbeatMs });
      this.recovered('publish', 'Publishing the states works again');
    } catch (err) {
      // Sent again at the next cycle (the SDK forgets what Gladys refused).
      this.failed('publish', 'warn', `Publishing the states failed: ${err.message}`);
    }
  }

  async updateConnectionStatus() {
    const { addresses, invalidAddresses, droppedAddresses } = this.config;
    const parts = [];
    const read = this.lastCycleAt !== -Infinity && addresses.length > 0;
    if (read && this.source === null) {
      parts.push(render(STATUS, 'down'));
    } else if (read && this.source === SOURCES.MEMPOOL) {
      parts.push(render(STATUS, 'fallback'));
    }
    if (read && this.source !== null && this.valueOf(0) === null) {
      parts.push(render(STATUS, 'noPrice'));
    }
    if (addresses.length === 0) {
      parts.push(render(STATUS, 'noAddress'));
    }
    if (invalidAddresses.length > 0) {
      parts.push(render(STATUS, 'invalid', { values: clipEntries(invalidAddresses) }));
    }
    if (droppedAddresses > 0) {
      parts.push(render(STATUS, 'dropped', { count: droppedAddresses }));
    }
    const message = parts.length > 0 ? join(...parts) : undefined;
    const connected = this.source !== null && this.lastSuccessAt !== null;
    const key = JSON.stringify([connected, message]);
    if (key === this.statusMessage) {
      return;
    }
    try {
      await this.gladys.setConnectionStatus(connected, message);
      // Only once Gladys took it: a failed status is sent again at the next cycle.
      this.statusMessage = key;
    } catch {
      // Gladys unreachable: the connection events of the SDK say it.
    }
  }

  // --- Gladys events -----------------------------------------------------------

  async onDeviceCreated(device) {
    if (this.entryOf(device?.external_id) === null) {
      return;
    }
    // The SDK forgot the states of the device: everything is published again.
    await this.publishStates();
    this.requestRefresh();
  }

  /** A device renamed or deleted in Gladys: the widget shows the names of Gladys. */
  onDeviceChanged(device) {
    if (this.entryOf(device?.external_id) !== null) {
      this.requestRefresh();
    }
  }

  /** onPoll fallback: should_poll is false, but a Gladys polling anyway gets an answer. */
  async poll(device) {
    if (this.entryOf(device?.external_id) === null) {
      return;
    }
    if (this.now() - this.lastCycleAt >= (this.config.refreshMinutes * MINUTE) / 2) {
      await this.runCycle();
    } else {
      await this.publishStates();
    }
  }

  /** The readings, read again if the last cycle is older than one interval (or `force`). */
  async fresh(force = false) {
    if (force || this.now() - this.lastCycleAt >= this.config.refreshMinutes * MINUTE) {
      await this.running;
      await this.runCycle();
    } else {
      await this.running;
    }
  }

  /** The source of the last balances, for a caption: "Blockchain.com". */
  sourceName() {
    const sources = new Set([...this.readings.values()].map((reading) => reading.source));
    return [...sources].map((source) => SOURCE_NAMES[source]).join(', ');
  }

  // --- Widget -------------------------------------------------------------------

  requestRefresh() {
    if (this.stopped) {
      return;
    }
    const now = this.now();
    const wait = this.lastRefreshAt + this.timings.widgetRefreshMs - now;
    if (wait <= 0) {
      this.lastRefreshAt = now;
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    } else if (this.timers && !this.refreshTimer) {
      this.refreshTimer = setTimeout(() => {
        this.refreshTimer = null;
        this.requestRefresh();
      }, wait);
      this.refreshTimer.unref?.();
    }
  }
}

/**
 * The invalid entries of the configuration, each clipped: what a user pasted
 * by mistake (a private key, a seed phrase) is not echoed in full.
 */
export const clipEntries = (entries) =>
  entries.map((entry) => (entry.length <= 16 ? entry : `${entry.slice(0, 15)}…`)).join(' ; ');

function emptyData() {
  return { version: 1, addresses: {} };
}

const sleep = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms).unref?.();
  });
