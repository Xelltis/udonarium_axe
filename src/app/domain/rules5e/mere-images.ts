import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { hasBoon, hasCondition, homeOf, isUp, spellLeft } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { canSee, canSeeAt, seesTrueForm } from '@axe/domain/rules5e/conditions';
import { isHushedAt } from '@axe/domain/rules5e/hushed';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { sensesOf } from '@axe/domain/rules5e/sensing';
import { type Pored, studySnares } from '@axe/domain/rules5e/snares';
import { openCells } from '@axe/domain/rules5e/wards';

/** What a spell left is an illusion of, where it is no more than that (see `Spell.illusory`). */
function illusionOf(battle: Battle, standing: StandingSpell): 'image' | 'sound' | undefined {
  return spellLeft(battle.spellOf, standing)?.illusory;
}

/** How far off a creature the nearest of what a spell left is, in feet. */
function feetTo(battle: Battle, fighter: Fighter, standing: StandingSpell): number {
  const { grid } = battle.ground;
  return Math.min(...openCells(battle, standing).map((at) => feetBetween(grid, fighter, { at, span: 1 })));
}

/**
 * Whether a creature knows an illusion a spell left for what it is, and so sees through the image of it: whoever cast
 * it, and one that has made that out (see {@link settleImages} and {@link study}).
 */
export function seesThrough({ from, madeOut }: StandingSpell, { id }: Pick<Fighter, 'id'>): boolean {
  return from === id || madeOut?.includes(id) === true;
}

/** The images spells left that a creature takes for something that stands there. */
export function takenForReal(battle: Battle, fighter: Fighter): StandingSpell[] {
  return battle.standing.filter((one) => illusionOf(battle, one) === 'image' && !seesThrough(one, fighter));
}

/** Has a creature know an illusion a spell left for what it is from now on. */
export function makeOut(standing: StandingSpell, { id }: Fighter): Beat {
  standing.madeOut = [...(standing.madeOut ?? []), id];
  return { is: 'madeOut', who: id, spell: standing.spell };
}

/**
 * Has each creature make out the images it finds nothing behind: that it is where the image of something is, whether it
 * has gone into that or the image has come over it; and that its sight, which no illusion takes in, or a sense of its
 * that is none of sight tells it that nothing is there, near enough to the image for that.
 */
export function settleImages(battle: Battle): Beat[] {
  const { grid } = battle.ground;
  return battle.fighters.filter(isUp).flatMap((one) => {
    const under = footprintOf(grid, one);
    const { truesight = 0, blindsight = 0 } = sensesOf(one);
    const feet = Math.max(truesight, blindsight);
    const isKeen = (standing: StandingSpell): boolean =>
      feet > 0 && feetTo(battle, one, standing) <= feet && perceives(battle, one, standing);
    return takenForReal(battle, one)
      .filter((standing) => openCells(battle, standing).some((cell) => under.includes(cell)) || isKeen(standing))
      .map((standing) => makeOut(standing, one));
  });
}

/**
 * Whether a creature perceives an illusion at all, to look into it: it sees the image where that is, or hears the
 * sound.
 */
function perceives(battle: Battle, fighter: Fighter, standing: StandingSpell): boolean {
  if (illusionOf(battle, standing) === 'sound')
    return !hasCondition(fighter, 'deafened') && !isHushedAt(battle, fighter);
  const bare = { ...battle, standing: battle.standing.filter((one) => one !== standing) };
  return openCells(battle, standing).some((at) => canSeeAt(bare, fighter, { at, span: 1 }));
}

/** Something that is not what it seems, as a creature may look into it: how far off, how hard, and what it is known by. */
interface Semblance {
  readonly feet: number;
  readonly name: string;
  readonly dc: number;
  /** Has the creature know it for what it is. */
  readonly known: () => Beat;
}

/**
 * What a creature would look into with its action: the nearest it perceives and does not know for what it is, of the
 * illusions spells left, but for the double of somebody, which the books have no such check tell; and of those not of
 * its own side that only look like another (see `BoonGiven.disguised`).
 */
