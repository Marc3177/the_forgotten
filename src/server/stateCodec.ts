/**
 * Helpers for saving and restoring a simulator's mutable fields as JSON.
 * Restoring is defensive: a stored value only replaces a field when it has the
 * same shape kind (array / object / number / ...), so a stale or corrupt row
 * falls back to the field's current default instead of breaking the instance.
 */

type Kind = 'array' | 'null' | 'object' | 'string' | 'number' | 'boolean' | 'other';

function kindOf(value: unknown): Kind {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  const t = typeof value;
  if (t === 'object' || t === 'string' || t === 'boolean') return t;
  if (t === 'number') return Number.isFinite(value) ? 'number' : 'other';
  return 'other';
}

export function pickFields(source: object, keys: readonly string[]): Record<string, unknown> {
  const record = source as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of keys) out[key] = record[key];
  return out;
}

export function applyFields(target: object, data: unknown, keys: readonly string[]): void {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return;
  const incoming = data as Record<string, unknown>;
  const record = target as Record<string, unknown>;
  for (const key of keys) {
    if (!(key in incoming)) continue;
    const next = incoming[key];
    const nextKind = kindOf(next);
    const currentKind = kindOf(record[key]);
    if (nextKind === 'other') continue;
    // Nullable fields (e.g. lastLoadReport, launchedAtIso) may move between null and a value.
    if (nextKind === currentKind || nextKind === 'null' || currentKind === 'null') {
      record[key] = next;
    }
  }
}
