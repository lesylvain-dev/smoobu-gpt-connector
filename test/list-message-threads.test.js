import test from 'node:test';
import assert from 'node:assert/strict';
import { listMessageThreads } from '../api/_lib/list-message-threads.js';

test('inbox returns only scoped metadata and does not expose message text, names or tokens', async () => {
  const result = await listMessageThreads({ apartmentIds: [8,8,9], pageNumber: 2, pageSize: 50 }, { request: async (path, options) => {
    assert.equal(path, '/api/threads');
    assert.deepEqual(options, { query: { page_number: 2, page_size: 50, 'apartments[]': [8,9] } });
    return { page_number: 2, page_count: 5, threads: [
      { apartment: {id: 8}, booking: {id: 12, guest_name: 'private'}, latest_message: { id: 22, created_at: '2026-12-22 15:00:00', text_content: 'secret', html_content: '<b>secret</b>' } },
      { apartment: {id: 10}, booking: {id: 13}, latest_message: {id: 23, created_at: '2026-12-22 15:02:00'} },
    ] };
  } });
  assert.deepEqual(result, { pageNumber: 2, pageCount: 5, threads: [{ apartmentId: 8, reservationId: 12, latestMessageId: 22, latestMessageAt: '2026-12-22 15:00:00' }] });
});
test('invalid inputs never call Smoobu; malformed response and upstream errors fail loudly', async () => {
  let calls = 0;
  const request = async () => { calls++; return {}; };
  for (const input of [{apartmentIds: []}, {apartmentIds: [0]}, {apartmentIds: [1], pageSize: 101}, {apartmentIds: [1], pageNumber: 0}]) await assert.rejects(listMessageThreads(input, {request}), /Invalid/);
  assert.equal(calls, 0);
  await assert.rejects(listMessageThreads({apartmentIds: [1]}, {request}), /Unexpected/);
  await assert.rejects(listMessageThreads({apartmentIds: [1]}, {request: async () => { throw new Error('test upstream failure'); }}), /upstream failure/);
});
