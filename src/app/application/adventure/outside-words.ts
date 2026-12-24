import type { TranslateFn } from '@axe/application/i18n/translate.token';
import type { Aura, School } from '@axe/domain/rules5e/auras';
import type { Finds } from '@axe/domain/rules5e/finding';
import type { Quarry } from '@axe/domain/rules5e/floor-facts';
import { SOUL_FEET } from '@axe/domain/rules5e/jar-bodies';
import type { Working, Wrought } from '@axe/domain/rules5e/outside-spells';
import type { Thought } from '@axe/domain/rules5e/reading-minds';
import type { RaiseAsked, Spell } from '@axe/domain/rules5e/rules-data';
import type { SnareKind } from '@axe/domain/rules5e/snares';
import type { Learnt, Question, Telling } from '@axe/domain/rules5e/telling';

const GROUP = 'feature.dungeonRun.rules.casting';
/** What a spell that tells its caster something has told. */
const LEARNT = 'feature.dungeonRun.tale.learnt';
/** What a spell of use outside of a fight has done. */
const WROUGHT = 'feature.dungeonRun.tale.wrought';
/** How far one walks in an hour. */
const MILES_AN_HOUR = 3;
const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;
const YEAR = 365 * DAY;

/** How long a time of so many seconds is, in the largest of minutes, days and years it is a whole number of. */
function timeSaid(t: TranslateFn, seconds: number): string {
  if (seconds % YEAR === 0) return t(`${GROUP}.raising.years`, { count: seconds / YEAR });
  if (seconds % DAY === 0) return t(`${GROUP}.raising.days`, { count: seconds / DAY });
  return t(`${GROUP}.raising.minutes`, { count: Math.round(seconds / MINUTE) });
}

/** Whom a spell raises from the dead, how they come back, and what is beyond it (see `RaiseAsked`). */
export function raisingWords(t: TranslateFn, { hp, raises, raisesDust, only }: Spell): string[] {
  const { within, whole, remakes, ordeal, taxes, anew }: Partial<RaiseAsked> = raises ?? {};
  const said = (key: string, params: Record<string, unknown> = {}): string => t(`${GROUP}.${key}`, params);
  const time = within === undefined ? '' : timeSaid(t, within);
  return [
    whole ? said('raising.whole', { time }) : said('raises', { hp: hp ?? 1, time }),
    only?.includes('humanoid') ? said('raising.humanoid') : '',
    raisesDust ? said('raising.dust') : remakes ? '' : said('raising.headless'),
    anew ? said('raising.anew') : '',
    ordeal ? said('raising.ordeal', { by: ordeal }) : '',
    taxes === undefined ? '' : said('raising.taxes', { time: timeSaid(t, taxes) }),
  ].filter((one) => one !== '');
}

/** What a spell of use outside of a fight does to a door or a wall, or where it takes its caster. */
export function workingWords(t: TranslateFn, works: Exclude<Working, { does: 'tells' }>): string[] {
  const near = 'temple' in works && works.temple ? [t(`${GROUP}.works.hallowsNear`)] : [];
  const kept = works.does === 'inscribes' && works.keeps ? [t(`${GROUP}.works.inscribesKept`)] : [];
  const most = works.does === 'keeps' ? { most: works.most } : {};
  return [t(`${GROUP}.works.${works.does}`, { feet: SOUL_FEET, ...most }), ...near, ...kept];
}

