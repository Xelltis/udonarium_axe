import { rollCastingCheck } from '@axe/domain/rules5e/ability-checks';
import { decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, spellLeft } from '@axe/domain/rules5e/battle';
import { dropEffects, traitOf } from '@axe/domain/rules5e/conditions';
import { fixtureNamed, undoMagic } from '@axe/domain/rules5e/fixtures';
import { askSaves } from '@axe/domain/rules5e/harm';
import { breakPrison, prisonerOfId } from '@axe/domain/rules5e/imprisoning';
import { handOwnerOf } from '@axe/domain/rules5e/made-hands';
import { jarIdOf, jarOwnerOf } from '@axe/domain/rules5e/magic-jar';
import { endsByLevel, type SaveAsked } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { sphereAbout } from '@axe/domain/rules5e/shutting';
import { isUnmoved } from '@axe/domain/rules5e/spell-proof';
import { peelLayer, sectionIdOf, sectionOfId } from '@axe/domain/rules5e/wall-sections';

/**
 * How magic is dispelled: by the spell cast, at the level it is cast at, with its caster's spellcasting modifier and
 * the difficulty of the saves against its caster's spells.
 */
export interface DispelBy {
  name: string;
  level: number;
  plus: number;
  dc: number;
  /** Whether it ends one spell its caster picks, of any level and with no check, and nothing else (see `Spell.dispelsOne`). */
  one?: boolean;
}

/** What dispelling magic on a thing that moves by magic alone lays on it, where it fails the save against it. */
export const UNDONE: SaveAsked = { save: 'con', fail: { conditions: [{ is: 'unconscious', until: 'minute' }] } };

/** A spell that lies on a creature: who cast it, its name, the level it was cast at, and what it laid there. */
export interface SpellOn {
  by: string;
  name: string;
  level: number;
  effects: readonly EffectOn[];
}

const LEFT_ID = /^left:([a-z0-9-]+):([^:]+):(.+)$/;

/**
 * The name what a spell left on the board goes by as a target: a wall by its spell and its number on the board, as
 * it is struck whole (`sectionIdOf`), and anything else by its spell, its caster and the cell it is put at, or who
 * carries what it was cast on.
 */
export function leftIdOf(standing: StandingSpell): string {
  if (standing.wall) return sectionIdOf(standing.spell, standing.wall.key);
  if (standing.jar) return jarIdOf(standing.from);
  return `left:${standing.spell}:${standing.from}:${anchorOf(standing)}`;
}

/**
 * What a spell left on the board a name is of: a wall by the name of any section of it, or of the whole, and a hand a
 * spell made or a container a soul is in by the name it is struck by (see `handIdOf`, `jarIdOf`) as well.
 */
export function leftNamed(battle: Battle, id: string): StandingSpell | undefined {
  const wall = sectionOfId(id);
  if (wall) return battle.standing.find((one) => one.spell === wall.spell && one.wall?.key === wall.key);
  const maker = handOwnerOf(id);
  if (maker !== undefined) return battle.standing.find((one) => one.hand && one.from === maker);
  const soul = jarOwnerOf(id);
  if (soul !== undefined) return battle.standing.find((one) => one.jar && one.from === soul);
  const named = LEFT_ID.exec(id);
  if (!named) return undefined;
  const [, spell, from, at] = named;
  return battle.standing.find((one) => !one.wall && one.spell === spell && one.from === from && anchorOf(one) === at);
}

/**
 * What a spell left on the board is told apart by, among more of the same caster's: who carries it, or the cell
 * where it is now.
 */
function anchorOf({ at, centre, cells, passage, shell, carried }: StandingSpell): string {
  const cell = at ?? centre ?? cells?.[0] ?? passage?.cells[0] ?? shell?.at ?? -1;
  return carried !== undefined ? `on ${carried}` : `${cell}`;
}

/**
 * The spells on a creature that may be dispelled, each by its caster: those of some time, as one of no time has done
 * all it does as it is cast, and not those that say they cannot be or are no spells, nor the hold of a hand a spell made,
 * which lies on nobody itself, nor what having saved against a spell left on one. A spell is of the level it was cast at, or its own where that is not known.
 */
export function spellsOn(battle: Battle, target: Fighter): SpellOn[] {
  const found = new Map<string, SpellOn>();
  for (const effect of target.effects) {
    if (effect.isFading) continue;
    const spell = effect.boon?.proofToSpells ? undefined : battle.spellOf(effect.name);
    if (!spell || spell.lasts === 0 || !endsByLevel(spell) || handOwnerOf(effect.from) !== undefined) continue;
    const key = `${effect.from}\n${effect.name}`;
    const level = effect.level ?? spell.level;
    const had = found.get(key);
    found.set(key, {
      by: effect.from,
      name: effect.name,
      level: Math.max(level, had?.level ?? 0),
      effects: [...(had?.effects ?? []), effect],
    });
  }
  return [...found.values()];
}

