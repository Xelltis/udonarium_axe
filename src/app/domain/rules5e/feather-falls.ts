import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, boonsOf, type Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { castInAnswer, optionOfCast, reactionSpells } from '@axe/domain/rules5e/blows';
import { canSee, dropEffects } from '@axe/domain/rules5e/conditions';
import { grant } from '@axe/domain/rules5e/harm';
import { averageOf, type Draw } from '@axe/domain/rules5e/rules-dice';

/** What one left to itself has a fall be likely to deal those it would catch, at the least, to cast a spell for them. */
const WORTH_CATCHING = 7;

/** One falling, and how many dice of harm it comes to. */
export interface Falling {
  readonly one: Fighter;
  readonly dice: number;
}

/** How many feet a round somebody comes down by a spell that has them fall slowly, or nothing where none is on them. */
export function sinksBy(one: Fighter): number | undefined {
  return boonsOf(one).find(({ sinks }) => sinks !== undefined)?.sinks;
}

/** Whether somebody that comes down slowly has come down as far as it does in this round already. */
export function hasSunk({ round }: Battle, one: Fighter): boolean {
  return one.effects.some(({ boon, sunk }) => boon?.sinks !== undefined && sunk === round);
}

/** Has somebody that comes down slowly be so many feet off the ground still till the next round. */
export function sinkTo({ round }: Battle, one: Fighter, up: number): void {
  one.up = up;
  for (const effect of one.effects) if (effect.boon?.sinks !== undefined) effect.sunk = round;
}

/** Ends what had somebody fall slowly, as it lands. */
export function landSoftly(one: Fighter): Beat[] {
  return dropEffects(one, ({ boon }) => boon?.sinks !== undefined);
}

/**
 * Has those of a side who see others of it begin to fall cast a spell, as their reaction, that has them fall slowly
 * (see `Spell.setOff`): on as many of them as it is cast on at the most, those that would be harmed the most first, and
 * all of them in its reach. One left to itself does so where the fall would harm them badly, or bring one of them down.
 */
export function catchFalling(battle: Battle, falling: readonly Falling[], draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const caster of battle.fighters) {
    const those = falling
      .filter(({ one, dice }) => dice > 0 && one.side === caster.side && !one.dead && sinksBy(one) === undefined)
      .filter(({ one }) => one === caster || canSee(battle, caster, one))
      .sort((a, b) => b.dice - a.dice);
    if (those.length < 1) continue;
    const near = (range = 0): Falling[] =>
      those.filter(({ one }) => feetBetween(battle.ground.grid, caster, one) <= range);
    const uses = reactionSpells(battle, caster, ({ setOff, range }) => setOff === 'falls' && near(range).length > 0);
    if (uses.length < 1) continue;
    const [{ one: first, dice }] = those;
    const options = uses.map((use): AskOption => optionOfCast(use, caster));
    const total = Math.round(dice * averageOf('1d6'));
    const about = { is: 'damage', who: first.id, at: first.id, name: 'falling', total } as const;
    const pick = decide(battle, caster, about, options, () => (isWorthCatching(those) ? options[0].id : PASS));
    const use = uses.find((one) => optionOfCast(one, caster).id === pick);
    if (!use) continue;
    const { spell } = use.cast;
    const caught = near(spell.range).slice(0, spell.targets ?? 1);
    const ids = caught.map(({ one }) => one.id);
    const { beats: cast, stopped } = castInAnswer(battle, caster, use, ids, draw);
    beats.push(...cast);
    if (stopped || !spell.gives) continue;
    const from = { name: spell.id, by: caster.id, level: use.cast.level, turns: spell.lasts ?? 1 };
    for (const { one } of caught) beats.push(...grant(battle, one, spell.gives, from, draw));
  }
  return beats;
}

function isWorthCatching(falling: readonly Falling[]): boolean {
  const mean = averageOf('1d6');
  const all = falling.reduce((sum, { dice }) => sum + dice * mean, 0);
  return all >= WORTH_CATCHING || falling.some(({ one, dice }) => one.hp > 0 && dice * mean >= one.hp + one.tempHp);
}
