import { smoobuRequest } from './smoobu.js';

function reject(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function parisDate(now) {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const fields = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function cents(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 10000) {
    reject('Price must be a positive EUR amount no higher than 10000.');
  }
  const rounded = Math.round(value * 100);
  if (Math.abs(value * 100 - rounded) > 1e-7) reject('Price must have at most two decimal places.');
  return rounded;
}

export async function updateNightlyRate(input, { request = smoobuRequest, now = new Date() } = {}) {
  const { apartmentId, date, expectedCurrentPrice, newPrice } = input;
  if (!Number.isSafeInteger(apartmentId) || apartmentId <= 0) reject('Invalid apartment ID.');
  const parsedDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(date + 'T00:00:00Z') : new Date(NaN);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date || date <= parisDate(now)) {
    reject('Choose one valid future night in Europe/Paris.');
  }
  const expected = cents(expectedCurrentPrice);
  const updated = cents(newPrice);
  if (expected === updated) reject('New price is identical to the expected price.');
  const read = async () => (await request('/api/rates', {
    query: { start_date: date, end_date: date, 'apartments[]': [apartmentId] },
  }))?.data?.[apartmentId]?.[date];

  const before = await read();
  if (before?.available !== 1 || typeof before.price !== 'number' ||
      !Number.isFinite(before.price) || Math.round(before.price * 100) !== expected) {
    reject('Night unavailable, price unavailable, or price changed. Refresh and request a new approval.', 409);
  }
  // Send only the approved price. Never touch min_length_of_stay or availability.
  try {
    const result = await request('/api/rates', { method: 'POST', body: {
      apartments: [apartmentId],
      operations: [{ dates: [date], daily_price: updated / 100 }],
    } });
    if (result?.success !== true) throw new Error('Unconfirmed upstream result');
    const after = await read();
    if (typeof after?.price !== 'number' || Math.round(after.price * 100) !== updated) {
      throw new Error('Unconfirmed price readback');
    }
  } catch {
    // A write may have succeeded even if its response or readback failed. Do not retry.
    reject('Write outcome unverified. Read the current Smoobu rate before taking any further action; do not retry automatically.', 502);
  }
  return { apartmentId, date, previousPrice: expected / 100, newPrice: updated / 100, currency: 'EUR', verifiedInSmoobu: true };
}