export function toStudy(battle: Battle, fighter: Fighter): Semblance | undefined {
  const isOne = (one: StandingSpell): boolean =>
    one.double === undefined && illusionOf(battle, one) !== undefined && !seesThrough(one, fighter);
  const images = battle.standing
    .filter((one) => isOne(one) && perceives(battle, fighter, one))
    .map((one): Semblance => {
      const known = (): Beat => makeOut(one, fighter);
      return { feet: feetTo(battle, fighter, one), name: one.spell, dc: one.dc, known };
    });
  return [...images, ...disguisesBefore(battle, fighter)].sort((a, b) => a.feet - b.feet)[0];
}

/** The disguises a creature has before its eyes and has not seen through, on those who are not of its own side. */
function disguisesBefore(battle: Battle, fighter: Fighter): Semblance[] {
  const others = battle.fighters.filter(
    (one) => !one.gone && homeOf(one) !== homeOf(fighter) && canSee(battle, fighter, one)
  );
  return others
    .filter((one) => !seesTrueForm(battle, fighter, one))
    .flatMap((one) =>
      one.effects.flatMap((mask): Semblance[] => {
        const { disguised } = mask.boon ?? {};
        const dc = disguised && 'dc' in disguised ? disguised.dc : undefined;
        if (typeof dc !== 'number' || mask.madeOut?.includes(fighter.id)) return [];
        const known = (): Beat => seeThrough(mask, one, fighter);
        return [{ feet: feetBetween(battle.ground.grid, fighter, one), name: mask.name, dc, known }];
      })
    );
}

/** Has a creature know from now on that another only looks like somebody else. */
function seeThrough(mask: EffectOn, { id: whom }: Fighter, { id: who }: Fighter): Beat {
  mask.madeOut = [...(mask.madeOut ?? []), who];
  return { is: 'seenThrough', who, whom, name: mask.name };
}

/**
 * Whether somebody is taken for another by everybody who is not of its side: it looks like one, and nobody of those has
 * seen through that, nor does now.
 */
export function isTakenForAnother(battle: Battle, fighter: Fighter): boolean {
  if (!hasBoon(fighter, 'disguised')) return false;
  const others = battle.fighters.filter((one) => homeOf(one) !== homeOf(fighter) && !one.dead && !one.gone);
  return others.every((one) => !seesTrueForm(battle, one, fighter));
}

/**
 * Has a creature think over what it has before it, by a check of intelligence with a skill. With investigation that is
 * the nearest thing that is not what it seems (see {@link toStudy}), as hard to see through as the save of the spell:
 * made, it knows that for what it is. One of the party makes out the traps it stands by as well, by the same roll, and
 * with arcana what magic is woven into those (see `studySnares`).
 */
export function study(battle: Battle, fighter: Fighter, draw: Draw, skill: Pored = 'investigation'): Beat[] {
  const seeming = skill === 'investigation' ? toStudy(battle, fighter) : undefined;
  if (!seeming && !mayPoreOver(battle, fighter)) return [];
  const against = seeming ? { dc: seeming.dc, name: seeming.name } : {};
  const roll = rollCheck(battle, fighter, { ability: 'int', skill, ...against }, draw);
  const found = studySnares(battle, fighter, skill, roll.total);
  if (!seeming) return [{ is: 'search', who: fighter.id, by: skill, roll, found: [] }, ...found];
  const { name, dc } = seeming;
  const made = roll.total >= dc;
  const beat: Beat = { is: 'save', who: fighter.id, name, ability: 'int', dc, roll, made, check: true };
  return [beat, ...(made ? [seeming.known()] : []), ...found];
}

/** Whether a creature may look into the ground and the walls about it for traps: one of the party, where any are set. */
export function mayPoreOver({ snares }: Battle, fighter: Fighter): boolean {
  return snares !== undefined && homeOf(fighter) === 'party';
}
