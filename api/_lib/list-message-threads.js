import { smoobuRequest } from './smoobu.js';

// A read-only inbox index: no guest names, content, HTML, access codes or tokens.
// Fetch individual conversations separately to determine inbound/outbound direction.
export async function listMessageThreads(input, { request = smoobuRequest } = {}) {
  const { apartmentIds, pageNumber = 1, pageSize = 25 } = input;
  if (!Array.isArray(apartmentIds) || apartmentIds.length === 0 || apartmentIds.length > 50 ||
    apartmentIds.some(id => !Number.isSafeInteger(id) || id <= 0) ||
    !Number.isSafeInteger(pageNumber) || pageNumber < 1 ||
    !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw Object.assign(new Error('Invalid apartment selection or pagination'), { status: 400 });
  }
  const allowed = new Set(apartmentIds);
  const data = await request('/api/threads', {
    query: { page_number: pageNumber, page_size: pageSize, 'apartments[]': [...allowed] },
  });
  if (!Array.isArray(data?.threads) || !Number.isSafeInteger(data.page_count) || data.page_count < 0 ||
      !Number.isSafeInteger(data.page_number) || data.page_number !== pageNumber) {
    throw Object.assign(new Error('Unexpected Smoobu inbox response'), { status: 502 });
  }
  const threads = [];
  for (const thread of data.threads) {
    const apartmentId = thread?.apartment?.id;
    if (!Number.isSafeInteger(apartmentId)) throw Object.assign(new Error('Unexpected Smoobu inbox property'), { status: 502 });
    if (!allowed.has(apartmentId)) continue;
    const reservationId = thread?.booking?.id;
    const latest = thread?.latest_message;
    if (!Number.isSafeInteger(reservationId) || !Number.isSafeInteger(latest?.id) || typeof latest?.created_at !== 'string') {
      throw Object.assign(new Error('Unexpected Smoobu inbox thread'), { status: 502 });
    }
    threads.push({ apartmentId, reservationId, latestMessageId: latest.id, latestMessageAt: latest.created_at });
  }
  return { pageNumber: data.page_number, pageCount: data.page_count, threads };
}
