import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn, winnerOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import type { Aim } from '@axe/domain/rules5e/blows';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, HAND_LEAVE, handUsesOf } from '@axe/domain/rules5e/hand';
import { die, hurt } from '@axe/domain/rules5e/harm';
import { bodyOf, comeOutOf, isPossessed, mayPossess, riderOf } from '@axe/domain/rules5e/possessing';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { proficiencyOf } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { casterOf, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { does, type Met, met, ONE, TWENTY, useOf } from '@axe/testing/rules5e-met';

const EDITIONS = ['5.1', '5.2.1'] as const;

/** A ghost that has gone into the body of `a`, on its own turn, with `friend` beside the two. */
function possessed(edition: RulesEdition, a: Partial<Creature> = {}): Met & { beats: Beat[] } {
  const at = met(edition, 'ghost', a);
  beginTurn(at.battle, at.foe, rolls());
  const beats = does(at, 'Possession', ONE);
  return { ...at, beats };
}

function dealt(battle: Battle, target: Fighter, amount: number): Beat[] {
  const harm = [{ type: 'fire', amount, thrown: { dice: '', faces: [], total: amount } }] as never;
  return hurt(battle, target, harm, { by: 'friend', name: 'x' }, rolls());
}

/** What a fighter does by itself till its turn is over, as many times as that takes. */
function plays(battle: Battle, fighter: Fighter): Beat[] {
  const beats: Beat[] = [];
  for (let step = 0; step < 20; step++) {
    const more = takeStep(battle, fighter, rolls());
    if (!more) break;
    beats.push(...more);
  }
  return beats;
}

/** Has somebody do something of its own, by the name of it, to others. */
function acts(battle: Battle, who: Fighter, name: string, aim: Aim, ...dice: (readonly [number, number])[]): Beat[] {
  battle.turn = who.id;
  who.spent = freshTurn();
  const use = usesOf(battle, who, 'action').find(({ action }) => action.name === name);
  if (!use) throw new Error(`no ${name}`);
  return perform(battle, who, use, aim, rolls(...dice));
}

describe.each(EDITIONS)('a ghost that possesses one, by the rules of %s', (edition) => {
  it('goes out of sight into the body of one that fails the save, which is on its side from then on', () => {
    const at = possessed(edition);
    const { battle, foe, a, beats } = at;
    expect(beats).toContainEqual({ is: 'possess', who: 'a', by: 'foe', name: 'Possession', on: true });
    expect([foe.gone, a.side, a.home]).toEqual([true, 'foes', 'party']);
    expect([riderOf(battle, a), bodyOf(battle, foe)]).toEqual([foe, a]);
    expect(beats.some(({ is }) => is === 'sway')).toBe(false);
  });

  it('does nothing to one that makes the save, nor again till a long rest', () => {
    const at = met(edition, 'ghost');
    does(at, 'Possession', TWENTY);
    expect([isPossessed(at.a), at.foe.gone]).toEqual([false, undefined]);
    delete at.foe.used['Possession'];
    does(at, 'Possession', ONE);
    expect(isPossessed(at.a)).toBe(false);
  });

  it('goes into a humanoid alone, and into none that is warded from its kind or possessed already', () => {
    const beast = met(edition, 'ghost', { type: 'beast' });
    does(beast, 'Possession', ONE);
    const warded = met(edition, 'ghost');
    warded.a.effects.push({ name: 'x', from: 'a', boon: { wardedFrom: ['undead'] } });
    does(warded, 'Possession', ONE);
    expect([isPossessed(beast.a), isPossessed(warded.a)]).toEqual([false, false]);
    const { battle, foe } = warded;
    foe.used = {};
    foe.spent = freshTurn();
    const { aim } = bestAim(battle, foe, useOf(warded, 'Possession')!, temperOf(foe));
    expect(aim.targets ?? []).not.toContain('a');
    const taken = met(edition, 'ghost');
    expect(mayPossess(taken.battle, taken.friend, taken.a)).toBe(true);
    does(taken, 'Possession', ONE);
    expect(mayPossess(taken.battle, taken.friend, taken.a)).toBe(false);
  });

  it('goes into none within a circle drawn against its kind', () => {
    const { battle, foe, a } = met(edition, 'ghost');
    const circle = { spell: 'magic-circle', way: 'keeps-out', from: 'friend', cells: [a.at], centre: a.at, level: 3 };
    battle.standing.push(circle as never);
    expect(mayPossess(battle, foe, a)).toBe(false);
    battle.standing.pop();
    expect(mayPossess(battle, foe, a)).toBe(true);
  });

  it('has whose body it is stop concentrating', () => {
    const at = met(edition, 'ghost');
    at.a.holding = 'bless';
    at.friend.effects.push({ name: 'bless', from: 'a', held: true, boon: {} });
    does(at, 'Possession', ONE);
    expect([at.a.holding, at.friend.effects]).toEqual([undefined, []]);
  });

  it('acts in the body on its own turn, and the body does nothing on that of whose it is', () => {
    const { battle, foe, a } = possessed(edition);
    endTurn(battle, foe, rolls());
    beginTurn(battle, a, rolls());
    expect(takeStep(battle, a, rolls())).toBeNull();
    expect(doByHand(battle, a, { key: HAND_LEAVE }, rolls())).toBeNull();
    endTurn(battle, a, rolls());
    battle.round = 2;
    beginTurn(battle, foe, rolls());
    const struck = plays(battle, foe).filter((beat) => beat.is === 'attack');
    expect(struck.length).toBeGreaterThan(0);
    expect(struck.every((beat) => beat.who === 'a' && beat.target === 'friend')).toBe(true);
    expect(battle.turn).toBe('foe');
  });

  it('goes on in the body with what is left of the turn it went into it in', () => {
    const at = met(edition, 'ghost');
    beginTurn(at.battle, at.foe, rolls());
    at.foe.spent.feet = 10;
    at.foe.spent.action = true;
    const use = usesOf(at.battle, at.foe, 'action');
    expect(use).toEqual([]);
    at.foe.spent.action = false;
    perform(at.battle, at.foe, useOf(at, 'Possession')!, { targets: ['a'] }, rolls(ONE));
    expect([at.a.spent.action, at.a.spent.feet]).toEqual([true, 10]);
  });

  it('has the one reaction the body has, back on its own turn and not on that of whose body it is', () => {
    const { battle, foe, a } = possessed(edition);
    a.reacted = true;
    beginTurn(battle, a, rolls());
    expect(a.reacted).toBe(true);
    beginTurn(battle, foe, rolls());
    expect(a.reacted).toBeUndefined();
  });

  it('has used its reaction in the body where it had outside it, and outside it where the body has', () => {
    const at = met(edition, 'ghost');
    beginTurn(at.battle, at.foe, rolls());
    at.foe.reacted = true;
    does(at, 'Possession', ONE);
    expect(at.a.reacted).toBe(true);
    const { battle, foe, a } = possessed(edition);
    a.reacted = true;
    comeOutOf(battle, a);
    expect([foe.gone, foe.reacted]).toEqual([undefined, true]);
  });

  it('is got at by nothing while it is in the body', () => {
    const { battle, foe, friend } = possessed(edition);
    dealt(battle, foe, 20);
    expect(foe.hp).toBe(foe.maxHp);
    battle.turn = 'friend';
    friend.spent = freshTurn();
    const [club] = usesOf(battle, friend, 'action').filter(({ action }) => action.name === 'Club');
    expect(bestAim(battle, friend, club, temperOf(friend)).aim.targets).toEqual(['a']);
  });

  it('comes out within five feet as the body has no hit points left, which then lies there its own again', () => {
    const { battle, foe, a } = possessed(edition, { hp: 30 });
    battle.turn = 'friend';
    const beats = dealt(battle, a, 30);
    expect(beats).toContainEqual({ is: 'possess', who: 'a', by: 'foe', name: 'Possession', on: false });
    expect([a.side, a.home, a.hp, a.dead, isPossessed(a)]).toEqual(['party', undefined, 0, undefined, false]);
    expect(beats.findIndex(({ is }) => is === 'possess')).toBeLessThan(beats.findIndex(({ is }) => is === 'down'));
    expect([foe.gone, foe.effects]).toEqual([undefined, []]);
    expect(foe.at).not.toBe(a.at);
    expect(feetBetween(battle.ground.grid, foe, a)).toBe(5);
    expect(a.inured).toContainEqual({ name: 'Possession', by: 'foe' });
  });

  it('leaves the body with its bonus action, and has the rest of its turn for itself', () => {
    const { battle, foe, a } = possessed(edition);
    beginTurn(battle, foe, rolls());
    expect(handUsesOf(battle, a)[0]).toMatchObject({ key: HAND_LEAVE, as: 'bonus', isReady: true });
    expect(doByHand(battle, foe, { key: HAND_LEAVE }, rolls())).not.toBeNull();
    expect([foe.gone, foe.spent.bonus, foe.spent.action, isPossessed(a)]).toEqual([undefined, true, undefined, false]);
    expect(plays(battle, foe).some((beat) => beat.is === 'use' && beat.who === 'foe')).toBe(true);
    expect(a.creature.id).toBe('dummy');
  });

  it('has the body do by hand what it may, and no more once its bonus action is spent', () => {
    const { battle, foe, a } = possessed(edition);
    beginTurn(battle, foe, rolls());
    a.spent.bonus = true;
    expect(handUsesOf(battle, a)[0]).toMatchObject({ key: HAND_LEAVE, isReady: false });
    expect(doByHand(battle, foe, { key: HAND_LEAVE }, rolls())).toBeNull();
    const blow = edition === '5.1' ? 'Club' : 'Withering Touch';
    const key = handUsesOf(battle, a).find(({ name }) => name === blow)!.key;
    const beats = doByHand(battle, foe, { key, targets: ['friend'] }, rolls()) ?? [];
    expect(beats).toContainEqual(expect.objectContaining({ is: 'attack', who: 'a', target: 'friend', name: blow }));
  });

  it('leaves a body that can do nothing, or has nobody left to strike at', () => {
    const held = possessed(edition);
    held.a.effects.push({ name: 'x', from: 'friend', condition: 'stunned' });
    beginTurn(held.battle, held.foe, rolls());
    takeStep(held.battle, held.foe, rolls());
    expect(isPossessed(held.a)).toBe(false);

    const alone = possessed(edition);
    alone.friend.hp = 0;
    beginTurn(alone.battle, alone.foe, rolls());
    const beats = plays(alone.battle, alone.foe);
    expect(isPossessed(alone.a)).toBe(false);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'attack', who: 'foe', target: 'a' }));
  });

  it('keeps the fight going on for both sides', () => {
    const { battle, friend } = possessed(edition);
    friend.hp = 0;
    expect(winnerOf(battle)).toBeNull();
  });

  it('is there again once the one whose body it is dies', () => {
    const { battle, foe, a } = possessed(edition);
    die(battle, a, rolls());
    expect([a.dead, a.side, foe.gone, isPossessed(a)]).toEqual([true, 'party', undefined, false]);
  });

  it('is there again at its turn where anything else has put an end to it', () => {
    const { battle, foe, a } = possessed(edition);
    a.effects = [];
    foe.at = 0;
    beginTurn(battle, foe, rolls());
    expect([foe.gone, feetBetween(battle.ground.grid, foe, a)]).toEqual([undefined, 5]);
  });

  it('is driven out by one who dispels evil and good', () => {
    const { battle, foe, a } = possessed(edition);
    const caster = fighterIn(battle, 'friend');
    caster.creature = casterOf({ 'dispel-evil-and-good': 5 });
    battle.turn = 'friend';
    caster.spent = freshTurn();
    const cast = usesOf(battle, caster, 'action').find((use) => use.cast?.spell.id === 'dispel-evil-and-good')!;
    perform(battle, caster, cast, { targets: ['friend'], at: caster.at }, rolls());
    caster.spent = freshTurn();
    const release = usesOf(battle, caster, 'action').find((use) => use.cast?.way === 'release')!;
    const { aim, worth } = bestAim(battle, caster, release, temperOf(caster));
    expect([aim.targets, worth > 0]).toEqual([['a'], true]);
    perform(battle, caster, release, { targets: ['a'] }, rolls());
    expect([isPossessed(a), a.side, foe.gone]).toEqual([false, 'party', undefined]);
  });

  it('may use what it does it with again once that is back, which is thrown for on its own turns', () => {
    const { battle, foe } = possessed(edition);
    expect(foe.used['Possession']).toBeTruthy();
    const beats = beginTurn(battle, foe, rolls([6, 6]));
    expect(beats).toContainEqual({ is: 'recharge', who: 'foe', name: 'Possession', face: 6, ready: true });
  });
});

