import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, freshTurn, isDown, isUp } from '@axe/domain/rules5e/battle';
import { cellsOfArea, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { rollAgain, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { boonsOf, dropEffects, GONE, stopHolding, traitOf } from '@axe/domain/rules5e/conditions';
import { actAddled } from '@axe/domain/rules5e/confusion';
import { askSaves, heal, hurt, inflict, LOSES_ACTION, LOSES_TURN, saveAgainstDeath } from '@axe/domain/rules5e/harm';
import type { EffectArea } from '@axe/domain/rules5e/rules-data';
import { ABILITIES, modifierOf } from '@axe/domain/rules5e/rules-data';
import { Draw, rollD20, rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';
import { catchBy } from '@axe/domain/rules5e/standing-spells';

/** What happens as a fighter's turn begins, and the fighter made ready to act. */
export function beginTurn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  battle.turn = fighter.id;
  fighter.spent = freshTurn();
  fighter.reacted = undefined;
  fighter.dodging = undefined;
  fighter.legendaryUsed = undefined;
  for (const standing of battle.standing) standing.caught = undefined;
  for (const { spent } of battle.fighters) {
    spent.sneaked = undefined;
    spent.savaged = undefined;
  }
  const beats: Beat[] = [{ is: 'turn', who: fighter.id, round: battle.round }];
  for (const other of battle.fighters) {
    beats.push(...dropEffects(other, (one) => one.until === 'sourceStart' && one.from === fighter.id));
  }
  beats.push(...dropEffects(fighter, (one) => one.until === 'targetStart' && !one.later));
  if (fighter.dead) return beats;
  if (fighter.gone) {
    beats.push(...seekWayOut(battle, fighter, draw));
    if (fighter.gone) return beats;
    fighter.spent.action = true;
  }
  if (isDown(fighter)) return [...beats, ...saveAgainstDeath(battle, fighter, draw)];
  beats.push(...comeDue(battle, fighter, (one) => one.until === 'targetStart', draw));
  beats.push(...closeWounds(battle, fighter));
  beats.push(...rally(battle, fighter));
  beats.push(...hearten(fighter));
  beats.push(...recover(fighter, draw));
  for (const other of battle.fighters) {
    const aura = traitOf(other, 'aura');
    if (!aura?.save || other.side === fighter.side || !isUp(other) || !isUp(fighter)) continue;
    if (!isAround(battle, other, fighter, aura.area)) continue;
    const asked = { save: aura.save, dc: aura.dc, fail: aura.fail, half: aura.half };
    beats.push(...askSaves(battle, other, [fighter], asked, { name: aura.name }, draw));
  }
  if (battle.edition === '5.1') beats.push(...standIn(battle, fighter, draw));
  if (fighter.effects.some((one) => one.name === LOSES_TURN)) {
    fighter.spent = { ...fighter.spent, action: true, bonus: true, feet: 10000 };
  } else if (fighter.effects.some((one) => one.name === LOSES_ACTION)) {
    fighter.spent.action = true;
  }
  beats.push(...actAddled(battle, fighter, draw));
  return beats;
}

/**
 * Has one kept out of the fight spend its action looking for the way back, where there is one: a check
 * against how hard the way is to find. Finding it ends the spell that keeps it away.
 */
function seekWayOut(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const on = fighter.effects.find((one) => one.name === GONE && one.wayOut !== undefined);
  if (!on?.wayOut) return [];
  const { ability, dc, skill, knows, name } = on.wayOut;
  const beats: Beat[] = [];
  let made = knows?.includes(fighter.creature.id) === true;
  if (!made) {
    const { scores, skills } = fighter.creature;
    const bonus = (skill ? skills?.[skill] : undefined) ?? modifierOf(scores[ABILITIES.indexOf(ability)]);
    const { faces, face, again } = rollAgain(fighter, 'plain', rollD20('plain', draw), draw);
    const total = face + bonus;
    made = total >= dc;
    const roll = { faces, mode: 'plain' as const, bonus, total, ...(again ? { again } : {}) };
    beats.push({ is: 'save', who: fighter.id, name, ability, dc, roll, made });
  }
  if (!made) return beats;
  const caster = fighterOf(battle, on.from);
  if (caster?.holding !== undefined && on.held) return [...beats, ...stopHolding(battle, caster)];
  beats.push(...dropEffects(fighter, (one) => one === on));
  fighter.gone = undefined;
  beats.push({ is: 'back', who: fighter.id });
  return beats;
}

/** What happens as a fighter's turn ends. */
export function endTurn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  fighter.spent.pending = undefined;
  if (isUp(fighter)) {
    beats.push(...comeDue(battle, fighter, (one) => one.until === 'targetEnd' && !one.fresh, draw));
    if (battle.edition === '5.2.1') beats.push(...standIn(battle, fighter, draw));
    beats.push(...shakeOff(battle, fighter, draw));
    const aura = traitOf(fighter, 'aura');
    if (aura?.fail && !aura.save && isUp(fighter)) {
      for (const other of battle.fighters) {
        if (other.side === fighter.side || !isUp(other) || !isAround(battle, fighter, other, aura.area)) continue;
        const from = { name: aura.name, by: fighter.id };
        beats.push(...inflict(battle, fighter, other, aura.fail, from, { magical: true }, draw));
      }
    }
  }
  beats.push(...wearOff(battle, fighter));
  return beats;
}

function isAround(battle: Battle, source: Fighter, other: Fighter, area: EffectArea | undefined): boolean {
  const cells = new Set(cellsOfArea(battle.ground, area ?? { shape: 'emanation', size: 5 }, source, source.at));
  return footprintOf(battle.ground.grid, other).some((cell) => cells.has(cell));
}

function standIn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  return [...battle.standing].flatMap((standing) => catchBy(battle, standing, fighter, draw));
}

