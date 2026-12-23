import { asAble } from '@axe/domain/rules5e/able-otherwise';
import { afterTest, againByLuck } from '@axe/domain/rules5e/after-test';
import type { AskAbout } from '@axe/domain/rules5e/asking';
import { readsThoughts } from '@axe/domain/rules5e/bared-thoughts';
import type { Battle, Beat, Fighter, RollShown } from '@axe/domain/rules5e/battle';
import { boonsOf, fighterOf } from '@axe/domain/rules5e/battle';
import type { SaveAgainst } from '@axe/domain/rules5e/battle-rolls';
import { bearsOn, boonAverage, boonDice } from '@axe/domain/rules5e/boon-dice';
import { isHardToRead } from '@axe/domain/rules5e/closed-minds';
import { boonsAbout, checkBonusOf, checkModeOf } from '@axe/domain/rules5e/conditions';
import { halfSkillOf } from '@axe/domain/rules5e/half-skill';
import { easedForRoll } from '@axe/domain/rules5e/inspired-dice';
import { isSureBy, leastOf } from '@axe/domain/rules5e/least-rolls';
import { isInBrightLight } from '@axe/domain/rules5e/light-sources';
import { handCheckOf } from '@axe/domain/rules5e/made-hands';
import type { Ability, BoonGiven, VersedAbout } from '@axe/domain/rules5e/rules-data';
import { chanceOfFace, type Draw, rollD20, type RollMode } from '@axe/domain/rules5e/rules-dice';
import { sitsFast } from '@axe/domain/rules5e/tack';
import { versedAt } from '@axe/domain/rules5e/versed';
import { wornBy } from '@axe/domain/rules5e/weariness';

/** What an ability check is made by. */
export interface CheckAsked {
  ability: Ability;
  skill?: string;
  /** What is added in place of one's own bonus with the ability, as the modifier one casts by is. */
  plus?: number;
  /** Whether that is the bare modifier of an ability, which half a proficiency bonus may go on top of. */
  isBare?: boolean;
  /** Whether the one who makes it is proficient in it by something other than the skill, as with a tool. */
  isTrained?: boolean;
  /** The tool it is made with, where one is, for whoever is helped with that (see `helpedAtBy`). */
  tool?: string;
  /** How much there is for and against it besides what lies on the one who makes it. */
  better?: number;
  worse?: number;
  /**
   * What it has to come to, where that is known, and the English name of what it is made for or against, and of whose.
   */
  dc?: number;
  name?: string;
  at?: string;
  /** What it is made to do, for what helps with that alone (see `BoonGiven.checksTo`). */
  to?: 'climb' | 'swim';
  /** Whether it is made by one who would escape a grapple, for what eases that. */
  grappled?: boolean;
  /** What it is about, for whoever is versed in that (see `versedAt`), besides whom it is made at. */
  about?: readonly VersedAbout[];
}

/** How somebody rolls an ability check and what they add, by everything that bears on it. */
export function checkOddsOf(
  battle: Battle,
  fighter: Fighter,
  { ability, skill, plus, isBare, better = 0, worse, at, tool, to, about = [] }: CheckAsked
): { mode: RollMode; bonus: number } {
  const half = isBare ? halfSkillOf(fighter.creature, ability, skill) : 0;
  const versed = versedAt(fighter.creature, [...about, ...aboutOf(battle, at)], { ability, skill });
  const own = plus ?? checkBonusOf(fighter, ability, skill) + versed.more;
  const eases = to ? boonsAbout(battle, fighter).filter(({ checksTo }) => checksTo?.to.includes(to)) : [];
  const eased = eases.reduce((sum, { checksTo }) => sum + (checksTo?.plus ?? 0), 0);
  const bonus = own + half + eased + skillBoonOf(battle, fighter, skill) - wornBy(battle, fighter).d20;
  return {
    mode: checkModeOf(
      battle,
      fighter,
      ability,
      better +
        [
          readsThoughts(battle, fighter, skill, at),
          isHelpedWith(fighter, tool),
          versed.better,
          eases.some(({ checksTo }) => checksTo?.better),
        ].filter(Boolean).length,
      (worse ?? 0) + (isHardToRead(battle, skill, at) ? 1 : 0),
      skill
    ),
    bonus,
  };
}

