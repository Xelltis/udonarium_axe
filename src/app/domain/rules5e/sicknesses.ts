import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, isStillCreature } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { rollSave, type SaveAgainst } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects, easeExhaustion, inure } from '@axe/domain/rules5e/conditions';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { bearWorn, bring, hurt, isProofAgainstDisease } from '@axe/domain/rules5e/harm';
import { goMad } from '@axe/domain/rules5e/madness';
import { potionsOf } from '@axe/domain/rules5e/magic-items';
import { ROUNDS_A_DAY, ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type { BoonGiven, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';
import {
  showingOf,
  type Sick,
  SICKNESS_NAMES,
  sicknessesOn,
  type SicknessId,
  sicknessOf,
  type SickOn,
} from '@axe/domain/rules5e/sick-with';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';

/** How hard it is not to catch each sickness, and which creatures do. */
const CATCHING: Readonly<Record<SicknessId, { readonly dc: number; readonly takes: readonly CreatureType[] }>> = {
  'cackle-fever': { dc: 10, takes: ['humanoid'] },
  'sewer-plague': { dc: 11, takes: ['humanoid'] },
  'sight-rot': { dc: 15, takes: ['beast', 'humanoid'] },
};

const FEVER = SICKNESS_NAMES['cackle-fever'];

/** How hard it is not to laugh of the fever, and to be over it. */
const FEVER_DC = 13;
/** How many of the saves against the fever end it by the newer book, and how many failed drive one mad by the older. */
const FEVER_COUNT = 3;
/** How near somebody who laughs of it, or has it by the newer book, one catches the fever, in feet. */
const FEVER_FEET = 10;
const PLAGUE_DC = 11;

/** How much worse eyes get before they see nothing, and the doses, or the rounds held off, that are their cure. */
const BLIND_AT = 5;
const DOSES = 3;
const EASED_FOR = 3 * ROUNDS_A_DAY;

/** For how long one rests to be the better for it against a contagion, and how hard that is. */
const RECUPERATION = 3 * ROUNDS_A_DAY;
const RECUPERATION_DC = 15;

/** The magic that ends each sickness, whatever else that would end. */
const CURED_BY: Readonly<Record<SicknessId, readonly string[]>> = {
  'cackle-fever': [],
  'sewer-plague': [],
  'sight-rot': ['lesser-restoration', 'heal'],
};

/** Whether somebody may catch a sickness now: being of a kind that does, not having it, nor being proof against it. */
export function mayCatch(who: Fighter, id: SicknessId): boolean {
  const { creature, dead, gone, inured = [] } = who;
  if (dead || gone || !isStillCreature(who) || !CATCHING[id].takes.includes(creature.type)) return false;
  if (id === 'cackle-fever' && isGnome(who)) return false;
  if (sicknessOf(who, id) || isProofAgainstDisease(who)) return false;
  return !inured.some(({ name, forGood }) => forGood && name === SICKNESS_NAMES[id]);
}

function isGnome({ creature: { tags = [], traits = [] } }: Fighter): boolean {
  return tags.includes('gnome') || traits.some(({ does }) => does === 'gnomeCunning');
}

/** Has somebody catch a sickness it may catch, with no save against it, as what is tainted with it has one do. */
export function infect(battle: Battle, who: Fighter, id: SicknessId, draw: Draw): Beat[] {
  if (!mayCatch(who, id)) return [];
  const name = SICKNESS_NAMES[id];
  const newer = battle.edition === '5.1' ? {} : { newer: true as const };
  const due = roundsTillItShows(battle, id, draw);
  const one: SickOn = {
    name,
    from: who.id,
    until: 'cured',
    ails: 'disease',
    boon: { curedBy: [...CURED_BY[id]] },
    sick: { id, ...newer, ...(due > 0 ? { due } : {}) },
  };
  who.effects.push(one);
  const caught: Beat = { is: 'boon', who: who.id, name, ails: 'disease', on: true };
  return due > 0 ? [caught] : [caught, ...show(battle, who, one, draw)];
}

/** The fever as it lies on somebody of a mark who has had it for so long that it shows. */
export function feverOn(mark: string, edition: RulesEdition): EffectOn[] {
  const newer = edition === '5.1' ? {} : { newer: true as const };
  const lasts = edition === '5.1' ? {} : { while: 'ailing' as const };
  const boon = { curedBy: [...CURED_BY['cackle-fever']] };
  const sick = { id: 'cackle-fever' as const, ...newer };
  return [
    { name: FEVER, from: mark, until: 'cured', ails: 'disease', boon, sick },
    { name: FEVER, from: mark, until: 'cured', condition: 'exhaustion', ...lasts },
  ];
}

function roundsTillItShows({ edition }: Battle, id: SicknessId, draw: Draw): number {
  if (id === 'sight-rot') return edition === '5.1' ? ROUNDS_A_DAY : 0;
  const unit = id === 'cackle-fever' && edition === '5.1' ? ROUNDS_AN_HOUR : ROUNDS_A_DAY;
  return rollDice('1d4', draw).total * unit;
}

/**
 * Has somebody who may catch a sickness come into touch with it, of a creature that has it or of what is fouled by it:
 * a save spares it that, and that of a creature leaves it proof for a day against catching it of that one again.
 */
export function expose(battle: Battle, who: Fighter, id: SicknessId, by: string | undefined, draw: Draw): Beat[] {
  const name = SICKNESS_NAMES[id];
  if (!mayCatch(who, id) || isProofToThatOne(who, name, by)) return [];
  const { beat, made } = rollSave(battle, who, 'con', CATCHING[id].dc, { name, by, grave: true }, draw);
  if (!made) return [beat, ...infect(battle, who, id, draw)];
  if (by !== undefined && id !== 'sewer-plague') inure(who, name, [by]);
  return [beat];
}

function isProofToThatOne({ inured = [] }: Fighter, name: string, by: string | undefined): boolean {
  return inured.some((one) => one.name === name && one.by === by);
}

/** Has a sickness show on somebody, with all it does from then on. */
function show(battle: Battle, who: Fighter, one: SickOn, draw: Draw): Beat[] {
  const { due: _due, ...sick } = one.sick;
  one.sick = sick;
  const beats: Beat[] = [{ is: 'sickness', who: who.id, name: one.name, stage: 'shows' }];
  if (sick.id === 'sight-rot') return [...beats, ...(sick.newer ? blind(who, one) : rot(who, one))];
  const lasting = sick.id === 'cackle-fever' && sick.newer ? { while: 'ailing' as const } : {};
  return [...beats, ...tire(battle, who, one, draw, lasting)];
}

/** Has a sickness exhaust somebody a level more. */
function tire(
  battle: Battle,
  who: Fighter,
  { name }: SickOn,
  draw: Draw,
  lasting: { readonly while?: 'ailing' } = {}
): Beat[] {
  return [
    ...bring(battle, who, { is: 'exhaustion', until: 'cured', ...lasting }, { name, by: who.id }),
    ...bearWorn(battle, who, draw),
  ];
}

/** Has the eyes of somebody with rotting sight get a step worse, and see nothing at the last (see {@link BLIND_AT}). */
function rot(who: Fighter, one: SickOn): Beat[] {
  const worse = (one.sick.worse ?? 0) + 1;
  one.sick = { ...one.sick, worse };
  if (worse >= BLIND_AT) return blind(who, one);
  one.boon = { ...one.boon, ...dimmedBy(worse) };
  return [{ is: 'sickness', who: who.id, name: one.name, stage: 'worse', by: worse }];
}

function dimmedBy(worse: number): BoonGiven {
  return { toHit: -worse, checks: { perception: -worse, investigation: -worse } };
}

function blind({ id }: Fighter, one: SickOn): Beat[] {
  const { toHit: _toHit, checks: _checks, ...boon } = one.boon ?? {};
  one.boon = boon;
  one.condition = 'blinded';
  return [{ is: 'condition', who: id, name: one.name, condition: 'blinded', on: true }];
}

/** What the saves to be over a sickness are made against: the better for one who has rested enough (see `recuperate`). */
function fighting({ name, sick }: SickOn, grave = true): SaveAgainst {
  return { name, by: undefined, grave, ...(sick.helped ? { eased: true } : {}) };
}

/**
 * What so many rounds do to the sicknesses somebody has just by going by: those that do not show yet come on, and what
 * ointment, or having rested, does against them is over in time.
 */
export function sickenOver(battle: Battle, who: Fighter, rounds: number, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of sicknessesOn(who)) {
    if (who.dead) break;
    if (one.sick.helped) one.sick = without(one.sick, 'helped', one.sick.helped - rounds);
    if (typeof one.sick.soothed === 'number') beats.push(...wearOff(who, one, one.sick.soothed, rounds));
    if (one.sick.due === undefined) continue;
    one.sick = { ...one.sick, due: one.sick.due - rounds };
    if (one.sick.due! <= 0) beats.push(...show(battle, who, one, draw));
  }
  return beats;
}

/** A sickness with so much left of something counted down, and nothing said of it once none is. */
function without(sick: Sick, what: 'helped' | 'soothed', left: number): Sick {
  const { [what]: _was, ...rest } = sick;
  return left > 0 ? { ...rest, [what]: left } : rest;
}

/** Has ointment hold a sickness off for so many rounds more, which ends it once it was held off for long enough. */
function wearOff(who: Fighter, one: SickOn, soothed: number, rounds: number): Beat[] {
  const eased = (one.sick.eased ?? 0) + Math.min(rounds, soothed);
  one.sick = { ...without(one.sick, 'soothed', soothed - rounds), eased };
  if (eased >= EASED_FOR) return dropEffects(who, (each) => each === one);
  return one.sick.soothed === undefined ? blind(who, one) : [];
}

/**
 * Has somebody whose fever shows burst out laughing where what befell it is too much for it: a great strain by the
 * older book, and harm by the newer, as long as it is exhausted.
 */
export function strain(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  const fever = showingOf(who, 'cackle-fever');
  if (!fever || who.dead || who.gone || who.hp <= 0) return [];
  if (fever.sick.newer && exhaustionOf(who) < 1) return [];
  const dc = fever.sick.dc ?? FEVER_DC;
  const against = { name: FEVER, by: undefined, brings: ['incapacitated'], deals: ['psychic'], grave: true } as const;
  const { beat, made } = rollSave(battle, who, 'con', dc, against, draw);
  if (made) return [beat];
  const thrown = rollDice('1d10', draw);
  const beats = [
    beat,
    ...hurt(battle, who, [{ type: 'psychic', amount: thrown.total, thrown }], { name: FEVER }, draw),
  ];
  const laughs = { is: 'incapacitated', until: 'minute', saveEnds: true, while: 'ailing' } as const;
  const save = { ability: 'con', dc } as const;
  return [...beats, ...bring(battle, who, laughs, { name: FEVER, by: who.id, save })];
}

/** What a fight does to somebody’s sicknesses as it comes to one: by the older book it strains the feverish. */
export function strainedByFight(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  unsettle(who);
  return battle.edition === '5.1' ? strain(battle, who, draw) : [];
}

/** Whether somebody is laughing of the fever now. */
function isLaughing({ effects }: Fighter): boolean {
  return effects.some(({ name, condition }) => name === FEVER && condition === 'incapacitated');
}

/**
 * Has somebody as its turn begins, or as time goes by with no fight on, catch the fever of whoever it is near enough
 * to: of one who laughs of it by the older book, and by the newer of anybody who has it.
 */
export function catchNear(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const source of [...battle.fighters, ...(battle.about ?? [])]) {
    if (!mayCatch(who, 'cackle-fever')) break;
    if (source === who || source.dead || source.gone || !sicknessOf(source, 'cackle-fever')) continue;
    if (battle.edition === '5.1' && !isLaughing(source)) continue;
    if (feetBetween(battle.ground.grid, who, source) > FEVER_FEET) continue;
    beats.push(...expose(battle, who, 'cackle-fever', source.id, draw));
  }
  return beats;
}

