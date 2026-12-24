import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import type { Footing } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { cellsInCircle, circlesAgainst, isOverEdge } from '@axe/domain/rules5e/circles';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { groundShutTo } from '@axe/domain/rules5e/forbidden-ground';
import { kindsOfCreature } from '@axe/domain/rules5e/kin';
import type { CircleAsked, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** How a crossing of circles comes out: whether it goes through, and the cells it does not come into where it does not. */
interface Crossed {
  readonly isOver: boolean;
  readonly shut: ReadonlySet<number>;
  readonly beats: Beat[];
}

/**
 * Has a creature that goes by magic from one space to another, or from or to another plane where one of them is none,
 * make the save of charisma that takes for each circle whose edge that is over the way it is shut to it (see
 * `Spell.circle`): it goes nowhere where it fails, nor onto ground nobody comes into so (see `Spell.forbids`).
 */
export function crossCircles(
  battle: Battle,
  fighter: Fighter,
  from: Footing | null,
  to: Footing | null,
  draw: Draw
): Crossed {
  const beats: Beat[] = [];
  if (battle.standing.length < 1) return { isOver: true, shut: new Set(), beats };
  const forbidden = groundShutTo(battle, from, to);
  if (forbidden) {
    const { spell, cells } = forbidden;
    return { isOver: false, shut: new Set(cells), beats: [{ is: 'pent', who: fighter.id, spell, out: true }] };
  }
  for (const { standing, holds, hallowed } of circlesAgainst(battle, fighter.creature)) {
    const [before, after] = [from, to].map((spot) => (spot ? cellsInCircle(battle, standing, spot) : 0));
    if (!isOverEdge(holds, before, after)) continue;
    const { spell, dc } = standing;
    if (hallowed) {
      beats.push({ is: 'pent', who: fighter.id, spell, out: true });
      return { isOver: false, shut: new Set(standing.cells), beats };
    }
    const save = rollSave(battle, fighter, 'cha', dc, { name: spell, by: standing.from, spell: true }, draw);
    beats.push(save.beat);
    if (save.made) continue;
    beats.push({ is: 'pent', who: fighter.id, spell, ...(holds ? {} : { out: true }) });
    return { isOver: false, shut: new Set(standing.cells), beats };
  }
  return { isOver: true, shut: new Set(), beats };
}

/**
 * Has the caster of a spell that draws a circle, or harms those on the ground it forbids, settle on the kinds of
 * creature that is for, one after another till it wants no more of them: all of them where it names none. By itself it
 * leaves out those of its own side.
 */
export function drawCircle(battle: Battle, caster: Fighter, spell: Spell, left: StandingSpell): Beat[] {
  const isForKinds = spell.forbids || spell.namesKinds;
  const { of, holds }: Partial<CircleAsked> = spell.circle ?? { of: isForKinds && spell.only };
  if (!of) return [];
  const own = new Set(
    battle.fighters.filter(({ side }) => side === caster.side).flatMap(({ creature }) => kindsOfCreature(creature))
  );
  const wanted = of.filter((kind) => !own.has(kind));
  const picked: CreatureType[] = [];
  while (picked.length < of.length) {
    const options = of
      .filter((kind) => !picked.includes(kind))
      .map((kind): AskOption => ({ id: kind, name: spell.id, creature: kind }));
    const itself = (): string => wanted.find((kind) => !picked.includes(kind)) ?? PASS;
    const pick = decide(battle, caster, { is: 'kinds', who: caster.id, name: spell.id }, options, itself);
    const kind = of.find((one) => one === pick);
    if (!kind) break;
    picked.push(kind);
  }
  left.kinds = picked.length > 0 ? picked : of;
  const how = isForKinds ? { harms: true as const } : holds ? { holds } : {};
  return [{ is: 'circles', who: caster.id, spell: spell.id, kinds: left.kinds, ...how }];
}

/** Has the caster of a spell that asks for one name a kind of damage as it is cast (see `Spell.namesHarm`). */
export function nameHarm(battle: Battle, caster: Fighter, { id, namesHarm }: Spell, left: StandingSpell): void {
  const { of = [] } = namesHarm ?? {};
  const options = of.map((kind): AskOption => ({ id: kind, name: id, against: kind }));
  const pick = decide(battle, caster, { is: 'harms', who: caster.id, name: id }, options, () => of[0]);
  left.harm = of.find((kind) => kind === pick) ?? of[0];
}
