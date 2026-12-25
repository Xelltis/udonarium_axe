/**
 * Data that carries every identifier with it: a part of a room written to be added to another, where
 * what points at what has to come through whole, down to a block on a table and the switch on it.
 *
 * A save leaves the identifiers out but for the few kinds that write their own, as what is read back is
 * to be a new object. While such data is written, everything in it says its identifier in an attribute
 * of its own, and while it is read, each object made takes up the one written for it. Whoever reads it
 * gives everything a fresh identifier first, so that nothing there goes by one in the room already.
 */
export const CARRIED_IDENTIFIER = 'carried-id';

let writing = false;
let reading = false;

/** Writes data with every identifier in it carried along. */
export function writeCarrying<T>(write: () => T): T {
  const outer = writing;
  writing = true;
  try {
    return write();
  } finally {
    writing = outer;
  }
}

/** Reads data, each object in it taking up the identifier carried for it. */
export function readCarrying<T>(read: () => T): T {
  const outer = reading;
  reading = true;
  try {
    return read();
  } finally {
    reading = outer;
  }
}

/** What an object writes of its identifier among its attributes just now: nothing but while it is carried. */
export function carriedAttribute(identifier: string): string {
  return writing ? ` ${CARRIED_IDENTIFIER}="${identifier}"` : '';
}

/**
 * The identifier carried for the object an element is read as, or empty for none, taken off the element
 * so that it is not read as a field of the object. Nothing is taken up but while carried data is read,
 * though it is taken off all the same.
 */
export function takeCarriedIdentifier(element: Element): string {
  const carried = element.getAttribute(CARRIED_IDENTIFIER);
  if (carried === null) return '';
  element.removeAttribute(CARRIED_IDENTIFIER);
  return reading ? carried : '';
}
