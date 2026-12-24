import {
  type Battle,
  type Beat,
  type EffectOn,
  type Fighter,
  fighterOf,
  foesOf,
  freshTurn,
  hasCondition,
  isUp,
  KEPT_WHEN,
  type KeptWhen,
  makesHelpless,
  type SpellKept,
  type StandingSpell,
} from '@axe/domain/rules5e/battle';
import { feetBetween, hasLine, isThrownArea } from '@axe/domain/rules5e/battle-ground';
import {
  type Aim,
  areaOfSpell,
  castSpell,
  lastingAt,
  slotsLeft,
  slotsOfLevelLeft,
  type SpellCast,
  type Use,
  waysOf,
} from '@axe/domain/rules5e/blows';
import { castingOfSpell } from '@axe/domain/rules5e/casting-numbers';
import { dropEffects, stopHolding } from '@axe/domain/rules5e/conditions';
import { hasCome } from '@axe/domain/rules5e/guardian-bond';
import { lackingFor, neededFor } from '@axe/domain/rules5e/leisurely';
import { type ConditionName, type Spell, spellInWay, type SpellsAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isSent } from '@axe/domain/rules5e/sent-weapons';
import { asThoughAt } from '@axe/domain/rules5e/shared-senses';
import { needsOf } from '@axe/domain/rules5e/spell-materials';
import { isFreeFor } from '@axe/domain/rules5e/striding';
import { type Asked, askingOf } from '@axe/domain/rules5e/telling';

/** What the way of casting a spell that keeps another begins with, followed by that one and the way it is cast. */
const KEEPS = 'keep-';
const IN_WAY = ':';

/** How near a foe comes for a spell kept for that to go off, in feet. */
const NEAR_FEET = 5;
/** What holds somebody fast, for a spell kept for that. */
const HELD_FAST: readonly ConditionName[] = ['grappled', 'restrained', 'paralyzed', 'petrified'];

/** A spell cast into another, by its id and the way it is cast, as the way of that other tells it. */
export interface KeptWay {
  readonly spell: string;
  readonly way?: string;
}

/** The spell a way of casting another keeps in it, or nothing where it is no such way. */
export function readKeptWay(way: string | undefined): KeptWay | undefined {
  if (!way?.startsWith(KEEPS)) return undefined;
  const [spell, inner] = way.slice(KEEPS.length).split(IN_WAY);
  return { spell, ...(inner ? { way: inner } : {}) };
}

/** Whether a spell is cast with another in it, that takes effect once something comes to pass. */
export function keepsAnother({ works }: Pick<Spell, 'works'>): boolean {
  return works?.does === 'keeps' || (works?.does === 'inscribes' && works.keeps === true);
}

/** Whether a spell may be one kept in another at all: not one that keeps another itself, or has to be given a shape. */
function mayBeKept({ works, ways = [], shape, summon }: Spell): boolean {
  return !shape && !summon && ![{ works }, ...ways].some(keepsAnother);
}

/**
 * The ways a spell that keeps another is cast at a level: one for each spell its caster has at hand to put into it, and
 * each way of that, cast out of the lowest slot left for it besides its own, and of no higher a level than it takes,
 * both paid for together.
 */
export function keptWaysOf(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  level: number
): { spell: Spell; way: string; keeps: SpellCast }[] {
  const { works } = spell;
  const most = works?.does === 'keeps' ? works.most : level;
  const isFit = works?.does === 'keeps' ? isForItself : isForWhoeverComes;
  const lists = (caster.creature.actions ?? []).filter((one): one is SpellsAction => one.kind === 'spells');
  return lists.flatMap((action) =>
    action.spells.flatMap((known) => {
      const found = battle.spellOf(known.spell);
      if (!known.slot || !found || action.apart || !mayBeKept(found)) return [];
      const slot = slotsLeft(caster, action, known.slot).find(
        (one) => one <= most && (one !== level || slotsOfLevelLeft(caster, one) > 1)
      );
      if (slot === undefined) return [];
      const as = { ...lastingAt(found, slot), ...known.as } as Spell;
      const priced = [...needsOf(battle.edition, spell), ...neededFor(battle, caster, action, as)];
      if (!battle.unasked && lackingFor(battle, caster, action, { ...spell, priced }).length > 0) return [];
      const ways = waysOf(battle, caster, as, slot).filter((one) => isFit(one.spell));
      return ways.map((one) => ({
        spell: priced.length > 0 ? { ...spell, priced } : spell,
        way: `${KEEPS}${found.id}${one.way === undefined ? '' : `${IN_WAY}${one.way}`}`,
        keeps: { ...one, known, level: slot, slot, ...castingOfSpell(caster, action, known) },
      }));
    })
  );
}

