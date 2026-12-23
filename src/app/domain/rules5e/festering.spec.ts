import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { takeStep } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { mayTend, tendingOf } from '@axe/domain/rules5e/festering';
import { doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { grant, heal, hurt } from '@axe/domain/rules5e/harm';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { breakLoose, doPlain } from '@axe/domain/rules5e/uses';
import { dealtTo, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, HIT, met, ONE, TWENTY } from '@axe/testing/rules5e-met';

const festerOf = ({ effects }: Fighter): EffectOn | undefined => effects.find((one) => one.festers);
const start = (battle: Battle, who: Fighter): Record<string, number> =>
  dealtTo(beginTurn(battle, who, rolls()), who.id);

describe('what a blow leaves on somebody that goes on harming it', () => {
  it('is dealt as each of its turns begins, on and on, till it is put out', () => {
    const at = met('5.1', 'fire-elemental');
    does(at, 'Touch', HIT);
    expect(start(at.battle, at.a)).toEqual({ fire: 6 });
    endTurn(at.battle, at.a, rolls());
    expect(start(at.battle, at.a)).toEqual({ fire: 6 });
    doPlain(at.battle, at.friend, 'tend', 'action', rolls(), 'a');
    expect(festerOf(at.a)).toBeUndefined();
    expect(start(at.battle, at.a)).toEqual({});
  });

  it('is dealt as its turn ends where the words have it, and not as it begins', () => {
    const at = met('5.1', 'magmin');
    does(at, 'Touch', HIT);
    expect(start(at.battle, at.a)).toEqual({});
    expect(dealtTo(endTurn(at.battle, at.a, rolls()), 'a')).toEqual({ fire: 4 });
  });

  it('is dealt as the turn of the one holding it begins, and no more once it is loose', () => {
    const at = met('5.1', 'water-elemental');
    at.a.at = at.foe.at;
    does(at, 'Whelm', ONE);
    expect([hasCondition(at.a, 'grappled'), hasCondition(at.a, 'restrained')]).toEqual([true, true]);
    expect(start(at.battle, at.a)).toEqual({});
    expect(dealtTo(beginTurn(at.battle, at.foe, rolls()), 'a')).toEqual({ bludgeoning: 14 });
    breakLoose(at.battle, at.a, rolls(TWENTY));
    expect(at.a.effects).toEqual([]);
    expect(dealtTo(beginTurn(at.battle, at.foe, rolls()), 'a')).toEqual({});
  });

  it('is resisted as other harm is, and hit points lost to a wound are not, nor taken off temporary ones first', () => {
    const burnt = met('5.1', 'fire-elemental', { resists: ['fire'] });
    does(burnt, 'Touch', HIT);
    expect(start(burnt.battle, burnt.a)).toEqual({ fire: 3 });
    const wounded = met('5.1', 'bearded-devil', { resists: ['slashing'] });
    does(wounded, 'Glaive', HIT, [5, 10], ONE);
    wounded.a.tempHp = 50;
    const { hp } = wounded.a;
    expect(start(wounded.battle, wounded.a)).toEqual({ slashing: 6 });
    expect([hp - wounded.a.hp, wounded.a.tempHp]).toEqual([6, 50]);
  });

  it('is no harm where it is hit points lost: it ends no sleep, asks for no concentration, and fails no death save', () => {
    const at = met('5.1', 'bearded-devil', { hp: 24 });
    does(at, 'Glaive', HIT, [5, 10], ONE);
    at.a.effects.push({ name: 'x', from: 'foe', condition: 'charmed', until: 'hurt' });
    at.a.holding = 'bless';
    at.a.hp = 7;
    expect(beginTurn(at.battle, at.a, rolls()).some(({ is }) => is === 'save')).toBe(false);
    expect([at.a.holding, hasCondition(at.a, 'charmed'), at.a.hp]).toEqual(['bless', true, 1]);
    beginTurn(at.battle, at.a, rolls());
    expect([at.a.hp, at.a.dead, at.a.failed]).toEqual([0, undefined, 0]);
    beginTurn(at.battle, at.a, rolls(TWENTY));
    expect(at.a.failed ?? 0).toBe(0);
    const frail = met('5.1', 'horned-devil', { hp: 1 });
    frail.a.effects.push({
      name: 'Tail',
      from: 'foe',
      festers: { damage: [{ dice: '3d6', type: 'piercing' }], loss: true },
    });
    beginTurn(frail.battle, frail.a, rolls());
    expect([frail.a.hp, frail.a.dead]).toEqual([0, undefined]);
  });

  it('is told of as it comes on, and as it is over', () => {
    const at = met('5.1', 'fire-elemental');
    expect(does(at, 'Touch', HIT)).toContainEqual({ is: 'festers', who: 'a', name: 'Touch', on: true });
    expect(does(at, 'Touch', HIT).filter(({ is }) => is === 'festers')).toEqual([]);
    expect(start(at.battle, at.a)).toEqual({ fire: 6 });
    expect(doPlain(at.battle, at.a, 'tend', 'action', rolls())).toContainEqual({
      is: 'festers',
      who: 'a',
      name: 'Touch',
      on: false,
    });
  });
});

describe('a wound of a devil', () => {
  it('grows with each hit more of the same blow by the older rules, with no save asked again', () => {
    const at = met('5.1', 'bearded-devil');
    does(at, 'Glaive', HIT, [5, 10], ONE);
    expect(start(at.battle, at.a)).toEqual({ slashing: 6 });
    const beats = does(at, 'Glaive', HIT);
    expect(beats.some(({ is }) => is === 'save')).toBe(false);
    expect(start(at.battle, at.a)).toEqual({ slashing: 12 });
    does(at, 'Beard', HIT);
    expect(festerOf(at.a)?.festers?.damage).toHaveLength(2);
  });

  it('is of nobody where the save is made, nor of the undead by the older rules', () => {
    const made = met('5.1', 'bearded-devil');
    does(made, 'Glaive', HIT, [5, 10], TWENTY);
    expect(festerOf(made.a)).toBeUndefined();
    const undead = met('5.1', 'bearded-devil', { type: 'undead' });
    expect(does(undead, 'Glaive', HIT, [5, 10], ONE).some(({ is }) => is === 'save')).toBe(false);
  });

  it('is one at a time by the newer rules, whoever leaves it, and no save is asked of one who has it', () => {
    const at = met('5.2.1', 'bearded-devil');
    does(at, 'Infernal Glaive', HIT, [5, 10], ONE);
    expect(start(at.battle, at.a)).toEqual({ necrotic: 6 });
    const other = fighterIn(at.battle, 'friend');
    other.creature = at.foe.creature;
    other.side = 'foes';
    expect(does({ ...at, foe: other }, 'Infernal Glaive', HIT, [5, 10], ONE).some(({ is }) => is === 'save')).toBe(
      false
    );
    expect(start(at.battle, at.a)).toEqual({ necrotic: 6 });
    expect(at.a.effects.filter((one) => one.festers)).toHaveLength(1);
  });

  it('of a tail that asks a save of its own leaves no second one either, though the tail still harms', () => {
    const at = met('5.2.1', 'horned-devil');
    does(at, 'Infernal Tail', ONE);
    const again = { ...at, foe: at.friend };
    at.friend.creature = at.foe.creature;
    at.friend.side = 'foes';
    expect(dealtTo(does(again, 'Infernal Tail', ONE), 'a').necrotic).toBeGreaterThan(0);
    expect(at.a.effects.filter((one) => one.festers)).toHaveLength(1);
  });

  it('closes by itself after a minute by the newer rules, and not by the older', () => {
    for (const [edition, blow, closes] of [
      ['5.2.1', 'Infernal Glaive', true],
      ['5.1', 'Glaive', false],
    ] as const) {
      const at = met(edition, 'bearded-devil');
      does(at, blow, HIT, [5, 10], ONE);
      for (let round = 0; round < 11; round++) {
        for (const one of at.battle.fighters) {
          beginTurn(at.battle, one, rolls());
          endTurn(at.battle, one, rolls());
        }
        at.battle.round += 1;
      }
      expect(festerOf(at.a) === undefined).toBe(closes);
    }
  });

  it('is closed by magic that heals, and not by a second wind', () => {
    const at = met('5.1', 'bearded-devil');
    does(at, 'Glaive', HIT, [5, 10], ONE);
    heal(at.battle, at.a, 5, 'Second Wind', 'a');
    expect(festerOf(at.a)).toBeDefined();
    heal(at.battle, at.a, 5, 'cure-wounds', 'friend');
    expect(festerOf(at.a)).toBeUndefined();
  });

  it('is stanched with a check of medicine, by itself or by one beside it, and by nobody further off', () => {
    const at = met('5.1', 'bearded-devil');
    does(at, 'Glaive', HIT, [5, 10], ONE);
    expect(tendingOf(at.battle, at.a, at.a)?.chance).toBeCloseTo(0.45);
    doPlain(at.battle, at.a, 'tend', 'action', rolls([11, 20]));
    expect(festerOf(at.a)).toBeDefined();
    at.friend.at = 0;
    expect(mayTend(at.battle, at.friend, at.a)).toBe(false);
    at.friend.at = at.a.at + 20;
    expect(mayTend(at.battle, at.friend, at.a)).toBe(true);
    const beats = doPlain(at.battle, at.friend, 'tend', 'action', rolls([12, 20]), 'a');
    expect(beats).toContainEqual(expect.objectContaining({ is: 'save', who: 'friend', check: true, made: true }));
    expect(festerOf(at.a)).toBeUndefined();
  });
});

describe('putting an end to what goes on harming, on a turn', () => {
  const TEND = 'action/plain/tend';
  const tendsOf = (battle: Battle, who: Fighter) => handUsesOf(battle, who).filter(({ key }) => key === TEND);
  const turnOf = (battle: Battle, who: Fighter): Fighter => {
    battle.turn = who.id;
    beginTurn(battle, who, rolls());
    return who;
  };

  it('is offered while there is something to put an end to within reach, for oneself or a friend', () => {
    const at = met('5.1', 'bearded-devil');
    expect(tendsOf(at.battle, turnOf(at.battle, at.friend))).toEqual([]);
    does(at, 'Glaive', HIT, [5, 10], ONE);
    expect(tendsOf(at.battle, turnOf(at.battle, at.friend))).toEqual([
      expect.objectContaining({ sort: 'plain', name: 'Tend', asks: 'ally', isReady: true }),
    ]);
    expect(prospectsOf(at.battle, at.friend, TEND, handReach(at.battle, at.friend))).toEqual([
      expect.objectContaining({ is: 'frees', chance: 0.45, check: { ability: 'wis', skill: 'medicine', dc: 12 } }),
    ]);
    expect(doByHand(at.battle, at.friend, { key: TEND, targets: ['a'] }, rolls(TWENTY))![0]).toMatchObject({
      is: 'use',
      who: 'friend',
      name: 'Tend',
      targets: ['a'],
    });
    expect([festerOf(at.a), at.friend.spent.action]).toEqual([undefined, true]);
    at.friend.at = 0;
    does(at, 'Glaive', HIT, [5, 10], ONE);
    expect(tendsOf(at.battle, turnOf(at.battle, at.friend))).toEqual([]);
    doByHand(at.battle, turnOf(at.battle, at.a), { key: TEND, targets: ['a'] }, rolls(TWENTY));
    expect(festerOf(at.a)).toBeUndefined();
  });

  it('is what one choosing for itself does for a friend on fire, with no foe near', () => {
    const at = met('5.1', 'fire-elemental', { hp: 30 });
    does(at, 'Touch', HIT);
    at.foe.at = 0;
    at.a.hp = 8;
    turnOf(at.battle, at.friend);
    const names: string[] = [];
    for (let step = takeStep(at.battle, at.friend, rolls()); step; step = takeStep(at.battle, at.friend, rolls()))
      names.push(...step.flatMap((beat) => (beat.is === 'use' ? [beat.name] : [])));
    expect(names).toContain('Tend');
    expect(festerOf(at.a)).toBeUndefined();
  });
});

describe('burning by the newer rules', () => {
  it('is put out by oneself alone, rolling on the ground, and goes on one at a time', () => {
    const at = met('5.2.1', 'fire-elemental');
    does(at, 'Burn', HIT);
    at.friend.creature = rulesShelf('5.2.1').monster('magmin');
    at.friend.side = 'foes';
    does({ ...at, foe: at.friend }, 'Touch', HIT);
    expect(at.a.effects.filter((one) => one.festers)).toHaveLength(1);
    expect(start(at.battle, at.a)).toEqual({ fire: 3 });
    expect(mayTend(at.battle, at.friend, at.a)).toBe(false);
    doPlain(at.battle, at.a, 'tend', 'action', rolls());
    expect([festerOf(at.a), hasCondition(at.a, 'prone')]).toEqual([undefined, true]);
  });
});

describe('a poison that goes on harming', () => {
  it('harms while it lasts, keeps one from healing, and is over with the save that ends it', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      const at = met(edition, 'pit-fiend', { saves: [0, 0, 5, 0, 0, 0], conditionImmune: ['frightened'] });
      does(at, 'Bite', HIT, [1, 6], [1, 6], [1, 6], [1, 6], ONE);
      expect(hasCondition(at.a, 'poisoned')).toBe(true);
      expect(start(at.battle, at.a)).toEqual({ poison: 24 });
      const { hp } = at.a;
      heal(at.battle, at.a, 20, 'cure-wounds', 'friend');
      expect(at.a.hp).toBe(hp);
      endTurn(at.battle, at.a, rolls(TWENTY));
      expect(at.a.effects).toEqual([]);
      heal(at.battle, at.a, 20, 'cure-wounds', 'friend');
      expect(at.a.hp).toBe(hp + 20);
    }
  });

  it('is no worse for a second bite, which asks its save again', () => {
    const at = met('5.1', 'pit-fiend');
    for (const save of [ONE, ONE]) {
      const beats = does(at, 'Bite', HIT, [1, 6], [1, 6], [1, 6], [1, 6], save);
      expect(beats.some(({ is }) => is === 'save')).toBe(true);
    }
    expect(start(at.battle, at.a)).toEqual({ poison: 24 });
  });

  it('is not left on one proof against poison', () => {
    const at = met('5.1', 'pit-fiend', { conditionImmune: ['poisoned'] });
    does(at, 'Bite', HIT, [1, 6], [1, 6], [1, 6], [1, 6], ONE);
    expect(at.a.effects).toEqual([]);
  });
});

