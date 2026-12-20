import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, foesOf, friendsOf, homeOf, isDown, isUp, othersAbout } from '@axe/domain/rules5e/battle';
import {
  coverBetween,
  FEET_A_CELL,
  feetBetween,
  Footing,
  footprintOf,
  hasLine,
  isThrownArea,
  Reach,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';
import { chanceToHit, chanceToSave, modeOfBlow, rangeOfBlow, type SaveAgainst } from '@axe/domain/rules5e/battle-rolls';
import {
  Aim,
  areaOfSpell,
  areaReachOf,
  attackOfSpell,
  castsMagic,
  caughtIn,
  choosesWhom,
  isMagical,
  isOfKind,
  isPotent,
  mayPutAreaAt,
  rangeOfSpell,
  scaled,
  SpellCast,
  takesHoldOf,
  throwsTwice,
  Use,
} from '@axe/domain/rules5e/blows';
import {
  armourOf,
  canAct,
  feetLeft,
  hasBoon,
  hasCondition,
  isCharmedBy,
  speedOf,
  traitOf,
} from '@axe/domain/rules5e/conditions';
import { againstOf, averageHarm, isKilledOutright, isProofAgainst } from '@axe/domain/rules5e/harm';
import type {
  AttackAction,
  BoonGiven,
  ConditionName,
  EffectArea,
  HitEffect,
  SaveAsked,
} from '@axe/domain/rules5e/rules-data';
import { averageOf, Draw } from '@axe/domain/rules5e/rules-dice';
import { worthOfShape } from '@axe/domain/rules5e/shapes';
import {
  type Blast,
  blastAsked,
  blastsFrom,
  calledSnare,
  isFiery,
  kegsInReach,
  standingOn,
} from '@axe/domain/rules5e/snares';
import { cellsOfStanding, shiftReachOf, whereShifted } from '@axe/domain/rules5e/standing-spells';
import { calledBy, harmARound, hasCalled, roomFor } from '@axe/domain/rules5e/summons';
import { actionNamed, doPlain, healingOf, holdOn, perform, standUp, usesOf } from '@axe/domain/rules5e/uses';
import { blowInPassing, reachFor, walk } from '@axe/domain/rules5e/walking';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** What a creature cares for when it picks whom to turn on. */
export interface Temper {
  /** How much it goes for whoever is nearest. */
  nearest: number;
  /** How much it goes for the wounded and the thinly armoured. */
  cunning: number;
  /** Whether it keeps its distance, having a way to strike from one. */
  keepsAway: boolean;
}

/** The temper of a creature, by how clever it is and by what it strikes with. */
export function temperOf(fighter: Fighter): Temper {
  const { creature } = fighter;
  const wits = creature.scores[3];
  const worth = (far: boolean): number =>
    Math.max(
      0,
      ...(creature.actions ?? [])
        .filter((one): one is AttackAction => one.kind === 'attack')
        .filter((one) => (far ? one.to !== 'melee' : one.to !== 'ranged'))
        .map((one) => (one.hit?.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0))
    );
  const casts = (creature.actions ?? []).some((one) => one.kind === 'spells' && (one.slots || one.dc));
  const slips =
    traitOf(fighter, 'nimbleEscape') !== undefined || (creature.bonus ?? []).some((one) => one.kind === 'slip');
  return {
    nearest: wits <= 3 ? 0.5 : wits < 8 ? 0.25 : 0.1,
    cunning: wits >= 13 ? 0.6 : wits >= 10 ? 0.4 : wits >= 7 ? 0.15 : 0,
    keepsAway: worth(true) > 0 && (worth(true) > worth(false) * 1.2 || casts || (slips && wits >= 8)),
  };
}

/** Something worth doing: where to stand, what to do there, and whom to do it to. */
export interface Plan {
  use: Use;
  aim: Aim;
  cell: number;
  worth: number;
}

/** How much of a creature's fight a condition takes out of it, out of one. */
const GRAVITY: Readonly<Record<ConditionName, number>> = {
  blinded: 0.45,
  charmed: 0.35,
  deafened: 0,
  exhaustion: 0.15,
  frightened: 0.35,
  grappled: 0.2,
  incapacitated: 0.8,
  invisible: 0,
  paralyzed: 1,
  petrified: 1.2,
  poisoned: 0.3,
  prone: 0.2,
  restrained: 0.45,
  stunned: 0.95,
  unconscious: 1,
};

/** What taking a creature out of a fight is worth, in hit points. */
function weightOf(target: Fighter): number {
  return Math.min(40, 4 + target.maxHp * 0.35);
}

function worthOfEffect(battle: Battle, effect: HitEffect | undefined, source: Fighter, target: Fighter): number {
  if (!effect) return 0;
  let share = 0;
  for (const { is } of effect.conditions ?? []) {
    if (!hasCondition(target, is) && !isProofAgainst(battle, target, is, source.id))
      share = Math.max(share, GRAVITY[is]);
  }
  if (effect.loses) share = Math.max(share, effect.loses === 'turn' ? 0.5 : 0.4);
  if (effect.gone) share = Math.max(share, 0.9);
  if (effect.sways && target.home === undefined && !isProofAgainst(battle, target, 'charmed', source.id)) {
    share = Math.max(share, 1.5);
  }
  if (effect.slowed || (effect.push ?? 0) !== 0) share += 0.05;
  const later = (effect.later?.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0);
  return share * weightOf(target) + later + (effect.gives ? worthOfBane(effect.gives) : 0);
}

function worthOfBane(bane: BoonGiven): number {
  if (bane.addled) return 8;
  if (bane.attacksBadly || bane.weak || bane.easyToHit) return 4;
  if (bane.rolls?.startsWith('-') || (bane.ac ?? 0) < 0) return 3.5;
  return 1;
}

/** Harm turned into worth: no more than there is to take, and half as much again for an end to it. */
function worthOfHarm(target: Fighter, harm: number): number {
  const left = target.hp + target.tempHp;
  return harm >= left ? left * 1.5 + 2 : harm;
}

/** Looks a fighter over from a cell it does not stand on. */
export function standingAt<T>(fighter: Fighter, cell: number, look: () => T): T {
  const { at } = fighter;
  fighter.at = cell;
  try {
    return look();
  } finally {
    fighter.at = at;
  }
}

/** What an attack does on the average, and how likely it is to. */
export interface Outlook {
  chance: number;
  harm: number;
  /** Whether it reaches at all from where the attacker stands. */
  reaches: boolean;
  cover: 0 | 2 | 5;
}

/** What an attack has to look forward to, from where the attacker stands. */
export function outlookOf(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  target: Fighter,
  more: { magical?: boolean; plus?: number } = {}
): Outlook {
  const none: Outlook = { chance: 0, harm: 0, reaches: false, cover: 0 };
  const range = rangeOfBlow(action, feetBetween(battle.ground.grid, attacker, target));
  if (!range || !hasLine(battle.ground, attacker, target)) return none;
  const cover = coverBetween(battle.ground, attacker, target);
  const mode = modeOfBlow(battle, attacker, target, range);
  const chance = chanceToHit(attacker, action.bonus, armourOf(target) + cover, mode);
  const magical = more.magical === true || isMagical(attacker, action);
  const harm = averageHarm(battle, action.hit ?? {}, attacker, target, {
    advantage: mode === 'advantage',
    far: range.far,
    run: attacker.spent.run,
    magical,
    plus: more.plus,
    twice: throwsTwice(attacker, more.magical === true),
  });
  const sneak = traitOf(attacker, 'sneakAttack');
  const sneaks =
    sneak?.dice !== undefined &&
    !attacker.spent.sneaked &&
    mode !== 'disadvantage' &&
    (mode === 'advantage' ||
      friendsOf(battle, attacker).some((one) => canAct(one) && feetBetween(battle.ground.grid, one, target) <= 5));
  return { chance, harm: harm + (sneaks && sneak?.dice ? averageOf(sneak.dice) : 0), reaches: true, cover };
}

/** What a save somebody is asked for has to look forward to. */
export function saveOutlook(
  battle: Battle,
  source: Fighter,
  asked: SaveAsked,
  target: Fighter,
  dc: number,
  against: SaveAgainst,
  plus = 0
): { fails: number; harm: number } {
  const fails = 1 - chanceToSave(battle, target, asked.save, dc, against);
  const full = averageHarm(battle, asked.fail ?? {}, source, target, { magical: true, plus });
  const both = averageHarm(battle, asked.both ?? {}, source, target, { magical: true });
  return { fails, harm: full * fails + (asked.half ? full * 0.5 * (1 - fails) : 0) + both };
}

function worthOfBlow(
  battle: Battle,
  attacker: Fighter,
  action: AttackAction,
  target: Fighter,
  temper: Temper,
  more: { magical?: boolean; plus?: number; grazes?: boolean } = {}
): number {
  if (isCharmedBy(attacker, target)) return 0;
  const outlook = outlookOf(battle, attacker, action, target, more);
  if (!outlook.reaches || outlook.chance <= 0) return 0;
  let worth =
    outlook.chance * (worthOfHarm(target, outlook.harm) + worthOfEffect(battle, action.hit, attacker, target));
  if (more.grazes) worth += ((1 - outlook.chance) * outlook.harm) / 2;
  const { then } = action;
  if (then && !then.spares?.some((kind) => isOfKind(target, kind))) {
    const save = saveOutlook(battle, attacker, then, target, then.dc ?? 10, againstOf(then, action));
    worth += outlook.chance * (save.harm + save.fails * worthOfEffect(battle, then.fail, attacker, target));
  }
  return worth * likingFor(battle, attacker, target, temper);
}

/** How much a creature would sooner turn on one enemy than another. */
function likingFor(battle: Battle, fighter: Fighter, target: Fighter, temper: Temper): number {
  const feet = feetBetween(battle.ground.grid, fighter, target);
  const wounded = 1 - target.hp / Math.max(1, target.maxHp);
  const thin = armourOf(target) <= 13 ? 0.25 : 0;
  const holds = target.holding ? 0.35 : 0;
  return 1 + temper.cunning * (wounded + thin + holds) - Math.min(0.4, (temper.nearest * feet) / 60);
}

function worthOfSaves(
  battle: Battle,
  source: Fighter,
  asked: SaveAsked,
  targets: readonly Fighter[],
  dc: number,
  against: SaveAgainst,
  temper: Temper,
  plus = 0
): number {
  let worth = 0;
  for (const target of targets) {
    if (!isUp(target)) continue;
    const { fails, harm } = saveOutlook(battle, source, asked, target, dc, against, plus);
    const one =
      asked.fail && isKilledOutright(asked.fail, target)
        ? fails * worthOfHarm(target, target.hp + target.tempHp)
        : worthOfHarm(target, harm) + fails * worthOfEffect(battle, asked.fail, source, target);
    if (target.side === source.side) worth -= one * 1.3;
    else worth += one * likingFor(battle, source, target, temper);
  }
  return worth;
}

interface Looked {
  worth: number;
  aim: Aim;
}

const NOTHING: Looked = { worth: 0, aim: {} };

/** The best a use comes to from where the fighter stands, whom it is best turned on found with it. */
export function bestAim(battle: Battle, fighter: Fighter, use: Use, temper: Temper): Looked {
  const { action, cast, standing } = use;
  const foes = foesOf(battle, fighter);
  if (cast && !standing) return bestCast(battle, fighter, cast, temper);
  if (standing?.at !== undefined && action.kind === 'attack') {
    const spell = cast?.spell;
    const reach = (spell?.stays?.speed ?? 20) + 5;
    const from = { at: standing.at, span: 1 };
    return pickOne(foes, (target) => {
      if (feetBetween(battle.ground.grid, from, target) > reach || !hasLine(battle.ground, from, target)) return 0;
      const plus = spell?.plusAbility ? (cast?.plus ?? 0) : 0;
      return worthOfBlow(battle, fighter, { ...action, reach: 1000 }, target, temper, { magical: true, plus });
    });
  }
  switch (action.kind) {
    case 'attack':
      return pickOne(foes, (target) => worthOfBlow(battle, fighter, action, target, temper));
    case 'save': {
      const against = againstOf(action, action);
      if (action.keg) return bestKeg(battle, fighter, temper);
      if (action.area)
        return bestArea(
          battle,
          fighter,
          action.area,
          action,
          action.dc,
          against,
          temper,
          0,
          action.choosy === true,
          standing
        );
      const within = foes.filter(
        (one) =>
          feetBetween(battle.ground.grid, fighter, one) <= (action.range ?? 5) &&
          hasLine(battle.ground, fighter, one) &&
          (action.needs !== 'grappled' || hasCondition(one, 'grappled')) &&
          !action.spares?.some((kind) => isOfKind(one, kind))
      );
      return pickSeveral(within, action.targets ?? 1, (one) =>
        worthOfSaves(battle, fighter, action, [one], action.dc, against, temper)
      );
    }
    case 'shift':
      return standing ? bestShift(battle, fighter, standing, temper) : NOTHING;
    case 'multi': {
      let worth = 0;
      let aim: Aim = {};
      for (const { times, of } of use.steps ?? action.steps) {
        let best = NOTHING;
        for (const name of of) {
          const found = actionNamed(fighter, name);
          if (!found || found.kind === 'multi') continue;
          const uses: Use[] =
            found.kind === 'spells'
              ? usesOf(battle, fighter, 'action').filter((one) => one.action === found)
              : [{ ...use, action: found }];
          for (const one of uses) {
            const looked = bestAim(battle, fighter, { ...one, steps: undefined }, temper);
            if (looked.worth > best.worth) best = looked;
          }
        }
        worth += best.worth * times;
        if (!aim.targets && best.aim.targets) aim = best.aim;
      }
      return { worth, aim };
    }
    case 'heal': {
      const amount = averageOf(action.dice ?? '1');
      const whom = [
        ...(action.on === 'others' ? [] : [fighter]),
        ...(action.on === 'self' ? [] : alliesToHelp(battle, fighter)),
      ];
      const thrift = action.pouch ? amount * 0.15 : 0;
      return pickOne(
        whom.filter((one) => feetBetween(battle.ground.grid, fighter, one) <= Math.max(5, action.range ?? 5)),
        (one) =>
          healingOf(battle, fighter, action, one, amount).reduce(
            (sum, share) => sum + worthOfHealing(share.target, share.amount),
            -thrift
          )
      );
    }
    case 'surge':
      return { worth: foes.some((one) => feetBetween(battle.ground.grid, fighter, one) <= 5) ? 12 : 0, aim: {} };
    case 'gives': {
      if (action.gives?.attacksWell) return { worth: wantsAim(battle, fighter, temper) ? 3 : 0, aim: {} };
      if (action.gives?.rolls && action.range !== undefined) {
        const inReach = (one: Fighter): boolean =>
          feetBetween(battle.ground.grid, fighter, one) <= action.range! && isUp(one);
        const lacks = (one: Fighter): boolean => !one.effects.some((effect) => effect.name === action.name);
        return pickOne(alliesToHelp(battle, fighter).filter(inReach).filter(lacks), () => (foes.length > 0 ? 4 : 0));
      }
      if (action.gives?.hits && action.range === undefined) {
        const has = fighter.effects.some((one) => one.name === action.name);
        return { worth: has || foes.length === 0 ? 0 : 8, aim: { targets: [fighter.id] } };
      }
      const beset = foes.some((one) => feetBetween(battle.ground.grid, one, fighter) <= 5);
      const has = action.gives?.conditions?.every((one) => hasCondition(fighter, one)) ?? false;
      return { worth: has || beset || foes.length === 0 ? 0 : 3, aim: { targets: [fighter.id] } };
    }
    default:
      return NOTHING;
  }
}

/** How many blows a mark laid on somebody is reckoned to tell on, as one chooses whether to lay it. */
const MARK_BLOWS = 3;

/** Whether a steady hand would tell: a target in reach already, and nothing yet to make it easy. */
function wantsAim(battle: Battle, fighter: Fighter, temper: Temper): boolean {
  if (fighter.spent.feet > 0 || fighter.spent.action) return false;
  const blows = (fighter.creature.actions ?? []).filter((one): one is AttackAction => one.kind === 'attack');
  return foesOf(battle, fighter).some((foe) =>
    blows.some((blow) => {
      const range = rangeOfBlow(blow, feetBetween(battle.ground.grid, fighter, foe));
      if (!range || modeOfBlow(battle, fighter, foe, range) === 'advantage') return false;
      return worthOfBlow(battle, fighter, blow, foe, temper) > 0;
    })
  );
}

/** Everybody of a fighter's side who may be healed, those lying down among them. */
function alliesToHelp(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.fighters.filter(
    (one) => one.side === fighter.side && one.id !== fighter.id && (isUp(one) || isDown(one)) && !one.idle
  );
}

function worthOfHealing(target: Fighter, amount: number): number {
  const missing = target.maxHp - target.hp;
  if (isDown(target)) return 14 + Math.min(missing, amount);
  if (target.hp * 2 > target.maxHp) return 0;
  return Math.min(missing, amount) * (target.hp * 4 <= target.maxHp ? 1.3 : 0.8);
}

function pickOne(targets: readonly Fighter[], worthOf: (target: Fighter) => number): Looked {
  let best = NOTHING;
  for (const target of targets) {
    const worth = worthOf(target);
    if (worth > best.worth) best = { worth, aim: { targets: [target.id] } };
  }
  return best;
}

function pickSeveral(targets: readonly Fighter[], most: number, worthOf: (target: Fighter) => number): Looked {
  const ranked = targets
    .map((target) => ({ id: target.id, worth: worthOf(target) }))
    .filter(({ worth }) => worth > 0)
    .sort((a, b) => b.worth - a.worth)
    .slice(0, most);
  return { worth: ranked.reduce((sum, { worth }) => sum + worth, 0), aim: { targets: ranked.map(({ id }) => id) } };
}

function bestArea(
  battle: Battle,
  fighter: Fighter,
  area: EffectArea,
  asked: SaveAsked,
  dc: number,
  against: SaveAgainst,
  temper: Temper,
  plus: number,
  foesOnly: boolean,
  standing?: StandingSpell
): Looked {
  const { grid } = battle.ground;
  const foes = foesOf(battle, fighter);
  const { from, feet } = areaReachOf(battle, fighter, area, standing);
  const near = foes.filter((one) => feetBetween(grid, from, one) <= area.size + feet + 5);
  if (near.length === 0) return NOTHING;
  let best = NOTHING;
  for (const at of aimsOf(battle, fighter, area, near, standing)) {
    const { cells, caught } = caughtIn(battle, fighter, area, at, asked, foesOnly);
    const blasts = isFiery(asked.fail) ? blastsFrom(battle, cells) : [];
    const struck = [...cells, ...blasts.flatMap((blast) => blast.cells)];
    if (!caught.some((one) => one.side !== fighter.side) || isAnyAboutOn(battle, struck)) continue;
    const own = worthOfSaves(battle, fighter, asked, caught, dc, against, temper, plus);
    const worth = own + worthOfBlasts(battle, fighter, blasts, temper);
    if (worth > best.worth) best = { worth, aim: { at, targets: caught.map((one) => one.id) } };
  }
  return best;
}

/**
 * Where what a spell left is best moved to: for those it would lie over there instead of where it lies, and
 * the save of one it rolls into on the way.
 */
function bestShift(battle: Battle, fighter: Fighter, standing: StandingSpell, temper: Temper): Looked {
  const spell = battle.spellOf(standing.spell);
  const area = spell && areaOfSpell(spell, standing.level);
  if (!spell?.save || !area || standing.centre === undefined) return NOTHING;
  const { level, dc, bonus, plus } = standing;
  const fail = scaled(fighter, { spell, known: { spell: spell.id }, level, dc, bonus, plus }).fail;
  const asked: SaveAsked = { ...spell, save: spell.save, dc, fail };
  const against = againstOf(asked, { name: spell.id, spell: true });
  const worthOf = (who: readonly Fighter[]): number => worthOfSaves(battle, fighter, asked, who, dc, against, temper);
  const worthAt = (centre: number): number => worthOf(caughtIn(battle, fighter, area, centre, spell, false).caught);
  const now = worthAt(standing.centre);
  const reach = shiftReachOf(battle, standing);
  let best = NOTHING;
  for (const cell of reach.cells) {
    const shifted = whereShifted(battle, standing, cell, reach);
    if (!shifted) continue;
    const worth = worthAt(shifted.end) - now + (shifted.rammed ? worthOf([shifted.rammed]) : 0);
    if (worth > best.worth) best = { worth, aim: { at: cell } };
  }
  return best;
}

/** The keg of powder that is best lit from where a fighter stands. */
function bestKeg(battle: Battle, fighter: Fighter, temper: Temper): Looked {
  let best = NOTHING;
  for (const { from = -1 } of kegsInReach(battle, fighter)) {
    const blasts = blastsFrom(battle, [from]);
    const struck = blasts.flatMap(({ cells }) => cells);
    if (isAnyAboutOn(battle, struck)) continue;
    const worth = worthOfBlasts(battle, fighter, blasts, temper);
    if (worth > best.worth) best = { worth, aim: { at: from } };
  }
  return best;
}

/** What kegs of powder going up come to, for the one who has them do so. */
function worthOfBlasts(battle: Battle, fighter: Fighter, blasts: readonly Blast[], temper: Temper): number {
  return blasts.reduce((sum, { keg, cells }) => {
    const asked = blastAsked(keg);
    const against = againstOf(asked, { name: calledSnare(keg.kind) });
    return sum + worthOfSaves(battle, fighter, asked, standingOn(battle, cells), asked.dc, against, temper);
  }, 0);
}

/** Whether somebody who is no part of the fight stands on one of some cells, whom an area would bring into it. */
function isAnyAboutOn({ ground, about = [] }: Battle, cells: readonly number[]): boolean {
  if (about.length < 1) return false;
  const within = new Set(cells);
  return about.some((one) => isUp(one) && footprintOf(ground.grid, one).some((cell) => within.has(cell)));
}

/**
 * Cells worth turning an area at: each enemy, half way between two of them, and beside them. What takes up a
 * space is put anywhere it would reach an enemy from, there being nobody where it stands.
 */
function aimsOf(
  battle: Battle,
  fighter: Fighter,
  area: EffectArea,
  foes: readonly Fighter[],
  standing?: StandingSpell
): number[] {
  const { grid } = battle.ground;
  if (area.shape === 'emanation' && !(area.range ?? 0)) return [fighter.at];
  const middles = foes.map((one) => ({
    col: (one.at % grid.cols) + Math.floor((one.span - 1) / 2),
    row: Math.floor(one.at / grid.cols) + Math.floor((one.span - 1) / 2),
  }));
  const found = new Set<number>();
  const add = (col: number, row: number): void => {
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return;
    found.add(row * grid.cols + col);
  };
  const thrown = isThrownArea(area);
  const around = Math.floor(area.size / FEET_A_CELL);
  const span = area.span ?? 1;
  middles.forEach((one, at) => {
    add(one.col, one.row);
    if (area.unoccupied) {
      for (let dy = 1 - span - around; dy <= around; dy++) {
        for (let dx = 1 - span - around; dx <= around; dx++) add(one.col + dx, one.row + dy);
      }
    } else if (thrown) {
      const off = Math.max(1, Math.floor(area.size / 10));
      for (const [dx, dy] of [
        [off, 0],
        [-off, 0],
        [0, off],
        [0, -off],
      ]) {
        add(one.col + dx, one.row + dy);
      }
    }
    for (const other of middles.slice(at + 1)) {
      add(Math.round((one.col + other.col) / 2), Math.round((one.row + other.row) / 2));
    }
  });
  if (!thrown) return [...found];
  return [...found].filter((cell) => mayPutAreaAt(battle, fighter, area, cell, standing));
}

/** How many rounds one called up is counted on to fight for, and how much of what it deals to land. */
const SUMMON_ROUNDS = 3;
const SUMMON_LANDS = 0.6;
/** How many rounds an enemy turned into something harmless is counted on to stay so. */
const SHAPE_ROUNDS = 2;

/** The cell so many feet from a fighter toward another, or as near that one as it gets. */
function stepToward(grid: CellGrid, from: Fighter, to: Fighter | undefined, feet: number): number {
  if (!to) return from.at;
  const cells = Math.floor(feet / FEET_A_CELL);
  const across = (to.at % grid.cols) - (from.at % grid.cols);
  const down = Math.floor(to.at / grid.cols) - Math.floor(from.at / grid.cols);
  const far = Math.max(Math.abs(across), Math.abs(down), 1);
  const share = Math.min(1, cells / far, Math.max(0, far - 1) / far);
  const col = (from.at % grid.cols) + Math.round(across * share);
  const row = Math.floor(from.at / grid.cols) + Math.round(down * share);
  return row * grid.cols + col;
}

function bestCast(battle: Battle, fighter: Fighter, cast: SpellCast, temper: Temper): Looked {
  const { spell } = cast;
  if (spell.concentration && fighter.holding) return NOTHING;
  const { grid } = battle.ground;
  const size = scaled(fighter, cast);
  const range = rangeOfSpell(spell);
  const foes = foesOf(battle, fighter).filter((one) => takesHoldOf(one, spell));
  const inReach = (one: Fighter): boolean =>
    feetBetween(grid, fighter, one) <= Math.max(5, range) && hasLine(battle.ground, fighter, one);
  const thrift = cast.slot && homeOf(fighter) === 'party' ? cast.slot * 1.6 : 0;
  const plus = spell.plusAbility ? cast.plus : 0;
  const thrifty = (looked: Looked): Looked => ({ ...looked, worth: looked.worth - thrift });
  switch (spell.kind) {
    case 'attack': {
      const more = { magical: castsMagic(spell), plus, grazes: isPotent(fighter, spell) };
      const best = pickOne(foes.filter(inReach), (one) =>
        worthOfBlow(battle, fighter, attackOfSpell(fighter, cast, feetBetween(grid, fighter, one)), one, temper, more)
      );
      const lasting = spell.stays ? 2 : 1;
      return thrifty({ ...best, worth: best.worth * size.rays * lasting });
    }
    case 'darts': {
      const each = averageOf(spell.damage?.[0].dice ?? '1d4+1');
      return thrifty(
        pickOne(
          foes.filter(inReach),
          (one) => worthOfHarm(one, each * size.darts) * likingFor(battle, fighter, one, temper)
        )
      );
    }
    case 'save': {
      const half = spell.half || isPotent(fighter, spell);
      const asked: SaveAsked = { ...spell, save: spell.save ?? 'dex', dc: cast.dc, fail: size.fail, half };
      const against = againstOf(asked, { name: spell.id, spell: true, eased: spell.eased });
      const area = areaOfSpell(spell, cast.level);
      if (!area) {
        return thrifty(
          pickSeveral(foes.filter(inReach), size.targets, (one) =>
            worthOfSaves(battle, fighter, asked, [one], cast.dc, against, temper, plus)
          )
        );
      }
      const choosy = choosesWhom(fighter, spell, area);
      const best = bestArea(battle, fighter, area, asked, cast.dc, against, temper, plus, choosy);
      return thrifty({ ...best, worth: best.worth * (spell.stays ? 1.7 : 1) });
    }
    case 'heal': {
      const amount = averageOf(size.dice ?? '1d8') + plus;
      const whom = [fighter, ...alliesToHelp(battle, fighter)].filter((one) => one === fighter || inReach(one));
      return thrifty(pickSeveral(whom, size.targets, (one) => worthOfHealing(one, amount)));
    }
    case 'gives':
      return thrifty(bestGift(battle, fighter, cast, size.targets, inReach));
    case 'mark': {
      const each = (spell.gives?.marked ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0);
      return thrifty(
        pickOne(foes.filter(inReach), (one) =>
          one.hp > each * 2 ? each * MARK_BLOWS * likingFor(battle, fighter, one, temper) : 0
        )
      );
    }
    case 'raise': {
      const lost = battle.fighters.filter(
        (one) => one.side === fighter.side && one.dead && !one.called && inReach(one)
      );
      return lost[0] ? { worth: 30, aim: { targets: [lost[0].id] } } : NOTHING;
    }
    case 'steady': {
      const dying = alliesToHelp(battle, fighter).find((one) => isDown(one) && !one.steady && inReach(one));
      return dying ? { worth: 6 + (dying.failed ?? 0) * 3, aim: { targets: [dying.id] } } : NOTHING;
    }
    case 'cure': {
      const sick = [fighter, ...friendsOf(battle, fighter)].filter((one) => one === fighter || inReach(one));
      return thrifty(
        pickOne(sick, (one) =>
          Math.max(
            0,
            ...(spell.conditions ?? []).map((name) => (hasCondition(one, name) ? GRAVITY[name] * weightOf(one) : 0))
          )
        )
      );
    }
    case 'sleep': {
      const area = areaOfSpell(spell);
      if (!area) return NOTHING;
      let best = NOTHING;
      const near = foes.filter((one) => feetBetween(grid, fighter, one) <= range + 5);
      for (const at of aimsOf(battle, fighter, area, near)) {
        let left = averageOf(size.dice ?? '5d8');
        let worth = 0;
        const { caught } = caughtIn(battle, fighter, area, at, {}, false);
        for (const one of caught.filter(isUp).sort((a, b) => a.hp - b.hp)) {
          if (one.hp > left || one.creature.type === 'undead') continue;
          left -= one.hp;
          worth += weightOf(one) * (one.side === fighter.side ? -1.2 : 0.9);
        }
        if (worth > best.worth) best = { worth, aim: { at } };
      }
      return thrifty(best);
    }
    case 'summon': {
      if (hasCalled(battle, fighter, spell.id) || foes.length === 0) return NOTHING;
      const called = calledBy(battle, fighter, cast);
      const toward = [...foes].sort((a, b) => feetBetween(grid, fighter, a) - feetBetween(grid, fighter, b))[0];
      const at = stepToward(grid, fighter, toward, Math.max(5, range));
      const room = roomFor(battle, fighter, called, at).length;
      if (room === 0 || spell.summon?.idle) return NOTHING;
      const each = harmARound(called[0].creature) * SUMMON_ROUNDS * SUMMON_LANDS + called[0].creature.hp * 0.3;
      return thrifty({ worth: each * room, aim: { at } });
    }
    case 'shape': {
      const asked = spell.shape;
      if (!asked) return NOTHING;
      const hurtOnes = [fighter, ...friendsOf(battle, fighter).filter(inReach)].filter(
        (one) => one.hp * 2 <= one.maxHp || (asked.on === 'self' && one === fighter)
      );
      const whom =
        asked.on === 'self' ? hurtOnes.filter((one) => one === fighter) : [...hurtOnes, ...foes.filter(inReach)];
      return thrifty(
        pickSeveral(
          asked.on === 'allies' ? whom.filter((one) => one.side === fighter.side) : whom,
          size.targets,
          (one) => {
            const worth = worthOfShape(battle, fighter, cast, one);
            if (one.side === fighter.side) return worth;
            const fails = 1 - chanceToSave(battle, one, spell.save ?? 'wis', cast.dc, { name: spell.id, spell: true });
            return worth * SHAPE_ROUNDS * fails;
          }
        )
      );
    }
    case 'word':
      return pickOne(foes.filter(inReach), (one) =>
        spell.hpAtMost === undefined || one.hp <= spell.hpAtMost ? (spell.kills ? one.hp * 1.5 : weightOf(one)) : 0
      );
    default:
      return NOTHING;
  }
}

/** Whether a boon would end a condition somebody is under now. */
function freesFrom(one: Fighter, gift: BoonGiven): boolean {
  return one.effects.some(
    ({ condition }) => condition !== undefined && gift.proofAgainst?.includes(condition) === true
  );
}

/** Whom a spell that helps is best laid on, and what that is worth over a fight. */
function bestGift(
  battle: Battle,
  fighter: Fighter,
  cast: SpellCast,
  most: number,
  inReach: (one: Fighter) => boolean
): Looked {
  const { spell } = cast;
  const gift = spell.gives ?? {};
  const foes = foesOf(battle, fighter);
  if (!foes.some((foe) => feetBetween(battle.ground.grid, foe, fighter) <= 90)) return NOTHING;
  const early = battle.round <= 2 ? 1 : 0.4;
  const whom = spell.on === 'self' ? [fighter] : [fighter, ...friendsOf(battle, fighter).filter(inReach)];
  const worthTo = (one: Fighter): number => {
    if (one.effects.some((effect) => effect.name === spell.id)) return 0;
    let worth = 0;
    if (gift.rolls) worth += 4;
    if (gift.ac) worth += gift.ac * 1.6;
    if (gift.acBase)
      worth += Math.max(0, gift.acBase + Math.floor((one.creature.scores[1] - 10) / 2) - armourOf(one)) * 2.5;
    if (gift.acLeast) worth += Math.max(0, gift.acLeast - armourOf(one)) * 1.6;
    if (gift.hp) worth += gift.hp;
    if (gift.tempHp) worth += one.tempHp > 0 ? 0 : averageOf(gift.tempHp) * 0.7;
    if (gift.images || gift.hardToHit) worth += 7;
    if (gift.extraAttack) worth += 9;
    if (gift.conditions?.includes('invisible') && !hasCondition(one, 'invisible')) worth += gift.endsOnAct ? 2 : 8;
    if (gift.resists?.includes('slashing')) worth += 7;
    if (gift.burnsToucher) worth += 5;
    if (gift.weapon) worth += 3;
    if (gift.hits) worth += gift.hits.reduce((sum, roll) => sum + averageOf(roll.dice), 0) * (gift.once ? 1 : 2);
    if (gift.sanctuary) worth += one !== fighter && one.hp * 3 <= one.maxHp ? 6 : 0;
    if (gift.wardedFrom?.some((type) => foes.some((foe) => foe.creature.type === type))) worth += 3;
    if (gift.heartens !== undefined) worth += (gift.heartens + cast.plus) * 2;
    if (gift.wardsDeath) worth += one.hp * 2 <= one.maxHp ? 9 : 3;
    if (gift.immune || gift.proofAgainst) worth += freesFrom(one, gift) ? 10 : 1;
    return worth * early;
  };
  return pickSeveral(whom, most, worthTo);
}

/** Cells a fighter could do something from, each with what getting there costs it. */
function standsOf(
  battle: Battle,
  fighter: Fighter,
  reach: Reach,
  feet: number,
  temper: Temper
): { cell: number; cost: number }[] {
  const { grid } = battle.ground;
  const foes = foesOf(battle, fighter);
  const fears = fighter.effects
    .filter((one) => one.condition === 'frightened')
    .map((one) => fighterOf(battle, one.from));
  const zones = battle.standing
    .filter((one) => fighterOf(battle, one.from)?.side !== fighter.side && one.at === undefined)
    .map((one) => cellsOfStanding(battle, one));
  const stands: { cell: number; cost: number }[] = [];
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (!(reach.feet[cell] <= feet) || (cell !== fighter.at && !reach.stops(cell))) continue;
    const spot = { at: cell, span: fighter.span };
    const bold = fears.every(
      (source) => !source || feetBetween(grid, spot, source) >= Math.min(feetBetween(grid, fighter, source), 1000)
    );
    if (!bold && cell !== fighter.at) continue;
    let cost = reach.feet[cell] * 0.03 + reach.dread[cell] * 0.5;
    if (cell !== fighter.at) cost += fighter.spent.walks;
    if (zones.some((zone) => footprintOf(grid, spot).some((one) => zone.has(one)))) cost += 8;
    if (battle.rouses?.(fighter, cell)) cost += 8;
    if (temper.keepsAway) {
      for (const foe of foes) {
        const away = feetBetween(grid, spot, foe);
        if (away <= 5) cost += 2.5;
        else if (away <= 30) cost += 0.6;
      }
    }
    stands.push({ cell, cost });
  }
  return stands;
}

