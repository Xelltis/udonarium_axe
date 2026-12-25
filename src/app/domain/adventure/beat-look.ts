import type { Beat } from '@axe/domain/rules5e/battle';
import { gearBehind } from '@axe/domain/rules5e/gear-names';
import type { ConditionName, DamageKind } from '@axe/domain/rules5e/rules-data';
import { snareCalled, type SnareKind } from '@axe/domain/rules5e/snares';
import { isIllOmen } from '@axe/domain/rules5e/wonders';

type AttackBeat = Extract<Beat, { is: 'attack' }>;
type UseBeat = Extract<Beat, { is: 'use' }>;

/** What something done in a fight is shown by: a built-in effect, and what it is played at. */
export interface BeatLook {
  /** The identifier of the effect, as the room keeps the built-in ones. */
  readonly preset: string;
  /** Whether it goes off at those it reaches, at the cell it was aimed at, or at whoever does it. */
  readonly on: 'targets' | 'aim' | 'self';
}

const preset = (key: string): string => `EffectPreset_${key}`;

/** What flies at somebody, by the kind of harm it does. */
const BOLTS: Readonly<Record<DamageKind, string>> = {
  acid: 'darkbolt_2',
  bludgeoning: 'stonebolt_2',
  cold: 'icebolt_2',
  fire: 'projectile_2',
  force: 'qigong_2',
  lightning: 'thunderbolt_2',
  necrotic: 'darkbolt_2',
  piercing: 'arrow_1',
  poison: 'darkbolt_2',
  psychic: 'darkbolt_2',
  radiant: 'holybolt_3',
  slashing: 'crescent_wave',
  thunder: 'stormbolt_2',
};

/** What a touch or a blow close by does, by the kind of harm it does. */
const BLOWS: Readonly<Record<DamageKind, string>> = {
  acid: 'miasma_2',
  bludgeoning: 'bash_1',
  cold: 'frost_1',
  fire: 'flame_2',
  force: 'impact_1',
  lightning: 'bolt_1',
  necrotic: 'drain_2',
  piercing: 'slash_iai',
  poison: 'miasma_2',
  psychic: 'status_confuse',
  radiant: 'smite_1',
  slashing: 'slash_1',
  thunder: 'impact_1',
};

/** What comes out of one who breathes or sends something out before it, by the kind of harm it does. */
const BREATHS: Readonly<Record<DamageKind, string>> = {
  acid: 'breath_poison',
  bludgeoning: 'breath_earth',
  cold: 'breath_ice',
  fire: 'breath_fire',
  force: 'breath_wind',
  lightning: 'breath_thunder',
  necrotic: 'breath_dark',
  piercing: 'breath_earth',
  poison: 'breath_poison',
  psychic: 'breath_dark',
  radiant: 'breath_holy',
  slashing: 'breath_wind',
  thunder: 'breath_wind',
};

/** What goes off over a stretch of ground, by the kind of harm it does. */
const BURSTS: Readonly<Record<DamageKind, string>> = {
  acid: 'miasma_2',
  bludgeoning: 'rubble_2',
  cold: 'blizzard_2',
  fire: 'burst_2',
  force: 'impact_1',
  lightning: 'bolt_2',
  necrotic: 'gravity_2',
  piercing: 'rubble_2',
  poison: 'miasma_2',
  psychic: 'status_confuse',
  radiant: 'smite_2',
  slashing: 'vortex_1',
  thunder: 'impact_1',
};

/** Blows by what they are struck with, the first whose words are in the name of the blow. */
const WEAPONS: readonly (readonly [words: RegExp, key: string])[] = [
  [/\b(?:greatsword|greataxe|glaive|halberd|battleaxe)\b/i, 'slash_3'],
  [/\b(?:claws?|talons|rend|rake|scratch)\b/i, 'slash_2'],
  [/\b(?:greatclub|slam|stomp|crush|hooves|ram|constrict|tail)\b/i, 'bash_2'],
  [/\b(?:bites?|beaks?|gore|pincers?)\b/i, 'bash_1'],
];