describe('what goes on harming, and the one it is on', () => {
  it('goes on harming one who has fallen, as harm to one who is down does', () => {
    const at = met('5.1', 'fire-elemental', { hp: 30 });
    does(at, 'Touch', HIT);
    hurt(at.battle, at.a, [{ amount: at.a.hp, type: 'force' }], { by: 'foe', name: 'x' }, rolls());
    beginTurn(at.battle, at.a, rolls(TWENTY));
    expect(at.a.failed).toBe(1);
  });

  it('is over once it has dealt as much as it deals in all', () => {
    const at = met('5.1', 'fire-elemental');
    does(at, 'Touch', HIT);
    festerOf(at.a)!.festers!.most = 10;
    start(at.battle, at.a);
    expect(festerOf(at.a)).toBeDefined();
    start(at.battle, at.a);
    expect(festerOf(at.a)).toBeUndefined();
  });

  it('is not left as a condition it lies under was not brought', () => {
    const at = met('5.1', 'rug-of-smothering', { conditionImmune: ['grappled'] });
    does(at, 'Smother', HIT);
    expect(at.a.effects).toEqual([]);
    grant(at.battle, at.a, { unhealed: true, while: 'poisoned' }, { name: 'x', by: 'foe' }, rolls());
    expect(at.a.effects).toEqual([]);
  });
});
