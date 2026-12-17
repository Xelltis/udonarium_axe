import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, foesOf, isUp } from '@axe/domain/rules5e/battle';
import { hasLine } from '@axe/domain/rules5e/battle-ground';
import { Aim, attackOfSpell, castsOf, castSpell, doSave, isReady, spend, strike, Use } from '@axe/domain/rules5e/blows';
import { canAct, dropEffects, feetLeft, hasBoon, hasCondition, speedOf, traitOf } from '@axe/domain/rules5e/conditions';
import { grant, heal } from '@axe/domain/rules5e/harm';
import type { ActionStep, AttackAction, CreatureAction, PlainAction } from '@axe/domain/rules5e/rules-data';
import { CLANKING, modifierOf } from '@axe/domain/rules5e/rules-data';
import { Draw, rollD20, rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';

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

/** One use, or the several an attack may be struck by or a list of spells holds. */
function spreadOut(fighter: Fighter, action: CreatureAction, as: Use['as']): Use[] {
  if (!isReady(fighter, action)) return [];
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
      ...weapons,
      ...(traitOf(fighter, 'nimbleEscape') ? [{ as, action: SLIP }] : []),
      ...(traitOf(fighter, 'aggressive') || hasBoon(fighter, 'dash') ? [{ as, action: DASH }] : []),
    ];
  }
  if (spent.pending?.length) return pendingOf(battle, fighter, spent.pending);
  if (spent.action) {
    if (!hasBoon(fighter, 'extraAttack') || spent.hasted) return [];
    return (creature.actions ?? [])
      .filter((one) => one.kind === 'attack' && isReady(fighter, one))
      .map((action) => ({ as, action }));
  }
  return [
    ...(creature.actions ?? []).filter((one) => one.kind !== 'spells').flatMap((one) => spreadOut(fighter, one, as)),
    ...castsOf(battle, fighter, 'action'),
  ];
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
    if (!action || !isReady(fighter, action)) return [];
    if (action.kind === 'spells') {
      return castsOf(battle, fighter, 'action')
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
 * strikes them can turn on somebody else or step between two of them.
 */
export function perform(battle: Battle, fighter: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const { action, as } = use;
  const { spent } = fighter;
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
  if (use.standing) {
    const target = fighterOf(battle, aim.targets?.[0] ?? '');
    if (!target || action.kind !== 'attack') return [];
    use.standing.at = target.at;
    return strikeFrom(battle, fighter, use, target, draw);
  }
  if (!use.cast || action.kind === 'spells') spend(fighter, use);
  if (use.cast) return castSpell(battle, fighter, use, aim, draw);
  const target = fighterOf(battle, aim.targets?.[0] ?? '');
  switch (action.kind) {
    case 'multi':
      spent.pending = (use.steps ?? action.steps).map((one) => ({ ...one, of: [...one.of] }));
      spent.swap = action.swap;
      spent.swapSpells = spellsNamedIn(battle, fighter, action.text);
      return [];
    case 'attack':
      return target ? strike(battle, fighter, action, target, draw) : [];
    case 'save':
      return doSave(battle, fighter, action, aim, as, draw);
    case 'heal': {
      const whom = action.on === 'self' || !target ? fighter : target;
      const rolled = rollDice(action.dice ?? '1', draw).total;
      const amount = action.upToHalf ? Math.min(rolled, Math.max(0, Math.floor(whom.maxHp / 2) - whom.hp)) : rolled;
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: [whom.id] },
        ...heal(battle, whom, amount, action.name, fighter.id),
      ];
    }
    case 'surge':
      spent.action = undefined;
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }];
    case 'hide':
      return [{ is: 'use', who: fighter.id, name: action.name, as, targets: [] }, hide(battle, fighter, draw)];
    case 'gives':
      if (action.gives?.attacksWell) spent.feet = Math.max(spent.feet, 10000);
      return [
        { is: 'use', who: fighter.id, name: action.name, as, targets: [fighter.id] },
        ...grant(battle, fighter, action.gives ?? {}, { name: action.name, by: fighter.id, turns: 600 }, draw),
      ];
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

/** A blow struck by a weapon that hovers somewhere else than its caster. */
function strikeFrom(battle: Battle, fighter: Fighter, use: Use, target: Fighter, draw: Draw): Beat[] {
  const from = { at: fighter.at, span: fighter.span };
  const action = use.action as AttackAction;
  const beside = { ...action, reach: 1000 };
  const beats = strike(battle, fighter, { ...beside, name: use.cast?.spell.id ?? action.name }, target, draw, {
    magical: true,
    plus: use.cast?.spell.plusAbility ? use.cast.plus : 0,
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
      return [told, ...breakLoose(fighter, draw)];
  }
}

/** What somebody's going unseen comes to, rolled for the worse in armour that clanks. */
export function rollToHide({ creature: { skills, scores, tags } }: Fighter, draw: Draw): number {
  const { face } = rollD20(tags?.includes(CLANKING) ? 'disadvantage' : 'plain', draw);
  return face + (skills?.['stealth'] ?? modifierOf(scores[1]));
}

/** Hides a fighter nobody of the other side has a clear line to; it comes to nothing for one who is seen. */
function hide(battle: Battle, fighter: Fighter, draw: Draw): Beat {
  const total = rollToHide(fighter, draw);
  const seen = foesOf(battle, fighter).some((foe) => canAct(foe) && hasLine(battle.ground, foe, fighter));
  if (!seen) fighter.hidden = total;
  return { is: 'hide', who: fighter.id, total: seen ? 0 : total };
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

/** What holds a fighter that it can break loose of. */
export function holdOn(fighter: Fighter): { dc: number; names: string[] } | null {
  const holds = fighter.effects.filter((one) => one.escape !== undefined);
  if (holds.length === 0) return null;
  return { dc: Math.min(...holds.map((one) => one.escape ?? 10)), names: holds.map((one) => one.name) };
}

function breakLoose(fighter: Fighter, draw: Draw): Beat[] {
  const { scores, skills } = fighter.creature;
  const bonus = Math.max(
    skills?.['athletics'] ?? modifierOf(scores[0]),
    skills?.['acrobatics'] ?? modifierOf(scores[1])
  );
  const face = rollDie(20, draw);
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
      roll: { faces: [face], mode: 'plain', bonus, total },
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