/** How many places at the most an area is tried from. */
const AREA_STANDS = 24;

function isWide(use: Use): boolean {
  const { action, cast } = use;
  if (cast) return cast.spell.area !== undefined;
  return action.kind === 'save' && action.area !== undefined;
}

/**
 * What a fighter turns to by itself, out of everything it can do: of what its side carries in its pouch only
 * what gives hit points back, the rest being for whoever plays it to spend.
 */
function ownUsesOf(battle: Battle, fighter: Fighter, as: 'action' | 'bonus' | 'legendary'): Use[] {
  return usesOf(battle, fighter, as).filter(({ action }) => !action.pouch || action.kind === 'heal');
}

/** The best thing to do one way, among everything a fighter can do from wherever it can get to. */
export function bestPlan(
  battle: Battle,
  fighter: Fighter,
  as: 'action' | 'bonus' | 'legendary',
  feet: number,
  temper: Temper
): Plan | null {
  const uses = ownUsesOf(battle, fighter, as);
  if (uses.length === 0) return null;
  const reach = reachFor(battle, fighter, feet, dreadOf(battle, fighter));
  const stands = standsOf(battle, fighter, reach, feet, temper);
  const few = thinned(stands, fighter.at);
  let best: Plan | null = null;
  for (const use of uses) {
    for (const { cell, cost } of isWide(use) ? few : stands) {
      const { worth, aim } = standingAt(fighter, cell, () => bestAim(battle, fighter, use, temper));
      const run = chargeWorth(fighter, reach, cell, use);
      const total = worth + run - cost;
      if (worth > 0.4 && (!best || total > best.worth)) best = { use, aim, cell, worth: total };
    }
  }
  return best;
}

