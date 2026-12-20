import type { Battle, Beat, EffectOn, Fighter, RollShown } from '@axe/domain/rules5e/battle';
import { fighterOf, foesOf, homeOf, isDown, isUp, othersAbout } from '@axe/domain/rules5e/battle';
import { feetBetween, hasLine, standsBetween } from '@axe/domain/rules5e/battle-ground';
import { castingAbilityOf, rollAgain, rollSave } from '@axe/domain/rules5e/battle-rolls';
import {
  Aim,
  areaOfSpell,
  attackOfSpell,
  castingOf,
  castsOf,
  castSpell,
  doSave,
  highestSlotOf,
  isReady,
  scaled,
  spend,
  strike,
  Use,
} from '@axe/domain/rules5e/blows';
import { canAct, dropEffects, feetLeft, hasBoon, hasCondition, speedOf, traitOf } from '@axe/domain/rules5e/conditions';
import { SOFT_FOOTED } from '@axe/domain/rules5e/gear-kit';
import { grant, heal } from '@axe/domain/rules5e/harm';
import { magicItemOf, potionOf, pouchUsesOf, takeOutOfPouch } from '@axe/domain/rules5e/magic-items';
import type {
  ActionStep,
  AttackAction,
  CreatureAction,
  PlainAction,
  SmallAction,
} from '@axe/domain/rules5e/rules-data';
import { CLANKING, CREATURE_SIZES, modifierOf } from '@axe/domain/rules5e/rules-data';
import { Draw, modeOf, rollD20, rollDice } from '@axe/domain/rules5e/rules-dice';
import { kegsInReach, lightingOf, lightKeg } from '@axe/domain/rules5e/snares';
import { enterWhereMoved, shiftStanding } from '@axe/domain/rules5e/standing-spells';

/** An action by the name it goes by, out of everything a creature can do. */
export function actionNamed(fighter: Fighter, name: string): CreatureAction | undefined {
  const { actions, bonus } = fighter.creature;
  return (actions ?? []).find((one) => one.name === name) ?? (bonus ?? []).find((one) => one.name === name);
}

/** Whether the blows of an attack of several can be struck at all. */
function stepsThatWork(fighter: Fighter, steps: readonly ActionStep[]): ActionStep[] {
  return steps
    .map(({ times, of }) => ({
      times,
      of: of.filter((name) => {
        const action = actionNamed(fighter, name);
        return action !== undefined && action.kind !== 'text' && isReady(fighter, action);
      }),
    }))
    .filter(({ of }) => of.length > 0);
}

const WORKING: readonly CreatureAction['kind'][] = [
  'attack',
  'save',
  'heal',
  'gives',
  'step',
  'move',
  'slip',
  'surge',
  'hide',
];

/** Whether something is the blow of a second weapon, which is never struck on its own. */
export function isOffHand(action: CreatureAction): boolean {
  return action.kind === 'attack' && action.offHand === true;
}

/** One use, or the several an attack may be struck by or a list of spells holds. */
function spreadOut(fighter: Fighter, action: CreatureAction, as: Use['as']): Use[] {
  if (!isReady(fighter, action) || (isOffHand(action) && (as !== 'bonus' || !fighter.spent.light))) return [];
  if (action.kind === 'attack' && action.stepOnly) return [];
  if (action.kind === 'multi') {
    if (action.after === 'bloodiedHit' && !fighter.spent.blooded) return [];
    return [action.steps, ...(action.or ? [action.or] : [])]
      .map((steps) => stepsThatWork(fighter, steps))
      .filter((steps) => steps.length > 0)
      .map((steps) => ({ as, action, steps }));
  }
  return WORKING.includes(action.kind) ? [{ as, action }] : [];
}

/**
 * Everything a fighter can do right now one way: its action, its bonus action, or a legendary one.
 *
 * While an attack of several blows is under way, its action is the blows left of it. What only the
 * words of the rules tell of is left out, there being nothing here that does it.
 */
