import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropStanding, fighterOf, isUp, spellLeft } from '@axe/domain/rules5e/battle';
import { againstWhatLies, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects, stopHolding } from '@axe/domain/rules5e/conditions';
import { inflict, laidAs } from '@axe/domain/rules5e/harm';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * Has a fighter whose turn ends, or begins, make again each save held over what a failed save laid on it at the end, or
 * the start, of its turns (`EffectOn.hold`), once for each spell and caster, keeping count of those it makes and those it fails
 * apart. Made as often as the hold counts to, what the failed save laid ends, and the whole spell with it where
 * the hold `ends` it; failed as often, what it laid ends and what the hold `fails` with is laid, for as long as
 * the spell has left and held as the spell was, or, where it fails with nothing, what it laid is let go on, saved
 * against no more. A hold made `again` lays what it fails with on each failure,
 * what was laid kept on. Only of what is `among` the effects given, where it is told of any, is the save made: of what
 * lay on it before the turn came round, and not what the start of that turn has only now laid.
 */
export function keepCount(
  battle: Battle,
  fighter: Fighter,
  draw: Draw,
  at: 'end' | 'start' = 'end',
  among: ReadonlySet<EffectOn> = new Set(fighter.effects)
): Beat[] {
  const beats: Beat[] = [];
  const asked = new Map<string, EffectOn>();
  for (const one of fighter.effects)
    if (one.hold?.at === at && among.has(one) && !asked.has(heldKeyOf(one))) asked.set(heldKeyOf(one), one);
  for (const one of asked.values()) {
    const { hold } = one;
    if (!hold || !isUp(fighter) || !fighter.effects.includes(one)) continue;
    const same = (other: EffectOn): boolean => heldKeyOf(other) === heldKeyOf(one);
    const save = rollSave(battle, fighter, hold.save, hold.dc, againstOf(battle, fighter, one), draw);
    beats.push(save.beat);
    const made = (hold.made ?? 0) + (save.made ? 1 : 0);
    const failed = (hold.failed ?? 0) + (save.made ? 0 : 1);
    for (const other of fighter.effects.filter(same)) other.hold = { ...hold, made, failed };
    const tally = hold.tally ?? 1;
    if (made >= tally) beats.push(...(hold.ends ? endSpell(battle, one.from, one.name) : dropEffects(fighter, same)));
    else if (hold.again) beats.push(...layAgain(battle, fighter, one, draw));
    else if (failed >= tally && hold.fails) beats.push(...giveIn(battle, fighter, one, same, draw));
    else if (failed >= tally) {
      for (const other of fighter.effects.filter(same)) delete other.hold;
      beats.push({ is: 'settled', who: fighter.id, name: one.name });
    }
  }
  return beats;
}

/**
 * Has each fighter make the save held over till the start of a caster's next turn of what the caster's spell
 * laid on it, as that turn begins, or would for a caster who has died: made, what was laid ends; failed, it ends as
 * well, and what the hold `fails` with is laid.
 */
export function holdAtTurnOf(battle: Battle, source: string, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const fighter of battle.fighters) {
    const asked = new Map<string, EffectOn>();
    for (const one of fighter.effects) {
      if (one.hold?.at === 'sourceStart' && one.from === source && !asked.has(heldKeyOf(one))) {
        asked.set(heldKeyOf(one), one);
      }
    }
    for (const one of asked.values()) {
      const { hold } = one;
      if (!hold || fighter.dead || fighter.gone || !fighter.effects.includes(one)) continue;
      const same = (other: EffectOn): boolean => heldKeyOf(other) === heldKeyOf(one);
      const save = rollSave(battle, fighter, hold.save, hold.dc, againstOf(battle, fighter, one), draw);
      beats.push(save.beat);
      if (save.made) beats.push(...dropEffects(fighter, same));
      else beats.push(...giveIn(battle, fighter, one, same, draw));
    }
  }
  return beats;
}

/**
 * What becomes of each fighter on whom what a spell laid runs out with the whole time of the spell, held all along,
 * as the effects `over` are taken off them: what the spell leaves of it for good (`EffectOn.full`), once for each
 * spell and caster.
 */