/** Whether a spell is one its caster may have take effect on itself later: cast with an action, and on it. */
function isForItself(spell: Spell): boolean {
  const { kind, cast, on, area } = spell;
  if (cast !== 'action' || askingOf(spell) || spell.works) return false;
  if (kind === 'gives') return on !== undefined && !spell.gives?.reposes;
  return kind === 'cure' || (kind === 'heal' && !area) || kind === 'step';
}

/** The kinds of spell that are turned on one creature, or on an area put about it. */
const TURNED_ON_ONE: ReadonlySet<Spell['kind']> = new Set(['attack', 'save', 'darts', 'word', 'sleep', 'zone']);

/**
 * Whether a spell is one to befall whoever sets off what keeps it: of one creature, or of an area put about it. One of
 * an object, of an image or an eye, of something put in a free space or of several places is none of them, nor is one
 * that has to be told something.
 */
function isForWhoeverComes(spell: Spell): boolean {
  const { kind, cast, on, fail } = spell;
  const area = areaOfSpell(spell);
  if (!TURNED_ON_ONE.has(kind) || cast === 'reaction' || on === 'self' || askingOf(spell)) return false;
  if (isSent(spell) || spell.blow || spell.afterHit || spell.hand || spell.charge || spell.releases || spell.drain)
    return false;
  if (fail?.heats || fail?.disarms || spell.eye || spell.illusory === 'image' || spell.places) return false;
  return area ? isThrownArea(area) && !area.unoccupied : kind !== 'zone';
}

/** A spell kept in another, as it is written down with that: by who cast it and with what they add to it. */
export function keptAs(caster: Fighter, { spell, known, level, way, dc, bonus, plus }: SpellCast): SpellKept {
  const { as } = known;
  return {
    known: { spell: spell.id, level, cr: caster.creature.cr, ...(as ? { as } : {}), ...(way ? { way } : {}) },
    by: caster.id,
    dc,
    bonus,
    plus,
  };
}

/**
 * Has a spell cast into another be kept on its caster, for it to take effect on them once what they said comes to pass,
 * any kept so before being over.
 */
export function keepOnItself(battle: Battle, caster: Fighter, cast: SpellCast, turns: number, asked?: Asked): Beat[] {
  const { spell, keeps, level } = cast;
  if (!keeps) return [];
  const words = asked?.words[0]?.trim();
  const when = words ? 'said' : (KEPT_WHEN.find((one) => asked?.of.includes(one)) ?? 'hurt');
  const over = dropEffects(caster, ({ keeps: held }) => held !== undefined);
  const kept = { ...keptAs(caster, keeps), when };
  caster.effects.push({ name: spell.id, from: caster.id, magic: true, level, turns, fresh: true, keeps: kept });
  if (words) caster.effects.at(-1)!.words = words;
  return [
    ...over,
    { is: 'works', who: caster.id, name: spell.id, wrought: { is: 'keeps', spell: keeps.spell.id, when } },
    ...(words
      ? [{ is: 'works' as const, who: caster.id, name: spell.id, wrought: { is: 'says' as const, words } }]
      : []),
  ];
}

/**
 * Has each spell kept on whoever cast it take effect on them, now that what they said has come to pass, whether they
 * would have it or not: by what was done, or as things stand.
 */
export function heedKept(battle: Battle, beats: readonly Beat[], draw: Draw): Beat[] {
  return battle.fighters.flatMap((one) => {
    const on = one.effects.find(({ keeps }) => keeps !== undefined);
    if (!on?.keeps?.when || one.dead || one.gone || !isDue(battle, one, on.keeps.when, beats)) return [];
    return comeOff(battle, one, on, on.keeps, draw);
  });
}

/** Has the spell kept on somebody take effect on them now that they say what it waited for has come to pass. */
export function sayItCame(battle: Battle, one: Fighter, draw: Draw): Beat[] {
  const on = one.effects.find(({ keeps }) => keeps?.when === 'said');
  return on?.keeps ? comeOff(battle, one, on, on.keeps, draw) : [];
}