export function usesOf(battle: Battle, fighter: Fighter, as: 'action' | 'bonus' | 'legendary'): Use[] {
  if (!canAct(fighter)) return [];
  const { spent, creature } = fighter;
  if (as === 'legendary') {
    const left = (creature.legendaryUses ?? 3) - (fighter.legendaryUsed ?? 0);
    return (creature.legendary ?? [])
      .filter((one) => (one.cost ?? 1) <= left && !fighter.used[`legendary:${one.name}`])
      .flatMap((one) =>
        one.kind === 'spells'
          ? castsOf(battle, fighter, 'legendary').filter((use) => use.action === one)
          : spreadOut(fighter, one, as)
      );
  }
  if (as === 'bonus') {
    const free = (creature.bonus ?? []).filter((one) => one.free && (one.kind !== 'surge' || spent.action));
    const freely = free.flatMap((one) => spreadOut(fighter, one, as));
    if (spent.bonus) return freely;
    const weapons = battle.standing
      .filter((one) => one.from === fighter.id && one.at !== undefined)
      .flatMap((standing) => weaponOf(battle, fighter, standing));
    return [
      ...freely,
      ...(creature.bonus ?? [])
        .filter((one) => one.kind !== 'spells' && !one.free)
        .filter((one) => one.kind !== 'gives' || !one.gives?.attacksWell || spent.feet === 0)
        .flatMap((one) => spreadOut(fighter, one, as)),
      ...castsOf(battle, fighter, 'bonus'),
      ...shiftsOf(battle, fighter, 'bonus'),
      ...fromPouch(battle, fighter, 'bonus'),
      ...weapons,
      ...(traitOf(fighter, 'nimbleEscape') ? [{ as, action: SLIP }] : []),
      ...(traitOf(fighter, 'aggressive') || hasBoon(fighter, 'dash') ? [{ as, action: DASH }] : []),
    ];
  }
  if (spent.pending?.length) return pendingOf(battle, fighter, spent.pending);
  if (spent.action) {
    if (!hasBoon(fighter, 'extraAttack') || spent.hasted) return [];
    return (creature.actions ?? [])
      .filter((one) => one.kind === 'attack' && !isOffHand(one) && !one.stepOnly && isReady(fighter, one))
      .map((action) => ({ as, action }));
  }
  return [
    ...(creature.actions ?? []).filter((one) => one.kind !== 'spells').flatMap((one) => spreadOut(fighter, one, as)),
    ...castsOf(battle, fighter, 'action'),
    ...battle.standing.filter((one) => one.from === fighter.id).flatMap((one) => callOf(battle, fighter, one)),
    ...shiftsOf(battle, fighter, 'action'),
    ...fromPouch(battle, fighter, 'action'),
    ...kegsToLight(battle, fighter),
  ];
}

/** Moving what the fighter's spells left one way, each as its spell says, from its later turns where it waits for those. */
function shiftsOf(battle: Battle, fighter: Fighter, as: 'action' | 'bonus'): Use[] {
  return battle.standing.flatMap((standing) => {
    const spell = standing.from === fighter.id ? battle.spellOf(standing.spell) : undefined;
    const moves = spell?.stays?.moves;
    if (!spell || moves?.as !== as || (moves.later && standing.round === battle.round)) return [];
    const { level, dc, bonus, plus } = standing;
    const action: CreatureAction = { kind: 'shift', name: spell.name, text: spell.text, distance: moves.feet };
    return [{ as, action, cast: { spell, known: { spell: spell.id }, level, dc, bonus, plus }, standing }];
  });
}

/** Calling down once more with the action what a spell the fighter left to come again does, at no slot. */
function callOf(battle: Battle, fighter: Fighter, standing: Battle['standing'][number]): Use[] {
  const spell = battle.spellOf(standing.spell);
  if (spell?.stays?.as !== 'again' || !spell.save) return [];
  const { level, dc, bonus, plus } = standing;
  const cast = { spell, known: { spell: spell.id }, level, dc, bonus, plus };
  const area = areaOfSpell(spell, level);
  const { fail } = scaled(fighter, cast);
  const action: CreatureAction = {
    kind: 'save',
    name: spell.name,
    text: spell.text,
    save: spell.save,
    dc,
    ...(area ? { area } : {}),
    ...(fail ? { fail } : {}),
    ...(spell.half ? { half: true } : {}),
  };
  return [{ as: 'action', action, cast, standing }];
}

/** Putting a light to a keg of powder, for one of the party who has one in sight: no foe thinks of it. */
function kegsToLight(battle: Battle, fighter: Fighter): Use[] {
  const [nearest] = homeOf(fighter) === 'party' ? kegsInReach(battle, fighter) : [];
  return nearest ? [{ as: 'action', action: lightingOf(nearest) }] : [];
}