function thinned(stands: { cell: number; cost: number }[], here: number): { cell: number; cost: number }[] {
  if (stands.length <= AREA_STANDS) return stands;
  const every = stands.length / AREA_STANDS;
  const few = Array.from({ length: AREA_STANDS }, (_, at) => stands[Math.floor(at * every)]);
  const own = stands.find(({ cell }) => cell === here);
  return own ? [own, ...few] : few;
}

/** What a run straight at somebody adds, for a creature that strikes harder for it. */
function chargeWorth(fighter: Fighter, reach: Reach, cell: number, use: Use): number {
  const charged = use.action.kind === 'attack' ? use.action.hit?.charged : undefined;
  const trait = traitOf(fighter, 'charge');
  const moved = charged?.moved ?? trait?.moved;
  if (!moved || reach.feet[cell] < moved) return 0;
  const way = wayTo(reach, cell);
  const steps = moved / 5;
  if (way.length <= steps) return 0;
  const turn = way[way.length - 1] - way[way.length - 2];
  for (let at = way.length - 1; at > way.length - 1 - steps; at--) if (way[at] - way[at - 1] !== turn) return 0;
  return 4;
}

/** How many feet out of its way a fighter goes to keep from drawing one blow. */
export function dreadOf(battle: Battle, fighter: Fighter): number {
  const blows = foesOf(battle, fighter)
    .map((foe) => blowInPassing(foe))
    .filter((one) => one !== undefined);
  if (blows.length === 0) return 0;
  const harm = blows.map((one) => (one.hit?.damage ?? []).reduce((sum, roll) => sum + averageOf(roll.dice), 0));
  return 4 + harm.reduce((sum, one) => sum + one, 0) / harm.length;
}