/** What came of such a spell, as it is told the room, with who cast it and what (`said`), and the `names` it goes by. */
export function wroughtWords(
  t: TranslateFn,
  wrought: Wrought,
  said: { readonly who: string; readonly what: string },
  names: Pick<OutsideNames, 'spell' | 'question'> & { readonly thing: (id: string) => string }
): string {
  if (wrought.is === 'keeps')
    return t(`${WROUGHT}.keeps`, { ...said, kept: names.spell(wrought.spell), when: names.question(wrought.when) });
  if (wrought.is === 'faded') return t(`${WROUGHT}.faded`, { ...said, thing: names.thing(wrought.goods) });
  if (wrought.is === 'weather')
    return t(`${WROUGHT}.weather`, { ...said, ...wrought, side: t(`${WROUGHT}.sky.${wrought.side}`) });
  if (wrought.is === 'wornOut')
    return t(`${WROUGHT}.${wrought.lost ? 'wornOutLost' : 'wornOut'}`, { ...said, ...wrought });
  if (wrought.is === 'comesOff') return t(`${WROUGHT}.comesOff`, { ...said, kept: names.spell(wrought.spell) });
  if (wrought.is === 'stopped' || wrought.is === 'stillStopped')
    return t(`${WROUGHT}.${wrought.is}`, { ...said, turns: wrought.turns });
  if (wrought.is === 'left' && wrought.many < 1) return t(`${WROUGHT}.leftAlone`, said);
  if (wrought.is === 'left' || wrought.is === 'reasserted' || wrought.is === 'holy')
    return t(`${WROUGHT}.${wrought.is}`, { ...said, many: wrought.many });
  if (wrought.is === 'reborn') {
    const { face, as } = wrought;
    return t(`${WROUGHT}.reborn`, { ...said, face, people: t(`${WROUGHT}.peoples.${as}`) });
  }
  if (wrought.is === 'yielded') {
    const { count, goods } = wrought;
    return t(`${WROUGHT}.yielded`, { ...said, count, goods: names.thing(goods) });
  }
  if (wrought.is !== 'teleported') return t(`${WROUGHT}.${wrought.is}`, { ...wrought, ...said });
  const { how, face, miles } = wrought;
  if (miles === undefined) return t(`${WROUGHT}.teleported.${how}`, { ...said, face });
  return t(`${WROUGHT}.teleported.far`, {
    ...said,
    face,
    miles,
    hours: Math.max(1, Math.round(miles / MILES_AN_HOUR)),
  });
}

/** The names what a spell tells of goes by. */
export interface OutsideNames {
  readonly sought: (sought: Quarry) => string;
  readonly question: (question: Question | Quarry) => string;
  /** A kind of creature by its id. */
  readonly kind: (id: string) => string;
  readonly snare: (kind: SnareKind) => string;
  readonly spell: (id: string) => string;
  readonly creatureType: (type: Extract<Learnt, { is: 'legend' }>['type']) => string;
  readonly damage: (kind: Extract<Learnt, { is: 'legend' }>['weak'][number]) => string;
  /** Something magic by what it goes by, and what it does. */
  readonly item: (id: string) => string;
  readonly itemDoes: (id: string) => string;
  readonly school: (school: School) => string;
  readonly fighter: (id: string) => string;
  /** Several of them in a row. */
  readonly list: (names: string[]) => string;
}

/**
 * What a spell that asks after something lets its caster know, and what asking again before a long rest may come to.
 */
export function tellingWords(
  t: TranslateFn,
  { sought, question, list }: Pick<OutsideNames, 'sought' | 'question' | 'list'>,
  telling: Telling
): string[] {
  const again = telling.again ? [t(`${GROUP}.tells.again.${telling.again}`)] : [];
  if (telling.what === 'answers') {
    const { of, most, words, yesOrNo, ofLand } = telling;
    return [
      ofLand ? t(`${GROUP}.tells.ofLand`) : '',
      t(`${GROUP}.tells.answers`, { most, asked: list(of.map(question)) }),
      words ? t(`${GROUP}.tells.inWords`) : '',
      yesOrNo ? t(`${GROUP}.tells.yesOrNo`) : '',
      ...again,
    ].filter((one) => one !== '');
  }
  if (telling.what === 'where' && telling.of === 'living') return [t(`${GROUP}.tells.living`)];
  const of = telling.what === 'where' && telling.of !== 'living' ? { sought: list(telling.of.map(sought)) } : {};
  const isExact = telling.what === 'where' && telling.exact;
  return [t(`${GROUP}.tells.${isExact ? 'whereExactly' : telling.what}`, of), ...again];
}

/** What an eye a spell puts somewhere sees, and where it may be put. */
export function eyeWords(t: TranslateFn, { dark, known }: NonNullable<Spell['eye']>): string[] {
  return [
    t(`${GROUP}.zone.${dark ? 'eyeInDark' : 'eye'}`, dark ? { feet: dark } : {}),
    known ? t(`${GROUP}.zone.eyeKnown`) : '',
  ].filter((one) => one !== '');
}

/** What lets somebody find things for a while lets it find, as near as it does. */
export function findsWords(t: TranslateFn, sought: OutsideNames['sought'], finds: readonly Finds[]): string[] {
  const group = 'feature.dungeonRun.rules.boon.finds';
  return finds.flatMap((one) => {
    if (!('way' in one)) return [t(`${group}.${one.sort}`, { feet: one.feet })];
    const barred = one.bars ? [t(`${group}.${one.bars}`)] : [];
    if (one.way === 'met' || one.way === 'thing') return [t(`${group}.${one.way}`, { feet: one.feet }), ...barred];
    return [t(`${group}.way`, { sought: sought(one.way), feet: one.feet }), ...barred];
  });
}