describe('the body a ghost is in', () => {
  const rogue = (edition: RulesEdition): Creature => adventurerOf('rogue', 5, edition, {});

  it('strikes by the older rules as it did, unpractised, with none of what its calling taught it', () => {
    const own = rogue('5.1');
    const { a, foe } = possessed('5.1', { ...own, hp: 500 });
    const blow = own.actions!.find((one) => one.kind === 'attack')!;
    expect(a.creature.actions).toContainEqual({ ...blow, bonus: blow.bonus - proficiencyOf(own.cr) });
    expect(a.creature.actions!.every(({ kind }) => kind === 'attack')).toBe(true);
    expect(a.creature.traits!.some(({ does }) => does === 'sneakAttack')).toBe(false);
    expect(a.creature.scores).toEqual([...own.scores.slice(0, 3), ...foe.creature.scores.slice(3)]);
    expect(a.creature.saves.slice(3)).toEqual([0, 1, 3]);
    expect(a.creature.conditionImmune).toEqual(expect.arrayContaining(['charmed', 'frightened']));
    expect([a.creature.ac, a.creature.speed, a.hp]).toEqual([own.ac, own.speed, 500]);
  });

  it('does by the newer what the ghost does, with its own strength, speed and saves', () => {
    const own = rogue('5.2.1');
    const { a, foe } = possessed('5.2.1', { ...own, hp: 500 });
    expect(a.creature.actions!.map(({ name }) => name)).toEqual(['Multiattack', 'Withering Touch', 'Horrific Visage']);
    expect(a.creature.scores).toEqual([...own.scores.slice(0, 3), ...foe.creature.scores.slice(3)]);
    expect([a.creature.saves, a.creature.speed, a.creature.conditionImmune]).toEqual([
      own.saves,
      own.speed,
      own.conditionImmune,
    ]);
  });
});