export function runFull(battle: Battle, fighter: Fighter, over: ReadonlySet<EffectOn>, draw: Draw): Beat[] {
  const full = new Map<string, EffectOn>();
  for (const one of over) if (one.full && !full.has(keyOf(one))) full.set(keyOf(one), one);
  return [...full.values()].flatMap((one) => {
    if (!one.full) return [];
    const source = fighterOf(battle, one.from) ?? fighter;
    return inflict(battle, source, fighter, one.full, { name: one.name, by: one.from }, { magical: true }, draw);
  });
}

/**
 * Ends a spell a caster cast: the caster stops holding it, what it left standing goes, and what it laid on anybody
 * for its time, while they were in its area, or with a save held over, ends; what it laid for good stays. Ended
 * where it left one thing of several of its castings, it ends that alone, and what it laid with the rest.
 */
export function endSpell(battle: Battle, by: string, name: string, left?: StandingSpell): Beat[] {
  const beats: Beat[] = [];
  const caster = fighterOf(battle, by);
  if (caster?.holding === name) beats.push(...stopHolding(battle, caster));
  const isOver = (one: StandingSpell): boolean => (left ? one === left : one.from === by && one.spell === name);
  beats.push(...dropStanding(battle, (one) => one.forGood === true || !isOver(one)));
  if (battle.standing.some((one) => !one.forGood && one.from === by && one.spell === name)) return beats;
  const ofIt = (one: EffectOn): boolean =>
    one.from === by && one.name === name && (one.until === 'spell' || one.until === 'leaves' || one.hold !== undefined);
  for (const fighter of battle.fighters) beats.push(...dropEffects(fighter, ofIt));
  return beats;
}

/** Ends what a failed save laid, the held save failed for good, and lays what that brings in its place. */
function giveIn(
  battle: Battle,
  fighter: Fighter,
  one: EffectOn,
  same: (other: EffectOn) => boolean,
  draw: Draw
): Beat[] {
  const fails = one.hold?.fails;
  const beats = dropEffects(fighter, same);
  if (!fails) return beats;
  const source = fighterOf(battle, one.from) ?? fighter;
  const from = laidAs(one);
  const kept = one.full ? { full: one.full } : {};
  beats.push(...inflict(battle, source, fighter, fails, from, { magical: true }, draw, kept));
  return beats;
}

/** Lays what a held save that comes `again` fails with, what the failed save laid kept on. */
function layAgain(battle: Battle, fighter: Fighter, one: EffectOn, draw: Draw): Beat[] {
  const fails = one.hold?.fails;
  if (!fails) return [];
  const source = fighterOf(battle, one.from) ?? fighter;
  const from = laidAs(one);
  return inflict(battle, source, fighter, fails, from, { magical: true }, draw);
}

/** What a save held over is made against: what failing it brings, and what it is to be rid of. */
function againstOf(battle: Battle, { effects }: Fighter, one: EffectOn) {
  const held = effects.filter((other) => heldKeyOf(other) === heldKeyOf(one));
  const brings = [
    ...(one.hold?.fails?.conditions ?? []).map(({ is }) => is),
    ...held.flatMap(({ condition }) => condition ?? []),
  ];
  return againstWhatLies(battle, one, { brings, grave: true });
}

function keyOf(one: EffectOn): string {
  return `${one.from} ${one.name}`;
}

/** The spell, the caster and the save held over of an effect, which tell apart two holds of one spell, as of two layers. */
function heldKeyOf(one: EffectOn): string {
  return one.hold ? `${keyOf(one)} ${one.hold.at} ${one.hold.save}` : '';
}

/**
 * Notes that somebody has saved against a spell somebody else left to come again, where it takes no hold of one who has
 * (see `StaysAsked.shuns`).
 */
export function noteSaved(battle: Battle, by: string, name: string, who: string): void {
  for (const standing of battle.standing) {
    if (standing.from !== by || standing.spell !== name || standing.saved?.includes(who)) continue;
    if (spellLeft(battle.spellOf, standing)?.stays?.shuns) standing.saved = [...(standing.saved ?? []), who];
  }
}