/** Whether a creature carries the plague of the sewers: as some that live there do, and as whoever has it does. */
export function carriesPlague(one: Fighter): boolean {
  return one.carries === 'sewer-plague' || sicknessOf(one, 'sewer-plague') !== undefined;
}

/**
 * What comes of the sicknesses of those there once something was done: whoever a carrier of the plague wounded, with
 * its teeth by the older book, may catch it; the feverish laugh at harm, and by the older book at a fright; and by the
 * newer whoever touched one with rotting eyes, or was touched by it, may catch that.
 */
export function sickenedBy(battle: Battle, beats: readonly Beat[], draw: Draw): Beat[] {
  const isOlder = battle.edition === '5.1';
  return beats.flatMap((beat): Beat[] => {
    if (beat.is === 'hurt') {
      const who = fighterOf(battle, beat.who);
      if (!who || beat.loss || beat.amount <= 0 || beat.name === FEVER) return [];
      unsettle(who);
      const biter = beat.by === undefined ? undefined : fighterOf(battle, beat.by);
      const isBite = !isOlder || /\bbites?\b/i.test(beat.name);
      const fouled =
        biter && biter !== who && isBite && carriesPlague(biter)
          ? expose(battle, who, 'sewer-plague', biter.id, draw)
          : [];
      const isStrain = isOlder || beat.parts.some(({ type, amount }) => type !== 'psychic' && amount > 0);
      return [...fouled, ...(isStrain ? strain(battle, who, draw) : [])];
    }
    if (beat.is === 'condition' && beat.on) {
      const who = fighterOf(battle, beat.who);
      return isOlder && who && beat.condition === 'frightened' ? strain(battle, who, draw) : [];
    }
    if (isOlder) return [];
    if (beat.is === 'use') unsettleCaster(battle, beat);
    const drunk = beat.is === 'use' ? drinkTainted(battle, beat.name, beat.targets, draw) : [];
    return [...drunk, ...touched(battle, beat).flatMap(([one, other]) => touch(battle, one, other, draw))];
  });
}

