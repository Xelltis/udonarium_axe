import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf } from '@axe/domain/rules5e/battle';
import { allOn } from '@axe/domain/rules5e/conditions';
import type { BoonGiven, SpellKnown } from '@axe/domain/rules5e/rules-data';

/**
 * How much harder to resist a spell somebody knows is by what lies on them (see `BoonGiven.spellsWell`), as one of the
 * calling whose spells they cast the better for it; nothing where they do not. What lies on them twice counts once.
 */
export function harderBy(fighter: Fighter, known: SpellKnown): number {
  const well = boonsOf(fighter).flatMap(({ spellsWell }) => spellsWell ?? []);
  if (well.length < 1) return 0;
  const calling = known.of ?? callingOf(fighter, known.spell);
  return Math.max(0, ...well.filter(({ of }) => of === calling).map(({ harder }) => harder));
}

/** The calling somebody has a spell by, for one it does again what it has cast before. */
function callingOf({ creature: { actions } }: Fighter, spell: string): string | undefined {
  const known = (actions ?? []).flatMap((one) => (one.kind === 'spells' ? one.spells : []));
  return known.find((one) => one.spell === spell && one.of !== undefined)?.of;
}

/**
 * Has what somebody cast before be as hard to resist as their spells are now, where what makes those harder has come to
 * lie on them or is over (see `BoonGiven.spellsWell`): what lies on anybody of it, what stands anywhere, and what they
 * hold ready to let loose.
 */
export function settleWellCast(battle: Battle): void {
  for (const fighter of [...battle.fighters, ...(battle.about ?? [])]) {
    const was = fighter.harder;
    const now = hardestOf(fighter);
    if (was?.of === now?.of && was?.harder === now?.harder) continue;
    if (was) shift(battle, fighter, was.of, -was.harder);
    if (now) shift(battle, fighter, now.of, now.harder);
    fighter.harder = now;
  }
}

function hardestOf(fighter: Fighter): BoonGiven['spellsWell'] {
  const well = boonsOf(fighter).flatMap(({ spellsWell }) => spellsWell ?? []);
  return well.reduce<BoonGiven['spellsWell']>(
    (most, one) => (one.harder > (most?.harder ?? 0) ? one : most),
    undefined
  );
}

/** Has what somebody cast by a calling be resisted at a difficulty that much higher. */
function shift(battle: Battle, caster: Fighter, calling: string, by: number): void {
  const isOfIt = (spell: string): boolean => callingOf(caster, spell) === calling;
  for (const on of [...battle.fighters, ...(battle.about ?? [])]) {
    for (const one of allOn(on)) if (one.from === caster.id && isOfIt(one.name)) harden(one, by);
  }
  for (const standing of [...battle.standing, ...(battle.aside ?? [])]) {
    if (standing.from === caster.id && isOfIt(standing.spell)) standing.dc += by;
  }
  const { poised } = caster;
  const cast = poised?.use?.released ? poised.use.cast : undefined;
  if (poised?.use && cast && isOfIt(cast.spell.id)) {
    caster.poised = { ...poised, use: { ...poised.use, cast: { ...cast, dc: cast.dc + by } } };
  }
}

/** Has every save and check something on somebody asks be that much harder. */
function harden(one: EffectOn, by: number): void {
  const harder = <T extends { dc: number }>(asked: T | undefined): T | undefined =>
    asked && { ...asked, dc: asked.dc + by };
  if (one.dc !== undefined) one.dc += by;
  if (one.escape !== undefined) one.escape += by;
  if (one.burns?.save) one.burns = { ...one.burns, save: harder(one.burns.save) };
  if (one.hold) one.hold = harder(one.hold);
  if (one.save) one.save = harder(one.save);
  if (one.lingers) one.lingers = harder(one.lingers);
  if (one.onHurt) one.onHurt = harder(one.onHurt);
  if (one.onWronged) one.onWronged = harder(one.onWronged);
  if (one.draws) one.draws = harder(one.draws);
  if (one.shakes) one.shakes = harder(one.shakes);
}
