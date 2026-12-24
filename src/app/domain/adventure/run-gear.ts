import {
  type FocusEnd,
  type GearFocus,
  intoPouch,
  type Loot,
  outOfPouch,
  type RunPouch,
  wornBy,
} from '@axe/domain/adventure/run-pouch';
import { mostAttunedOf } from '@axe/domain/rules5e/device-lore';
import { asFound, type ItemState, spentOf } from '@axe/domain/rules5e/item-charges';
import { isUnknown, trueName } from '@axe/domain/rules5e/item-names';
import { asOnlyWeapon } from '@axe/domain/rules5e/item-stores';
import {
  curseOf,
  curseOn,
  isAttuned,
  isPlainlyOfUse,
  itemBehind,
  learnedName,
  magicItemOf,
  mayAttune,
  mayHaveSeveral,
  placeOf,
  suitsWearer,
  takenOffFor,
} from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * What those of a party have on them that is magic, and what of it does them any good: what they are attuned to, what
 * has a curse on them, and what anybody knows of it. Each of these answers the pouch as it is then and changes none.
 */

/** Why somebody may not put something on, take it off, or give a short rest to it. */
export type GearBar = 'unsuited' | 'worn' | 'stuck' | 'attuned' | 'copy' | 'unknown';

/** What one of the party is attuned to, the longest so first. */
export function attunedTo({ attuned, worn }: RunPouch, mark: string, edition: RulesEdition): readonly string[] {
  if (attuned) return Object.hasOwn(attuned, mark) ? attuned[mark] : [];
  return (Object.hasOwn(worn, mark) ? worn[mark] : []).filter((id) => isAttuned(id, edition));
}

/** What one of the party is under the curse of. */
export function cursedBy({ cursed = {} }: RunPouch, mark: string): readonly string[] {
  return Object.hasOwn(cursed, mark) ? cursed[mark] : [];
}

/** What one of the party has for good by a book they read or a card they drew. */
export function learntBy({ learnt = {} }: RunPouch, mark: string): readonly string[] {
  return Object.hasOwn(learnt, mark) ? learnt[mark] : [];
}

/** The pouch with one of the party having something more for good. */
export function withLearnt(pouch: RunPouch, mark: string, id: string): RunPouch {
  return withList(pouch, 'learnt', mark, [...learntBy(pouch, mark), id]);
}

/**
 * What of all somebody of the party has on them does anything to them, for {@link withGear} to dress them in: what
 * asks for no attunement or has it, and the curses they are under. A magic weapon, suit of armour or shield nobody
 * knows, or that they are not attuned to where it asks for that, is as good to them as a plain one.
 */
export function gearAtWork(pouch: RunPouch, mark: string, edition: RulesEdition): string[] {
  const attuned = attunedTo(pouch, mark, edition);
  const isAtWork = (id: string): boolean => !isUnknown(id) && (!isAttuned(id, edition) || attuned.includes(id));
  return [
    ...wornBy(pouch, mark).flatMap((id) =>
      isAtWork(id) ? [id] : isPlainlyOfUse(id, edition) ? [asOnlyWeapon(id)] : []
    ),
    ...cursedBy(pouch, mark).map(curseOf),
    ...learntBy(pouch, mark),
  ];
}

/** The suit of armour or the shield one of the party has on that is magic, whatever that does for them. */
export function magicClothesOf(pouch: RunPouch, mark: string, where: 'armour' | 'shield'): string | undefined {
  return wornBy(pouch, mark).find((id) => {
    const item = itemBehind(id);
    return item?.sort === 'gear' && placeOf(item) === where;
  });
}

/** What each of the party has on them that does nothing to them as things stand (see {@link gearAtWork}), by their marks. */
export function gearIdle(pouch: RunPouch, edition: RulesEdition): Record<string, readonly string[]> {
  return named(Object.keys(pouch.worn), (mark) => {
    const atWork = gearAtWork(pouch, mark, edition);
    return wornBy(pouch, mark).filter((id) => !atWork.includes(id));
  });
}

