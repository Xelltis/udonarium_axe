import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { canSee, traitOf } from '@axe/domain/rules5e/conditions';
import { grant } from '@axe/domain/rules5e/harm';
import { roundsOf, type Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** Whether a caster has learnt to keep some from the harm of a spell, being an evocation. */
export function sculpts(caster: Fighter, { school }: Pick<Spell, 'school'>): boolean {
  return school === 'evocation' && traitOf(caster, 'sculptSpells') !== undefined;
}

/** Whether a spell asks for saves later than as it is cast: a wall, what stays, or what goes off after a while. */
export function lastsOn({ kind, stays, charge }: Pick<Spell, 'kind' | 'stays' | 'charge'>): boolean {
  return kind === 'wall' || charge !== undefined || (stays !== undefined && stays.onlyAppearing !== true);
}

/**
 * Has whoever casts an evocation that goes on asking for saves pick, as they cast it, those it does nothing to whom it
 * asks for one, where they have learnt that: one more than the level it is cast at, of the others they see. One left to
 * itself picks its own side, the nearest first.
 */
export function sculptAhead(battle: Battle, caster: Fighter, { spell, level }: SpellCast, draw: Draw): Beat[] {
  if (!sculpts(caster, spell) || !lastsOn(spell) || spell.save === undefined) return [];
  const { name } = traitOf(caster, 'sculptSpells')!;
  const { grid } = battle.ground;
  const seen = battle.fighters
    .filter((one) => one !== caster && !one.dead && !one.gone && canSee(battle, caster, one))
    .sort((a, b) => feetBetween(grid, caster, a) - feetBetween(grid, caster, b));
  const picked: Fighter[] = [];
  while (picked.length < 1 + level) {
    const left = seen.filter((one) => !picked.includes(one));
    if (left.length < 1) break;
    const options = left.map(({ id, creature }): AskOption => ({ id, name: creature.name, who: id }));
    const own = left.find(({ side }) => side === caster.side)?.id ?? PASS;
    const id = decide(battle, caster, { is: 'gives', who: caster.id, name }, options, () => own);
    const one = left.find((each) => each.id === id);
    if (!one) break;
    picked.push(one);
  }
  const from = { name, by: caster.id, turns: roundsOf(spell), held: spell.concentration };
  return picked.flatMap((one) => grant(battle, one, { meets: { spell: spell.id, how: 'spared' } }, from, draw));
}
