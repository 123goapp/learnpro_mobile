export function toIntDeep<T>(value: T): T {
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? Math.round(value) : value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((v) => toIntDeep(v)) as T;
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = toIntDeep(v);
    }
    return out as T;
  }
  return value;
}