/** The most walks a fighter takes in a turn, so that it never dithers for ever. */
const MOST_WALKS = 6;

/**
 * The next thing a fighter does in its turn by itself, done, or null once its turn is over.
 *
 * One call does one thing, a walk or a blow or a spell, and everything that comes of it. What is
 * left to do is worked out anew each time, so that a turn may be taken up by somebody else half
 * way, or after the board has changed under it.
 */
export function takeStep(battle: Battle, fighter: Fighter, draw: Draw): Beat[] | null {
  if (!canAct(fighter) || battle.turn !== fighter.id) return null;
  const temper = temperOf(fighter);
  const { spent } = fighter;
  const up = standUp(battle, fighter);
  if (up.length > 0) return up;
  if (!spent.action && fighter.effects.some((one) => one.shakes)) {
    return doPlain(battle, fighter, 'escape', 'action', draw);
  }
  if (foesOf(battle, fighter).length === 0) return null;
  const feet = spent.walks >= MOST_WALKS ? 0 : feetLeft(battle, fighter);
  const busy = !spent.action || (spent.pending?.length ?? 0) > 0 || (hasBoon(fighter, 'extraAttack') && !spent.hasted);
  if (busy) {
    const plan = bestPlan(battle, fighter, 'action', feet, temper);
    const bonus = spent.pending ? null : bestPlan(battle, fighter, 'bonus', 0, temper);
    if (bonus && isFirst(bonus)) return perform(battle, fighter, bonus.use, bonus.aim, draw);
    if (plan) return follow(battle, fighter, plan, feet, draw);
    spent.pending = undefined;
    if (!spent.action) return instead(battle, fighter, feet, draw);
  }
  if (!spent.bonus || fighter.creature.bonus?.some((one) => one.free)) {
    const plan = bestPlan(battle, fighter, 'bonus', feet, temper);
    if (plan) return follow(battle, fighter, plan, feet, draw);
  }
  return drawOff(battle, fighter, feet, temper, draw);
}