/** What a fighter may do one way with what its side carries in its pouch. */
function fromPouch(battle: Battle, fighter: Fighter, as: 'action' | 'bonus'): Use[] {
  return pouchUsesOf(battle, fighter, as).map(({ action, scroll }) => {
    if (!scroll || action.kind !== 'spells') return { as, action };
    const { dc = 13, bonus = 5, spells } = action;
    const { plus } = castingOf(fighter, action);
    return { as, action, cast: { spell: scroll, known: spells[0], level: scroll.level, dc, bonus, plus } };
  });
}

/**
 * Whether the spell of a scroll comes off for who reads it: always where they could cast one of its level
 * themselves, and otherwise as they make a check against how high it is. The scroll is gone either way.
 */
function readsScroll(fighter: Fighter, { action, cast }: Use, draw: Draw): { beats: Beat[]; comesOff: boolean } {
  const level = cast?.spell.level ?? 0;
  const isRead = action.pouch && magicItemOf(action.name)?.sort === 'scroll';
  if (!isRead || !cast || level <= highestSlotOf(fighter)) return { beats: [], comesOff: true };
  const dc = 10 + level;
  const { faces, face, again } = rollAgain(fighter, 'plain', rollD20('plain', draw), draw);
  const total = face + cast.plus;
  const made = total >= dc;
  const roll = { faces, mode: 'plain' as const, bonus: cast.plus, total, ...(again ? { again } : {}) };
  const ability = castingAbilityOf(fighter);
  return { beats: [{ is: 'save', who: fighter.id, name: action.name, ability, dc, roll, made }], comesOff: made };
}

/**
 * Has somebody drink a potion out of the pouch with no fight on, or have it poured into them where they lie:
 * it takes nothing of a turn. Nothing comes of what is no potion, nor of one that could heal nobody.
 */
export function drink(battle: Battle, who: Fighter, id: string, draw: Draw): Beat[] {
  const item = magicItemOf(id);
  if (item?.sort !== 'potion' || item.thrown || who.dead || who.gone) return [];
  const action = potionOf(item);
  if (action.kind === 'heal' && who.hp >= who.maxHp) return [];
  const { spent } = who;
  who.spent = { ...spent };
  const beats = perform(battle, who, { as: 'action', action }, { targets: [who.id] }, draw);
  who.spent = spent;
  return beats;
}

/** Running, and slipping out of reach, as a bonus action. */
export const DASH: CreatureAction = { kind: 'move', name: 'Dash', text: '', move: 1 };
export const SLIP: CreatureAction = { kind: 'slip', name: 'Disengage', text: '' };

function weaponOf(battle: Battle, fighter: Fighter, standing: Battle['standing'][number]): Use[] {
  const spell = battle.spellOf(standing.spell);
  if (!spell) return [];
  const { level, dc, bonus, plus } = standing;
  const cast = { spell, known: { spell: spell.id }, level, dc, bonus, plus };
  return [{ as: 'bonus', action: attackOfSpell(fighter, cast), cast, standing }];
}

function pendingOf(battle: Battle, fighter: Fighter, pending: ActionStep[]): Use[] {
  const { swap = [], swapSpells } = fighter.spent;
  const names = new Set([...pending.flatMap((one) => one.of), ...swap]);
  return [...names].flatMap((name): Use[] => {
    const action = actionNamed(fighter, name);
    const paid = action?.kind === 'spells' && (action.casts ?? 1) > 1 ? action : undefined;
    if (!action || (!paid && !isReady(fighter, action))) return [];
    if (action.kind === 'spells') {
      return castsOf(battle, fighter, 'action', paid)
        .filter((use) => use.action === action)
        .filter((use) => !swap.includes(name) || !swapSpells || swapSpells.includes(use.cast?.spell.id ?? ''))
        .map((use) => ({ ...use, pending: true }));
    }
    return WORKING.includes(action.kind) ? [{ as: 'action', action, pending: true }] : [];
  });
}

/** Takes one blow off what is left of an attack of several. */
function takeOff(fighter: Fighter, name: string): void {
  const { spent } = fighter;
  const pending = spent.pending ?? [];
  const found = pending.filter((one) => one.of.includes(name)).sort((a, b) => a.of.length - b.of.length)[0];
  const step = found ?? pending[0];
  if (!found) spent.swap = undefined;
  if (step) step.times--;
  spent.pending = pending.filter((one) => one.times > 0);
  if (spent.pending.length === 0) spent.pending = undefined;
}

/**
 * Does what a fighter has chosen to do, and counts it off what the fighter has to spend.
 *
 * An attack of several blows only begins: its blows are then struck one at a time, so that whoever
 * strikes them can turn on somebody else or step between two of them. Whoever it moves otherwise than
 * by walking then meets the spells left lying where it comes (see `enterWhereMoved`).
 */
