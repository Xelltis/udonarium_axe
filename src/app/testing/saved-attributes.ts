import type { SavedAttributes } from '@axe/core/sync/object-serializer';

/**
 * The attributes of a saved element, written by hand rather than read off an element: happy-dom
 * refuses a dotted attribute name and folds away the case of one, and rooms are saved with both.
 * Their names come in the order written.
 */
export function savedAttributes(written: Readonly<Record<string, string | number>>): SavedAttributes {
  const names = Object.keys(written);
  return {
    getAttributeNames: () => [...names],
    getAttribute: (name) => (Object.hasOwn(written, name) ? `${written[name]}` : null),
  };
}