/** Out of so many, how many potions of the cheap sort are tainted. */
const TAINTED = { die: 20, upTo: 1 } as const;

/** Has whoever drank a cheaply made potion catch the fever of it where that was tainted (see `Battle.taints`). */
function drinkTainted(battle: Battle, name: string, drinkers: readonly string[], draw: Draw): Beat[] {
  if (!battle.taints || !potionsOf('common', battle.edition).includes(name)) return [];
  return drinkers.flatMap((id) => {
    const who = fighterOf(battle, id);
    if (!who || !mayCatch(who, 'cackle-fever') || rollDie(TAINTED.die, draw) > TAINTED.upTo) return [];
    return infect(battle, who, 'cackle-fever', draw);
  });
}

/** Has a spell somebody casts break off what rest they have had against a contagion, but for a cantrip. */
function unsettleCaster(battle: Battle, { who, spell, uncast }: Extract<Beat, { is: 'use' }>): void {
  const caster = fighterOf(battle, who);
  const level = spell === undefined || uncast ? 0 : (battle.spellOf(spell)?.level ?? 0);
  if (caster && level > 0) unsettle(caster);
}

/** How far off a spell is cast that goes by a touch, in feet. */
const TOUCH = 5;

/** Those who come to lay a hand on one another by something done: by a spell of touch, or a bare fist. */
function touched(battle: Battle, beat: Beat): [Fighter, Fighter][] {
  const pair = (one: string | undefined, other: string | undefined): [Fighter, Fighter][] => {
    const [a, b] = [one, other].map((id) => (id === undefined ? undefined : fighterOf(battle, id)));
    return a && b && a !== b ? [[a, b]] : [];
  };
  if (beat.is === 'attack') return beat.hit && /^Unarmed Strike/.test(beat.name) ? pair(beat.who, beat.target) : [];
  if (beat.is !== 'use' || !beat.spell) return [];
  const { range, area } = battle.spellOf(beat.spell) ?? {};
  return range === TOUCH && !area ? (beat.targets ?? []).flatMap((id) => pair(beat.who, id)) : [];
}

