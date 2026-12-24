import type { Battle, Beat, Fighter, StandingSpell, StandingWall, WallSection } from '@axe/domain/rules5e/battle';
import { fighterOf, markAnew, spellLeft } from '@axe/domain/rules5e/battle';
import { traitOf } from '@axe/domain/rules5e/conditions';
import type { DamagePart, HarmFrom } from '@axe/domain/rules5e/harm';
import type { DamageKind, DamageRoll, LayerBreak, ThingAsked, WallAsked } from '@axe/domain/rules5e/rules-data';
import { thrownOf } from '@axe/domain/rules5e/rules-dice';
import { shareTaken, type Taken, takenAs, takingInTurn } from '@axe/domain/rules5e/taken';
import { breakLayer, layersLeft } from '@axe/domain/rules5e/wall-layers';

/** What every thing is immune to, as the books have it of objects. */
const THINGS_IMMUNE: readonly DamageKind[] = ['poison', 'psychic'];

const SECTION_ID = /^wall:([a-z0-9-]+):(\d+)(?::(\d+))?$/;

/** A section of a wall a spell left, with what it is of. */
export interface StruckSection {
  /** The name it goes by as a target. */
  id: string;
  standing: StandingSpell;
  wall: StandingWall;
  section: WallSection;
  /** Its place among its wall's sections, the first at nothing. */
  at: number;
  /** The wall its spell raises, as it was cast. */
  asked: WallAsked;
}

/**
 * The name a section of a wall goes by as a target: the spell that raised its wall, its wall's number on the board,
 * and its place in that; a wall struck whole, as one of layers is, goes by the first two alone.
 */
export function sectionIdOf(spell: string, key: number, at?: number): string {
  return at === undefined ? `wall:${spell}:${key}` : `wall:${spell}:${key}:${at}`;
}

/**
 * What the name of a section of a wall tells of it, its place left out for a wall struck whole, or nothing for a name
 * that is not one, as a creature's.
 */
export function sectionOfId(id: string): { spell: string; key: number; at?: number } | undefined {
  const named = SECTION_ID.exec(id);
  if (!named) return undefined;
  return { spell: named[1], key: Number(named[2]), ...(named[3] === undefined ? {} : { at: Number(named[3]) }) };
}

/** The section of a wall a name is of, whole or broken, where its wall still stands on the board. */
export function sectionNamed(battle: Battle, id: string): StruckSection | undefined {
  const named = sectionOfId(id);
  if (!named) return undefined;
  const standing = battle.standing.find((one) => one.spell === named.spell && one.wall?.key === named.key);
  const wall = standing?.wall;
  const asked = standing && spellLeft(battle.spellOf, standing)?.wall;
  if (!standing || !wall || !asked) return undefined;
  const found = sectionsOf(battle, standing, asked).find((one) => one.id === id);
  return found && { ...found, standing, wall, asked };
}

/**
 * The sections of a wall a spell left, by their names: those it is broken into, or, for a wall of layers, the whole
 * of it as one, with as many hit points as it has layers left, as that is struck whole and broken a layer at a time.
 */
function sectionsOf(
  battle: Battle,
  standing: StandingSpell,
  asked: WallAsked
): readonly Pick<StruckSection, 'id' | 'section' | 'at'>[] {
  const { spell, wall } = standing;
  if (!wall) return [];
  if (asked.layers) {
    const whole = { cells: wall.cells, hp: layersLeft(battle, standing).length };
    return [{ id: sectionIdOf(spell, wall.key), section: whole, at: 0 }];
  }
  const sections = asked.sections ? (wall.sections ?? []) : [];
  return sections.map((section, at) => ({ id: sectionIdOf(spell, wall.key, at), section, at }));
}

/** The section of a wall a name is of, where it stands on the board still unbroken, to be struck. */
export function sectionIn(battle: Battle, id: string): StruckSection | undefined {
  const found = sectionNamed(battle, id);
  return found && found.section.hp > 0 ? found : undefined;
}

/**
 * The unbroken sections of walls that stand on any of some cells; only those of walls that are no magic, where it is
 * only such things that are harmed.
 */
export function sectionsIn(battle: Battle, cells: readonly number[], plainOnly: boolean): StruckSection[] {
  const on = new Set(cells);
  return sectionsStanding(battle).filter(
    ({ asked, section }) => (!plainOnly || asked.plain === true) && section.cells.some((cell) => on.has(cell))
  );
}

/** Every unbroken section of the walls spells left on the board. */
export function sectionsStanding(battle: Battle): StruckSection[] {
  return battle.standing.flatMap((standing) => {
    const asked = standing.wall && spellLeft(battle.spellOf, standing)?.wall;
    return asked ? sectionsOf(battle, standing, asked).flatMap(({ id }) => sectionIn(battle, id) ?? []) : [];
  });
}

/** How a thing, a section of a wall or any other, takes each kind of damage. */
export type ThingTakes = Pick<ThingAsked, 'immune' | 'vulnerable' | 'halves' | 'threshold'>;

/** How a thing takes a kind of damage: none of what no thing or it takes, twice what it is weak to, half of any where it resists all. */
function howThingTakes(asked: ThingTakes, type: DamageKind): Taken {
  const none = THINGS_IMMUNE.includes(type) || asked.immune?.includes(type);
  return { none, half: asked.halves, twice: asked.vulnerable?.includes(type) };
}

