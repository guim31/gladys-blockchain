// -----------------------------------------------------------------------------
// The scene action `read_balance` (one address, or the total) and the
// configuration action `check_now`. They read the balances again when the
// last cycle is older than one interval, and answer with a sentence a scene
// can send by message or read aloud.
//
// Gladys shows in green what a handler returns and in red what it throws:
// every failure throws an ActionFailure carrying the four languages.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { LANGUAGES } from './config.js';
import { clipEntries } from './monitor.js';
import { PHRASES, STATUS, formatBtc, formatMoney, formatTime, render, toBtc } from './texts.js';

const logger = createLogger({ name: 'blockchain-actions' });

export const SCENE_ACTIONS = { BALANCE: 'read_balance' };
export const CONFIG_ACTION = 'check_now';

/** An action failure: its message is the `{ en, fr, de, es }` object Gladys shows in red. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

/** The balance of one entry (an address or the total) in words, with its numbers. */
function describe(monitor, entry, language) {
  const sats = entry.total ? monitor.total()?.sats : monitor.readings.get(entry.address)?.sats;
  if (sats === undefined) {
    return null;
  }
  const value = monitor.valueOf(sats);
  const currency = monitor.config.currency;
  const text = PHRASES[language].balance({
    name: monitor.displayName(entry),
    balance: formatBtc(sats, language),
    value: value === null ? '' : formatMoney(value, currency, language),
  });
  return { text, balance: toBtc(sats), value };
}

/** Scene action: one balance. Outputs `text`, `balance`, `value`, `currency`. */
export async function readBalance(monitor, fields = {}) {
  const language = monitor.config.language;
  const entry = monitor.entryOf(fields.device);
  if (entry === null) {
    throw new ActionFailure(render(STATUS, 'unknownDevice'));
  }
  await monitor.fresh();
  if (monitor.source === null) {
    // The last reading failed: an old balance read out as current would mislead.
    throw new ActionFailure(render(STATUS, 'down'));
  }
  const described = describe(monitor, entry, language);
  if (described === null) {
    throw new ActionFailure(render(STATUS, 'notRead'));
  }
  return {
    text: described.text,
    balance: described.balance,
    value: described.value ?? 0,
    currency: monitor.config.currency,
  };
}

/** Configuration action: every balance now, and what is wrong, in every language. */
export async function checkNow(monitor) {
  if (monitor.config.addresses.length === 0) {
    throw new ActionFailure(render(STATUS, 'noAddress'));
  }
  await monitor.fresh(true);
  logger.info(`Check requested: ${monitor.readings.size} address(es) read`);
  if (monitor.source === null) {
    throw new ActionFailure(render(STATUS, 'down'));
  }
  const entries = [...monitor.config.addresses, ...(monitor.hasTotal() ? [{ total: true }] : [])];
  return Object.fromEntries(
    LANGUAGES.map((language) => {
      const text = entries
        .map((entry) => describe(monitor, entry, language)?.text)
        .filter(Boolean)
        .join(' ');
      const summary = STATUS[language].summary({
        text: text || PHRASES[language].none,
        source: monitor.sourceName(),
        time: formatTime(monitor.lastSuccessAt, language),
      });
      const notes = [];
      if (monitor.valueOf(0) === null) {
        notes.push(STATUS[language].noPrice);
      }
      if (monitor.config.invalidAddresses.length > 0) {
        notes.push(
          STATUS[language].invalid({ values: clipEntries(monitor.config.invalidAddresses) }),
        );
      }
      return [language, [summary, ...notes].join(' ')];
    }),
  );
}