/** Has two who touch one another each catch the rot of the other's eyes, where one of them has it and may be caught of. */
export function touch(battle: Battle, one: Fighter, other: Fighter, draw: Draw): Beat[] {
  if (battle.edition === '5.1') return [];
  const catches = (who: Fighter, of: Fighter): Beat[] =>
    who.creature.type === 'humanoid' && sicknessOf(of, 'sight-rot')
      ? expose(battle, who, 'sight-rot', of.id, draw)
      : [];
  return [...catches(one, other), ...catches(other, one)];
}

/**
 * What the end of a long rest does about the sicknesses of somebody. By the older book each of them is fought off then:
 * the fever comes to be easier with every save made, till nothing is left of it, and drives one mad with the third that
 * is failed; the plague has one a level more exhausted or a level less, and is over with none left; and rotting eyes
 * get worse. By the newer the fever alone is, of which three saves made rid one for good.
 */
export function sickAtRest(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of sicknessesOn(who)) {
    if (who.dead) break;
    one.sick = { ...one.sick, stirred: undefined };
    if (one.sick.id === 'cackle-fever') beats.push(...coolFever(battle, who, one, draw));
    else if (one.sick.due !== undefined || one.sick.newer) continue;
    else if (one.sick.id === 'sewer-plague') beats.push(...fightPlague(battle, who, one, draw));
    else if (one.sick.soothed === 'rest') one.sick = without(one.sick, 'soothed', 0);
    else if (one.condition !== 'blinded') beats.push(...rot(who, one));
  }
  return beats;
}

