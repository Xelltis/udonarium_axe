const NOT_PLAIN = Symbol('not plain');

/**
 * A deep copy of sync data, the same as `structuredClone` gives.
 *
 * Sync data is nearly always plain: text, numbers and flags, held in plain objects and arrays that
 * are each reached once. Those are copied here directly, which is several times quicker than
 * `structuredClone`, and every change to an object takes a copy. Anything else, such as a date, a
 * map, a class instance, an array with a hole or a property of its own, or an object reached twice,
 * leaves the whole value to `structuredClone`, so the copy, and the error for what cannot be
 * copied, are what it would give.
 */
export function copySyncData<T>(value: T): T {
  const copy = copyPlain(value, new Set());
  return copy === NOT_PLAIN ? structuredClone(value) : (copy as T);
}

function copyPlain(value: unknown, seen: Set<object>): unknown {
  switch (typeof value) {
    case 'string':
    case 'number':
    case 'boolean':
    case 'undefined':
    case 'bigint':
      return value;
    case 'object':
      break;
    default:
      return NOT_PLAIN;
  }
  if (value === null) return null;
  if (seen.has(value)) return NOT_PLAIN;
  seen.add(value);
  const prototype = Object.getPrototypeOf(value);
  if (prototype === Array.prototype) return copyPlainArray(value as unknown[], seen);
  if (prototype !== Object.prototype && prototype !== null) return NOT_PLAIN;
  const copy: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    if (key === '__proto__') return NOT_PLAIN;
    const item = copyPlain((value as Record<string, unknown>)[key], seen);
    if (item === NOT_PLAIN) return NOT_PLAIN;
    copy[key] = item;
  }
  return copy;
}

function copyPlainArray(source: unknown[], seen: Set<object>): unknown {
  const length = source.length;
  if (Object.keys(source).length !== length) return NOT_PLAIN;
  const copy: unknown[] = new Array(length);
  for (let i = 0; i < length; i++) {
    if (!Object.hasOwn(source, i)) return NOT_PLAIN;
    const item = copyPlain(source[i], seen);
    if (item === NOT_PLAIN) return NOT_PLAIN;
    copy[i] = item;
  }
  return copy;
}