/** What a spell has told somebody, as it is told the room, with who cast it and what (`said`). */
export function learntWords(
  t: TranslateFn,
  names: OutsideNames,
  learnt: Learnt,
  said: { readonly who: string; readonly what: string }
): string {
  const tell = (key: string, params: Record<string, unknown> = {}): string =>
    t(`${LEARNT}.${key}`, { ...said, ...params });
  switch (learnt.is) {
    case 'traps': {
      const dangers = [...learnt.kinds.map(names.snare), ...(learnt.spells ?? []).map(names.spell)];
      return dangers.length > 0 ? tell('traps', { kinds: names.list(dangers) }) : tell('noTraps');
    }
    case 'omen':
      return tell(`omen.${learnt.omen}`);
    case 'where': {
      const sought = names.sought(learnt.of);
      if (learnt.here || !learnt.way) return tell('here', { sought });
      const way = t(`feature.dungeonRun.compass.${learnt.way}`);
      return learnt.feet === undefined
        ? tell('where', { sought, way })
        : tell('whereExactly', { sought, way, feet: learnt.feet });
    }
    case 'none':
      return tell('none', { sought: names.question(learnt.of) });
    case 'whether':
      return tell(learnt.any ? 'yes' : 'no', { sought: names.sought(learnt.of) });
    case 'common':
      return tell('common', { sought: names.question(learnt.of), kind: names.kind(learnt.creature) });
    case 'asked':
      return tell(learnt.astray ? 'askedAstray' : 'asked', {
        question: 'words' in learnt ? learnt.words : names.question(learnt.of),
      });
    case 'spells': {
      const on = names.fighter(learnt.on);
      return learnt.spells.length > 0
        ? tell('spells', { on, spells: names.list(learnt.spells.map(names.spell)) })
        : tell('noSpells', { on });
    }
    case 'auras':
      if (learnt.auras.length < 1) return tell('noAuras');
      return tell('auras', { auras: names.list(learnt.auras.map((one) => auraWords(t, names, one))) });
    case 'item': {
      const { item, stores, spells } = learnt;
      const left = stores.map(({ left: count, most }) => t(`${LEARNT}.itemLeft`, { left: count, most }));
      const on = spells.length > 0 ? [t(`${LEARNT}.itemSpells`, { spells: names.list(spells.map(names.spell)) })] : [];
      const does = [names.itemDoes(item), ...left, ...on].filter((one) => one !== '');
      return tell('item', { item: names.item(item), does: names.list(does) });
    }
    case 'minds':
      return learnt.many > 0 ? tell('minds', { many: learnt.many }) : tell('noMinds');
    case 'mindless':
      return tell('mindless', { on: names.fighter(learnt.of) });
    case 'mind': {
      const thoughts = names.list(learnt.thoughts.map((one) => thoughtWords(t, names, one)));
      return tell(learnt.deep ? 'mindDeep' : 'mind', { on: names.fighter(learnt.of), thoughts });
    }
    case 'legend': {
      const kinds = (of: typeof learnt.weak): string =>
        of.length > 0 ? names.list(of.map(names.damage)) : t(`${LEARNT}.nothingOfIt`);
      const type = names.creatureType(learnt.type);
      return tell('legend', { type, weak: kinds(learnt.weak), proof: kinds(learnt.proof) });
    }
    case 'nothing':
      return tell(`nothing.${learnt.why}`);
  }
}

/** An aura seen about somebody or something, with the schools it is of where it is of any. */
function auraWords(t: TranslateFn, names: OutsideNames, aura: Aura): string {
  const on =
    'who' in aura
      ? names.fighter(aura.who)
      : 'spell' in aura
        ? names.spell(aura.spell)
        : 'snare' in aura
          ? names.snare(aura.snare)
          : names.sought(aura.thing as Quarry);
  const schools = names.list(aura.schools.map(names.school));
  return aura.schools.length > 0 ? t(`${LEARNT}.auraOf`, { on, schools }) : on;
}

/** One thing on the mind of somebody whose thoughts are read. */
function thoughtWords(t: TranslateFn, names: OutsideNames, thought: Thought): string {
  const said = (params: Record<string, string> = {}): string => t(`${LEARNT}.thought.${thought.is}`, params);
  switch (thought.is) {
    case 'fears':
    case 'fond':
    case 'foe':
      return said({ of: names.fighter(thought.who) });
    case 'spell':
      return said({ of: names.spell(thought.name) });
    case 'dreads':
      return said({ of: names.list(thought.kinds.map(names.damage)) });
    default:
      return said();
  }
}