export function perform(battle: Battle, fighter: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const beats = carryOut(battle, fighter, use, aim, draw);
  return [...beats, ...enterWhereMoved(battle, beats, draw)];
}

/** What {@link perform} does, before those it moved meet the spells left lying. */
function carryOut(battle: Battle, fighter: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const { action, as } = use;
  const { spent } = fighter;
  if (action.pouch && !takeOutOfPouch(battle, action.name)) return [];
  if (as === 'action') {
    if (use.pending) takeOff(fighter, action.name);
    else if (spent.action) spent.hasted = true;
    else spent.action = true;
  }
  if (as === 'bonus' && !action.free) spent.bonus = true;
  if (as === 'legendary') {
    fighter.legendaryUsed = (fighter.legendaryUsed ?? 0) + (action.cost ?? 1);
    if (/can.t take this action again/i.test(action.text)) fighter.used[`legendary:${action.name}`] = 1;
  }
  if (use.standing && action.kind === 'shift') {
    return aim.at === undefined ? [] : shiftStanding(battle, fighter, use.standing, aim.at, draw);
  }
  if (use.standing && use.cast?.spell.stays?.as !== 'again') {
    const target = fighterOf(battle, aim.targets?.[0] ?? '');
    if (!target || action.kind !== 'attack') return [];
    use.standing.at = target.at;
    return strikeFrom(battle, fighter, use, target, draw);
  }
  if (!use.cast || action.kind === 'spells') spend(fighter, use);
  if (action.kind === 'spells' && (action.casts ?? 1) > 1 && as === 'action' && !use.pending) {
    spent.pending = [{ times: (action.casts ?? 1) - 1, of: [action.name] }];
  }
  if (use.cast) {
    const { beats, comesOff } = readsScroll(fighter, use, draw);
    return comesOff ? [...beats, ...castSpell(battle, fighter, use, aim, draw)] : beats;
  }
  const target = fighterOf(battle, aim.targets?.[0] ?? '');
  switch (action.kind) {
    case 'multi':
      spent.pending = [
        ...(as === 'bonus' ? (spent.pending ?? []) : []),
        ...(use.steps ?? action.steps).map((one) => ({ ...one, of: [...one.of] })),
      ];
      spent.swap = action.swap;
      spent.swapSpells = spellsNamedIn(battle, fighter, action.text);
      return [];
    case 'attack':
      if (as === 'action' && action.light) spent.light = true;
      return target ? strike(battle, fighter, action, target, draw) : [];
    case 'save':
      if (action.keg) return aim.at === undefined ? [] : lightKeg(battle, fighter, aim.at, draw);
      return doSave(battle, fighter, action, aim, as, draw);
    case 'heal': {
      const whom = action.on === 'self' || !target ? fighter : target;
      const thrown = rollDice(action.dice ?? '1', draw);
      const shares = healingOf(battle, fighter, action, whom, thrown.total);
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: shares.map(({ target: { id } }) => id) },
        ...shares.flatMap(({ target: one, amount }) => heal(battle, one, amount, action.name, fighter.id, thrown)),
      ];
    }
    case 'surge':
      spent.action = undefined;
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }];
    case 'hide':
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }, hide(battle, fighter, draw)];
    case 'gives': {
      if (action.gives?.attacksWell) spent.feet = Math.max(spent.feet, 10000);
      const whom = action.range !== undefined && target ? target : fighter;
      const from = { name: action.name, by: fighter.id, turns: action.lasts ?? 600 };
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: [whom.id] },
        ...grant(battle, whom, action.gives ?? {}, from, draw),
      ];
    }
    case 'step': {
      const from = fighter.at;
      if (aim.at === undefined) return [];
      fighter.at = aim.at;
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: [] },
        { is: 'walk', who: fighter.id, way: [from, aim.at], feet: 0, how: 'step' },
      ];
    }
    case 'move':
      spent.dashed += action.feet ?? Math.floor(speedOf(battle, fighter) * (action.move ?? 1));
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }];
    case 'slip':
      spent.slipped = true;
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }];
    default:
      return [];
  }
}

/**
 * Whom so much healing comes to, and how much of it, done for somebody: all of it to them, or for what is
 * shared out, what they have no need of to the others in range it does anything for, the worst off first.
 */