function comeDue(battle: Battle, fighter: Fighter, which: (one: EffectOn) => boolean, draw: Draw): Beat[] {
  const due = fighter.effects.filter((one) => one.later && which(one));
  fighter.effects = fighter.effects.filter((one) => !due.includes(one));
  return due.flatMap((one) =>
    hurt(
      battle,
      fighter,
      (one.later ?? []).map((roll) => {
        const thrown = rollDice(roll.dice, draw);
        const type = Array.isArray(roll.type) ? roll.type[0] : roll.type === 'same' ? ('force' as const) : roll.type;
        return { type, amount: thrown.total, thrown };
      }),
      { by: one.from, name: one.name, magical: true },
      draw
    )
  );
}

function closeWounds(battle: Battle, fighter: Fighter): Beat[] {
  const trait = traitOf(fighter, 'regeneration');
  const stopped = trait?.stoppedBy?.some((type) => fighter.hurtBy?.includes(type)) ?? false;
  fighter.hurtBy = undefined;
  if (!trait?.heals || stopped || fighter.hp >= fighter.maxHp) return [];
  return heal(battle, fighter, trait.heals, trait.name, fighter.id);
}

/** What one who will not fall gets back as its turn begins, while it has no more than half its hit points. */
function rally(battle: Battle, fighter: Fighter): Beat[] {
  const trait = traitOf(fighter, 'survivor');
  if (!trait || fighter.hp <= 0 || fighter.hp * 2 > fighter.maxHp) return [];
  return heal(battle, fighter, 5 + modifierOf(fighter.creature.scores[2]), trait.name, fighter.id);
}

/** The temporary hit points a boon gives one again as its turn begins, where it has fewer. */
function hearten(fighter: Fighter): Beat[] {
  const amount = Math.max(0, ...boonsOf(fighter).map((boon) => boon.heartens ?? 0));
  if (amount <= fighter.tempHp) return [];
  fighter.tempHp = amount;
  return [{ is: 'shielded', who: fighter.id, amount, tempHp: amount }];
}

/** Rolls for what comes back only on a good enough die. */
function recover(fighter: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  const { actions, bonus, reactions } = fighter.creature;
  for (const action of [...(actions ?? []), ...(bonus ?? []), ...(reactions ?? [])]) {
    if (action.recharge === undefined || !fighter.used[action.name]) continue;
    const face = rollDie(6, draw);
    const ready = face >= action.recharge;
    if (ready) delete fighter.used[action.name];
    beats.push({ is: 'recharge', who: fighter.id, name: action.name, face, ready });
  }
  return beats;
}

/** Saves rolled at the end of a turn to be rid of what asks for one; failing some makes it worse. */
function shakeOff(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  const asked = new Map<string, EffectOn>();
  for (const one of fighter.effects) if (one.save) asked.set(`${one.from} ${one.name}`, one);
  for (const [key, one] of asked) {
    if (!one.save || !isUp(fighter)) continue;
    const spell = battle.spellOf(one.name) !== undefined;
    const same = (other: EffectOn): boolean => `${other.from} ${other.name}` === key && other.save !== undefined;
    const brings = fighter.effects.filter(same).flatMap(({ condition }) => condition ?? []);
    const against = { name: one.name, spell, brings, grave: true };
    const save = rollSave(battle, fighter, one.save.ability, one.save.dc, against, draw);
    beats.push(save.beat);
    if (save.made) {
      beats.push(...dropEffects(fighter, same));
      continue;
    }
    if (!one.worse) continue;
    const { worse } = one;
    const source = fighterOf(battle, one.from) ?? fighter;
    const gone = dropEffects(fighter, same);
    beats.push(...gone);
    const from = { name: one.name, by: one.from, save: one.save, held: one.held, turns: one.turns };
    beats.push(...inflict(battle, source, fighter, worse, from, { magical: true }, draw));
  }
  return beats;
}

/** Counts a turn off everything that runs out with the turns of the one whose turn ends. */
function wearOff(battle: Battle, fighter: Fighter): Beat[] {
  const beats: Beat[] = [];
  const isOver = (one: EffectOn, on: Fighter): boolean => {
    if (one.until === 'targetEnd' && on.id === fighter.id) {
      if (!one.fresh) return true;
      one.fresh = undefined;
      return false;
    }
    if (one.from !== fighter.id) return false;
    if (one.until === 'sourceEnd') {
      if (!one.fresh) return true;
      one.fresh = undefined;
      return false;
    }
    if (one.turns === undefined) return false;
    if (one.fresh) {
      one.fresh = undefined;
      return false;
    }
    one.turns--;
    return one.turns <= 0;
  };
  for (const other of battle.fighters) {
    const over = new Set(other.effects.filter((one) => isOver(one, other)));
    if (over.size === 0) continue;
    beats.push(...dropEffects(other, (one) => over.has(one)));
    if (other.gone && !other.effects.some((one) => one.name === GONE)) {
      other.gone = undefined;
      beats.push({ is: 'back', who: other.id });
    }
  }
  for (const standing of battle.standing) if (standing.from === fighter.id) standing.turns--;
  battle.standing = battle.standing.filter((one) => one.turns > 0);
  const held = fighter.holding;
  if (held && !battle.standing.some((one) => one.from === fighter.id && one.held) && !isHeldAnywhere(battle, fighter)) {
    fighter.holding = undefined;
  }
  return beats;
}

function isHeldAnywhere(battle: Battle, fighter: Fighter): boolean {
  return battle.fighters.some((other) => other.effects.some((one) => one.held && one.from === fighter.id));
}
