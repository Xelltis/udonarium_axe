import { seededRandom, seedOf } from '@axe/core/util/seeded-random';
import { type AdventurerRole, featuresOf, ROLE_SHEETS } from '@axe/domain/rules5e/adventurer-features';
import { type Birth, CON, DEX, type Numbers, plus, type RoleSheet, WIS } from '@axe/domain/rules5e/adventurer-kit';
import { spellsReadyOf } from '@axe/domain/rules5e/adventurer-spells';
import { FEATS } from '@axe/domain/rules5e/roles/feats';
import type { Creature, CreatureTrait, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { modifierOf, proficiencyOf } from '@axe/domain/rules5e/rules-data';
import {
  firstRanked,
  learntSpells,
  type Ranking,
  rankingOf,
  slotsOf,
  type SpellReady,
} from '@axe/domain/rules5e/spell-learning';

export { ADVENTURER_ROLES, type AdventurerRole } from '@axe/domain/rules5e/adventurer-features';

/** The highest level an adventurer here grows to, the highest the rules have. */
export const MOST_LEVEL = 20;

/** The experience each level begins at, from the first. */
const LEVEL_XP: readonly number[] = [
  0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000, 120000, 140000, 165000, 195000, 225000,
  265000, 305000, 355000,
];

/** The level so much experience comes to, up to the highest here. */
export function levelOf(xp: number): number {
  let level = 1;
  for (let at = 1; at < LEVEL_XP.length; at++) if (xp >= LEVEL_XP[at]) level = at + 1;
  return level;
}

/** The experience a level begins at, that of the highest here for one past it. */
export function xpAtLevel(level: number): number {
  return LEVEL_XP[Math.min(LEVEL_XP.length, Math.max(1, Math.floor(level))) - 1];
}

/** The experience the next level begins at, or null for one who grows no further. */
export function nextLevelXp(level: number): number | null {
  return LEVEL_XP[level] ?? null;
}

/** What an adventurer is made out of beyond its calling and level: the books, and what draws its choices. */
export interface AdventurerBook {
  /** All the spells of the edition, which it chooses its own out of. */
  spells?: readonly Spell[];
  /** What draws whatever the rules leave it to choose: the same seed makes the same adventurer. */
  seed?: string;
}

/** The levels at which an adventurer may raise its abilities or take a feat, beyond those of its calling. */
const GROWTH_LEVELS: readonly number[] = [4, 8, 12, 16, 19];

/** The highest an ability may be raised to, and to which by a boon of the nineteenth level. */
const MOST_SCORE = 20;
const MOST_EPIC_SCORE = 30;

/** The levels of the books before anybody drew its choices, which an adventurer without a seed keeps. */
const UNDRAWN_LEVELS = 5;
/** The callings there were then. One of any other draws its choices by an empty seed where it has none. */
const UNDRAWN_ROLES: readonly AdventurerRole[] = ['fighter', 'cleric', 'rogue', 'wizard'];

/**
 * An adventurer of a role and a level, made to the same shape as a monster so that it fights the same way:
 * somebody built step by step as an edition of the rules tells it, with the array of scores spread out, a
 * people and a past, and all that its calling brings it up to its level. What the rules leave to its
 * choice, the abilities it raises, its feats and its spells, is drawn by its seed. One without a seed, as
 * those made before seeds were, is the same one at the first five levels it always was.
 */
export function adventurerOf(
  role: AdventurerRole,
  level: number,
  edition: RulesEdition,
  { spells = [], seed }: AdventurerBook = {}
): Creature {
  const lv = Math.min(MOST_LEVEL, Math.max(1, Math.floor(level)));
  const sheet = ROLE_SHEETS[role];
  const birth = sheet.born[edition];
  const isUndrawn = seed === undefined && lv <= UNDRAWN_LEVELS && UNDRAWN_ROLES.includes(role);
  const drawn = seed ?? '';
  const draw = seededRandom(seedOf(`${drawn}/${role}/${edition}/growth`));
  const { scoresAt, feats } = isUndrawn
    ? { scoresAt: undrawnScores(birth, lv), feats: [] }
    : grownScores(sheet, edition, lv, draw);
  const scores = scoresAt[lv - 1];
  const mod = scores.map(modifierOf);
  const skill = proficiencyOf(lv);
  const ready = isUndrawn
    ? undrawnReady(role, lv, edition)
    : readyOf(sheet, birth, lv, edition, spells, scoresAt, drawn);
  const options = isUndrawn ? [] : optionsOf(sheet, lv, edition, ready, drawn);
  const numbers: Numbers = {
    level: lv,
    edition,
    scores,
    mod,
    skill,
    ready,
    slots: sheet.casting ? slotsOf(sheet.casting.role, lv, edition) : {},
    feats,
    options,
    rank: rankingOf(`${drawn}/${role}/${edition}/make`),
  };
  const { traits: made = [], ...shaped } = sheet.make(numbers);
  const { tough = 0, toughFrom = 1, isAlert, origin, shape } = birth;
  const more = lv * (mod[CON] + (lv >= toughFrom ? tough : 0));
  const proficient = sheet.savesAt?.(lv, edition) ?? sheet.saves;
  const taken = feats.flatMap((id) => FEATS[edition].find((one) => one.id === id) ?? []);
  const traits: CreatureTrait[] = [...featuresOf(role, lv, edition), ...taken.map(({ trait }) => trait), ...made];
  const senses = Object.assign({}, shape?.senses, shaped.senses, ...taken.map((feat) => feat.senses ?? {}));
  return {
    id: role,
    name: sheet.name,
    origin,
    size: 'medium',
    type: 'humanoid',
    alignment: 'neutral good',
    initiative: mod[DEX] + (isAlert ? skill : 0),
    hp: sheet.die + (lv - 1) * (sheet.die / 2 + 1) + more,
    hitDice: `${lv}d${sheet.die}${plus(more)}`,
    speed: { walk: 30 },
    scores,
    saves: mod.map((one, at) => one + (proficient.includes(at) ? skill : 0)),
    passivePerception: 10 + (shaped.skills?.['perception'] ?? mod[WIS]),
    cr: lv,
    xp: 0,
    traits,
    ...shape,
    ...shaped,
    ...(Object.keys(senses).length > 0 ? { senses } : {}),
  };
}

/** The scores at each level of one who chooses nothing by chance: what its birth gives it, raised at the fourth. */
function undrawnScores({ scores, grows }: Birth, level: number): number[][] {
  return Array.from({ length: level }, (_, at) => scores.map((score, of) => score + (at + 1 >= 4 ? grows[of] : 0)));
}

/** The spells at hand of one who chooses nothing by chance, as the books had them. */
function undrawnReady(role: AdventurerRole, level: number, edition: RulesEdition): SpellReady[] {
  return role === 'cleric' || role === 'wizard' ? spellsReadyOf(role, level, edition) : [];
}

/**
 * The scores at each level, and the feats taken: at each level that lets it, an adventurer draws between
 * raising its abilities and a feat it may take. Raising them, it adds a point at a time to the first of its
 * main abilities that is odd, or else to the first, short of the highest. At the nineteenth level of the
 * newer edition it takes a boon instead, which raises one ability past that. At the twentieth its calling
 * may raise some more.
 */
function grownScores(
  sheet: RoleSheet,
  edition: RulesEdition,
  level: number,
  draw: () => number
): { scoresAt: number[][]; feats: string[] } {
  const scores = [...sheet.born[edition].scores];
  const feats: string[] = [];
  const scoresAt: number[][] = [];
  const growth = new Set([...GROWTH_LEVELS, ...(sheet.moreGrowth ?? [])]);
  const order = [...sheet.main, ...scores.map((_, at) => at).filter((at) => !sheet.main.includes(at))];
  const raise = (among: readonly number[], most: number): void => {
    const open = order.filter((at) => among.includes(at) && scores[at] < most);
    const at = open.find((one) => scores[one] % 2 === 1) ?? open[0];
    if (at !== undefined) scores[at]++;
  };
  const casts = sheet.casting !== undefined;
  for (let lv = 1; lv <= level; lv++) {
    if (growth.has(lv)) {
      const isEpic = edition === '5.2.1' && lv === 19;
      const open = FEATS[edition].filter(
        (feat) => (feat.epic ?? false) === isEpic && !feats.includes(feat.id) && (feat.may?.(scores, casts) ?? true)
      );
      const choices = isEpic ? open : [undefined, ...open];
      const chosen = choices[Math.floor(draw() * choices.length)];
      if (chosen) {
        feats.push(chosen.id);
        if (chosen.raises) raise(chosen.raises, isEpic ? MOST_EPIC_SCORE : MOST_SCORE);
      } else {
        raise(order, MOST_SCORE);
        raise(order, MOST_SCORE);
      }
    }
    const champion = lv === 20 ? sheet.champion?.[edition] : undefined;
    if (champion) {
      champion.scores.forEach(
        (more, at) => (scores[at] = Math.max(scores[at], Math.min(champion.most, scores[at] + more)))
      );
    }
    scoresAt.push([...scores]);
  }
  return { scoresAt, feats };
}

/**
 * The spells an adventurer has at hand: those its calling, its people and its past give it, the two
 * cantrips and the spell of the first level its past lets it choose, the cantrip its people do, and those
 * it chooses by its calling, as many as its level and its ability let it. Mage Armor is cast ahead by one
 * who goes without armour, and its calling may make some of them more after.
 */
function readyOf(
  sheet: RoleSheet,
  birth: Birth,
  level: number,
  edition: RulesEdition,
  spells: readonly Spell[],
  scoresAt: readonly (readonly number[])[],
  seed: string
): SpellReady[] {
  const casting = sheet.casting;
  const known = new Map(spells.map((one) => [one.id, one]));
  const atLevel = (one: Omit<SpellReady, 'level'>): SpellReady[] => {
    const spell = known.get(one.spell);
    return spell ? [{ ...one, level: spell.level }] : [];
  };
  const rank = rankingOf(`${seed}/${sheet.name}/${edition}/given`);
  const chosenAtBirth: SpellReady[] = [];
  const choose = (list: string, at: number, how: Partial<SpellReady>): void => {
    const open = spells.filter(
      ({ id, level: of, classes = [] }) =>
        of === at && classes.includes(list) && !chosenAtBirth.some(({ spell }) => spell === id)
    );
    const one = firstRanked(open, rank, ({ id }) => id);
    if (one) chosenAtBirth.push({ spell: one.id, level: at, isExtra: true, ...how });
  };
  if (birth.initiate) {
    choose(birth.initiate, 0, {});
    choose(birth.initiate, 0, {});
    choose(birth.initiate, 1, { isFree: true });
  }
  if (birth.cantripOf) choose(birth.cantripOf, 0, {});
  const given = mergedReady([
    ...(casting?.given?.(level, edition) ?? []).flatMap(atLevel),
    ...(birth.spells?.(level) ?? []).flatMap((one) => atLevel({ isExtra: true, ...one })),
    ...chosenAtBirth,
  ]);
  if (!casting) return given;
  const chosen = learntSpells({
    role: casting.role,
    level,
    edition,
    mods: scoresAt.map((scores) => modifierOf(scores[casting.ability])),
    spells,
    seed,
    given,
    listsAt: casting.listsAt ? (lv) => casting.listsAt?.(lv, edition) ?? [] : undefined,
    wider: casting.wider?.(edition),
    secretsAt: casting.secretsAt?.(edition),
    extraAt: casting.extraAt?.(edition),
  });
  const ready = [...given, ...chosen].map((one) =>
    sheet.unarmoured && one.spell === 'mage-armor' ? { ...one, isAhead: true } : one
  );
  return casting.after ? casting.after(ready, level, rank, spells, edition) : ready;
}

/** The spells somebody has for more than one reason, each once, with all that any of the reasons lets it do. */
function mergedReady(ready: readonly SpellReady[]): SpellReady[] {
  const by = new Map<string, SpellReady>();
  for (const one of ready) {
    const known = by.get(one.spell);
    by.set(one.spell, known ? { ...known, ...one, ...pickedOf(known, one) } : one);
  }
  return [...by.values()];
}

function pickedOf(one: SpellReady, other: SpellReady): Partial<SpellReady> {
  const either = (key: 'isExtra' | 'isFree' | 'isAhead' | 'isAtWill'): Partial<SpellReady> =>
    one[key] || other[key] ? { [key]: true } : {};
  const only = one.isOnlyFree && other.isOnlyFree ? { isOnlyFree: true } : {};
  return { ...either('isExtra'), ...either('isFree'), ...either('isAhead'), ...either('isAtWill'), ...only };
}

/** The options of its calling an adventurer has chosen by its level, drawn one at a time as it grew. */
function optionsOf(
  sheet: RoleSheet,
  level: number,
  edition: RulesEdition,
  ready: readonly SpellReady[],
  seed: string
): string[] {
  const options = sheet.options;
  if (!options) return [];
  const rank: Ranking = rankingOf(`${seed}/${sheet.name}/${edition}/options`);
  const chosen: string[] = [];
  for (let lv = 1; lv <= level; lv++) {
    while (chosen.length < options.countAt(lv, edition)) {
      const one = firstRanked(
        options.from(lv, edition, chosen, ready).filter((other) => !chosen.includes(other)),
        rank,
        (id) => id
      );
      if (!one) break;
      chosen.push(one);
    }
  }
  return chosen;
}
