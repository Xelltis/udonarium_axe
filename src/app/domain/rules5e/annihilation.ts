import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { hasBoon } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { proficiencyOf } from '@axe/domain/rules5e/gear-kit';
import { askSaves } from '@axe/domain/rules5e/harm';
import { ABILITIES, modifierOf, type SaveAsked, type Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The black sphere that unmakes all that it touches, and what having it do as one likes is. */
export const SPHERE = 'sphere-of-annihilation';
export const SPHERE_MOVES = `${SPHERE}:moves`;

/** How hard it is to have it do as one likes, and how far it comes at whoever fails to, in feet. */
const DC = 25;
const COMES = 10;

/** What touching the sphere does, by the edition: by the newer rules one it brings to nothing is unmade. */
export function touchOfSphere(edition: Battle['edition']): SaveAsked & { readonly dc: number } {
  const isOlder = edition === '5.1';
  const damage = [{ dice: isOlder ? '4d10' : '8d10', type: 'force' as const }];
  return { save: 'dex', dc: isOlder ? 13 : 19, byMagic: true, fail: { damage, ...(isOlder ? {} : { dusts: true }) } };
}

function sphereIn(battle: Battle): StandingSpell | undefined {
  return battle.standing.find(({ spell }) => spell === SPHERE);
}

/** How far somebody has the sphere go at a time, in feet: farther with the talisman that is made for that. */
function reachOver(who: Fighter): number {
  const wits = modifierOf(who.creature.scores[ABILITIES.indexOf('int')]);
  return hasBoon(who, 'mastersSphere') ? 10 + 10 * Math.max(0, wits) : Math.max(FEET_A_CELL, 5 * wits);
}

/** Whether somebody may point the sphere at a cell to have it go there: near enough to it for that, and it to them. */
export function maySendSphere(battle: Battle, who: Fighter, { range = 60 }: Spell, cell: number): boolean {
  const centre = sphereIn(battle)?.centre;
  if (centre === undefined) return false;
  const { grid } = battle.ground;
  const [from, to] = [centre, cell].map((at) => ({ at, span: 1 }));
  return feetBetween(grid, who, from) <= range && feetBetween(grid, from, to) <= reachOver(who);
}

/** The cells on a straight way from one to another, the last among them. */
function cellsTo({ ground: { grid } }: Battle, from: number, to: number): number[] {
  const [a, b] = [from, to].map((at) => ({ x: at % grid.cols, y: Math.floor(at / grid.cols) }));
  const steps = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  return Array.from({ length: steps }, (_, nth) => {
    const share = (nth + 1) / steps;
    return Math.round(a.y + (b.y - a.y) * share) * grid.cols + Math.round(a.x + (b.x - a.x) * share);
  });
}

/** Has the sphere go to a cell in a straight line, touching whoever's space it comes into on the way. */
function sendSphere(battle: Battle, who: Fighter, sphere: StandingSpell, to: number, draw: Draw): Beat[] {
  const from = sphere.centre ?? to;
  const way = cellsTo(battle, from, to);
  const met = battle.fighters.filter(
    (one) =>
      !one.dead && !one.gone && footprintOf(battle.ground.grid, one).some((cell) => cell !== from && way.includes(cell))
  );
  sphere.centre = to;
  sphere.cells = [to];
  const feet = way.length * FEET_A_CELL;
  const moved: Beat = { is: 'shift', who: who.id, spell: SPHERE, feet };
  return [moved, ...askSaves(battle, who, met, touchOfSphere(battle.edition), { name: SPHERE, origin: who }, draw)];
}

/**
 * Has somebody try to have the sphere do as they like, by a check of arcana: it goes to the cell they point it at where
 * that comes off, and ten feet towards them where it does not.
 */
export function controlSphere(battle: Battle, who: Fighter, to: number | undefined, draw: Draw): Beat[] {
  const sphere = sphereIn(battle);
  if (sphere?.centre === undefined || to === undefined) return [];
  const isMaster = hasBoon(who, 'mastersSphere');
  const isOlder = battle.edition === '5.1';
  const skilled = who.creature.skills?.['arcana'] !== undefined;
  const asked = {
    ability: 'int' as const,
    skill: 'arcana',
    dc: DC,
    name: SPHERE,
    ...(isMaster && !isOlder ? { better: 1 } : {}),
  };
  const roll = rollCheck(battle, who, asked, draw);
  const more = isMaster && isOlder && skilled ? proficiencyOf(who.creature) : 0;
  const total = roll.total + more;
  const made = total >= DC;
  const told: Beat = {
    is: 'save',
    who: who.id,
    name: SPHERE,
    ability: 'int',
    dc: DC,
    roll: { ...roll, bonus: roll.bonus + more, total },
    made,
    check: true,
  };
  if (made) return [told, ...sendSphere(battle, who, sphere, to, draw)];
  const near = cellsTo(battle, sphere.centre, who.at).slice(0, COMES / FEET_A_CELL);
  return near.length < 1 ? [told] : [told, ...sendSphere(battle, who, sphere, near[near.length - 1], draw)];
}
