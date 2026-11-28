'use strict';

// Shared, fail-closed query parsing for Admin application queues. SQL identifiers
// are supplied by each caller from a fixed allowlist; this module only parses input.
function parseQueueQuery(searchParams, {
  statuses = [], defaultStatus = null,
  sorts = ['createdAt'], defaultSort = 'createdAt', defaultOrder = 'desc',
  defaultPageSize = 25, maxPageSize = 100, maxSearchLength = 100,
} = {}) {
  const rawStatus = searchParams.get('status');
  const status = rawStatus == null || rawStatus === '' ? defaultStatus : rawStatus;
  if (status != null && status !== 'all' && !statuses.includes(status)) {
    return { ok: false, code: 'INVALID_STATUS', message: 'The requested status filter is not supported.' };
  }
  const rawSearch = searchParams.get('q') ?? searchParams.get('search') ?? '';
  const search = String(rawSearch).trim();
  if (search.length > maxSearchLength) {
    return { ok: false, code: 'INVALID_SEARCH', message: `Search must be at most ${maxSearchLength} characters.` };
  }
  const rawSort = searchParams.get('sort') || defaultSort;
  if (!sorts.includes(rawSort)) return { ok: false, code: 'INVALID_SORT', message: 'The requested sort is not supported.' };
  const rawOrder = String(searchParams.get('order') || defaultOrder).toLowerCase();
  if (!['asc', 'desc'].includes(rawOrder)) return { ok: false, code: 'INVALID_ORDER', message: 'Order must be asc or desc.' };
  const rawPage = searchParams.get('page') || '1';
  const rawSize = searchParams.get('pageSize') || searchParams.get('limit') || String(defaultPageSize);
  if (!/^\d+$/.test(rawPage) || !/^\d+$/.test(rawSize)) {
    return { ok: false, code: 'INVALID_PAGINATION', message: 'Page and pageSize must be positive integers.' };
  }
  const page = Number(rawPage); const pageSize = Number(rawSize);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > maxPageSize) {
    return { ok: false, code: 'INVALID_PAGINATION', message: `pageSize must be between 1 and ${maxPageSize}.` };
  }
  return {
    ok: true, status: status === 'all' ? null : status, statusFilter: status,
    search, sort: rawSort, order: rawOrder.toUpperCase(), page, pageSize,
    offset: (page - 1) * pageSize,
  };
}

function statusCounts(rows, states = []) {
  const out = Object.fromEntries(states.map((s) => [s, 0]));
  for (const row of rows || []) {
    const key = String(row.status ?? row.s ?? '').toLowerCase();
    const n = Number(row.count ?? row.n ?? 0);
    if (key && Number.isSafeInteger(n) && n >= 0) out[key] = n;
  }
  return out;
}

function pagination(query, total) {
  const count = Number(total || 0);
  return { page: query.page, pageSize: query.pageSize, total: count, totalPages: Math.ceil(count / query.pageSize) };
}

module.exports = { parseQueueQuery, statusCounts, pagination };