describe('turning the undead in the body of another', () => {
  function turned(edition: RulesEdition, level: number, ...dice: (readonly [number, number])[]) {
    const at = possessed(edition);
    at.friend.creature = adventurerOf('cleric', level, edition, {});
    const beats = acts(at.battle, at.friend, 'Turn Undead', { at: at.friend.at }, ...dice);
    return { ...at, beats };
  }

  it('has it come out turned by the older rules, and leaves it in where it makes the save', () => {
    const { battle, foe, a, beats } = turned('5.1', 5, ONE);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'foe', made: false }));
    expect([isPossessed(a), foe.gone, foe.effects.map(({ flees }) => flees)]).toEqual([false, undefined, ['turned']]);
    expect(feetBetween(battle.ground.grid, foe, a)).toBe(5);

    const kept = turned('5.1', 5, TWENTY);
    expect([isPossessed(kept.a), kept.foe.gone]).toEqual([true, true]);
  });

  it('destroys it there where it is of no more challenge than that takes', () => {
    const { foe, a, beats } = turned('5.1', 17, ONE);
    expect([foe.dead, isPossessed(a), a.side, a.dead]).toEqual([true, false, 'party', undefined]);
    expect(beats).toContainEqual({ is: 'dead', who: 'foe' });
  });

  it('has it do nothing in the body by the newer rules, nor leave that', () => {
    const { battle, foe, a } = turned('5.2.1', 3, ONE);
    expect([isPossessed(a), foe.gone]).toEqual([true, true]);
    beginTurn(battle, foe, rolls());
    expect(takeStep(battle, foe, rolls())).toBeNull();
    expect(doByHand(battle, foe, { key: HAND_LEAVE }, rolls())).toBeNull();
  });

  it('is sent home out of the body by the newer rules by one who dispels evil and good, and not by the older', () => {
    for (const edition of EDITIONS) {
      const { battle, foe, a, friend } = possessed(edition);
      friend.creature = casterOf({ 'dispel-evil-and-good': 5 });
      battle.turn = 'friend';
      friend.spent = freshTurn();
      const cast = usesOf(battle, friend, 'action').find((use) => use.cast?.spell.id === 'dispel-evil-and-good')!;
      perform(battle, friend, cast, { targets: ['friend'], at: friend.at }, rolls());
      friend.spent = freshTurn();
      const dismiss = usesOf(battle, friend, 'action').find(({ cast: one }) => one?.way === 'dismiss')!;
      const { aim } = bestAim(battle, friend, dismiss, temperOf(friend));
      expect(aim.targets?.includes('a') ?? false, edition).toBe(edition === '5.2.1');
      if (edition === '5.1') continue;
      perform(battle, friend, dismiss, { targets: ['a'] }, rolls(ONE));
      expect([isPossessed(a), a.side, foe.gone, winnerOf(battle)]).toEqual([false, 'party', true, 'party']);
    }
  });
});

describe('a ghost by itself', () => {
  it('goes into the body of one beside it before it strikes at anybody', () => {
    for (const edition of EDITIONS) {
      const { battle, foe } = met(edition, 'ghost');
      beginTurn(battle, foe, rolls());
      const first = plays(battle, foe).find((beat) => beat.is === 'use');
      expect(first, edition).toMatchObject({ name: 'Possession' });
    }
  });
});