/** Whether somebody cannot take something off or put it away, for the curse of it they are under. */
export function isStuck(pouch: RunPouch, mark: string, id: string): boolean {
  return cursedBy(pouch, mark).includes(trueName(id)) && curseOn(id)?.clings === true;
}

/** Why somebody may not put something on as things stand, or null where they may. */
export function wearingBar(
  pouch: RunPouch,
  mark: string,
  creature: Creature,
  id: string,
  edition: RulesEdition
): GearBar | null {
  if (itemBehind(id)?.sort !== 'gear') return 'unsuited';
  if (!isUnknown(id) && !suitsWearer(creature, id, edition)) return 'unsuited';
  const worn = wornBy(pouch, mark);
  if (worn.includes(id) && !mayHaveSeveral(id, edition)) return 'worn';
  return takenOffFor(worn, id).some((one) => isStuck(pouch, mark, one)) ? 'stuck' : null;
}

/** The pouch with everything somebody is attuned to written down, where that was never done before. */
function told(
  pouch: RunPouch,
  edition: RulesEdition
): RunPouch & { readonly attuned: NonNullable<RunPouch['attuned']> } {
  const { attuned = named(Object.keys(pouch.worn), (mark) => attunedTo(pouch, mark, edition)) } = pouch;
  return { ...pouch, attuned };
}

/** What each of some marks has of something, those with none of it left out. */
function named(
  marks: readonly string[],
  listOf: (mark: string) => readonly string[]
): Record<string, readonly string[]> {
  return Object.fromEntries(marks.flatMap((mark) => (listOf(mark).length > 0 ? [[mark, listOf(mark)]] : [])));
}

function withList<K extends 'worn' | 'attuned' | 'cursed' | 'learnt'>(
  pouch: RunPouch,
  key: K,
  mark: string,
  list: readonly string[]
): RunPouch {
  const { [mark]: _, ...others } = pouch[key] ?? {};
  return { ...pouch, [key]: list.length > 0 ? { ...others, [mark]: list } : others };
}

/**
 * The pouch with one of the party having put something out of it on and taken off what was in its place, that lying in
 * the pouch as it stood; null where there is none of it. With several of one name there the fullest of them is put on.
 * It answers how what was put on stands, and has whatever takes hold by being worn alone do so.
 */
export function wear(
  pouch: RunPouch,
  mark: string,
  id: string,
  edition: RulesEdition,
  stateOf: (id: string) => ItemState | undefined = () => undefined
): { readonly pouch: RunPouch; readonly state: ItemState | undefined } | null {
  const [left, state] = fullestOf(told(pouch, edition), id);
  const without = outOfPouch(left, id);
  if (!without) return null;
  const on = wornBy(pouch, mark);
  const off = takenOffFor(on, id);
  let now = off.reduce((all, one) => putAway(all, one, stateOf(one)), without);
  now = withList(now, 'worn', mark, [...on.filter((one) => !off.includes(one)), id]);
  return { pouch: curseOn(id)?.byWearing ? underCurse(now, mark, id) : now, state };
}

/** The pouch with one of the party having taken something off, or null where they do not wear it or cannot. */
export function strip(
  pouch: RunPouch,
  mark: string,
  id: string,
  edition: RulesEdition,
  state?: ItemState
): RunPouch | null {
  const on = wornBy(pouch, mark);
  if (!on.includes(id) || isStuck(pouch, mark, id)) return null;
  const left = withList(told(pouch, edition), 'worn', mark, withoutOne(on, id));
  return putAway(left, id, state);
}

/** What somebody has on them without one of a name, the last of those put on. */
function withoutOne(on: readonly string[], id: string): string[] {
  const at = on.lastIndexOf(id);
  return on.filter((_, index) => index !== at);
}

/** The pouch with one more of something in it, and how that stands where it is not as good as new. */
export function putAway(pouch: RunPouch, id: string, state: ItemState | undefined): RunPouch {
  const items = { ...pouch.items, [id]: (pouch.items[id] ?? 0) + 1 };
  if (!state) return { ...pouch, items };
  return { ...pouch, items, kept: { ...pouch.kept, [id]: [...(pouch.kept?.[id] ?? []), state] } };
}