export function healingOf(
  { fighters, ground }: Battle,
  fighter: Fighter,
  { upToHalf, shared, range = 5 }: SmallAction,
  first: Fighter,
  total: number
): { target: Fighter; amount: number }[] {
  const room = ({ hp, maxHp }: Fighter): number => Math.max(0, (upToHalf ? Math.floor(maxHp / 2) : maxHp) - hp);
  if (!shared) return [{ target: first, amount: upToHalf ? Math.min(total, room(first)) : total }];
  const others = fighters
    .filter((one) => one !== first && one.side === fighter.side && (isUp(one) || isDown(one)) && !one.idle)
    .filter((one) => feetBetween(ground.grid, fighter, one) <= range)
    .filter((one) => one === fighter || hasLine(ground, fighter, one))
    .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp);
  let left = total;
  return [first, ...others].flatMap((target) => {
    const amount = Math.min(left, room(target));
    left -= amount;
    return amount > 0 ? [{ target, amount }] : [];
  });
}

/** A blow struck by a weapon that hovers somewhere else than its caster. */
function strikeFrom(battle: Battle, fighter: Fighter, use: Use, target: Fighter, draw: Draw): Beat[] {
  const from = { at: fighter.at, span: fighter.span };
  const action = use.action as AttackAction;
  const beside = { ...action, reach: 1000 };
  const beats = strike(battle, fighter, { ...beside, name: use.cast?.spell.id ?? action.name }, target, draw, {
    magical: true,
    plus: use.cast?.spell.plusAbility ? use.cast.plus : 0,
    spell: use.cast !== undefined,
  });
  fighter.at = from.at;
  return beats;
}

/** The actions anybody may take, whatever is written for them. */
export function doPlain(
  battle: Battle,
  fighter: Fighter,
  what: PlainAction,
  as: 'action' | 'bonus',
  draw: Draw,
  targetId?: string
): Beat[] {
  if (!canAct(fighter) || (as === 'action' ? fighter.spent.action : fighter.spent.bonus)) return [];
  fighter.spent[as] = true;
  const { spent } = fighter;
  const told: Beat = { is: 'use', who: fighter.id, name: PLAIN_NAMES[what], as, targets: targetId ? [targetId] : [] };
  switch (what) {
    case 'dash':
      spent.dashed += speedOf(battle, fighter);
      return [told];
    case 'dodge':
      fighter.dodging = true;
      return [told];
    case 'slip':
      spent.slipped = true;
      return [told];
    case 'hide':
      return [told, hide(battle, fighter, draw)];
    case 'help': {
      const target = fighterOf(battle, targetId ?? '');
      if (!target || !isUp(target)) return [told];
      const from = { name: 'Help', by: fighter.id };
      return [told, ...grant(battle, target, { easyToHit: true, once: true, until: 'sourceStart' }, from, draw)];
    }
    case 'escape':
      return [told, ...breakLoose(battle, fighter, draw)];
  }
}

/** What somebody's going unseen is rolled as, for the worse in armour that clanks and for the better on soft feet. */
export function rollToHide(fighter: Fighter, draw: Draw): RollShown {
  const { skills, scores, tags } = fighter.creature;
  const has = (tag: string): number => (tags?.includes(tag) ? 1 : 0);
  const mode = modeOf(has(SOFT_FOOTED), has(CLANKING));
  const { faces, face, again } = rollAgain(fighter, mode, rollD20(mode, draw), draw);
  const bonus = skills?.['stealth'] ?? modifierOf(scores[1]);
  return { faces, mode, bonus, total: face + bonus, ...(again ? { again } : {}) };
}

/** Hides a fighter nobody of the other side has a clear line to; it comes to nothing for one who is seen. */
function hide(battle: Battle, fighter: Fighter, draw: Draw): Beat {
  const roll = rollToHide(fighter, draw);
  const seen = foesOf(battle, fighter).some(
    (foe) => canAct(foe) && hasLine(battle.ground, foe, fighter) && !isBehindSomebody(battle, fighter, foe)
  );
  if (!seen) fighter.hidden = roll.total;
  return { is: 'hide', who: fighter.id, total: seen ? 0 : roll.total, ...(seen ? {} : { roll }) };
}

/** Whether one who is quiet by nature is out of an enemy's sight behind somebody larger. */
function isBehindSomebody(battle: Battle, fighter: Fighter, foe: Fighter): boolean {
  if (!traitOf(fighter, 'naturallyStealthy')) return false;
  const sizeOf = ({ creature: { size } }: Fighter): number => CREATURE_SIZES.indexOf(size);
  return othersAbout(battle, fighter).some(
    (one) =>
      one !== foe && isUp(one) && sizeOf(one) > sizeOf(fighter) && standsBetween(battle.ground.grid, foe, fighter, one)
  );
}