/** Whether a bonus action is better taken before the action: one that hides, guards or heals. */
function isFirst(plan: Plan): boolean {
  const { action, cast } = plan.use;
  if (cast) return cast.spell.kind === 'heal' || cast.spell.kind === 'gives';
  return action.kind === 'heal' || action.kind === 'gives';
}

function follow(battle: Battle, fighter: Fighter, plan: Plan, feet: number, draw: Draw): Beat[] {
  if (plan.cell !== fighter.at) {
    const way = wayTo(reachFor(battle, fighter, feet, dreadOf(battle, fighter)), plan.cell);
    if (way.length > 1) {
      fighter.spent.walks++;
      const beats = walk(battle, fighter, way, feet, draw);
      if (beats.length > 0) return beats;
    }
  }
  return perform(battle, fighter, plan.use, plan.aim, draw);
}

/** What to do with an action nothing can be struck with: break loose, get closer, or be on guard. */
function instead(battle: Battle, fighter: Fighter, feet: number, draw: Draw): Beat[] {
  if (holdOn(fighter) && speedOf(battle, fighter) === 0) return doPlain(battle, fighter, 'escape', 'action', draw);
  const nearer = approach(battle, fighter, feet, draw);
  if (nearer.length > 0) return nearer;
  const step = ownUsesOf(battle, fighter, 'bonus').find(
    (use) => use.cast?.spell.kind === 'step' || use.action.kind === 'move' || use.action.kind === 'step'
  );
  const hasWay = speedOf(battle, fighter) > 0 && wayToFoe(battle, fighter).length > 1;
  if (step && hasWay && (step.action.kind === 'move' || step.action.kind === 'step' || step.cast)) {
    const aim = step.action.kind === 'move' ? {} : leapAim(battle, fighter, step);
    if (aim) return perform(battle, fighter, step, aim, draw);
  }
  if (hasWay && fighter.spent.walks < MOST_WALKS) return doPlain(battle, fighter, 'dash', 'action', draw);
  return doPlain(battle, fighter, 'dodge', 'action', draw);
}

