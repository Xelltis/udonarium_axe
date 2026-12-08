import { canRoleEdit, normalizePeerRole, PeerRole } from '@axe/domain/peer/peer-role';

/**
 * A setting of someone's own handed round the chat for the others to take: what a line carries
 * beside its words, which say what it is wherever it cannot be taken, as in a version that does
 * not know it, a log or a replay.
 *
 * A line changes nobody's setting by arriving. The reader looks at what it holds and takes it with
 * a press of their own. What it holds is read as anyone may have written it, by the reader of its
 * kind, whatever the line says of itself.
 */

/** The kinds of setting a line may hand round. */
export const CHAT_OFFER_KINDS = ['hotbarPage', 'panelLayout'] as const;

export type ChatOfferKind = (typeof CHAT_OFFER_KINDS)[number];

/** The form this version writes. A line written in a later form is not read, as its meaning may have moved. */
export const CHAT_OFFER_FORM = 1;

/** How long the text a line carries may be. A longer one is neither handed round nor read. */
export const MAX_CHAT_OFFER_LENGTH = 48_000;

/** Why what a line carries is not read at all. */
export const CHAT_OFFER_REFUSALS = ['tooLarge', 'unreadable', 'unknownKind', 'laterForm'] as const;

export type ChatOfferRefusal = (typeof CHAT_OFFER_REFUSALS)[number];

export type ChatOfferReading =
  | { readonly ok: true; readonly kind: ChatOfferKind; readonly body: unknown }
  | { readonly ok: false; readonly reason: ChatOfferRefusal };

interface ChatOfferRule {
  /** Whether a seat of the role may hand the kind round. */
  readonly send: (role: PeerRole) => boolean;
  /** Whether a seat of the role may take the kind from a line. */
  readonly take: (role: PeerRole) => boolean;
}

/**
 * Who may hand each kind round and who may take it, the one place either is settled. A guest hands
 * nothing round, as a guest writes nothing to the room but words. A page of a hotbar is taken by
 * every role the bar is drawn for, which is every role but a guest, whose bar the room server would
 * take back. An arrangement of windows is the reader's own screen, which a guest arranges as well.
 */
const RULES: Readonly<Record<ChatOfferKind, ChatOfferRule>> = {
  hotbarPage: { send: canRoleEdit, take: canRoleEdit },
  panelLayout: { send: canRoleEdit, take: () => true },
};

/** Whether a value names a kind of setting this version can hand round. */
export function isChatOfferKind(value: unknown): value is ChatOfferKind {
  return typeof value === 'string' && (CHAT_OFFER_KINDS as readonly string[]).includes(value);
}

/** Whether a seat of a role may hand a kind of setting round the chat. */
export function mayHandRound(kind: ChatOfferKind, role: PeerRole): boolean {
  return RULES[kind].send(role);
}

/** Whether a seat of a role may take a kind of setting from a line. */
export function mayTakeOffer(kind: ChatOfferKind, role: PeerRole): boolean {
  return RULES[kind].take(role);
}

/**
 * The text a line carries for a setting, or null where it is longer than a line may carry. The body
 * is written as it is given, so that what a later version adds to it travels along.
 */
export function writeChatOffer(kind: ChatOfferKind, body: unknown): string | null {
  const text = JSON.stringify({ kind, form: CHAT_OFFER_FORM, body });
  return text.length > MAX_CHAT_OFFER_LENGTH ? null : text;
}

/**
 * Reads what a line carries as far as the kind it says it is, or says why it is not read: too long,
 * not an object with a kind, a kind this version does not know, or a later form. What the body
 * holds is left to the reader of its kind.
 */
export function readChatOffer(raw: unknown): ChatOfferReading {
  const text = typeof raw === 'string' ? raw : '';
  if (text.length > MAX_CHAT_OFFER_LENGTH) return { ok: false, reason: 'tooLarge' };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'unreadable' };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, reason: 'unreadable' };
  }
  const held = parsed as Record<string, unknown>;
  const form = held['form'];
  if (typeof form !== 'number' || !Number.isInteger(form) || form < 1) return { ok: false, reason: 'unreadable' };
  if (!isChatOfferKind(held['kind'])) return { ok: false, reason: 'unknownKind' };
  if (form > CHAT_OFFER_FORM) return { ok: false, reason: 'laterForm' };
  return { ok: true, kind: held['kind'], body: held['body'] };
}

/**
 * What a line offers the reader to look at: the kind it hands round, where the one who said it was
 * of a role that may hand it round, as the line records, and the reader is of one that may take it;
 * `'unreadable'` where it carries something that cannot be read, so the reader is told why; null for
 * a line that hands nothing round, and for one this reader is not offered.
 */
export function chatOfferShown(
  raw: unknown,
  senderRole: unknown,
  readerRole: PeerRole
): ChatOfferKind | 'unreadable' | null {
  if (typeof raw !== 'string' || raw.length < 1) return null;
  const read = readChatOffer(raw);
  if (!read.ok) return 'unreadable';
  if (!mayHandRound(read.kind, normalizePeerRole(senderRole))) return null;
  return mayTakeOffer(read.kind, readerRole) ? read.kind : null;
}
