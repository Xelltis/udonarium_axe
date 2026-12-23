import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import { type Battle, type Fighter, fighterOf, isAble } from '@axe/domain/rules5e/battle';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { offersOf } from '@axe/domain/rules5e/wall-hand';
import { cutBy, layWall, pushesOf, type WallLaid } from '@axe/domain/rules5e/walls';

/**
 * A wall as it is laid, where those it cuts choose for themselves which side of it they end up on (see
 * `WallAsked.theirs`): each of them who is able to is asked in turn, and told of as put there. One left no choice, or
 * who does nothing for itself, goes out by the shortest way, and any other wall is laid as its caster has it.
 */
export function shovedByThem(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  laid: WallLaid | undefined
): WallLaid | undefined {
  if (!laid || !spell.wall?.theirs) return laid;
  const lay = layWall(battle, caster, spell, laid);
  const cut = cutBy(battle, spell.wall, lay);
  const pushes: Record<string, number> = {};
  for (const { who } of pushesOf(battle, cut, pushes) ?? []) {
    const one = fighterOf(battle, who);
    const push = pushesOf(battle, cut, pushes)?.find((other) => other.who === who);
    if (!one || !push || !isAble(one)) continue;
    const options = offersOf(battle, one, push).map((cell): AskOption => ({ id: `${cell}`, name: '', cell }));
    if (options.length < 2) continue;
    const about = { is: 'shoved' as const, who: caster.id, name: spell.id, cells: [...lay.cells] };
    const pick = decide(battle, one, about, options, () => options[0].id);
    pushes[who] = options.find(({ id }) => id === pick)?.cell ?? push.to;
  }
  return { ...laid, pushes };
}
