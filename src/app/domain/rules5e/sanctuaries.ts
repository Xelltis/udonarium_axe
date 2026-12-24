import { type AskAbout, type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { chanceToSave, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { inure, traitOf } from '@axe/domain/rules5e/conditions';
import { isInured } from '@axe/domain/rules5e/fit-for';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isUnmoved } from '@axe/domain/rules5e/spell-proof';

/**
 * What has whoever goes at somebody make a save of wisdom first, and go at somebody else where it fails: the mark of
 * its `name` on that one, by whoever laid it, or a trait of its own, to which one that makes the save is `inured`.
 */
interface Shelter {
  readonly name: string;
  readonly by: string;
  readonly dc: number;
  readonly spell: boolean;
  readonly inures: boolean;
}

/**
 * What a creature goes at somebody with: a blow, or a spell that is no attack, which a trait of theirs is nothing to.
 */
export type GoesWith = 'attack' | 'spell';

const PLAIN_DC = 12;

/** What shelters somebody from a creature, where anything does. */
function shelterOf(battle: Battle, by: Fighter, target: Fighter, goes: GoesWith): Shelter | undefined {
  const isOn = (one: EffectOn): boolean => one.boon?.sanctuary === true && !isUnmoved(battle, by, one.from, one);
  const laid = target.effects.find(isOn);
  if (laid) return { name: laid.name, by: laid.from ?? target.id, dc: laid.dc ?? PLAIN_DC, spell: true, inures: false };
  const own = goes === 'attack' && target !== by ? traitOf(target, 'shunned') : undefined;
  if (!own || !countsAsOneOf(by.creature, own.only ?? []) || isInured(by, own.name, target)) return undefined;
  return { name: own.name, by: target.id, dc: own.dc ?? PLAIN_DC, spell: false, inures: true };
}

/** How likely a creature is to go at somebody all the same, whatever shelters them (see `turnAway`). */
export function chanceToComeAt(battle: Battle, by: Fighter, target: Fighter, goes: GoesWith): number {
  const shelter = shelterOf(battle, by, target, goes);
  return shelter ? chanceToSave(battle, by, 'wis', shelter.dc, shelter) : 1;
}

/** Whom a creature goes at after all, with what the saves it made on the way came to; nobody, where it goes at none. */
export interface TurnedAway {
  readonly target: Fighter | undefined;
  readonly beats: Beat[];
}

/** What a creature goes at somebody with, by its name, and whom else it might turn it on. */
export interface GoingAt {
  readonly goes: GoesWith;
  readonly name: string;
  readonly others: (one: Fighter) => boolean;
}

/**
 * Whom a creature goes at that goes at somebody sheltered: that one where it makes its save, and otherwise another of
 * its foes that it might, as it chooses, who may be sheltered too. Out of its own turn it goes at whoever set it off or
 * at nobody. One left to itself goes at the one with the fewest hit points left.
 */
export function turnAway(
  battle: Battle,
  by: Fighter,
  target: Fighter,
  { goes, name, others }: GoingAt,
  draw: Draw
): TurnedAway {
  const beats: Beat[] = [];
  const tried = new Set<Fighter>();
  let at = target;
  for (;;) {
    const shelter = shelterOf(battle, by, at, goes);
    if (!shelter) return { target: at, beats };
    const save = rollSave(battle, by, 'wis', shelter.dc, shelter, draw);
    beats.push(save.beat);
    if (save.made) {
      if (shelter.inures) inure(by, shelter.name, [at.id]);
      return { target: at, beats };
    }
    tried.add(at);
    const left =
      battle.turn === by.id
        ? battle.fighters.filter((one) => one.side !== by.side && !tried.has(one) && isUp(one) && others(one))
        : [];
    const next = pickAnother(battle, by, at, name, left);
    if (!next) return { target: undefined, beats };
    at = next;
  }
}

function pickAnother(
  battle: Battle,
  by: Fighter,
  from: Fighter,
  name: string,
  left: readonly Fighter[]
): Fighter | undefined {
  if (left.length < 1) return undefined;
  const { grid } = battle.ground;
  const byHp = [...left].sort((a, b) => a.hp - b.hp || feetBetween(grid, by, a) - feetBetween(grid, by, b));
  const about: AskAbout = { is: 'averted', who: by.id, at: from.id, name };
  const options = left.map((one): AskOption => ({ id: one.id, name: one.creature.name, who: one.id }));
  const pick = decide(battle, by, about, options, () => byHp[0]?.id ?? PASS);
  return left.find(({ id }) => id === pick);
}