/** How near an enemy somebody who keeps away goes to have it in sight, so that it has something to strike with next. */
const NEAR_ENOUGH_FEET = 30;

/**
 * The way to beside the nearest enemy, however far it is; or for one who keeps away, only as far along it
 * as has an enemy in sight and near enough to be struck from there.
 */
function wayToFoe(battle: Battle, fighter: Fighter): number[] {
  const { grid } = battle.ground;
  const reach = reachFor(battle, fighter, Infinity, 0);
  const foes = foesOf(battle, fighter);
  let best = -1;
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (!(reach.feet[cell] < Infinity) || (cell !== fighter.at && !reach.stops(cell))) continue;
    if (best >= 0 && reach.feet[cell] >= reach.feet[best]) continue;
    const spot = { at: cell, span: fighter.span };
    if (foes.some((foe) => feetBetween(grid, spot, foe) <= 5 && hasLine(battle.ground, spot, foe))) best = cell;
  }
  const way = best < 0 ? [] : wayTo(reach, best);
  if (!temperOf(fighter).keepsAway) return way;
  const enough = way.findIndex(
    (cell, at) => (at === 0 || reach.stops(cell)) && seesFoe(battle, { at: cell, span: fighter.span }, foes)
  );
  return enough < 0 ? way : way.slice(0, enough + 1);
}

