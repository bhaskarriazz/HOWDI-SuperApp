export function dashboardMetric(value, limit) {
  const count = Array.isArray(value) ? value.length :
    typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(count) || count < 0) return { value: '—', hint: 'Unavailable' };
  if (limit && count >= limit) return { value: `${count}+`, hint: 'The queue shows a limited number of records.' };
  return { value: count, hint: '' };
}
