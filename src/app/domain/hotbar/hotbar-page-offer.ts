import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { draftOfSlot, HotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import { HotbarPayload, parseHotbarPayload } from '@axe/domain/hotbar/hotbar-payload';
import { holdsHotbarCell, HOTBAR_PAGES, HOTBAR_SLOTS_PER_PAGE } from '@axe/domain/hotbar/hotbar-size';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { isHotbarSlotKind } from '@axe/domain/hotbar/hotbar-slot-kind';

/**
 * A page of a hotbar handed round the chat. A bar is each reader's own, so nobody sets up another's:
 * one reader hands a page round, and whoever wants it takes it onto a page of their own bar, empty
 * or one they choose to replace. A page travels alone, so a group's steps point only at the slots
 * beside it on that page, and land pointing at the same places on the page it lands on.
 */

/** How long each text of an offered slot may be; a slot with a longer one is not taken. */
export const OFFERED_SLOT_LIMITS = {
  /** As long as a line the room's server will roll. */
  value: 4000,
  text: 200,
  payload: 8000,
} as const;

/** Why one slot of an offered page is not taken. */
export const OFFERED_SLOT_REFUSALS = ['broken', 'unknownKind', 'tooLarge', 'twice', 'overflow'] as const;

export type OfferedSlotRefusal = (typeof OFFERED_SLOT_REFUSALS)[number];

/** A slot of an offered page that is taken, by its place on the page. */
export interface OfferedSlot {
  readonly slotIndex: number;
  readonly draft: HotbarSlotDraft;
}

/** A slot of an offered page that is not taken, by its place where it named one, and why. */
export interface RefusedSlot {
  readonly slotIndex: number | null;
  readonly reason: OfferedSlotRefusal;
}

/** An offered page as it reads: the page it was on, where that can be read, and its slots taken and not. */
export interface HotbarPageOffer {
  readonly page: number | null;
  readonly slots: readonly OfferedSlot[];
  readonly refused: readonly RefusedSlot[];
}

/** Who a slot acts as, as it may be named to the whole room. */
export interface OfferedActor {
  readonly characterIdentifier: string;
  readonly characterName: string;
}

const TEXT_FIELDS = ['value', 'valueName', 'characterIdentifier', 'characterName', 'label', 'icon', 'color'] as const;

/**
 * A page of a reader's own bar as it is handed round, or null for an empty page.
 *
 * Who a slot acts as is carried only as `actorOf` gives it, which names a piece only where the whole
 * room may know it by name; any other slot acts as whoever takes it speaks as. A group keeps the
 * steps that name a slot on the same page, each by its place there, and loses the rest.
 */
export function hotbarPageOfferOf(
  hotbar: Hotbar,
  page: number,
  actorOf: (slot: HotbarSlot) => OfferedActor | null
): { page: number; slots: Record<string, unknown>[] } | null {
  const slots = [...hotbar.slotsOn(page)].sort((a, b) => a.slotNo - b.slotNo);
  if (slots.length < 1) return null;
  return {
    page,
    slots: slots.map((slot) => {
      const draft = draftOfSlot(slot);
      const actor = actorOf(slot) ?? { characterIdentifier: '', characterName: '' };
      const { kind: _kind, ...options } = onThePage(draft.payload, hotbar, page);
      return { slotIndex: slot.slotNo, ...draft, ...actor, payload: options };
    }),
  };
}

function onThePage(payload: HotbarPayload, hotbar: Hotbar, page: number): HotbarPayload {
  if (payload.kind !== 'group') return payload;
  const steps = payload.steps.flatMap((step) => {
    const named = hotbar.slotOfStep(step);
    return named && named.pageNo === page ? [{ ...step, page, slotIndex: named.slotNo, slotIdentifier: '' }] : [];
  });
  return { kind: 'group', steps };
}

/**
 * Reads an offered page as anyone may have written it, or null where it is no page at all. A slot is
 * taken only where it names a place on the page no slot before it took, a kind this version knows,
 * text where text belongs and nothing longer than a slot may hold; every other is told with why, as
 * is every entry past the places a page has.
 */
export function readHotbarPageOffer(body: unknown): HotbarPageOffer | null {
  if (!isRecord(body) || !Array.isArray(body['slots'])) return null;
  const entries = body['slots'] as unknown[];
  const page = body['page'];
  const taken = new Set<number>();
  const slots: OfferedSlot[] = [];
  const refused: RefusedSlot[] = [];
  for (const entry of entries.slice(0, HOTBAR_SLOTS_PER_PAGE)) {
    const read = readSlot(entry, taken);
    if ('reason' in read) refused.push(read);
    else slots.push(read);
  }
  if (entries.length > HOTBAR_SLOTS_PER_PAGE) refused.push({ slotIndex: null, reason: 'overflow' });
  return {
    page: typeof page === 'number' && Number.isInteger(page) && page >= 0 && page < HOTBAR_PAGES ? page : null,
    slots: slots.sort((a, b) => a.slotIndex - b.slotIndex),
    refused,
  };
}

function readSlot(entry: unknown, taken: Set<number>): OfferedSlot | RefusedSlot {
  if (!isRecord(entry)) return { slotIndex: null, reason: 'broken' };
  const slotIndex = entry['slotIndex'];
  if (typeof slotIndex !== 'number' || !holdsHotbarCell({ page: 0, slotIndex })) {
    return { slotIndex: null, reason: 'broken' };
  }
  if (taken.has(slotIndex)) return { slotIndex, reason: 'twice' };
  const kind = entry['kind'];
  if (!isHotbarSlotKind(kind)) return { slotIndex, reason: 'unknownKind' };

  const texts: Record<string, string> = {};
  for (const field of TEXT_FIELDS) {
    const value = entry[field] ?? '';
    if (typeof value !== 'string') return { slotIndex, reason: 'broken' };
    if (value.length > (field === 'value' ? OFFERED_SLOT_LIMITS.value : OFFERED_SLOT_LIMITS.text)) {
      return { slotIndex, reason: 'tooLarge' };
    }
    texts[field] = value;
  }
  const payload = entry['payload'] ?? {};
  if (!isRecord(payload)) return { slotIndex, reason: 'broken' };
  if (JSON.stringify(payload).length > OFFERED_SLOT_LIMITS.payload) return { slotIndex, reason: 'tooLarge' };

  taken.add(slotIndex);
  return {
    slotIndex,
    draft: {
      kind,
      value: texts['value'],
      valueName: texts['valueName'],
      characterIdentifier: texts['characterIdentifier'],
      characterName: texts['characterName'],
      label: texts['label'],
      icon: texts['icon'],
      color: texts['color'],
      payload: parseHotbarPayload(kind, payload),
    },
  };
}

/**
 * The slots of an offered page as they land on a page of the reader's bar. A group's steps point at
 * the slots of that page in the places they named, and a step naming a place the offer holds no slot
 * in, or a group, is left out. Who a slot acts as is kept only where `keepsActor` says so, as for a
 * piece the reader works; any other slot acts as whoever the reader speaks as.
 */
export function landHotbarPageOffer(
  offer: HotbarPageOffer,
  page: number,
  keepsActor: (draft: HotbarSlotDraft) => boolean
): OfferedSlot[] {
  const kinds = new Map(offer.slots.map((slot) => [slot.slotIndex, slot.draft.kind]));
  return offer.slots.map(({ slotIndex, draft }) => {
    const actor = keepsActor(draft) ? {} : { characterIdentifier: '', characterName: '' };
    const payload: HotbarPayload =
      draft.payload.kind === 'group'
        ? {
            kind: 'group',
            steps: draft.payload.steps
              .filter((step) => kinds.has(step.slotIndex) && kinds.get(step.slotIndex) !== 'group')
              .map((step) => ({ ...step, page, slotIdentifier: '' })),
          }
        : draft.payload;
    return { slotIndex, draft: { ...draft, ...actor, payload } };
  });
}

/** How many slots each page of a bar holds, for choosing the page an offered one lands on. */
export function hotbarPageFill(hotbar: Hotbar | null): number[] {
  return Array.from({ length: HOTBAR_PAGES }, (_, page) => hotbar?.slotsOn(page).length ?? 0);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
