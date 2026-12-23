import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, homeOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { allOn, canSee } from '@axe/domain/rules5e/conditions';
import { bring, grant } from '@axe/domain/rules5e/harm';
import {
  type Lasting,
  type Mad,
  MADNESS_TABLES,
  type MadnessId,
  type MadnessKind,
  madnessNameOf,
  type MadnessSource,
  STRESSES,
} from '@axe/domain/rules5e/madness-tables';
import { ROUNDS_A_MINUTE, ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type { BoonGiven, ConditionName } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** What drives somebody mad: by what name, whose doing, and what sort of thing. */
export interface MadBy {
  readonly name: string;
  readonly by?: string;
  readonly source?: MadnessSource;
}

/** How hard it is to bear the sight of what one loathes, or to keep one’s wits when harmed. */
const MADNESS_DC = 15;
/** How near what one loathes is dreaded unseen, and how far from what one clings to one is lost, in feet. */
const LOATHING_FEET = 60;
const CHARM_FEET = 30;
/** Out of a hundred, how often one whose senses go is blind, and not deaf. */
const BLIND_IN_100 = 25;

/** The condition a madness brings, for as long as it lasts. */
const CONDITIONS: Partial<Readonly<Record<MadnessId, ConditionName>>> = {
  withdrawn: 'paralyzed',
  raving: 'incapacitated',
  terror: 'frightened',
  dazed: 'stunned',
  swoon: 'unconscious',
  senseless: 'unconscious',
  fright: 'frightened',
  blank: 'incapacitated',
  stupor: 'stunned',
};

/** What else a madness does; one that says nothing here is for whoever plays the mad one to play. */
const BANES: Partial<Readonly<Record<MadnessId, BoonGiven>>> = {
  babbling: { noSpells: true },
  visions: { checksBadly: true },
  pliant: { worded: true },
  phantoms: { checksBadly: true },
  suspicion: { checksBadly: ['wis', 'cha'] },
  charm: { dear: CHARM_FEET },
  tremors: { testsBadly: ['str', 'dex'] },
  mute: { noSpells: 'verbal' },
  feeble: { checksBadly: ['str'] },
  wary: { checksBadly: ['cha'] },
  unnerved: { checksBadly: true },
};

/** The magic that rids one of madness of a kind, and of what it came of. */
const CURES: Readonly<Record<MadnessKind, readonly string[]>> = {
  short: ['lesser-restoration', 'greater-restoration'],
  long: ['lesser-restoration', 'greater-restoration'],
  indefinite: ['greater-restoration'],
};
const CURES_OF: Readonly<Record<MadnessSource, string>> = {
  curse: 'remove-curse',
  evil: 'dispel-evil-and-good',
};

/** Whether magic of a name rids somebody of a madness. */
export function curesMadness(id: string, { kind, source }: Mad): boolean {
  return CURES[kind].includes(id) || (source !== undefined && CURES_OF[source] === id);
}

/**
 * How something done to somebody by a name drives them mad, where the rules for madness are gone by (see
 * `Battle.maddens`): a spell of insanity for as short as it lasts, and what is asked of another plane for as long as a
 * night does. Nothing for what is no such thing.
 */
export function maddenedTo({ maddens, edition }: Battle, name: string, { addled }: BoonGiven): MadnessKind | undefined {
  if (!maddens || edition !== '5.1') return undefined;
  if (addled === 'insane') return 'short';
  return name === 'contact-other-plane' ? 'long' : undefined;
}

/**
 * Drives somebody mad, by the older book, for some minutes, for tens of hours, or till it is cured: how is by a die of a
 * hundred, and what that comes to lies on it as long.
 */
export function goMad(
  battle: Battle,
  who: Fighter,
  kind: MadnessKind,
  { name, by, source }: MadBy,
  draw: Draw
): Beat[] {
  if (battle.edition !== '5.1' || who.dead || who.gone) return [];
  const face = rollDie(100, draw);
  const [, of] = MADNESS_TABLES[kind].find(([upTo]) => face <= upTo)!;
  const time = kind === 'indefinite' ? 0 : rollDie(10, draw);
  const turns = kind === 'short' ? time * ROUNDS_A_MINUTE : time * 10 * ROUNDS_AN_HOUR;
  const lasts = time > 0 ? { lasts: kind === 'short' ? time : time * 10 } : {};
  const told: Beat = { is: 'madness', who: who.id, name, kind, of, face, ...lasts };
  const from = by === undefined || by === who.id ? undefined : fighterOf(battle, by);
  const at = of === 'loathing' && from ? { at: from.creature.id } : {};
  return [told, ...lay(battle, who, { kind, of, ...(source ? { source } : {}), ...at }, { turns, from }, draw)];
}

/**
 * Has what frayed somebody’s mind bear on it by the newer book: for some minutes, or for tens of hours; and till it is
 * cured on one whose mind was frayed for as long before and is not itself yet. How is by a die.
 */
export function fray(battle: Battle, who: Fighter, lasting: Lasting, name: string, draw: Draw): Beat[] {
  if (who.dead || who.gone) return [];
  const kinds = STRESSES[lasting];
  const of = kinds[rollDie(kinds.length, draw) - 1];
  const isAgain = lasting === 'long' && allOn(who).some(({ mad }) => mad && mad.kind !== 'short');
  const time = isAgain ? 0 : rollDie(10, draw) * (lasting === 'short' ? 1 : 10);
  const turns = time * (lasting === 'short' ? ROUNDS_A_MINUTE : ROUNDS_AN_HOUR);
  const kind = isAgain ? 'indefinite' : lasting;
  const told: Beat = { is: 'madness', who: who.id, name, kind, of, ...(time > 0 ? { lasts: time } : {}) };
  return [told, ...lay(battle, who, { kind, of }, { turns }, draw)];
}

/** Lays what a madness comes to on somebody, for so many turns, or till it is cured where that is none. */
function lay(
  battle: Battle,
  who: Fighter,
  mad: Mad,
  { turns, from }: { readonly turns: number; readonly from?: Fighter },
  draw: Draw
): Beat[] {
  const name = madnessNameOf(mad.of);
  const until = turns > 0 ? ('spell' as const) : ('cured' as const);
  const before = new Set(who.effects);
  const own = { name, by: who.id, ...(turns > 0 ? { turns } : {}) };
  const beats = ((): Beat[] => {
    if (mad.of === 'fury') return goWild(who, { ...own, until });
    const condition =
      mad.of === 'senses' ? (rollDie(100, draw) <= BLIND_IN_100 ? 'blinded' : 'deafened') : CONDITIONS[mad.of];
    if (condition === 'paralyzed') return bring(battle, who, { is: condition, until: 'hurt' }, own);
    if (condition === 'frightened') {
      const flees = mad.of === 'terror' ? { flees: true as const } : {};
      return bring(battle, who, { is: condition, until, ...flees }, { ...own, by: from?.id ?? who.id });
    }
    if (condition) return bring(battle, who, { is: condition, until }, own);
    const dear = mad.of === 'charm' ? dearestTo(battle, who) : undefined;
    const bane = mad.of === 'charm' && !dear ? {} : (BANES[mad.of] ?? {});
    return grant(battle, who, { ...bane, until }, { ...own, by: dear?.id ?? who.id }, draw);
  })();
  for (const one of who.effects) {
    if (before.has(one) || one.name !== name) continue;
    one.mad = mad;
    if (CONDITIONS[mad.of] === 'frightened' && !from) one.spot = who.at;
  }
  return beats;
}

/** Has somebody go for whoever is nearest, friend or foe, with its action on each of its turns (see `goBerserk`). */
function goWild(
  who: Fighter,
  { name, by, turns, until }: { name: string; by: string; turns?: number; until: 'spell' | 'cured' }
): Beat[] {
  who.effects.push({ name, from: by, until, ...(turns ? { turns } : {}), wild: true });
  return turnWild(who, name);
}

/** Has somebody be against everybody from now on, for what lies on it (see `EffectOn.wild`). */
export function turnWild(who: Fighter, name: string): Beat[] {
  if (who.side === 'wild') return [];
  who.home = homeOf(who);
  who.side = 'wild';
  return [{ is: 'berserk', who: who.id, on: true, name }];
}

/** Whoever a mad one clings to as what brings it luck: the nearest of its own side; nobody where there is none. */
function dearestTo({ ground, fighters }: Battle, who: Fighter): Fighter | undefined {
  const off = (one: Fighter): number => feetBetween(ground.grid, who, one);
  return fighters
    .filter((one) => one !== who && isUp(one) && !one.gone && homeOf(one) === homeOf(who))
    .sort((a, b) => off(a) - off(b))[0];
}

/** Whether somebody is too far from whoever it clings to, so that all it rolls a d20 for goes the worse for it. */
export function isFarFromDear(battle: Battle, who: Fighter): boolean {
  return who.effects.some(({ boon, from }) => {
    if (boon?.dear === undefined) return false;
    const one = [...battle.fighters, ...(battle.about ?? [])].find(({ id }) => id === from);
    return !one || one.dead || one.gone === true || feetBetween(battle.ground.grid, who, one) > boon.dear;
  });
}

/**
 * Has somebody who loathes a kind of creature (see `Mad.at`) save as its turn begins with one of them in its sight, or
 * near enough to it: failing that it is frightened of that one and flees it till it is out of its sight.
 */
export function dreadIt(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  if (!isUp(who)) return [];
  const beats: Beat[] = [];
  for (const { mad, name } of [...who.effects]) {
    if (!mad?.at) continue;
    const isFeared = ({ id }: Fighter): boolean =>
      who.effects.some((one) => one.condition === 'frightened' && one.from === id);
    for (const one of battle.fighters) {
      if (one === who || !isUp(one) || one.gone || one.creature.id !== mad.at || isFeared(one)) continue;
      if (!canSee(battle, who, one) && feetBetween(battle.ground.grid, who, one) > LOATHING_FEET) continue;
      const against = { name, by: one.id, brings: ['frightened'], grave: true } as const;
      const { beat, made } = rollSave(battle, who, 'wis', MADNESS_DC, against, draw);
      beats.push(beat);
      if (made) continue;
      const dread = { is: 'frightened', flees: true, endsUnseen: true } as const;
      beats.push(...bring(battle, who, dread, { name, by: one.id }));
    }
  }
  return beats;
}

/** Has somebody whom harm unhinges lose its wits for a minute where it does not save as it comes to some. */
export function crack(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  const on = who.effects.find(({ mad, condition, boon }) => mad?.of === 'brittle' && !condition && !boon?.addled);
  if (!on || !isUp(who) || who.effects.some(({ name, boon }) => name === on.name && boon?.addled)) return [];
  const { beat, made } = rollSave(battle, who, 'wis', MADNESS_DC, { name: on.name, by: undefined, grave: true }, draw);
  if (made) return [beat];
  return [beat, ...grant(battle, who, { addled: true, until: 'minute' }, { name: on.name, by: who.id }, draw)];
}

/** What comes of the madness of those there once something was done: harm unhinges some (see {@link crack}). */
export function crackedBy(battle: Battle, beats: readonly Beat[], draw: Draw): Beat[] {
  if (battle.edition !== '5.1') return [];
  return beats.flatMap((beat) => {
    const who = beat.is === 'hurt' && !beat.loss && beat.amount > 0 ? fighterOf(battle, beat.who) : undefined;
    return who ? crack(battle, who, draw) : [];
  });
}

/** Whether somebody is mad, whatever holds that off for now left out. */
export function isMad({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(({ mad }: EffectOn) => mad !== undefined);
}
