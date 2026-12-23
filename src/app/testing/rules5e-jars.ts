import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { BattleGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { leftBodyOf } from '@axe/domain/rules5e/magic-jar';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { ONE } from '@axe/testing/rules5e-met';

type Die = readonly [face: number, sides: number];

/** One whose soul is in a container, the body it left, and those about it: a foe of its and a friend. */
export interface Jarred {
  battle: Battle;
  soul: Fighter;
  left: Fighter;
  foe: Fighter;
  friend: Fighter;
}

/** Whom a caster of the spell stands among, and where its foe does: at eight across and five down of the board. */
export interface JarredWith {
  readonly caster?: Creature;
  readonly foe?: Partial<Creature>;
  readonly friend?: Partial<Creature>;
  readonly foeAt?: readonly [col: number, row: number];
  readonly ground?: BattleGround;
}

/** One that casts the spell, with the hit points and the scores to tell it from everybody else. */
export function jarCaster(over: Partial<Creature> = {}): Creature {
  return casterOf({ 'magic-jar': 6 }, { hp: 41, scores: [8, 14, 12, 17, 13, 11], ...over });
}

/** Has somebody cast the spell with no fight on. */
export function castJar(battle: Battle, caster: Fighter): Beat[] {
  const use = asideUsesOf(battle, caster).find(({ name, isReady }) => name === 'magic-jar' && isReady);
  const beats = use && doAside(battle, caster, { key: use.key }, rolls());
  if (!beats) throw new Error('the spell cannot be cast');
  return beats;
}

/** One that has cast the spell with no fight on, its soul in the container where it stood. */
export function jarred(edition: RulesEdition, over: JarredWith = {}): Jarred & { beats: Beat[] } {
  const { caster = jarCaster(), foe = {}, friend = {}, foeAt = [8, 5], ground } = over;
  const battle = battleOf(
    [
      ['soul', caster, 5, 5],
      ['foe', dummy({ hp: 30, ...foe }), ...foeAt],
      ['friend', dummy({ hp: 50, ...friend }), 5, 7],
    ],
    { edition, ...(ground ? { ground } : {}) }
  );
  for (const one of battle.fighters) one.stirred = true;
  const soul = fighterIn(battle, 'soul');
  const beats = castJar(battle, soul);
  const left = leftBodyOf(battle, soul);
  if (!left) throw new Error('nothing was left behind');
  return { battle, soul, left, foe: fighterIn(battle, 'foe'), friend: fighterIn(battle, 'friend'), beats };
}

/** Has somebody do something of its own on its turn, by the name of it, to others. */
export function flits(battle: Battle, who: Fighter, name: string, targets: readonly string[], ...dice: Die[]): Beat[] {
  battle.turn = who.id;
  const begun = beginTurn(battle, who, rolls());
  const use = usesOf(battle, who, 'action').find(({ action }) => action.name === name);
  if (!use) throw new Error(`no ${name}`);
  return [...begun, ...perform(battle, who, use, { targets: [...targets] }, rolls(...dice))];
}

/** One whose soul has gone into the body of its foe on its own turn, that failing its save. */
export function housed(edition: RulesEdition, over: JarredWith = {}): Jarred & { beats: Beat[] } {
  const at = jarred(edition, over);
  const beats = flits(at.battle, at.soul, 'Possess a Humanoid', ['foe'], ONE);
  return { ...at, beats };
}