/** The pouch with what was found in something in it, each as it stands as it is found (see `asFound`). */
export function foundInto(
  pouch: RunPouch,
  { gold, items }: Loot,
  edition: RulesEdition,
  draw: Draw,
  spells: readonly Spell[] = []
): RunPouch {
  const held = intoPouch(pouch, { gold, items: [] });
  return items.reduce((all, id) => putAway(all, id, asFound(id, edition, draw, spells)), held);
}

/** The pouch without the state of the fullest there is of something in it, and that; nothing for one as good as new. */
function fullestOf(pouch: RunPouch, id: string): [pouch: RunPouch, state: ItemState | undefined] {
  const states = [...(pouch.kept?.[id] ?? [])];
  if (states.length < (pouch.items[id] ?? 0)) return [pouch, undefined];
  states.sort((a, b) => spentOf(a) - spentOf(b));
  const [state, ...left] = states;
  return [withKept(pouch, { ...pouch.kept, [id]: left }), state];
}

/** The pouch with nothing kept but how some things stand, those none of which are less than new left out. */
export function withKept(pouch: RunPouch, kept: Readonly<Record<string, readonly ItemState[]>>): RunPouch {
  const { kept: _, ...others } = pouch;
  const left = Object.entries(kept).filter(([, states]) => states.length > 0);
  return left.length > 0 ? { ...others, kept: Object.fromEntries(left) } : others;
}

/** The pouch with one of the party under the curse of something, where there is one on it: with that it is known. */
export function underCurse(pouch: RunPouch, mark: string, id: string): RunPouch {
  if (!curseOn(id)) return pouch;
  const now = renamed(pouch, id, trueName(id));
  return withList(now, 'cursed', mark, [...new Set([...cursedBy(now, mark), trueName(id)])]);
}

/**
 * The pouch with the curse of something off one of the party, and with that their attunement to it: that it can be
 * taken off and put away is all that comes of it, the thing being as cursed as it was.
 */
export function uncursed(pouch: RunPouch, mark: string, id: string, edition: RulesEdition): RunPouch {
  const left = withList(
    pouch,
    'cursed',
    mark,
    cursedBy(pouch, mark).filter((one) => trueName(one) !== trueName(id))
  );
  const now = Object.keys(left.cursed ?? {}).length > 0 ? left : { ...left, cursed: undefined };
  return parted(now, mark, id, edition);
}

/** The pouch with one of the party attuned to something no longer. */
export function parted(pouch: RunPouch, mark: string, id: string, edition: RulesEdition): RunPouch {
  const left = attunedTo(pouch, mark, edition).filter((one) => trueName(one) !== trueName(id));
  return withoutApart(withList(told(pouch, edition), 'attuned', mark, left), mark, id);
}

function withoutApart(pouch: RunPouch, mark: string, id: string): RunPouch {
  const times = pouch.apart?.[mark];
  if (!times || !Object.hasOwn(times, id)) return pouch;
  const { [id]: _, ...left } = times;
  return withApart(pouch, mark, left);
}

/** The pouch with one of the party so long far from each of some things, those they are not far from left out. */
export function withApart(pouch: RunPouch, mark: string, times: Readonly<Record<string, number>>): RunPouch {
  const { apart = {}, ...others } = pouch;
  const { [mark]: _, ...rest } = apart;
  const now = Object.keys(times).length > 0 ? { ...rest, [mark]: times } : rest;
  return Object.keys(now).length > 0 ? { ...others, apart: now } : others;
}

/** Why somebody may not become attuned to something they have at hand, or null where they may. */
export function attuningBar(
  pouch: RunPouch,
  mark: string,
  creature: Creature,
  id: string,
  edition: RulesEdition
): GearBar | null {
  if (isUnknown(id)) return 'unknown';
  const attuned = attunedTo(pouch, mark, edition);
  if (!isAttuned(id, edition) || !mayAttune(creature.bare ?? creature, id, edition, attuned)) return 'unsuited';
  const base = magicItemOf(id)?.base;
  if (attuned.some((one) => magicItemOf(one)?.base === base)) return 'copy';
  return attuned.length >= mostAttunedOf(creature, edition) ? 'attuned' : null;
}

