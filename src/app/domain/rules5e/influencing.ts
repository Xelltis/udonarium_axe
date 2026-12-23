import { chanceOfCheck, type CheckAsked, rollCheck } from '@axe/domain/rules5e/ability-checks';
import { type AskOption, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hasBoon, isBloodied, isIndifferentTo, isTalkedOut, isUnbeaten, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { canSee, inure, scoreOf } from '@axe/domain/rules5e/conditions';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { INFLUENCE } from '@axe/domain/rules5e/deed-names';
import { isInured } from '@axe/domain/rules5e/fit-for';
import { grant } from '@axe/domain/rules5e/harm';
import { hears } from '@axe/domain/rules5e/hushed';
import type { Ability, BoonGiven, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { sharesTongue } from '@axe/domain/rules5e/tongues';

/** What a creature is urged to do: to leave the fight on its own feet, or to stay and fight no more. */
export const URGED = ['leave', 'stop'] as const;
export type Urged = (typeof URGED)[number];

/** How a creature takes to what it is urged to do: it does so gladly, takes some convincing, or never would. */
export type Leaning = 'willing' | 'hesitant' | 'unwilling';

/** A way to urge somebody, by the skill of the check it takes. */
interface Urging {
  ability: Ability;
  /** Whether it takes words the other understands. */
  isTold?: true;
  /** The only kinds of creatures it does anything with. */
  of?: readonly CreatureType[];
}

const WORDS: Readonly<Record<string, Urging>> = {
  persuasion: { ability: 'cha', isTold: true },
  intimidation: { ability: 'cha' },
  deception: { ability: 'cha', isTold: true },
};

/**
 * The ways there are to urge a creature, by skill: those of the table of the newer rules, and by the older rules those
 * their own words have one talk others round with.
 */
const URGINGS: Readonly<Record<RulesEdition, Readonly<Record<string, Urging>>>> = {
  '5.1': WORDS,
  '5.2.1': {
    ...WORDS,
    performance: { ability: 'cha' },
    'animal-handling': { ability: 'wis', of: ['beast', 'monstrosity'] },
  },
};

/** How far off somebody is still urged across a fight. */
const CALLED_ACROSS_FEET = 60;
/** What the check comes to at the least, and by the older rules always, as what is hard to do does. */
const LEAST_DC = 15;
const HARD_DC = 20;
/** How many turns a creature keeps to what it was urged to: a day of them. */
const HEEDS_TURNS = 14400;
/** The kinds of creatures that are moved by what made them or by hunger alone, unless they have wits to speak of. */
const DRIVEN: readonly CreatureType[] = ['construct', 'ooze', 'plant', 'undead'];
const WITS = 8;

/** How near somebody has to be to one that wears perfume for that to tell with it, in feet. */
const SCENT_FEET = 5;

const LEANINGS: readonly Leaning[] = ['unwilling', 'hesitant', 'willing'];

/** What heeding each of the things it may be urged to do gives a creature, till the other side harms it. */
const HEEDED: Readonly<Record<Urged, BoonGiven>> = {
  leave: { obeys: 'leave', noOpportunity: true, until: 'harmed' },
  stop: { obeys: 'desist', noOpportunity: true, until: 'harmed' },
};

/** Having somebody fight no more, which is asked about; one not asked for that is urged to leave. */
const STOPS: AskOption = { id: 'stop', name: INFLUENCE, way: 'stop' };

/** What trying one way to urge somebody goes by on whoever would not hear of it that day. */
const tried = (skill: string): string => `${INFLUENCE}/${skill}`;

/** Whether a creature is in a fight for itself, called up by nobody and serving nobody. */
function isForItself({ calledBy, familiar, tame }: Fighter): boolean {
  return calledBy === undefined && !familiar && !tame;
}

/**
 * Whether one of the party may urge another by a skill: a monster against it that is awake, not talked out of the fight
 * yet, near enough and aware of it, that has not turned it down that way for the day; one that understands it, where
 * that is done in words, and of the kinds the way does anything with.
 */
export function mayUrge(battle: Battle, by: Fighter, target: Fighter, skill: string): boolean {
  const urging = URGINGS[battle.edition][skill];
  const isMonster = by.side === 'party' && target.side === 'foes' && isForItself(target);
  if (!urging || !isMonster || !isUp(target)) return false;
  if (hasBoon(target, 'obeys') || isInured(target, tried(skill), by)) return false;
  if (urging.of && !urging.of.includes(target.creature.type)) return false;
  if (feetBetween(battle.ground.grid, by, target) > CALLED_ACROSS_FEET) return false;
  const isHeard = hears(battle, target, by);
  return urging.isTold ? isHeard && sharesTongue(by, target) : isHeard || canSee(battle, target, by);
}

/** The skills one may urge anybody by as things stand (see {@link mayUrge}). */
export function urgingsOf(battle: Battle, by: Fighter): string[] {
  return Object.keys(URGINGS[battle.edition]).filter((skill) =>
    battle.fighters.some((one) => mayUrge(battle, by, one, skill))
  );
}

/** Whether at least half of those a creature came to fight beside are out of the fight. */
function isRouted({ fighters }: Battle, target: Fighter): boolean {
  const own = fighters.filter((one) => one.side === target.side && isForItself(one));
  const lost = own.filter((one) => !isUnbeaten(one) || isTalkedOut(one));
  return lost.length * 2 >= own.length && lost.length > 0;
}

/**
 * How a creature takes to being urged by another to be done with a fight. What is moved by its hunger or its maker, and
 * whoever is getting the better of it, never would; one that has half its hit points or fewer left, that has seen half
 * its side go down, that is afraid, or that bears the other no ill will takes some convincing. One both hurt and afraid
 * is glad to leave, and one that has nothing against the other to fight no more.
 */
export function leaningOf(battle: Battle, by: Fighter, target: Fighter, to: Urged): Leaning {
  if (DRIVEN.includes(target.creature.type) && scoreOf(target, 'int') < WITS) return 'unwilling';
  const isAfraid = target.effects.some(({ condition }) => condition === 'frightened');
  if (to === 'stop' && isIndifferentTo(target, by)) return 'willing';
  if (to === 'leave' && isAfraid && isBloodied(target)) return 'willing';
  const wavers = isBloodied(target) || isAfraid || isRouted(battle, target) || !isHostileTo(target, by);
  return wavers ? 'hesitant' : 'unwilling';
}

/** Whether a creature is charmed by another, as one that is speaks with it as with a friend. */
function isCharmedBy({ effects }: Fighter, { id }: Fighter): boolean {
  return effects.some(({ condition, from }) => condition === 'charmed' && from === id);
}

/** Whether a creature bears the one it fights ill will: any does but one charmed by it, or made indifferent to it. */
function isHostileTo(target: Fighter, by: Fighter): boolean {
  return !isCharmedBy(target, by) && !isIndifferentTo(target, by);
}

/**
 * The check urging somebody by a skill takes: against fifteen or its Intelligence, whichever is higher, and the worse for
 * its being hostile, by the newer rules; against what is hard to do by the older. Whoever charmed it makes it the
 * better, and so does perfume on one that talks a person it is beside round who has nothing against it.
 */
export function urgingCheckOf(
  { edition, ground }: Pick<Battle, 'edition' | 'ground'>,
  by: Fighter,
  target: Fighter,
  skill: string
): CheckAsked & { dc: number } {
  const isOlder = edition === '5.1';
  const isPerson = target.creature.type === 'humanoid' && isIndifferentTo(target, by);
  const isNear = feetBetween(ground.grid, by, target) <= SCENT_FEET;
  const isScented = hasBoon(by, 'scented') && skill === 'persuasion' && isPerson && isNear;
  return {
    ability: URGINGS[edition][skill].ability,
    skill,
    dc: isOlder ? HARD_DC : Math.max(LEAST_DC, scoreOf(target, 'int')),
    better: (isCharmedBy(target, by) ? 1 : 0) + (isScented ? 1 : 0),
    worse: !isOlder && isHostileTo(target, by) ? 1 : 0,
    name: INFLUENCE,
    at: target.id,
  };
}

/** How likely a creature is to heed another that urges it to do something by a skill. */
export function chanceToSway(battle: Battle, by: Fighter, target: Fighter, skill: string, to?: Urged): number {
  const leans = (one: Urged): number => LEANINGS.indexOf(leaningOf(battle, by, target, one));
  const leaning = LEANINGS[Math.max(...(to ? [to] : URGED).map(leans))];
  if (leaning !== 'hesitant') return leaning === 'willing' ? 1 : 0;
  const check = urgingCheckOf(battle, by, target, skill);
  return chanceOfCheck(battle, by, check, check.dc);
}

/** What one that settles it for itself urges a creature to do: to leave, but where it would sooner fight no more. */
function bestUrged(battle: Battle, by: Fighter, target: Fighter): Urged {
  const isGlad = (to: Urged): boolean => leaningOf(battle, by, target, to) === 'willing';
  return !isGlad('leave') && isGlad('stop') ? 'stop' : 'leave';
}

/**
 * Has one urge another by a skill to be done with the fight, whichever way it likes: one willing does so, one unwilling
 * does not, and one that hesitates does so if the check is made, or hears no more of it that way for the day.
 */
export function influence(battle: Battle, by: Fighter, target: Fighter, skill: string, draw: Draw): Beat[] {
  if (!mayUrge(battle, by, target, skill)) return [];
  const about = { is: 'urges', who: by.id, at: target.id, name: INFLUENCE } as const;
  const own = bestUrged(battle, by, target);
  const to = decides(battle, by, about, STOPS, () => own === 'stop') ? 'stop' : 'leave';
  const leaning = leaningOf(battle, by, target, to);
  const rolled = leaning === 'hesitant' ? convince(battle, by, target, skill, draw) : [];
  const heeds = leaning === 'willing' || rolled.some((beat) => beat.is === 'save' && beat.made);
  if (leaning === 'hesitant' && !heeds) inure(target, tried(skill), [by.id]);
  const given = heeds
    ? grant(battle, target, HEEDED[to], { name: INFLUENCE, by: by.id, turns: HEEDS_TURNS }, draw)
    : [];
  return [...rolled, { is: 'urged', who: target.id, by: by.id, to, heeds }, ...given];
}

/** Rolls the check urging somebody that hesitates takes. */
function convince(battle: Battle, by: Fighter, target: Fighter, skill: string, draw: Draw): Beat[] {
  const check = urgingCheckOf(battle, by, target, skill);
  const roll = rollCheck(battle, by, check, draw);
  const { ability, dc } = check;
  return [{ is: 'save', who: by.id, name: INFLUENCE, ability, dc, roll, made: roll.total >= dc, check: true }];
}
