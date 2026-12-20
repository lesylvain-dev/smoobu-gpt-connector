import test from 'node:test';
import assert from 'node:assert/strict';
import { updateNightlyRate } from '../api/_lib/update-nightly-rate.js';

const date = '2027-01-23';
const now = new Date('2027-01-22T21:00:00Z');
const args = { apartmentId: 7, date, expectedCurrentPrice: 84, newPrice: 89 };
const observed = (price, available = 1) => ({ data: { 7: { [date]: { price, available, min_length_of_stay: 2 } } } });

test('only approved price and single date are written, then read back', async () => {
  const calls = [];
  const replies = [observed(84), { success: true }, observed(89)];
  const result = await updateNightlyRate(args, { now, request: async (path, options) => {
    calls.push({ path, ...options });
    return replies.shift();
  } });
  assert.equal(result.verifiedInSmoobu, true);
  assert.deepEqual(calls, [
    { path: '/api/rates', query: { start_date: date, end_date: date, 'apartments[]': [7] } },
    { path: '/api/rates', method: 'POST', body: { apartments: [7], operations: [{ dates: [date], daily_price: 89 }] } },
    { path: '/api/rates', query: { start_date: date, end_date: date, 'apartments[]': [7] } },
  ]);
});

test('rejects stale/occupied/unpriced nights and invalid dates/prices before any write', async () => {
  for (const data of [observed(85), observed(84, 0), observed(null), observed(89)]) {
    const methods = [];
    await assert.rejects(updateNightlyRate(args, { now, request: async (_, options) => {
      methods.push(options.method ?? 'GET');
      return data;
    } }), { status: 409 });
    assert.deepEqual(methods, ['GET']);
  }
  for (const input of [{ date: '2027-02-29' }, { date: '2027-01-22' }, { newPrice: 89.001 }, { newPrice: 84 }]) {
    await assert.rejects(updateNightlyRate({ ...args, ...input }, { now, request: () => assert.fail('API call') }), { status: 400 });
  }
});

test('never retries an uncertain write or an inconsistent readback', async () => {
  for (const fail of ['post', 'readback']) {
    let calls = 0;
    await assert.rejects(updateNightlyRate(args, { now, request: async () => {
      calls++;
      if (calls === 1) return observed(84);
      if (calls === 2 && fail === 'post') throw new Error('connection interrupted');
      if (calls === 2) return { success: true };
      return observed(84);
    } }), { status: 502 });
    assert.equal(calls, fail === 'post' ? 2 : 3);
  }
});
