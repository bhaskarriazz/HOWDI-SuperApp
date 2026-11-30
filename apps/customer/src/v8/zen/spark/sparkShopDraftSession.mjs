import { moduleSessionKey } from '../sessionRequest.mjs';

const queues = new Map();
let sequence = 0;

export function sparkShopSessionScope(ctx) {
  return moduleSessionKey(ctx);
}

export function createSparkShopDraftId() {
  try { if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID(); } catch { /* use the local fallback */ }
  sequence += 1;
  return `spark-${Date.now().toString(36)}-${sequence.toString(36)}`;
}

export function readSparkShopQueue(scope) {
  return queues.get(String(scope || '')) || [];
}

export function writeSparkShopQueue(scope, value) {
  if (!scope || !Array.isArray(value)) return;
  queues.set(String(scope), value);
}

export function clearOtherSparkShopSessions(scope) {
  for (const key of queues.keys()) if (key !== String(scope || '')) queues.delete(key);
}

export function updateSparkShopDraftStatus(scope, tempId, status) {
  if (!['ready','saved_draft','published','outcome_unknown'].includes(status)) return;
  const queue = readSparkShopQueue(scope);
  if (!queue.length) return;
  writeSparkShopQueue(scope, queue.map(item => item.tempId === tempId ? { ...item, status } : item));
}