/** What a check made at somebody is about that some are versed in. */
function aboutOf(battle: Battle, at: string | undefined): VersedAbout[] {
  const target = at === undefined ? undefined : fighterOf(battle, at);
  return target?.creature.type === 'dragon' ? ['dragons'] : [];
}

/** Whether somebody is helped at the next check it makes with a tool (see `assist`). */
function isHelpedWith(fighter: Fighter, tool: string | undefined): boolean {
  return tool !== undefined && boonsOf(fighter).some(({ checksWellAt }) => checksWellAt?.includes(tool) === true);
}

/**
 * What the boons about somebody add to a check made with a skill, and the banes take off it: the most any of them does,
 * the same one never twice.
 */
function skillBoonOf(battle: Battle, fighter: Fighter, skill: string | undefined): number {
  if (!skill) return 0;
  const about = boonsAbout(battle, fighter);
  const given = about.map(({ checks }) => checks?.[skill] ?? 0);
  const inDim = about.map(({ checksInDim }) => checksInDim?.[skill] ?? 0);
  const more = Math.max(...inDim) > 0 && !isInBrightLight(battle, fighter) ? Math.max(...inDim) : 0;
  return Math.max(0, ...given) + Math.min(0, ...given) + more;
}

/**
 * An ability check rolled (see `checkOddsOf`), with the dice of the boons that bear on checks, those for one used up,
 * and all that is done about it once it has come up (see `afterTest`).
 */
export function rollCheck(battle: Battle, fighter: Fighter, as: CheckAsked, draw: Draw): RollShown {
  const asked = asAble(battle, fighter, as);
  const { ability, skill, tool, isTrained, dc, name, at } = asked;
  const { mode: asIs, bonus } = checkOddsOf(battle, fighter, asked);
  const modeWith = (more: 0 | 1): RollMode =>
    more > 0 ? checkOddsOf(battle, fighter, { ...asked, better: (asked.better ?? 0) + more }).mode : asIs;
  const { mode, aids } = easedForRoll(battle, fighter, askedAbout(fighter, asked), modeWith, draw, asked);
  const rolled = againByLuck(fighter, mode, rollD20(mode, draw), draw);
  const { sum, told } = boonDice(fighter, 'check', draw, undefined, skill);
  const isAbout = ({ checksWellAt = [] }: BoonGiven): boolean =>
    [skill, tool].some((one) => one !== undefined && checksWellAt.includes(one));
  fighter.effects = fighter.effects.filter(
    ({ boon }) => !(boon?.once === true && (bearsOn(boon, 'check', skill) || isAbout(boon)))
  );
  const about = { kind: 'check', ability, skill, dc, name, at } as const;
  const least = leastOf(fighter, { ...about, isTrained });
  const test = { ...about, least, mode, rolled, added: bonus + sum, ...told, ...(aids ? { aids } : {}) };
  return afterTest(battle, fighter, test, draw).roll;
}

/** What somebody is asked about a check it is about to roll. */
function askedAbout({ id }: Fighter, { ability, skill, name, at }: CheckAsked): AskAbout {
  return {
    is: 'check',
    who: id,
    ability,
    ...(skill === undefined ? {} : { skill }),
    ...(name === undefined ? {} : { name }),
    ...(at === undefined ? {} : { at }),
  };
}

/** The chance an ability check of somebody's comes to a number, or past it. */
export function chanceOfCheck(battle: Battle, fighter: Fighter, as: CheckAsked, dc: number): number {
  const asked = asAble(battle, fighter, as);
  const { mode, bonus } = checkOddsOf(battle, fighter, asked);
  const added = bonus + boonAverage(fighter, 'check', undefined, asked.skill);
  return isSureBy(leastOf(fighter, { kind: 'check', ...asked }), added, dc) ? 1 : chanceOfFace(dc - added, mode);
}

/** The ability somebody casts by, intelligence for one who casts nothing. */
export function castingAbilityOf({ creature: { actions } }: Fighter): Ability {
  for (const action of actions ?? []) if (action.kind === 'spells' && action.ability) return action.ability;
  return 'int';
}