/** The spells an attack of several may be given up for, where its words name them. */
function spellsNamedIn(battle: Battle, fighter: Fighter, text: string): string[] | undefined {
  const known = (fighter.creature.actions ?? []).flatMap((one) => (one.kind === 'spells' ? one.spells : []));
  const named = known.map(({ spell }) => spell).filter((id) => text.includes(battle.spellOf(id)?.name ?? '\n'));
  return named.length > 0 ? named : undefined;
}

/** The English names of what anybody may do. */
export const PLAIN_NAMES: Readonly<Record<PlainAction, string>> = {
  dash: 'Dash',
  dodge: 'Dodge',
  slip: 'Disengage',
  hide: 'Hide',
  help: 'Help',
  escape: 'Escape',
};

/** What holds a fighter that it can break loose of: by strength or nimbleness, or by the save of what has it. */
export function holdOn(fighter: Fighter): { dc: number; names: string[] } | null {
  const holds = fighter.effects.filter((one) => one.escape !== undefined || one.shakes !== undefined);
  if (holds.length === 0) return null;
  return {
    dc: Math.min(...holds.map((one) => one.escape ?? one.shakes?.dc ?? 10)),
    names: holds.map((one) => one.name),
  };
}

/** Has a fighter roll the save of what has it and lets go of it at that, which ends it where the save is made. */
function shakeLoose(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const on = fighter.effects.find((one) => one.shakes !== undefined);
  if (!on?.shakes) return [];
  const against = { name: on.name, spell: battle.spellOf(on.name) !== undefined, grave: true };
  const save = rollSave(battle, fighter, on.shakes.ability, on.shakes.dc, against, draw);
  const same = (one: EffectOn): boolean => one.name === on.name && one.from === on.from;
  return [save.beat, ...(save.made ? dropEffects(fighter, same) : [])];
}

/** Has a fighter try to break loose of what it is easiest to of all that holds it. */
export function breakLoose(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (!fighter.effects.some((one) => one.escape !== undefined)) return shakeLoose(battle, fighter, draw);
  const { scores, skills } = fighter.creature;
  const bonus = Math.max(
    skills?.['athletics'] ?? modifierOf(scores[0]),
    skills?.['acrobatics'] ?? modifierOf(scores[1])
  );
  const { faces, face, again } = rollAgain(fighter, 'plain', rollD20('plain', draw), draw);
  const total = face + bonus;
  const holds = fighter.effects
    .filter((one) => one.escape !== undefined)
    .sort((a, b) => (a.escape ?? 0) - (b.escape ?? 0));
  const hold = holds[0];
  if (!hold) return [];
  const made = total >= (hold.escape ?? 10);
  const ability = (skills?.['athletics'] ?? modifierOf(scores[0])) >= bonus ? 'str' : 'dex';
  const beats: Beat[] = [
    {
      is: 'save',
      who: fighter.id,
      name: hold.name,
      ability,
      dc: hold.escape ?? 10,
      roll: { faces, mode: 'plain', bonus, total, ...(again ? { again } : {}) },
      made,
    },
  ];
  if (made) {
    beats.push(
      ...dropEffects(
        fighter,
        (one) =>
          one.name === hold.name && one.from === hold.from && (one.escape !== undefined || one.until === 'grapple')
      )
    );
  }
  return beats;
}

/** What getting up costs a fighter, in feet: half its speed. */
function standingCost(battle: Battle, fighter: Fighter): number {
  return Math.floor(speedOf(battle, fighter) / 10) * 5;
}

/** Whether a fighter is lying down and has the feet left to get up. */
export function mayStand(battle: Battle, fighter: Fighter): boolean {
  const isLying = hasCondition(fighter, 'prone') && speedOf(battle, fighter) > 0;
  return isLying && feetLeft(battle, fighter) >= standingCost(battle, fighter);
}

/** Gets a fighter who is lying down back on its feet, for half its speed. */
export function standUp(battle: Battle, fighter: Fighter): Beat[] {
  if (!mayStand(battle, fighter)) return [];
  fighter.spent.feet += standingCost(battle, fighter);
  return [
    { is: 'stand', who: fighter.id },
    ...dropEffects(fighter, (one) => one.condition === 'prone' && one.until !== 'spell'),
  ];
}
