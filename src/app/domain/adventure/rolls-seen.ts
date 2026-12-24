import type { BattleScene } from '@axe/domain/adventure/beat-look';
import type { Beat, RollShown } from '@axe/domain/rules5e/battle';
import { DEATH_SAVE_DC } from '@axe/domain/rules5e/battle-rolls';
import type { InitiativeRoll } from '@axe/domain/rules5e/initiative';
import type { Ability, DamageKind } from '@axe/domain/rules5e/rules-data';
import type { DiceThrown, RollMode } from '@axe/domain/rules5e/rules-dice';

/** What dice are rolled for. */
export type RollFor =
  | 'attack'
  | 'save'
  | 'death'
  | 'disarm'
  | 'unlock'
  | 'pocket'
  | 'burst'
  | 'hide'
  | 'search'
  | 'study'
  | 'wild'
  | 'force'
  | 'initiative'
  | 'harm'
  | 'heal'
  | 'shield'
  | 'wander';

/** What became of a roll against a difficulty, a telling blow and a fumble among them. */
export type RollCame = 'hit' | 'miss' | 'crit' | 'fumble' | 'made' | 'failed';

/** One die of a roll: the face it came up as, and whether it counts for nothing or is taken away. */
export interface DieSeen {
  readonly sides: number;
  readonly face: number;
  readonly as?: 'idle' | 'less';
}

/** The dice somebody rolled for something, and what they came to. */
export interface RollSeen {
  readonly who: string;
  readonly to: RollFor;
  /** The name of the deed, spell or trap it was rolled for. */
  readonly name: string;
  /** Whom it was rolled at, where that is one other than whoever rolled. */
  readonly at?: string;
  readonly dice: readonly DieSeen[];
  readonly plus: number;
  readonly total: number;
  /** What it had to come to: an armour class, or a difficulty. */
  readonly against?: number;
  readonly came?: RollCame;
  /** What a save was made with. */
  readonly ability?: Ability;
  /** The kinds of harm the dice did. */
  readonly types?: readonly DamageKind[];
}

/** Part of a thing done in a fight: the dice rolled in it, and what is known once they have come to rest. */
export interface RolledPart {
  /** What is rolled to see whether it comes off, by one or by everybody it catches at once. */
  readonly tests: readonly RollSeen[];
  /** What is rolled for how much comes of it. */
  readonly sums: readonly RollSeen[];
  readonly beats: readonly Beat[];
}

/** The dice rolled for one thing, and where in what came of a deed the first and the last of them are. */
interface Rolling {
  readonly key: unknown;
  readonly isTest: boolean;
  readonly rolls: RollSeen[];
  readonly from: number;
  to: number;
}

/**
 * Parts a thing done in a fight by the dice rolled in it, for each lot of them to be seen to fall before
 * what they came to is.
 *
 * The first part is the deed itself: what it was rolled to come off by, the dice of what it did, and all
 * there is to know up to the next roll. Whatever was rolled for after that, such as a save against what a
 * bite carries, is a part of its own. Everybody who saves from one thing rolls at once, and the dice of what
 * it does to them all are thrown the once; a spell that throws some for each throws them all together.
 */
export function rolledPartsOf({ head, then }: BattleScene): RolledPart[] {
  const left = rollingIn(head, then);
  const isBroad = head.is === 'use' || head.is === 'sprung' || head.is === 'beholds';
  const parts: RolledPart[] = [];
  let at = 0;
  do {
    const isFirst = parts.length < 1;
    const tests = left[0]?.isTest && (!isFirst || isBroad || left[0].from < 0) ? left.splice(0, 1) : [];
    const sums = left[0] && !left[0].isTest ? left.splice(0, 1) : [];
    if (isFirst && isBroad && sums.length > 0) sums.push(...takenFrom(left, (one) => isAlike(one, sums[0])));
    const last = Math.max(-1, ...[...tests, ...sums].map(({ to }) => to));
    const amid = takenFrom(left, ({ from }) => from <= last);
    const until = left[0]?.from ?? then.length;
    parts.push({ tests: rollsIn(tests), sums: rollsIn(sums), beats: then.slice(at, until) });
    for (const one of amid) {
      const rolls = rollsIn([one]);
      parts.push({ tests: one.isTest ? rolls : [], sums: one.isTest ? [] : rolls, beats: [] });
    }
    at = until;
  } while (left.length > 0);
  return parts;
}

