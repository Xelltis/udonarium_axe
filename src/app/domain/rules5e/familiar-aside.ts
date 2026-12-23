import { type Battle, type EffectOn, type Fighter, homeOf } from '@axe/domain/rules5e/battle';
import { secondsAside } from '@axe/domain/rules5e/casting-aside';
import { FIND_FAMILIAR } from '@axe/domain/rules5e/familiar-forms';
import { familiarOf } from '@axe/domain/rules5e/familiars';
import { type HandOrder, type HandUse, likeliestCell, type LookedOver, lookOver } from '@axe/domain/rules5e/hand';
import { ACTION_S } from '@axe/domain/rules5e/leisurely';
import { CALL_BACK } from '@axe/domain/rules5e/pocketing';

/** The forms one who acts by itself has its familiar take where it may, the most wanted first. */
const FORMS: readonly string[] = ['imp', 'owl', 'hawk', 'bat', 'raven'];
/** The times left of a use a familiar may be called for of its own accord, for one to be left for something else. */
const LEAST_LEFT = 2;
/** The rounds something has left at the least for it to be worth not letting it run out over a ritual. */
const WORTH_KEEPING = 100;

/**
 * What one of the party who acts by itself does to have its familiar with it, by {@link asideUsesOf} as it stands with
 * no fight on: calls back one it has sent off, or calls one beside itself where it has none, for no slot. A ritual waits as
 * long as it would have something run out that lies on any of its side for a good while yet.
 */
export function familiarWanted(
  battle: Battle,
  fighter: Fighter,
  uses: readonly HandUse[],
  look: LookedOver = lookOver(battle, fighter)
): HandOrder | null {
  if (fighter.calledBy !== undefined || familiarOf(battle, fighter)) return null;
  const use =
    uses.find(({ name }) => name === CALL_BACK) ?? likedOf(uses.filter((one) => isSpare(battle, fighter, one, look)));
  if (!use) return null;
  if (use.asks !== 'place') return { key: use.key };
  const at = likeliestCell(battle, fighter, use.key, look);
  return at === null ? null : { key: use.key, at };
}

/** Whether a use calls up a familiar and takes nothing somebody would want for something else. */
function isSpare(
  battle: Battle,
  fighter: Fighter,
  { key, name, slot, ritual, left = LEAST_LEFT }: HandUse,
  look: LookedOver
): boolean {
  if (name !== FIND_FAMILIAR || (slot !== undefined && !ritual) || (!ritual && left < LEAST_LEFT)) return false;
  const rounds = secondsAside(battle, fighter, key, look) / ACTION_S;
  const runsOut = ({ turns = Infinity }: EffectOn): boolean => turns >= WORTH_KEEPING && turns < rounds;
  return !battle.fighters.some((one) => homeOf(one) === homeOf(fighter) && one.effects.some(runsOut));
}

function likedOf(uses: readonly HandUse[]): HandUse | undefined {
  const formOf = ({ way = '' }: HandUse): string => way.split('@')[0];
  const [liked] = FORMS.flatMap((form) => uses.filter((use) => formOf(use) === form));
  return liked ?? uses[0];
}