/**
 * The pouch with one of the party attuned to something: under its curse where it has one, and whoever was attuned to it
 * before so no longer where there is but that one of it.
 */
export function attune(pouch: RunPouch, mark: string, id: string, edition: RulesEdition): RunPouch {
  const written = told(pouch, edition);
  const others = Object.keys(written.attuned).filter((one) => one !== mark && written.attuned[one].includes(id));
  const spare = countOf(pouch, id) - 1;
  const lost = others.slice(0, Math.max(0, others.length - spare));
  const freed = lost.reduce((all, one) => parted(all, one, id, edition), written as RunPouch);
  const now = withList(freed, 'attuned', mark, [...attunedTo(freed, mark, edition), id]);
  return underCurse(now, mark, id);
}

/** How many there are of something among all the party has, worn or not. */
export function countOf({ items, worn }: RunPouch, id: string): number {
  const on = Object.values(worn).reduce((sum, list) => sum + list.filter((one) => one === id).length, 0);
  return (Object.hasOwn(items, id) ? items[id] : 0) + on;
}

/** What each of the party is attuned to that is not among what they have any more, by their marks. */
export function lostFrom(pouch: RunPouch): { readonly mark: string; readonly id: string }[] {
  return Object.entries(pouch.attuned ?? {}).flatMap(([mark, list]) =>
    list.flatMap((id) => (countOf(pouch, id) < 1 ? [{ mark, id }] : []))
  );
}

/** The pouch with nothing of a thing one of the party wears left: broken, used up or gone for good. */
export function goneFrom(pouch: RunPouch, mark: string, id: string, edition: RulesEdition): RunPouch {
  const on = wornBy(pouch, mark);
  if (!on.includes(id)) return pouch;
  const left = withList(told(pouch, edition), 'worn', mark, withoutOne(on, id));
  return cursedBy(left, mark).includes(id) ? left : parted(left, mark, id, edition);
}

/**
 * The pouch with everything of a name nobody knew what it is known for what it is, or for what it passes for (see
 * `learnedName`), wherever it is.
 */
export function learned(pouch: RunPouch, id: string, by: Parameters<typeof learnedName>[1]): RunPouch {
  return renamed(pouch, id, learnedName(id, by));
}

/** The pouch with one name in it written as another wherever it stands. */
export function renamed(pouch: RunPouch, from: string, to: string): RunPouch {
  if (from === to) return pouch;
  const { [from]: count, ...items } = pouch.items;
  const { [from]: states, ...kept } = pouch.kept ?? {};
  const swap = (lists: Readonly<Record<string, readonly string[]>>): Record<string, readonly string[]> =>
    Object.fromEntries(Object.entries(lists).map(([mark, list]) => [mark, list.map((id) => (id === from ? to : id))]));
  const { attuned, cursed, focus } = pouch;
  const now: RunPouch = {
    ...pouch,
    items: count === undefined ? pouch.items : { ...items, [to]: (items[to] ?? 0) + count },
    worn: swap(pouch.worn),
    ...(attuned ? { attuned: swap(attuned) } : {}),
    ...(cursed ? { cursed: swap(cursed) } : {}),
    ...(focus
      ? {
          focus: Object.fromEntries(
            Object.entries(focus).flatMap(([mark, one]) => (one.id === from ? [] : [[mark, one] as const]))
          ),
        }
      : {}),
  };
  return states === undefined ? now : withKept(now, { ...kept, [to]: [...(kept[to] ?? []), ...states] });
}

/** Why somebody may not give their next short rest to something for one end, or null where they may. */
export function focusBar(
  pouch: RunPouch,
  mark: string,
  creature: Creature,
  { id, to }: GearFocus,
  edition: RulesEdition
): GearBar | null {
  const isAtHand = (pouch.items[id] ?? 0) > 0 || wornBy(pouch, mark).includes(id);
  const bars: Record<FocusEnd, () => GearBar | null> = {
    learn: () => (isAtHand && isUnknown(id) && itemBehind(id) !== null ? null : 'unsuited'),
    attune: () => (isAtHand ? attuningBar(pouch, mark, creature, id, edition) : 'unsuited'),
    part: () => {
      if (!attunedTo(pouch, mark, edition).includes(id)) return 'unsuited';
      return cursedBy(pouch, mark).includes(id) ? 'stuck' : null;
    },
  };
  return bars[to]();
}