/** Every lot of dice rolled in a deed and what came of it, in the order the first of each was. */
function rollingIn(head: Beat, then: readonly Beat[]): Rolling[] {
  const rolling: Rolling[] = [];
  [head, ...then].forEach((beat, index) => {
    const roll = rollOf(beat, head);
    if (!roll) return;
    const { key, isTest, seen } = roll;
    const at = index - 1;
    const known = rolling.find((one) => one.key === key && !(isTest && one.rolls.some(({ who }) => who === seen.who)));
    if (!known) {
      rolling.push({ key, isTest, rolls: [seen], from: at, to: at });
      return;
    }
    known.to = at;
    if (isTest) known.rolls.push(seen);
    else known.rolls[0] = amongAll(known.rolls[0]);
  });
  return rolling;
}

/** Whether two lots of dice are both what one deed came to, thrown for each it came to. */
function isAlike(one: Rolling, other: Rolling): boolean {
  const [a, b] = [one.rolls[0], other.rolls[0]];
  return !one.isTest && a.to === b.to && a.who === b.who && a.name === b.name;
}

function takenFrom(left: Rolling[], isTaken: (one: Rolling) => boolean): Rolling[] {
  const taken = left.filter(isTaken);
  left.splice(0, left.length, ...left.filter((one) => !taken.includes(one)));
  return taken;
}

function rollsIn(rolling: readonly Rolling[]): RollSeen[] {
  return rolling.flatMap(({ rolls }) => rolls);
}

/** Somebody's roll for when they act. */
export function initiativeSeen({ who, faces, mode, bonus, total }: InitiativeRoll): RollSeen {
  return { who, to: 'initiative', name: '', dice: d20sOf(faces, mode), plus: bonus, total };
}

/** The hit dice somebody spends at a rest. */
export function restSeen(who: string, ...thrown: readonly DiceThrown[]): RollSeen {
  return sumSeen('heal', who, who, '', thrown);
}