/**
 * An ability check of a caster's spellcasting ability, with the modifier it casts by, against a number, as ending or
 * stopping a spell of a higher level than the one cast asks: told as a save is, marked as a check.
 */
export function rollCastingCheck(
  battle: Battle,
  caster: Fighter,
  plus: number,
  dc: number,
  name: string,
  draw: Draw
): { beat: Beat; made: boolean } {
  const ability = castingAbilityOf(caster);
  const roll = rollCheck(battle, caster, { ability, plus, isBare: true, dc, name }, draw);
  const made = roll.total >= dc;
  return { made, beat: { is: 'save', who: caster.id, name, ability, dc, roll, made, check: true } };
}

/** The skill a contest that goes by those is rolled with, by the ability it is rolled by (see `SaveAsked.skilled`). */
export function skillOf(ability: Ability): string | undefined {
  return ability === 'str' ? 'athletics' : ability === 'dex' ? 'acrobatics' : undefined;
}

/**
 * The check the one who forces a contest makes of another, and who that is, where it is anybody: that of the hand it
 * rolls for, where it does (see `handCheckOf`).
 */
function contestedBy(
  battle: Battle,
  { by, contestBy, contestHand }: SaveAgainst,
  plus: number,
  against: Fighter
): [Fighter | undefined, CheckAsked] {
  const caster = by === undefined ? undefined : fighterOf(battle, by);
  const ofHand = contestHand && handCheckOf(contestHand, against);
  if (ofHand) return [caster, ofHand];
  const ability = contestBy ?? (caster ? castingAbilityOf(caster) : 'int');
  return [caster, { ability, plus, isBare: contestBy === undefined }];
}

/**
 * The check a creature makes to hold out in a contest: the better in a saddle that holds it fast, where it would come off
 * its mount for losing it.
 */
function holdingOut(battle: Battle, fighter: Fighter, ability: Ability, against: SaveAgainst): CheckAsked {
  return {
    ability,
    ...(against.skilled ? { skill: skillOf(ability) } : {}),
    ...(against.unseats && sitsFast(battle, fighter) ? { better: 1 } : {}),
  };
}

/** The chance a creature holds out in a contest it is asked for in place of a save (see `rollContest`). */
export function contestOdds(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  against: SaveAgainst,
  plus: number
): number {
  const [caster, asked] = contestedBy(battle, against, plus, fighter);
  const casting = caster ? checkOddsOf(battle, caster, asked) : { mode: 'plain' as const, bonus: plus };
  const own = holdingOut(battle, fighter, ability, against);
  let odds = 0;
  for (let face = 1; face <= 20; face++) {
    const comes = chanceOfFace(face, casting.mode) - chanceOfFace(face + 1, casting.mode);
    odds += comes * chanceOfCheck(battle, fighter, own, face + casting.bonus);
  }
  return odds;
}

/**
 * A contest asked for in place of a save (see `Spell.contested`): the one who forces it rolls a check of the ability it
 * casts by, or of that a blow of its asks by, adding the modifier of that, and the creature one of the ability of the
 * save, which holds out where its total is as high, things standing as they were then. Nothing that helps a save helps
 * it, a check being no save. It is told as the creature's check, against the other's total, with the other's roll.
 */
export function rollContest(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  against: SaveAgainst,
  plus: number,
  draw: Draw
): { made: boolean; by: number; beat: Beat } {
  const [caster, asked] = contestedBy(battle, against, plus, fighter);
  const alone = (): RollShown => {
    const { faces, face } = rollD20('plain', draw);
    return { faces, mode: 'plain', bonus: plus, total: face + plus };
  };
  const { name } = against;
  const mine = caster ? rollCheck(battle, caster, { ...asked, name, at: fighter.id }, draw) : alone();
  const dc = mine.total;
  const own = { ...holdingOut(battle, fighter, ability, against), dc, name, at: against.by };
  const roll = rollCheck(battle, fighter, own, draw);
  const made = roll.total >= dc;
  const contest = { by: against.by ?? fighter.id, roll: mine };
  return {
    made,
    by: dc - roll.total,
    beat: { is: 'save', who: fighter.id, name, ability, dc, roll, made, check: true, contest },
  };
}