/** Everything one of the party may give their next short rest to: what they may be attuned to, learn of, or part with. */
export function focusChoices(pouch: RunPouch, mark: string, creature: Creature, edition: RulesEdition): GearFocus[] {
  const atHand = [...new Set([...wornBy(pouch, mark), ...Object.keys(pouch.items)])];
  const asked = [
    ...atHand.map((id) => ({ id, to: 'attune' as const })),
    ...atHand.map((id) => ({ id, to: 'learn' as const })),
    ...attunedTo(pouch, mark, edition).map((id) => ({ id, to: 'part' as const })),
  ];
  return asked.filter((one) => focusBar(pouch, mark, creature, one, edition) === null);
}

/** The pouch with one of the party to give their next short rest to something, or to nothing. */
export function focused(pouch: RunPouch, mark: string, focus: GearFocus | null): RunPouch {
  const { focus: was = {}, ...others } = pouch;
  const { [mark]: _, ...left } = was;
  const now = focus ? { ...left, [mark]: focus } : left;
  return Object.keys(now).length > 0 ? { ...others, focus: now } : others;
}

/** What one of the party gives their next short rest to, or nothing. */
export function focusOf({ focus = {} }: RunPouch, mark: string): GearFocus | undefined {
  return Object.hasOwn(focus, mark) ? focus[mark] : undefined;
}

/**
 * What one of the party would give a short rest to of its own accord: to be attuned to what it wears and has room for,
 * or to learn what something is that none of the others is at, what it wears before what lies in the pouch.
 */
export function focusOfItsOwn(
  pouch: RunPouch,
  mark: string,
  creature: Creature,
  edition: RulesEdition
): GearFocus | undefined {
  const others = Object.entries(pouch.focus ?? {}).flatMap(([one, { id }]) => (one === mark ? [] : [id]));
  const worn = wornBy(pouch, mark);
  const learn = [...worn, ...Object.keys(pouch.items)].filter((id) => !others.includes(id));
  const asked: GearFocus[] = [
    ...worn.map((id) => ({ id, to: 'attune' as const })),
    ...learn.map((id) => ({ id, to: 'learn' as const })),
  ];
  return asked.find((one) => focusBar(pouch, mark, creature, one, edition) === null);
}

/** What came of one of the party giving a short rest to something. */
export interface FocusDone {
  readonly mark: string;
  readonly id: string;
  readonly to: FocusEnd;
  /** Whether what they became attuned to has them under a curse. */
  readonly isCursed: boolean;
}

/**
 * The pouch once some of the party have had a short rest, each having given it to what they meant to where they still
 * may, and what came of it. Nobody gives another to it: what each is to do is done or let go of.
 */
export function afterFocus(
  pouch: RunPouch,
  rested: readonly { readonly mark: string; readonly creature: Creature }[],
  edition: RulesEdition
): { readonly pouch: RunPouch; readonly done: readonly FocusDone[] } {
  let now = pouch;
  const done: FocusDone[] = [];
  for (const { mark, creature } of rested) {
    const focus = focusOf(now, mark);
    if (!focus) continue;
    const isBarred = focusBar(now, mark, creature, focus, edition) !== null;
    now = focused(now, mark, null);
    if (isBarred) continue;
    const { id, to } = focus;
    if (to === 'learn') now = learned(now, id, 'study');
    else now = to === 'attune' ? attune(now, mark, id, edition) : parted(now, mark, id, edition);
    done.push({
      mark,
      id: to === 'learn' ? learnedName(id, 'study') : id,
      to,
      isCursed: to === 'attune' && cursedBy(now, mark).includes(trueName(id)),
    });
  }
  return { pouch: now, done };
}