function rollOf(beat: Beat, head: Beat): { key: unknown; isTest: boolean; seen: RollSeen } | null {
  const test = (seen: RollSeen, key: unknown = beat): { key: unknown; isTest: boolean; seen: RollSeen } => ({
    key,
    isTest: true,
    seen,
  });
  switch (beat.is) {
    case 'attack': {
      const { who, name, target, roll, ac, hit, crit } = beat;
      const missed = isFumble(roll) ? 'fumble' : 'miss';
      const came = crit ? 'crit' : hit ? 'hit' : missed;
      return test({ ...testSeen(who, 'attack', name, roll), ...atOther(who, target), against: ac, came });
    }
    case 'save': {
      const { who, name, ability, dc, roll, made } = beat;
      const seen = { ...testSeen(who, 'save', name, roll), ability, against: dc, came: cameOf(made) };
      return test(seen, `${name}/${ability}/${dc}`);
    }
    case 'deathSave': {
      const { who, roll, made } = beat;
      if (!roll) return null;
      return test({ ...testSeen(who, 'death', '', roll), against: DEATH_SAVE_DC, came: cameOf(made) });
    }
    case 'disarm': {
      const { who, name, by, dc, roll, made } = beat;
      const to = by === 'hold-back' || by === 'pry' ? 'force' : 'disarm';
      return roll ? test({ ...testSeen(who, to, name, roll), against: dc, came: cameOf(made) }) : null;
    }
    case 'unlock': {
      const { who, dc, roll, made } = beat;
      return test({ ...testSeen(who, 'unlock', '', roll), against: dc, came: cameOf(made) });
    }
    case 'picksPocket': {
      const { who, dc, roll, made } = beat;
      return test({ ...testSeen(who, 'pocket', '', roll), against: dc, came: cameOf(made) });
    }
    case 'travels': {
      const { who, name, dc, roll, made } = beat;
      return test({ ...testSeen(who, 'wild', name, roll), against: dc, came: cameOf(made) });
    }
    case 'burst': {
      const { who, dc, roll, made } = beat;
      return roll ? test({ ...testSeen(who, 'burst', '', roll), against: dc, came: cameOf(made) }) : null;
    }
    case 'hide': {
      const { who, roll, dc, failed } = beat;
      if (!roll) return null;
      const seen = testSeen(who, 'hide', head.is === 'use' ? head.name : '', roll);
      return test(dc === undefined ? seen : { ...seen, against: dc, came: cameOf(!failed) });
    }
    case 'search':
      return test(testSeen(beat.who, beat.by ? 'study' : 'search', '', beat.roll));
    case 'hurt': {
      if (!beat.thrown) return null;
      const types = [...new Set(beat.parts.map(({ type }) => type))];
      const seen = { ...sumSeen('harm', beat.by ?? head.who, beat.who, beat.name, beat.thrown), types };
      return { key: beat.thrown[0].faces, isTest: false, seen };
    }
    case 'heal':
    case 'shielded': {
      if (!beat.thrown) return null;
      const isHeal = beat.is === 'heal';
      const by = (isHeal ? beat.by : undefined) ?? head.who;
      const name = isHeal ? beat.name : ('name' in head && head.name) || '';
      const seen = sumSeen(isHeal ? 'heal' : 'shield', by, beat.who, name, beat.thrown);
      return { key: beat.thrown[0].faces, isTest: false, seen };
    }
    default:
      return null;
  }
}

/** A roll of a d20, with whatever is laid on somebody rolled along with it. */
function testSeen(
  who: string,
  to: RollFor,
  name: string,
  { faces, mode, bonus, total, boons = [] }: RollShown
): RollSeen {
  const laid = boons.flatMap(({ sides, faces: each, less }) =>
    each.map((face): DieSeen => ({ sides, face, ...(less ? { as: 'less' } : {}) }))
  );
  return { who, to, name, dice: [...d20sOf(faces, mode), ...laid], plus: bonus - sumOfDice(laid), total };
}

/** The d20s of a roll, the one of two that does not count among them. */
function d20sOf(faces: readonly number[], mode: RollMode): DieSeen[] {
  const counts = faces.indexOf(mode === 'disadvantage' ? Math.min(...faces) : Math.max(...faces));
  return faces.map((face, at): DieSeen => ({ sides: 20, face, ...(at === counts ? {} : { as: 'idle' }) }));
}

function sumSeen(to: RollFor, who: string, whom: string, name: string, thrown: readonly DiceThrown[]): RollSeen {
  const dice = thrown.flatMap(({ sides, faces }) => faces.map((face): DieSeen => ({ sides, face })));
  const plus = thrown.reduce((sum, one) => sum + one.plus, 0);
  return { who, to, name, ...atOther(who, whom), dice, plus, total: Math.max(0, sumOfDice(dice) + plus) };
}

/** A roll that came to more than one, which is at none of them more than at the rest. */
function amongAll(seen: RollSeen): RollSeen {
  return { ...seen, at: undefined };
}

function sumOfDice(dice: readonly DieSeen[]): number {
  return dice.reduce((sum, { face, as }) => sum + (as === 'idle' ? 0 : as === 'less' ? -face : face), 0);
}

function atOther(who: string, whom: string): Pick<RollSeen, 'at'> {
  return who === whom ? {} : { at: whom };
}

function cameOf(made: boolean): RollCame {
  return made ? 'made' : 'failed';
}

function isFumble({ faces, mode }: RollShown): boolean {
  return (mode === 'disadvantage' ? Math.min(...faces) : Math.max(...faces)) === 1;
}
