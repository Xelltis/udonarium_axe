import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { traitOf } from '@axe/domain/rules5e/conditions';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';

/** What the game master rewards the one a player plays with, as each book calls it. */
export const INSPIRATION: Readonly<Record<RulesEdition, string>> = {
  '5.1': 'Inspiration',
  '5.2.1': 'Heroic Inspiration',
};

/** That somebody was given it, who does not have it of itself. */
function givenOn(edition: RulesEdition, { effects }: Fighter): EffectOn | undefined {
  return effects.find(({ name, boon }) => boon?.inspires === true && name === INSPIRATION[edition]);
}

/**
 * Whether somebody has the inspiration of its book, which is had once or not at all: given to it, or had of itself with
 * every long rest and not spent since.
 */
export function isInspired({ edition }: Pick<Battle, 'edition'>, fighter: Fighter): boolean {
  const name = INSPIRATION[edition];
  return givenOn(edition, fighter) !== undefined || (traitOf(fighter, 'inspired') !== undefined && !fighter.used[name]);
}

/** Gives somebody the inspiration of its book, and answers whether it had none till now. */
export function inspire(battle: Pick<Battle, 'edition'>, fighter: Fighter): boolean {
  if (isInspired(battle, fighter)) return false;
  const name = INSPIRATION[battle.edition];
  if (traitOf(fighter, 'inspired')) delete fighter.used[name];
  else fighter.effects.push({ name, from: fighter.id, until: 'cured', boon: { inspires: true } });
  return true;
}

/**
 * Rewards somebody a player plays with the inspiration of its book, and answers who has one more for it: that one, or by
 * the newer rules, where it has it already, whomever of the `others` of its group who lack it that one hands it on to,
 * by itself the first of them; nobody where nothing comes of it.
 */
export function reward(battle: Battle, fighter: Fighter, others: readonly Fighter[]): Fighter | undefined {
  if (inspire(battle, fighter)) return fighter;
  const lacking = battle.edition === '5.2.1' ? others.filter((one) => mayBeHanded(battle, one)) : [];
  if (lacking.length < 1) return undefined;
  const about = { is: 'gives', who: fighter.id, name: INSPIRATION[battle.edition] } as const;
  const options = lacking.map(({ id, creature }): AskOption => ({ id, name: creature.name, who: id }));
  const pick = decide(battle, fighter, about, options, () => options[0].id);
  const other = lacking.find(({ id }) => id === pick);
  if (other) inspire(battle, other);
  return other;
}

/** Whether somebody may be handed inspiration by another, who has it: one who lacks it, and lives. */
function mayBeHanded(battle: Battle, to: Fighter): boolean {
  return !to.dead && !isInspired(battle, to);
}

/** Has somebody give its own inspiration up to another player's character by the older rules; answers whether it did. */
export function giveUp(battle: Battle, from: Fighter, to: Fighter): boolean {
  if (battle.edition !== '5.1' || !isInspired(battle, from) || !mayBeHanded(battle, to)) return false;
  spendInspiration(battle, from);
  return inspire(battle, to);
}

/** Has somebody spend the inspiration it has. */
export function spendInspiration({ edition }: Pick<Battle, 'edition'>, fighter: Fighter): void {
  const given = givenOn(edition, fighter);
  if (given) fighter.effects = fighter.effects.filter((one) => one !== given);
  else fighter.used[INSPIRATION[edition]] = 1;
}