/** What is thrown from the hand, the first whose words are in the name of the blow: a weapon, or a stone from a sling. */
const HURLED: readonly (readonly [words: RegExp, key: string])[] = [
  [/\bdwarven thrower\b/i, 'throw_mallet_3'],
  [/\bjavelin of lightning\b/i, 'throw_javelin_3'],
  [/\b(?:daggers?|knife|knives)\b/i, 'throw_knife_1'],
  [/\b(?:handaxes?|axes?)\b/i, 'throw_axe_1'],
  [/\b(?:hammers?|warhammers?)\b/i, 'throw_hammer_2'],
  [/\b(?:javelins?|spears?)\b/i, 'throw_javelin_1'],
  [/\btridents?\b/i, 'throw_trident_2'],
  [/\bnets?\b/i, 'throw_net_1'],
  [/\bslings?\b/i, 'throw_stone_1'],
];

/** What of the goods is thrown, by what it goes by (see `gearName`). */
const FLUNG: Readonly<Record<string, string>> = {
  acid: 'throw_flask_1',
  'alchemists-fire': 'throw_flask_2',
  'holy-water': 'throw_flask_holy',
  oil: 'throw_flask_oil',
  net: 'throw_net_1',
};

/** The effect of some goods thrown, or null for the name of anything else. */
function lookOfFlung(name: string): string | null {
  const gear = gearBehind(name);
  const key = gear?.deed === 'throw' ? FLUNG[gear.id] : undefined;
  return key ? preset(key) : null;
}

/** The effect a blow is shown by: by what it is struck with where that has a look of its own, by the harm it does else. */
export function lookOfAttack({ name, far, types }: Pick<AttackBeat, 'name' | 'far' | 'types'>): string {
  const flung = lookOfFlung(name);
  if (flung) return flung;
  const kind = types[0] ?? 'bludgeoning';
  const steel = kind === 'slashing' || kind === 'piercing' || kind === 'bludgeoning';
  if (far) return preset((steel && HURLED.find(([words]) => words.test(name))?.[1]) || BOLTS[kind]);
  const weapon = steel ? WEAPONS.find(([words]) => words.test(name)) : undefined;
  return preset(weapon?.[1] ?? BLOWS[kind]);
}

/**
 * The effect something done without a roll to hit is shown by, given what came of it, or null for what is
 * told in words alone: a breath from whoever breathes it, a burst on the ground it is aimed at, a bolt that
 * cannot miss at each it is sent to, or at the cell where it is sent at nobody, a light about those it helps, and
 * a foul air about one a shrine answers ill. What only puts down something to go off later sends a bolt there, and
 * bursts as that goes off.
 *
 * `helps` says whether it is done for those of the same side, as a boon that is a bane to a foe shows nothing.
 */
export function lookOfUse(
  { name, area, types = [], aim, targets, who, spell, charge }: UseBeat,
  came: readonly Beat[],
  helps: boolean
): BeatLook | null {
  const flung = lookOfFlung(name);
  if (flung) return { preset: flung, on: 'targets' };
  if (came.some((beat) => (beat.is === 'boon' || beat.is === 'hurt') && isIllOmen(beat.name)))
    return { preset: preset('miasma_2'), on: 'targets' };
  if (came.some((beat) => beat.is === 'heal' && beat.by === who)) return { preset: preset('heal_2'), on: 'targets' };
  const kind = types[0];
  if (kind && charge === 'laid') return aim === undefined ? null : { preset: preset(BOLTS[kind]), on: 'aim' };
  if (kind && !area && !spell && targets.length < 1 && aim !== undefined)
    return { preset: preset(BOLTS[kind]), on: 'aim' };
  if (!kind) {
    if (!helps) return null;
    if (came.some(({ is }) => is === 'shielded')) return { preset: preset('barrier_2'), on: 'targets' };
    return came.some((beat) => beat.is === 'boon' && beat.on) ? { preset: preset('aura_2'), on: 'targets' } : null;
  }
  if (area?.shape === 'cone' || area?.shape === 'line') return { preset: preset(BREATHS[kind]), on: 'targets' };
  if (area)
    return { preset: preset(BURSTS[kind]), on: area.shape === 'emanation' || aim === undefined ? 'self' : 'aim' };
  return targets.some((target) => target !== who) ? { preset: preset(BOLTS[kind]), on: 'targets' } : null;
}

/** What a foe goes down by: cut in two by a blow that could not have gone better, and falling to dust else. */
export function lookOfDeath(cutDown: boolean): string {
  return preset(cutDown ? 'defeat_bisect' : 'defeat_dissolve');
}

/** The effect a condition takes hold with, or null for one that shows on the piece by itself. */
export function lookOfCondition(condition: ConditionName): string | null {
  const key = CONDITION_LOOKS[condition]?.effect;
  return key ? preset(key) : null;
}

/** Where what a trap goes off with is played: over the ground it strikes, where it stands, or at whoever set it off. */
type SnareLookOn = 'ground' | 'there' | 'who';