function coolFever(battle: Battle, who: Fighter, one: SickOn, draw: Draw): Beat[] {
  const { newer, dc = FEVER_DC } = one.sick;
  const { beat, made } = rollSave(battle, who, 'con', dc, fighting(one), draw);
  const count = (one.sick[made ? 'made' : 'failed'] ?? 0) + 1;
  one.sick = { ...one.sick, [made ? 'made' : 'failed']: count };
  if (!made) {
    if (newer || count !== FEVER_COUNT) return [beat];
    return [beat, ...goMad(battle, who, 'indefinite', { name: FEVER, by: who.id }, draw)];
  }
  if (newer) {
    if (count < FEVER_COUNT) return [beat, { is: 'sickness', who: who.id, name: one.name, stage: 'fought', by: count }];
    inure(who, FEVER, [who.id], { forGood: true });
    return [beat, ...dropEffects(who, (each) => each === one)];
  }
  const thrown = rollDice('1d6', draw);
  const less = dc - thrown.total;
  if (less <= 0) return [beat, ...dropEffects(who, (each) => each === one)];
  one.sick = { ...one.sick, dc: less };
  return [beat, { is: 'sickness', who: who.id, name: one.name, stage: 'eases', by: less, thrown: [thrown] }];
}

/** Has somebody fight the plague off once: a level more of exhaustion for failing, and one less, or the end of it, else. */
function fightPlague(battle: Battle, who: Fighter, one: SickOn, draw: Draw): Beat[] {
  const { beat, made } = rollSave(battle, who, 'con', PLAGUE_DC, fighting(one), draw);
  if (!made) return [beat, ...tire(battle, who, one, draw)];
  const eased = easeExhaustion(who);
  return [beat, ...eased, ...(exhaustionOf(who) < 1 ? dropEffects(who, (each) => each === one) : [])];
}

/** What each dawn does about the sicknesses of somebody: by the newer book the plague is fought off then. */
export function sickAtDawn(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  const plague = who.dead ? undefined : showingOf(who, 'sewer-plague');
  return plague?.sick.newer ? fightPlague(battle, who, plague, draw) : [];
}

/**
 * Has somebody with a contagion rest for so many rounds, or be up and about for them, by the newer book. Three days of
 * nothing but rest, an hour of being about breaking them off as it does a long rest, have it save to fight the
 * contagion off the better for a day.
 */
