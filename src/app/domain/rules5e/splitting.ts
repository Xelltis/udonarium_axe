import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, fighterFrom, isBloodied } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import type { DamageKind, Splitting } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE, CREATURE_SIZES } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { freshMark, roomFor } from '@axe/domain/rules5e/summons';

/** What a creature was dealt just now, and how many hit points it had before that. */
export interface JustDealt {
  readonly kinds: readonly DamageKind[];
  readonly had: number;
}

function isSetOff(fighter: Fighter, { by, bloodied, least, sizes }: Splitting, { kinds, had }: JustDealt): boolean {
  const { creature, hp, maxHp } = fighter;
  if (hp < least || !sizes.includes(creature.size)) return false;
  if (kinds.some((kind) => by.includes(kind))) return true;
  return bloodied === true && !isBloodied({ ...fighter, hp: Math.min(had, maxHp) }) && isBloodied(fighter);
}

/**
 * Has a creature split into two new ones by a reaction, where what it was dealt has it (see `Splitting`): each a size
 * smaller and with half its hit points, under nothing it was under, and acting when it does. One of them stands where
 * it did, and the other in what was its space or as near that as there is room; with none anywhere near, it stays
 * whole.
 */
export function splitApart(battle: Battle, fighter: Fighter, dealt: JustDealt, draw: Draw): Beat[] {
  const action = fighter.creature.reactions?.find(({ kind }) => kind === 'splits');
  const asked = action?.kind === 'splits' ? action.splits : undefined;
  if (!action || !asked || !isSetOff(fighter, asked, dealt) || !canReact(fighter)) return [];
  const { creature: whole, at, span, initiative, hp: left } = fighter;
  const size = CREATURE_SIZES[CREATURE_SIZES.indexOf(whole.size) - 1];
  const hp = Math.floor(left / 2);
  const creature = { ...whole, size };
  const own = CELLS_OF_SIZE[size];
  const called = { id: whole.id };
  const corner = at + (span - own) * (battle.ground.grid.cols + 1);
  const [beside] = roomFor(battle, { ...fighter, creature, span: own }, [{ creature, called }], corner);
  if (beside === undefined) return [];

  const beats = dropEffects(fighter, () => true);
  const as = freshMark(battle, draw);
  Object.assign(fighter, { creature, span: own, lessened: size, hp, maxHp: hp, tempHp: 0, used: {}, reacted: false });
  fighter.hurtBy = undefined;
  fighter.sapped = undefined;
  battle.fighters.push({
    ...fighterFrom(as, fighter.side, creature, beside, own, initiative),
    lessened: size,
    hp,
    maxHp: hp,
  });
  const { id: who } = fighter;
  const { name } = action;
  return [
    ...beats,
    { is: 'splits', who, as, name, size, hp },
    { is: 'summon', who, as, called, name: whole.name, at: beside, spell: name, initiative, less: { size, hp } },
  ];
}