function isDue(battle: Battle, one: Fighter, when: KeptWhen, beats: readonly Beat[]): boolean {
  if (when === 'said') return false;
  if (when === 'bound') return HELD_FAST.some((condition) => hasCondition(one, condition));
  if (when !== 'near') return hasCome(when, one, beats);
  return foesOf(battle, one).some((foe) => feetBetween(battle.ground.grid, one, foe) <= NEAR_FEET);
}

function comeOff(battle: Battle, one: Fighter, on: EffectOn, kept: SpellKept, draw: Draw): Beat[] {
  one.effects = one.effects.filter((effect) => effect !== on);
  const cast = castOfKept(battle, kept);
  if (!cast) return [];
  const told: Beat = { is: 'works', who: one.id, name: on.name, wrought: { is: 'comesOff', spell: cast.spell.id } };
  const aim =
    cast.spell.kind === 'step' ? { at: refugeOf(battle, one, cast.spell) } : { targets: [one.id], at: one.at };
  const beats = castSpell(battle, one, loosed(cast), aim, draw);
  const isLost = cast.spell.concentration && (!isUp(one) || one.effects.some(makesHelpless));
  return [told, ...beats, ...(isLost ? stopHolding(battle, one) : [])];
}

/** Where one taken out of harm's way comes to: the free place it sees the farthest from any foe, or where it is. */
function refugeOf(battle: Battle, one: Fighter, { distance = 30 }: Spell): number {
  const { ground } = battle;
  const foes = foesOf(battle, one);
  const off = (at: number): number =>
    Math.min(...foes.map((foe) => feetBetween(ground.grid, foe, { at, span: one.span })));
  const open = [...ground.cells.keys()].filter((at) => {
    const spot = { at, span: one.span };
    return feetBetween(ground.grid, one, spot) <= distance && isFreeFor(battle, one, at) && hasLine(ground, one, spot);
  });
  return open.reduce((best, at) => (off(at) > off(best) ? at : best), one.at);
}

/**
 * Has the spell kept in a glyph be cast as somebody sets that off: at them, or put about them, as though whoever made
 * the glyph stood on it, and for as long as it lasts with nobody concentrating on it.
 */
export function letLoose(battle: Battle, standing: StandingSpell, by: Fighter, kept: SpellKept, draw: Draw): Beat[] {
  const { centre, from } = standing;
  const maker = fighterOf(battle, from);
  const found = castOfKept(battle, kept);
  if (!maker || !found || centre === undefined) return [];
  const cast = { ...found, spell: { ...found.spell, concentration: undefined } };
  const aim: Aim = cast.spell.area ? { at: by.at } : { targets: [by.id], at: by.at };
  return asThoughAt(maker, { at: centre, span: 1 }, () =>
    unattended(maker, () => castSpell(battle, maker, loosed(cast), aim, draw))
  );
}

/**
 * Has a spell somebody cast before take effect with no part of theirs in it: whatever lies on them bears on none of
 * it, none of what they do ends by it, and it works for one dead too, who is no more in its area for that. What it
 * brings on them they are left with.
 */
function unattended<T>(maker: Fighter, doing: () => T): T {
  const { effects, dead, gone, hidden, spent } = maker;
  const isAway = dead || gone;
  Object.assign(maker, { effects: [], dead: false, gone: isAway, hidden: undefined, spent: freshTurn() });
  try {
    return doing();
  } finally {
    const left = { effects: [...effects, ...maker.effects], dead: dead || maker.dead };
    Object.assign(maker, { ...left, gone: isAway ? gone : maker.gone, hidden, spent });
  }
}

/** A spell that was kept in another, as it was cast into that. */
function castOfKept(battle: Battle, { known, dc, bonus, plus }: SpellKept): SpellCast | undefined {
  const found = battle.spellOf(known.spell);
  if (!found) return undefined;
  const { level = found.level, way } = known;
  const spell = { ...spellInWay(lastingAt(found, level), way), ...known.as } as Spell;
  return { spell, known, level, ...(way ? { way } : {}), dc, bonus, plus };
}

/** A spell let go of by what kept it, which is no casting of anybody's now. */
function loosed(cast: SpellCast): Use {
  const { name, text } = cast.spell;
  const as = { ...cast, isLoosed: true } as const;
  return { as: 'action', action: { kind: 'text', name, text }, cast: as, released: true, kept: true };
}
