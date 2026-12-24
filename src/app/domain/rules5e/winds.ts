import type { Battle, Beat, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, spellLeft, wallStandsOn } from '@axe/domain/rules5e/battle';
import { cellsOfArea } from '@axe/domain/rules5e/battle-ground';
import { areaOfSpell } from '@axe/domain/rules5e/blows';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { cellsSpread } from '@axe/domain/rules5e/standing-spells';
import { peelLayer } from '@axe/domain/rules5e/wall-sections';

/**
 * What the strong winds the spells left raise blow away, as everything lies now (see `Spell.wind`), and by the newer
 * rules the wind of the weather out of doors.
 *
 * What a spell left of gas or vapour that a wind blows over ends, the spell with it: at once, or once a wind has blown
 * over it for so many rounds without a break (see `Spell.blown`), as the turn of whoever's turn it was then begins
 * again. A wall of layers a wind blows over loses its outermost layer left, where that is one a strong wind breaks,
 * as told by who raised the wind.
 */
export function blowAway(battle: Battle): Beat[] {
  const winds = battle.standing.flatMap((wind) => {
    const source = spellLeft(battle.spellOf, wind)?.wind ? fighterOf(battle, wind.from) : undefined;
    return source ? [{ wind, source, over: blownOver(battle, wind) }] : [];
  });
  const isStormy = battle.edition === '5.2.1' && battle.ground.weather?.wind === true;
  const meets = (cells: Iterable<number>): boolean =>
    isStormy || winds.some(({ over }) => [...cells].some((cell) => over.has(cell)));
  const beats: Beat[] = [];
  for (const left of [...battle.standing]) {
    const blown = battle.spellOf(left.spell)?.blown;
    if (blown === undefined || !battle.standing.includes(left)) continue;
    if (!meets(cellsSpread(battle, left))) {
      left.fadesAt = undefined;
      continue;
    }
    left.fadesAt ??= { round: battle.round + blown, turn: battle.turn };
    if (!isDue(battle, left.fadesAt)) continue;
    beats.push({ is: 'blown', who: left.from, spell: left.spell }, ...endSpell(battle, left.from, left.spell, left));
  }
  for (const { wind, source, over } of winds) {
    for (const left of [...battle.standing]) {
      if (!left.wall || !wallStandsOn(left.wall).some((cell) => over.has(cell))) continue;
      beats.push(...peelLayer(battle, source, wind.spell, left, (way) => way.wind === true));
    }
  }
  return beats;
}

/** The cells a strong wind a spell left blows over: those of a wall of wind, and those a line from its caster comes to. */
export function blownOver(battle: Battle, wind: StandingSpell): ReadonlySet<number> {
  if (wind.cells) return new Set(wind.cells);
  const spell = battle.spellOf(wind.spell);
  const source = fighterOf(battle, wind.from);
  const area = spell && areaOfSpell(spell, wind.level);
  if (!area || !source) return new Set();
  return new Set(cellsOfArea(battle.ground, area, source, source.at, { toward: wind.toward }));
}

/**
 * Whether the time something takes, as a wind does to disperse what it blows over, has come: the turn it is due on, or
 * any after.
 */
export function isDue(battle: Battle, { round, turn }: NonNullable<StandingSpell['fadesAt']>): boolean {
  return battle.round > round || (battle.round === round && battle.turn === turn);
}
