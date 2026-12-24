import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { boonsOf, fighterOf, spellLeft, wallStandsOn } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { bring } from '@axe/domain/rules5e/harm';
import { coverOf, type Glow, glowsOf, glowsStill, litBy, shinesOn } from '@axe/domain/rules5e/light-sources';
import { placesFit } from '@axe/domain/rules5e/places';
import { endsByLevel, type Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { peelLayer } from '@axe/domain/rules5e/wall-sections';

/** The level daylight is of, below which no light breaks a layer of a wall (see `LayerBreak.light`). */
const DAYLIGHT = 3;

/**
 * Where a spell of light or darkness is cast: what it leaves, the cell it is aimed at, whom, and the cells it puts its
 * lights up at, for one that puts up several (see `Spell.places`).
 */
export interface Kindled {
  left: StandingSpell;
  at: number;
  target?: Fighter;
  points?: readonly number[];
}

/**
 * Casts a spell of light or darkness (see `Spell.sheds`, `Spell.dark`): on something its caster carries, where it is
 * cast on its caster; at a cell, where it has an area; or else on something a creature it is aimed at carries, a
 * hostile one making a save first where the spell asks one, and the spell coming to nothing where that is made. What
 * is carried goes about with whoever carries it. One that puts up lights puts them up where they are aimed, or the one
 * at the cell, and comes to nothing where they may not be put up there (see `placesFit`).
 */
export function kindle(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  { left, at, target, points }: Kindled,
  draw: Draw
): Beat[] {
  const beats: Beat[] = [];
  if (spell.places) {
    const lights = points ?? [at];
    if (placesFit(battle, caster, spell, left.level, lights))
      battle.standing.push({ ...left, centre: lights[0], points: [...lights] });
    return beats;
  }
  const carrier = spell.on === 'self' ? caster : spell.area ? undefined : target;
  if (!carrier && !spell.area) return beats;
  if (carrier && spell.save && carrier.side !== caster.side) {
    const save = rollSave(battle, carrier, spell.save, left.dc, { name: spell.id, by: caster.id, spell: true }, draw);
    beats.push(save.beat);
    if (save.made) return beats;
  }
  const put: StandingSpell = carrier ? { ...left, carried: carrier.id } : { ...left, centre: at };
  if (!carrier && spell.dark) put.cells = coverOf(battle, put, spell);
  battle.standing.push(put);
  return [...beats, ...dazzle(battle, put, carrier)];
}

/**
 * Blinds those a spell of light does that for as it is cast (see `BoonGiven.dazzledBy`): whoever carries what it was cast
 * on, and where it shines out from a place, those within 5 feet of that.
 */
function dazzle(battle: Battle, { spell, from, centre }: StandingSpell, carrier?: Fighter): Beat[] {
  const { grid } = battle.ground;
  const near = (one: Fighter): boolean =>
    one === carrier || (centre !== undefined && feetBetween(grid, one, { at: centre, span: 1 }) <= FEET_A_CELL);
  return battle.fighters.filter(near).flatMap((one) => {
    const dc = Math.max(0, ...boonsOf(one).map(({ dazzledBy }) => dazzledBy?.[spell] ?? 0));
    const given = { is: 'blinded', until: 'minute', saveEnds: true } as const;
    return dc > 0 ? bring(battle, one, given, { name: spell, by: from, save: { ability: 'con', dc } }) : [];
  });
}

/**
 * Has the lights a spell put up go out as they come to be beyond its range of its caster, or wherever they are where
 * it is gone from the board or from the fight (see `Spell.places`), each spell told of with how many; one whose lights
 * all go out ends.
 */
export function winkOut(battle: Battle): Beat[] {
  const beats: Beat[] = [];
  for (const standing of [...battle.standing]) {
    const { points } = standing;
    const caster = fighterOf(battle, standing.from);
    const range = spellLeft(battle.spellOf, standing)?.range ?? 0;
    if (!points) continue;
    const within = (at: number): boolean =>
      caster !== undefined && !caster.gone && feetBetween(battle.ground.grid, caster, { at, span: 1 }) <= range;
    const kept = points.filter(within);
    if (kept.length === points.length) continue;
    if (kept.length > 0) {
      standing.points = kept;
      standing.centre = kept[0];
      beats.push({ is: 'wink', who: standing.from, spell: standing.spell, out: points.length - kept.length });
    } else {
      beats.push(...endSpell(battle, standing.from, standing.spell, standing), {
        is: 'fade',
        who: standing.from,
        spell: standing.spell,
      });
    }
  }
  return beats;
}

/**
 * Ends the spells of light and of darkness that others end as their areas overlap (see `Spell.quenches`), as
 * everything lies now, each told of; and has the bright light of a spell that reaches a wall of layers break its
 * outermost layer left, where that is one the light of that spell breaks, as told by who cast it.
 */
export function quenchOverlaps(battle: Battle): Beat[] {
  const beats: Beat[] = [];
  for (const quencher of [...battle.standing]) {
    const spell = spellLeft(battle.spellOf, quencher);
    const quenches = spell?.quenches;
    if (!quenches || !battle.standing.includes(quencher)) continue;
    const cover = new Set(coverOf(battle, quencher, spell));
    beats.push(...quenchIn(battle, cover, quenches, quencher.spell));
  }
  return [...beats, ...peelByLight(battle)];
}

/**
 * Ends the spells of light and of darkness that a spell that quenches so much ends where they overlap some cells
 * (see `Spell.quenches`), each told of as ended by it: a darkness where it is dark, and a light where it sheds its
 * light, of the levels quenched; a light something laid on a creature sheds ends that spell with all it laid. What is
 * of no spell is not ended.
 */
export function quenchIn(
  battle: Battle,
  cover: ReadonlySet<number>,
  quenches: NonNullable<Spell['quenches']>,
  by: string
): Beat[] {
  const beats: Beat[] = [];
  const meets = (cells: readonly number[]): boolean => cells.some((cell) => cover.has(cell));
  for (const other of [...battle.standing]) {
    const spell = spellLeft(battle.spellOf, other);
    if (!spell?.dark || !endsByLevel(spell) || !battle.standing.includes(other)) continue;
    if (other.level > (quenches.dark ?? -1)) continue;
    if (!meets(coverOf(battle, other, spell))) continue;
    beats.push(
      { is: 'quench', who: other.from, spell: other.spell, by },
      ...endSpell(battle, other.from, other.spell, other)
    );
  }
  for (const glow of glowsOf(battle)) {
    if (glow.level === undefined || glow.level > (quenches.light ?? -1) || !glowsStill(battle, glow)) continue;
    if (!meets(litBy(battle, glow))) continue;
    beats.push({ is: 'quench', who: glow.from, spell: glow.spell, by }, ...putOut(battle, glow));
  }
  return beats;
}

/** Ends the spell a light is of: what it left, or, for one laid on creatures, the spell and all it laid on anybody. */
function putOut(battle: Battle, { from, spell, standing }: Glow): Beat[] {
  if (standing) return endSpell(battle, from, spell, standing);
  return [
    ...endSpell(battle, from, spell),
    ...battle.fighters.flatMap((one) => dropEffects(one, (effect) => effect.from === from && effect.name === spell)),
  ];
}

/**
 * Has the bright light of a spell that flashes over some cells and is gone at once break the outermost layer left of
 * each wall of layers it reaches, where that is one the light of that spell breaks (see `quenchOverlaps`).
 */
export function flashOnLayers(battle: Battle, caster: Fighter, spell: string, cover: ReadonlySet<number>): Beat[] {
  return battle.standing
    .filter(({ wall }) => wall && wallStandsOn(wall).some((cell) => cover.has(cell)))
    .flatMap((wall) => peelLayer(battle, caster, spell, wall, (way) => way.light?.includes(spell) === true));
}

function peelByLight(battle: Battle): Beat[] {
  const beats: Beat[] = [];
  for (const wall of [...battle.standing]) {
    for (const light of glowsOf(battle)) {
      const caster = fighterOf(battle, light.from);
      if (light.level === undefined || light.level < DAYLIGHT) continue;
      if (!wall.wall || light.standing === wall || !caster || !battle.standing.includes(wall)) continue;
      if (!wallStandsOn(wall.wall).some((cell) => shinesOn(battle, light, cell, true))) continue;
      beats.push(...peelLayer(battle, caster, light.spell, wall, (way) => way.light?.includes(light.spell) === true));
    }
  }
  return beats;
}