export function recuperate(battle: Battle, who: Fighter, rounds: number, isResting: boolean, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of sicknessesOn(who)) {
    if (!one.sick.newer || who.dead) continue;
    if (!isResting) {
      const stirred = (one.sick.stirred ?? 0) + rounds;
      one.sick =
        stirred >= ROUNDS_AN_HOUR ? { ...one.sick, stirred: undefined, quiet: undefined } : { ...one.sick, stirred };
      continue;
    }
    const quiet = (one.sick.quiet ?? 0) + rounds;
    one.sick = { ...one.sick, quiet: quiet % RECUPERATION };
    if (quiet < RECUPERATION) continue;
    const { beat, made } = rollSave(battle, who, 'con', RECUPERATION_DC, { name: one.name, by: undefined }, draw);
    beats.push(beat);
    if (!made) continue;
    one.sick = { ...one.sick, helped: ROUNDS_A_DAY };
    beats.push({ is: 'sickness', who: who.id, name: one.name, stage: 'rested' });
  }
  return beats;
}

/** What some time with no fight on is to those who are sick: how many rounds and how many dawns, and whether of rest. */
export interface TimeSick {
  readonly rounds: number;
  readonly dawns: number;
  readonly isResting: boolean;
}

/**
 * What time that goes by does about the sicknesses of everybody there besides what each does by itself (see
 * {@link sickenOver}): every dawn in it, and the rest one has in it or breaks off.
 */
export function ailMeanwhile(battle: Battle, { rounds, dawns, isResting }: TimeSick, draw: Draw): Beat[] {
  return [...battle.fighters, ...(battle.about ?? [])].flatMap((who) => {
    if (who.dead || sicknessesOn(who).length < 1) return [];
    const beats = recuperate(battle, who, rounds, isResting, draw);
    for (let dawn = 0; dawn < dawns; dawn++) beats.push(...sickAtDawn(battle, who, draw));
    return beats;
  });
}

/** Breaks off what rest somebody has had against a contagion (see {@link recuperate}), as harm, a fight and a spell do. */
export function unsettle(who: Fighter): void {
  for (const one of sicknessesOn(who)) if (one.sick.quiet) one.sick = { ...one.sick, quiet: undefined };
}

/**
 * Whether ointment does the eyes of somebody any good: those that do not see yet for the rot by the newer book, and by
 * the older those that still do, as sight that is gone takes magic to have back.
 */
export function mayAnoint(who: Fighter): boolean {
  const one = who.dead || who.gone ? undefined : sicknessOf(who, 'sight-rot');
  if (!one || one.sick.soothed !== undefined) return false;
  return one.sick.newer ? true : one.condition !== 'blinded';
}

/**
 * Has somebody put a dose of ointment to the eyes of one with rotting sight (see {@link mayAnoint}). By the older book
 * it gets no worse by the next long rest, and the third dose cures it; by the newer one sees for a day, and three days
 * of that are the cure. The one who does it touches the other.
 */
export function anoint(battle: Battle, by: Fighter, who: Fighter, draw: Draw): Beat[] {
  const one = mayAnoint(who) ? sicknessOf(who, 'sight-rot') : undefined;
  if (!one) return [];
  const contact = by === who ? [] : touch(battle, by, who, draw);
  const doses = (one.sick.doses ?? 0) + 1;
  one.sick = { ...one.sick, doses, soothed: one.sick.newer ? ROUNDS_A_DAY : 'rest' };
  const soothed: Beat = { is: 'sickness', who: who.id, name: one.name, stage: 'soothed', by: doses };
  if (one.sick.newer) return [soothed, ...seeAgain(who, one), ...contact];
  return doses < DOSES ? [soothed] : [soothed, ...dropEffects(who, (each) => each === one)];
}

function seeAgain({ id }: Fighter, one: EffectOn): Beat[] {
  if (one.condition !== 'blinded') return [];
  delete one.condition;
  return [{ is: 'condition', who: id, name: one.name, condition: 'blinded', on: false }];
}