/** The share a thing takes of a kind of damage (see `shareTaken`). */
export function sectionTakes(asked: ThingTakes, type: DamageKind): 0 | 0.5 | 1 | 2 {
  return shareTaken(howThingTakes(asked, type));
}

/** Of the kinds a roll may deal, the one a thing takes worst. */
export function sectionKindOf(asked: ThingTakes): (type: DamageRoll['type'], first: DamageKind) => DamageKind {
  return (type, first) => {
    if (type === 'same') return first;
    if (!Array.isArray(type)) return type;
    return type.reduce((best, one) => (sectionTakes(asked, one) > sectionTakes(asked, best) ? one : best));
  };
}

/** How many times as much damage one deals to things: twice as much where it lays siege to them. */
function siegeOf(by: Fighter | undefined): 1 | 2 {
  return by && traitOf(by, 'siege') ? 2 : 1;
}

/** The share of a kind of damage one deals a thing that it takes (see `siegeOf`). */
export function thingShareOf(by: Fighter | undefined, takes: ThingTakes, type: DamageKind): number {
  return sectionTakes(takes, type) * siegeOf(by);
}

/** The damage dealt to a thing as it takes each kind of it (see `siegeOf` and `amountTaken`). */
export function thingParts(
  battle: Battle,
  takes: ThingTakes,
  parts: readonly DamagePart[],
  { by: from = '' }: Pick<HarmFrom, 'by'>
): Extract<Beat, { is: 'struck' }>['parts'] {
  const times = siegeOf(fighterOf(battle, from));
  const take = takingInTurn();
  const taken = parts.map(({ type, amount }) => {
    const how = howThingTakes(takes, type);
    const as = takenAs(how);
    return { type, amount: take(how, type, amount * times), ...(as ? { as } : {}) };
  });
  const sum = taken.reduce((all, { amount }) => all + amount, 0);
  return pastThreshold(takes, sum) > 0 ? taken : taken.map((one) => ({ ...one, amount: 0, as: 'none' as const }));
}

/** What of a damage dealt a thing at once it takes: none of what is less than it takes notice of (see `ThingAsked.threshold`). */
export function pastThreshold({ threshold = 0 }: ThingTakes, amount: number): number {
  return amount >= threshold ? amount : 0;
}

/**
 * Deals damage to a section of a wall, as it takes each kind. One left with no hit points is broken: what it stood on
 * opens, and where its wall breaks into what harms those in it, as ice into frigid air, its cells become of that. A
 * wall of layers takes no hit points off: the outermost layer left of it breaks where so much of the kind it breaks
 * by is dealt it at once as that asks (`breakLayer`).
 */
export function harmSection(
  battle: Battle,
  struck: StruckSection,
  parts: readonly DamagePart[],
  from: HarmFrom
): Beat[] {
  const { standing, section, asked } = struck;
  if (section.hp <= 0) return [];
  const shown = thingParts(battle, asked, parts, from);
  const sum = shown.reduce((all, { amount }) => all + amount, 0);
  const told = { is: 'struck' as const, who: struck.id, ...(from.by ? { by: from.by } : {}), name: from.name };
  const thrown = thrownOf(...parts.map((one) => one.thrown));
  if (asked.layers) {
    const [layer] = layersLeft(battle, standing);
    const { damage, amount = 0 } = layer.breaks;
    const dealt = shown.reduce((all, one) => all + (one.type === damage ? one.amount : 0), 0);
    const broken = damage !== undefined && dealt >= amount;
    if (broken) breakLayer(battle, standing);
    const hp = layersLeft(battle, standing).length;
    return [{ ...told, amount: sum, parts: shown, hp, broken, layer: layer.colour, ...thrown }];
  }
  const broken = sum >= section.hp;
  if (broken) breakSection(battle, struck);
  else section.hp -= sum;
  return [{ ...told, amount: sum, parts: shown, hp: section.hp, broken, ...thrown }];
}

/** Has a section of a wall be broken, with what comes of that (see {@link harmSection}). */
export function breakSection(battle: Battle, { standing, wall, section, asked }: StruckSection): void {
  const were: StandingSpell = { ...standing, wall: { ...wall, sections: wall.sections?.map((one) => ({ ...one })) } };
  section.hp = 0;
  if (asked.breaksToZone) standing.cells = [...new Set([...(standing.cells ?? []), ...section.cells])];
  markAnew(battle, [were]);
}

/**
 * Breaks the outermost layer left of a wall of layers a spell was cast at, where it is one that spell breaks, or one
 * that `breaks` as the spell comes at it, as told by who cast it; nothing comes of a spell no layer left is broken by.
 */
export function peelLayer(
  battle: Battle,
  caster: Fighter,
  name: string,
  left: StandingSpell,
  breaks: (way: LayerBreak) => boolean = (way) => way.spells?.includes(name) === true
): Beat[] {
  const [layer] = layersLeft(battle, left);
  if (!left.wall || !layer || !breaks(layer.breaks)) return [];
  const who = sectionIdOf(left.spell, left.wall.key);
  breakLayer(battle, left);
  return [{ is: 'peel', who, by: caster.id, name, layer: layer.colour }];
}