/**
 * The sphere of force about a creature that magic turned on that one is dispelled from, rather than on the one inside:
 * where whoever dispels it is outside, or is in it itself with no other spell on it.
 */
export function sphereDispelled(battle: Battle, caster: Fighter, target: Fighter): StandingSpell | undefined {
  return caster === target && spellsOn(battle, target).length > 0 ? undefined : sphereAbout(battle, target);
}

/**
 * Dispels magic on one creature, or on what a spell left on the board, by the name it goes by: each spell on it
 * of the level dispelled at or lower ends, and each higher one where the caster makes an ability check of its
 * spellcasting ability against 10 and that spell's level. Of a wall of layers, it breaks the outermost layer only,
 * where that is the one broken by the spell it is dispelled by, and does nothing else. A spell only magic of some level
 * ends (see `Spell.dispelledFrom`) nothing below that does. Turned on what a spell imprisons somebody in, it frees that
 * one (see `breakPrison`); and turned on a trap that goes by magic, it undoes that (see `undoMagic`).
 */
export function dispelAt(battle: Battle, caster: Fighter, by: DispelBy, id: string, draw: Draw): Beat[] {
  if (prisonerOfId(id) !== undefined) return by.one ? [] : breakPrison(battle, by.level, id);
  const fixture = by.one ? undefined : fixtureNamed(battle, id);
  if (fixture) return undoMagic(battle, caster, by, fixture, draw);
  const target = fighterOf(battle, id);
  const sphere = target && !by.one ? sphereDispelled(battle, caster, target) : undefined;
  if (target && !sphere) return dispelOn(battle, caster, by, target, draw);
  const left = sphere ?? leftNamed(battle, id);
  return left ? dispelLeft(battle, caster, by, left, draw) : [];
}

/**
 * Ends one of the spells on a creature, the one its caster picks where there are several: by itself one the other side
 * cast, of the highest level of those.
 */
function liftOne(battle: Battle, caster: Fighter, { name }: DispelBy, target: Fighter): Beat[] {
  const foe = (one: SpellOn): number => (fighterOf(battle, one.by)?.side === target.side ? 0 : 1);
  const found = spellsOn(battle, target).sort((a, b) => foe(b) - foe(a) || b.level - a.level);
  const keyOf = (one: SpellOn): string => `${one.name}/${one.by}`;
  const options = found.map((one) => ({ id: keyOf(one), name: one.name }));
  const about = { is: 'rids' as const, who: target.id, name };
  const picked = found.length < 2 ? options[0]?.id : decide(battle, caster, about, options, () => options[0].id);
  const lifted = found.find((one) => keyOf(one) === picked);
  return lifted ? dropEffects(target, (effect) => lifted.effects.includes(effect)) : [];
}

function dispelOn(battle: Battle, caster: Fighter, by: DispelBy, target: Fighter, draw: Draw): Beat[] {
  if (by.one) return liftOne(battle, caster, by, target);
  if (isUnmoved(battle, target, caster.id, by, true)) return [{ is: 'unmoved', who: target.id, name: by.name }];
  const { name, level, dc } = by;
  const beats = traitOf(target, 'undoneByDispel')
    ? askSaves(battle, caster, [target], UNDONE, { name, spell: true, level, dc }, draw)
    : [];
  for (const one of spellsOn(battle, target)) {
    if (level < (battle.spellOf(one.name)?.dispelledFrom ?? 0)) continue;
    if (!ends(battle, caster, by, one.level, beats, draw)) continue;
    beats.push(...dropEffects(target, (effect) => one.effects.includes(effect)));
  }
  return beats;
}

function dispelLeft(battle: Battle, caster: Fighter, by: DispelBy, left: StandingSpell, draw: Draw): Beat[] {
  const spell = spellLeft(battle.spellOf, left);
  if (!spell || !endsByLevel(spell) || left.forGood) return [];
  if (spell.wall?.layers) return peelLayer(battle, caster, by.name, left);
  const beats: Beat[] = [];
  if (!ends(battle, caster, by, left.level, beats, draw)) return beats;
  if (!spell.charge?.dispelled) left.charge = undefined;
  return [
    ...beats,
    ...endSpell(battle, left.from, left.spell, left),
    { is: 'fade', who: left.from, spell: left.spell },
  ];
}

/** Whether a spell of a level ends as magic is dispelled: at once where it is no higher, by the caster's check where it is. */
function ends(battle: Battle, caster: Fighter, by: DispelBy, level: number, beats: Beat[], draw: Draw): boolean {
  if (level <= by.level) return true;
  const check = rollCastingCheck(battle, caster, by.plus, 10 + level, by.name, draw);
  beats.push(check.beat);
  return check.made;
}