/** What a trap goes off with; nothing for a net, which holds them, and for filth, which does nothing to be seen. */
const SNARE_LOOKS: Readonly<Record<SnareKind, { readonly key: string; readonly on: SnareLookOn } | null>> = {
  roof: { key: 'rubble_2', on: 'ground' },
  net: null,
  statue: { key: 'burst_2', on: 'ground' },
  pit: { key: 'impact_1', on: 'who' },
  spikes: { key: 'slash_iai', on: 'who' },
  darts: { key: 'arrow_1', on: 'who' },
  needle: { key: 'miasma_2', on: 'who' },
  keg: { key: 'nova_3', on: 'there' },
  fissure: { key: 'impact_1', on: 'who' },
  opening: { key: 'impact_1', on: 'who' },
  stone: { key: 'rubble_2', on: 'there' },
  maw: { key: 'miasma_2', on: 'who' },
  filth: null,
  terrors: { key: 'shadow_1', on: 'who' },
  rift: { key: 'shadow_3', on: 'who' },
};

/** The effect a trap goes off with, and where it is played, or null for one that has none. */
export function lookOfSnare(name: string): { readonly preset: string; readonly on: SnareLookOn } | null {
  const kind = snareCalled(name);
  const look = kind && SNARE_LOOKS[kind];
  return look ? { preset: preset(look.key), on: look.on } : null;
}

/** The effect something dreadful that is no trap shows itself with, where it is. */
export const DREAD_LOOK = preset('shadow_1');

/** What the badge of a condition is marked with, and the effect it takes hold with. */
export const CONDITION_LOOKS: Readonly<
  Record<ConditionName, { readonly icon: string; readonly color: string; readonly effect?: string } | null>
> = {
  blinded: { icon: '🌑', color: 'gray', effect: 'status_blind' },
  charmed: { icon: '💗', color: 'pink', effect: 'status_charm' },
  deafened: { icon: '🔇', color: 'gray' },
  exhaustion: { icon: '😩', color: 'orange' },
  frightened: { icon: '😱', color: 'purple', effect: 'status_fear' },
  grappled: { icon: '✊', color: 'orange', effect: 'status_bind' },
  incapacitated: { icon: '💫', color: 'yellow' },
  invisible: { icon: '👻', color: 'blue' },
  paralyzed: { icon: '⚡', color: 'yellow', effect: 'status_paralysis' },
  petrified: { icon: '🗿', color: 'gray', effect: 'status_petrify' },
  poisoned: { icon: '☠️', color: 'green', effect: 'status_poison' },
  prone: null,
  restrained: { icon: '⛓️', color: 'orange', effect: 'status_bind' },
  stunned: { icon: '💫', color: 'yellow', effect: 'status_confuse' },
  unconscious: { icon: '💤', color: 'blue', effect: 'status_sleep' },
};

/** One thing done in a fight with all that came of it, in the order it came. */
export interface BattleScene {
  readonly head: Beat;
  readonly then: readonly Beat[];
}

const HEADS: ReadonlySet<Beat['is']> = new Set([
  'turn',
  'walk',
  'stand',
  'open',
  'use',
  'attack',
  'deathSave',
  'recharge',
  'hide',
  'search',
  'poise',
  'swap',
  'tied',
  'resists',
  'urged',
  'sprung',
  'beholds',
  'spotted',
  'disarm',
  'unlock',
  'picksPocket',
  'burst',
  'rolls',
  'meal',
]);

/**
 * Parts what happened in a fight into what was done and what came of each, so that each is shown and told as
 * one. A spell that is rolled for to hit is shown by its rolls, and not by its casting before them.
 */
export function scenesOf(beats: readonly Beat[]): BattleScene[] {
  const scenes: { head: Beat; then: Beat[] }[] = [];
  for (const beat of beats) {
    const last = scenes.at(-1);
    if (last && !HEADS.has(beat.is)) last.then.push(beat);
    else if (last && isRolledFor(last, beat)) last.head = beat;
    else scenes.push({ head: beat, then: [] });
  }
  return scenes;
}

/** Whether a blow is the first of a spell whose casting was told of just before. */
function isRolledFor({ head, then }: BattleScene, beat: Beat): boolean {
  return (
    head.is === 'use' &&
    then.length < 1 &&
    beat.is === 'attack' &&
    beat.who === head.who &&
    (beat.name === head.spell || beat.name === head.name)
  );
}