/** Whether there is an enemy in sight of a place, and no farther off than is near enough. */
function seesFoe({ ground }: Battle, from: Footing, foes: readonly Fighter[], feet = NEAR_ENOUGH_FEET): boolean {
  return foes.some((foe) => feetBetween(ground.grid, from, foe) <= feet && hasLine(ground, from, foe));
}

function approach(battle: Battle, fighter: Fighter, feet: number, draw: Draw): Beat[] {
  if (feet < 5 || fighter.effects.some((one) => one.condition === 'frightened')) return [];
  const way = wayToFoe(battle, fighter);
  if (way.length < 2) return [];
  fighter.spent.walks++;
  return walk(battle, fighter, quietly(battle, fighter, way, feet), feet, draw);
}

/**
 * So much of a way as ends where it brings nobody else upon the side of whoever walks it: none of it where
 * they have come some way this turn, and otherwise the whole, for them not to stand there for ever.
 */
function quietly(battle: Battle, fighter: Fighter, way: number[], feet: number): number[] {
  if (!battle.rouses) return way;
  const { feet: spent, stops } = reachFor(battle, fighter, feet, 0);
  for (let at = way.length - 1; at > 0; at--) {
    if (spent[way[at]] <= feet && stops(way[at]) && !battle.rouses(fighter, way[at])) return way.slice(0, at + 1);
  }
  return fighter.spent.feet > 0 ? way.slice(0, 1) : way;
}

/** The cell nearest an enemy that a leap through the air or out of the world gets to. */
function leapAim(battle: Battle, fighter: Fighter, use: Use): Aim | null {
  const { grid } = battle.ground;
  const far = use.cast ? rangeOfSpell(use.cast.spell) : use.action.kind === 'step' ? (use.action.distance ?? 30) : 30;
  const way = wayToFoe(battle, fighter);
  for (let at = way.length - 1; at > 1; at--) {
    const spot = { at: way[at], span: fighter.span };
    if (
      feetBetween(grid, fighter, spot) <= far &&
      hasLine(battle.ground, fighter, spot) &&
      isFree(battle, fighter, way[at])
    ) {
      return { at: way[at] };
    }
  }
  return null;
}

function isFree(battle: Battle, fighter: Fighter, cell: number): boolean {
  const { grid } = battle.ground;
  const cells = new Set(footprintOf(grid, { at: cell, span: fighter.span }));
  return !othersAbout(battle, fighter).some((one) => footprintOf(grid, one).some((other) => cells.has(other)));
}

/**
 * The end of a turn with feet to spare: away from the enemy for one who strikes from afar and has one in
 * sight, nearer for the rest.
 */
function drawOff(battle: Battle, fighter: Fighter, feet: number, temper: Temper, draw: Draw): Beat[] | null {
  if (feet < 5 || fighter.spent.walks >= MOST_WALKS) return null;
  const { grid } = battle.ground;
  const foes = foesOf(battle, fighter);
  const beside = foes.some((foe) => canAct(foe) && feetBetween(grid, foe, fighter) <= 5);
  const slip = ownUsesOf(battle, fighter, 'bonus').find((use) => use.action.kind === 'slip');
  if (slip && beside && feet >= 10 && fighter.hp < fighter.maxHp) return perform(battle, fighter, slip, {}, draw);
  const flees = (temper.keepsAway && seesFoe(battle, fighter, foes, Infinity)) || fighter.spent.slipped === true;
  if (!flees) {
    const struck = foes.some((foe) => feetBetween(grid, foe, fighter) <= 10);
    if (struck) return null;
    const beats = approach(battle, fighter, feet, draw);
    return beats.length > 0 ? beats : null;
  }
  const reach = reachFor(battle, fighter, feet, dreadOf(battle, fighter));
  const away = (cell: number): number =>
    Math.min(60, ...foes.map((foe) => feetBetween(grid, { at: cell, span: fighter.span }, foe)));
  let best = fighter.at;
  let most = away(best) + 5;
  for (const { cell, cost } of standsOf(battle, fighter, reach, feet, temper)) {
    const worth = away(cell) - cost * 4;
    if (worth > most) {
      most = worth;
      best = cell;
    }
  }
  if (best === fighter.at) return null;
  fighter.spent.walks = MOST_WALKS;
  const beats = walk(battle, fighter, wayTo(reach, best), feet, draw);
  return beats.length > 0 ? beats : null;
}

/** A legendary action taken at the end of somebody else's turn, or nothing where none is worth it. */
export function takeLegendary(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (!canAct(fighter) || !fighter.creature.legendary?.length) return [];
  const temper = temperOf(fighter);
  const speed = speedOf(battle, fighter);
  let best: Plan | null = null;
  for (const action of fighter.creature.legendary) {
    const feet = action.kind === 'multi' ? Math.floor(speed * (action.move ?? 0)) : 0;
    const plan = bestPlan(battle, fighter, 'legendary', feet, temper);
    if (!plan || plan.use.action !== action) continue;
    const worth = plan.worth / (action.cost ?? 1);
    if (!best || worth > best.worth) best = { ...plan, worth };
  }
  if (!best) return [];
  const { use, aim, cell } = best;
  const beats: Beat[] = [
    { is: 'use', who: fighter.id, name: use.action.name, as: 'legendary', targets: aim.targets ?? [] },
  ];
  if (cell !== fighter.at) {
    const feet = use.action.kind === 'multi' ? Math.floor(speed * (use.action.move ?? 0)) : 0;
    const { spent } = fighter;
    beats.push(...walk(battle, fighter, wayTo(reachFor(battle, fighter, feet, 0), cell), feet, draw));
    fighter.spent = spent;
  }
  beats.push(...perform(battle, fighter, use, aim, draw).filter((beat) => beat.is !== 'use'));
  while (fighter.spent.pending?.length && canAct(fighter)) {
    const plan = bestPlan(battle, fighter, 'action', 0, temper);
    if (!plan) break;
    beats.push(...perform(battle, fighter, plan.use, plan.aim, draw));
  }
  fighter.spent.pending = undefined;
  return beats;
}
