import { type Battle, type Beat, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { dropHeld } from '@axe/domain/rules5e/dropped-weapons';
import { doByHand, type HandUse, handUsesOf } from '@axe/domain/rules5e/hand';
import { GRAPPLE, handsLeft } from '@axe/domain/rules5e/hands';
import { gatherLamps, handleLamp, type LampDeed, setOutLit, torchBlowsOf } from '@axe/domain/rules5e/lamp-deeds';
import { type Lamp, LAMPS, NO_LIGHTS } from '@axe/domain/rules5e/lamps';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { handDoes } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { armedHero, type ArmedHow, dueling } from '@axe/testing/rules5e-weapons';

const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const COLS = 30;
const at = (col: number, row: number) => row * COLS + col;

/** A dark hall with one of the party, a friend beside it and a foe far off, and what the party has to light. */
function hall(
  edition: RulesEdition,
  goods: Record<string, number> = { torch: 3, tinderbox: 1 },
  creature: Creature = dummy()
): { battle: Battle; me: Fighter; pal: Fighter } {
  const battle = battleOf(
    [
      ['me', creature, 5, 5],
      ['pal', dummy(), 6, 5],
      ['foe', dummy(), 20, 5],
    ],
    { edition, ground: openGround(COLS, 12) }
  );
  battle.ground.cells.fill(GROUND.dark);
  battle.goods = goods;
  battle.lights = NO_LIGHTS;
  battle.turn = 'me';
  return { battle, me: fighterIn(battle, 'me'), pal: fighterIn(battle, 'pal') };
}

const isWithLight = (name: string): boolean => LAMPS.some((id) => name.startsWith(`gear/${id}/`));

/** The deeds with lights somebody may do by hand in its turn, each with what it takes. */
function deeds(battle: Battle, who: Fighter): Record<string, string> {
  const uses = handUsesOf(battle, who).filter(({ name, isReady }) => isReady && isWithLight(name));
  return Object.fromEntries(uses.map(({ name, as, isFree }) => [name.slice('gear/'.length), isFree ? 'free' : as]));
}

function useOf(battle: Battle, who: Fighter, name: string): HandUse {
  return handUsesOf(battle, who).find((one) => one.name === `gear/${name}` && one.isReady)!;
}

function does(battle: Battle, who: Fighter, name: string, cell?: number): Beat[] | null {
  battle.turn = who.id;
  const { key } = useOf(battle, who, name);
  return doByHand(battle, who, { key, ...(cell === undefined ? {} : { at: cell }) }, rolls());
}

const torch = (left = 600): Lamp => ({ id: 'torch', left });

describe('lighting a light in a fight', () => {
  it('takes an action for a torch by the older book and a bonus action by the newer', () => {
    expect(deeds(...both(hall('5.1')))).toEqual({ 'torch/light': 'action' });
    expect(deeds(...both(hall('5.2.1')))).toEqual({ 'torch/light': 'bonus' });
  });

  it('is done with a lamp, a lantern or a candle by the newer book alone, as the older one has it take a minute', () => {
    const goods = { lamp: 1, 'hooded-lantern': 1, candle: 1, oil: 2, tinderbox: 1 };
    expect(deeds(...both(hall('5.1', goods)))).toEqual({});
    expect(deeds(...both(hall('5.2.1', goods)))).toEqual({
      'lamp/light': 'bonus',
      'hooded-lantern/light': 'bonus',
      'candle/light': 'bonus',
    });
  });

  it.each(BOOKS)('has a torch burn in the hand, out of what the party has, by %s', (edition) => {
    const { battle, me } = hall(edition);
    const hands = handsLeft(battle, me);
    expect(does(battle, me, 'torch/light')).toContainEqual({ is: 'lamp', who: 'me', lamp: 'torch', does: 'lit' });
    expect([me.lamp, battle.goods]).toMatchObject([torch(), { torch: 2 }]);
    expect(handsLeft(battle, me)).toBe(hands - 1);
    expect(deeds(battle, me)).not.toHaveProperty('torch/light');
  });

  it.each(BOOKS)('needs a tinderbox, or a flame beside whoever does it, by %s', (edition) => {
    const { battle, me, pal } = hall(edition, { torch: 1 });
    expect(deeds(battle, me)).toEqual({});
    pal.lamp = torch();
    expect(deeds(battle, me)).toHaveProperty('torch/light');
    pal.at = at(9, 5);
    expect(deeds(battle, me)).toEqual({});
  });

  it('is done to a torch or a candle with a clockwork device that lights one, by whoever may play with it', () => {
    const goods = { torch: 1, candle: 1, lamp: 1, oil: 1 };
    const withDevice = (edition: RulesEdition, kind: string): ReturnType<typeof hall> => {
      const all = hall(edition, goods);
      all.me.effects.push({ name: `gear/device-${kind}`, from: 'me', turns: 100 });
      return all;
    };
    const older = withDevice('5.1', 'fire-starter');
    const [asAction, asBonus] = ['action', 'bonus'].map((as) => ({ 'torch/light': as, 'candle/light': as }));
    expect([deeds(older.battle, older.me), deeds(older.battle, older.pal)]).toEqual([asAction, {}]);
    const newer = withDevice('5.2.1', 'ignites');
    newer.battle.turn = 'pal';
    expect(deeds(newer.battle, newer.pal)).toEqual(asBonus);
    expect(deeds(...both(withDevice('5.2.1', 'sparks')))).toEqual({});
  });

  it('is nothing a foe, or one with no hands, does with what the party has', () => {
    const { battle, me } = hall('5.2.1');
    const foe = fighterIn(battle, 'foe');
    battle.turn = 'foe';
    foe.side = 'foes';
    expect(deeds(battle, foe)).toEqual({});
    battle.turn = 'me';
    me.creature = dummy({ type: 'beast', actions: [] });
    expect(deeds(battle, me)).toEqual({});
  });

  it('is done by one of no calling with a single hand free, and not with both taken', () => {
    const { battle, me, pal } = hall('5.2.1');
    const foe = fighterIn(battle, 'foe');
    const seize = (one: Fighter): void => {
      one.effects.push({ name: GRAPPLE, from: 'me', condition: 'grappled', until: 'spell' });
    };
    seize(foe);
    expect(deeds(battle, me)).toHaveProperty('torch/light');
    seize(pal);
    expect(deeds(battle, me)).toEqual({});
  });
});

describe('a light in the hand', () => {
  it('is put out, or hooded, for what each book asks for that', () => {
    const lantern: Lamp = { id: 'hooded-lantern', left: 50 };
    const old = hall('5.1', { 'hooded-lantern': 1 });
    old.me.lamp = lantern;
    expect(deeds(old.battle, old.me)).toEqual({
      'hooded-lantern/putOut': 'free',
      'hooded-lantern/hoodDown': 'action',
      'hooded-lantern/lay': 'free',
    });
    const newer = hall('5.2.1', { 'hooded-lantern': 1 });
    newer.me.lamp = lantern;
    expect(deeds(newer.battle, newer.me)).toEqual({
      'hooded-lantern/putOut': 'action',
      'hooded-lantern/hoodDown': 'bonus',
      'hooded-lantern/lay': 'free',
    });
    does(newer.battle, newer.me, 'hooded-lantern/hoodDown');
    expect(newer.me.lamp).toEqual({ ...lantern, low: true });
    newer.me.spent = freshTurn();
    does(newer.battle, newer.me, 'hooded-lantern/hoodUp');
    expect(newer.me.lamp?.low).toBeUndefined();
  });

  it('is put down for the one thing handled in a turn by the newer book, and taken up again with an action then', () => {
    const { battle, me } = hall('5.2.1');
    me.lamp = torch(20);
    expect(does(battle, me, 'torch/lay')).toEqual([{ is: 'lamp', who: 'me', lamp: 'torch', does: 'laid' }]);
    expect([me.lamp, me.spent.handled]).toEqual([undefined, true]);
    expect(battle.lights?.lying).toEqual([{ ...torch(20), at: at(5, 5), by: 'me' }]);
    expect(deeds(battle, me)).toMatchObject({ 'torch/takeUp': 'action', 'torch/putOut': 'action' });
    does(battle, me, 'torch/takeUp');
    expect([me.lamp, battle.lights?.lying]).toEqual([torch(20), []]);
  });

  it('is let fall at no cost by the older book', () => {
    const { battle, me } = hall('5.1');
    me.lamp = torch(20);
    does(battle, me, 'torch/lay');
    expect(me.spent.handled).toBeFalsy();
  });

  it('is taken off the floor by anybody beside it, and put out by it', () => {
    const { battle, me, pal } = hall('5.2.1', { torch: 0 });
    battle.lights = { ...NO_LIGHTS, lying: [{ ...torch(20), at: at(7, 5), by: 'pal' }] };
    expect(deeds(battle, me)).toEqual({});
    does(battle, pal, 'torch/putOut');
    expect([battle.lights?.lying, battle.lights?.begun]).toEqual([[], { torch: [20] }]);
  });

  it('has its hood lowered and raised where it lies, no other light about it changed', () => {
    const { battle, me } = hall('5.2.1', {});
    const lantern: Lamp = { id: 'hooded-lantern', left: 50 };
    const [near, far] = [
      { ...lantern, at: at(5, 6), by: 'pal' },
      { ...lantern, left: 70, at: at(5, 9), by: 'pal' },
    ];
    battle.lights = { ...NO_LIGHTS, lying: [far, near] };
    expect(does(battle, me, 'hooded-lantern/hoodDown')).toEqual([
      { is: 'lamp', who: 'me', lamp: 'hooded-lantern', does: 'lowered' },
    ]);
    expect(battle.lights.lying).toEqual([far, { ...near, low: true }]);
    me.spent = freshTurn();
    does(battle, me, 'hooded-lantern/hoodUp');
    expect(battle.lights.lying[1].low).toBeUndefined();
  });

  it('is in the reach of one five feet off and no farther, and not of one with a light in its hand already', () => {
    const { battle, me } = hall('5.2.1', {});
    const lies = (col: number) => {
      battle.lights = { ...NO_LIGHTS, lying: [{ ...torch(20), at: at(col, 5), by: 'pal' }] };
    };
    lies(4);
    expect(deeds(battle, me)).toHaveProperty('torch/takeUp');
    lies(3);
    expect(deeds(battle, me)).toEqual({});
    me.at = at(5, 5);
    lies(7);
    expect(deeds(battle, me)).toEqual({});
    lies(5);
    me.lamp = torch();
    expect(deeds(battle, me)).not.toHaveProperty('torch/takeUp');
  });

  it('is thrown westward by one at the east edge of the board with no foe about', () => {
    const { battle, me } = hall('5.2.1', { 'bullseye-lantern': 1, oil: 1, tinderbox: 1 });
    battle.fighters = [me];
    me.at = at(COLS - 1, 5);
    does(battle, me, 'bullseye-lantern/light');
    expect(me.lamp?.way).toEqual({ x: -1, y: 0 });
  });

  it('is done nothing with that is not in reach, nor turned toward nowhere', () => {
    const { battle, me } = hall('5.2.1', {});
    const small = (lamp: LampDeed) => ({ kind: 'covers', name: '', text: '', lamp }) as const;
    expect(handleLamp(battle, me, small({ does: 'putsOut', id: 'torch' }))).toEqual([]);
    expect(handleLamp(battle, me, small({ does: 'lights', id: 'torch' }))).toEqual([]);
    const lantern: Lamp = { id: 'bullseye-lantern', left: 5, way: { x: 1, y: 0 } };
    me.lamp = lantern;
    expect(handleLamp(battle, me, small({ does: 'turns', id: 'bullseye-lantern' }))).toEqual([]);
    expect(handleLamp(battle, me, small({ does: 'putsOut', id: 'torch' }), 3)).toEqual([]);
    expect(me.lamp).toEqual(lantern);
  });

  it('is turned toward a cell where it goes only one way', () => {
    const { battle, me } = hall('5.2.1', { 'bullseye-lantern': 1, oil: 1, tinderbox: 1 });
    does(battle, me, 'bullseye-lantern/light');
    expect(me.lamp?.way).toEqual({ x: 1, y: 0 });
    expect(useOf(battle, me, 'bullseye-lantern/turn').asks).toBe('place');
    does(battle, me, 'bullseye-lantern/turn', at(5, 9));
    expect(me.lamp?.way).toEqual({ x: 0, y: 1 });
  });

  it.each(BOOKS)('burns whoever is hit with a torch for one point of fire, by %s', (edition) => {
    const { battle, me } = hall(edition);
    fighterIn(battle, 'foe').at = at(4, 5);
    fighterIn(battle, 'foe').side = 'foes';
    expect(handUsesOf(battle, me).some(({ name }) => name === 'gear/torch')).toBe(false);
    me.lamp = torch();
    const { key } = useOf(battle, me, 'torch');
    const [{ bonus }] = torchBlowsOf(battle, me);
    expect(bonus).toBe(edition === '5.1' ? 0 : 2);
    const beats = doByHand(battle, me, { key, targets: ['foe'] }, rolls([15, 20]));
    expect(beats).toContainEqual(expect.objectContaining({ is: 'hurt', who: 'foe', amount: 1 }));
  });
});

describe('a light with no fight on', () => {
  it('is lit in a minute by the older book, whatever it is but a torch', () => {
    const { battle, me } = hall('5.1', { lamp: 1, oil: 1, tinderbox: 1 });
    battle.leisure = true;
    const { key } = asideUsesOf(battle, me).find(({ name }) => name === 'gear/lamp/light')!;
    expect(secondsAside(battle, me, key)).toBe(60);
    doAside(battle, me, { key }, rolls());
    expect(me.lamp?.id).toBe('lamp');
  });

  it('is carried by the last of the party with a hand that is free as they set out', () => {
    const { battle, me, pal } = hall('5.2.1');
    expect(setOutLit(battle)).toContainEqual({ is: 'lamp', who: 'pal', lamp: 'torch', does: 'lit' });
    expect([me.lamp, pal.lamp?.id]).toEqual([undefined, 'torch']);
    expect(setOutLit(battle)).toEqual([]);
  });

  it('is carried by nobody with nothing to light', () => {
    const { battle } = hall('5.2.1', {});
    expect(setOutLit(battle)).toEqual([]);
  });

  it('is carried by whoever has a hand for it beside what it goes about with, before one who has not', () => {
    const setOut = (edition: RulesEdition, ...arms: ['longsword' | 'greatsword', count: number][]): string[] => {
      const battle = battleOf(
        arms.map(([of, count], nth) => [`${of}-${nth}`, armedHero('fighter', edition, [{ of, count }], {}), nth, 0]),
        { edition }
      );
      Object.assign(battle, { goods: { torch: 9, tinderbox: 1 }, lights: NO_LIGHTS });
      setOutLit(battle);
      return battle.fighters.filter(({ lamp }) => lamp).map(({ id }) => id);
    };
    expect(setOut('5.2.1', ['longsword', 1], ['greatsword', 1])).toEqual(['longsword-0']);
    expect(setOut('5.2.1', ['greatsword', 1], ['longsword', 1])).toEqual(['longsword-1']);
    expect(setOut('5.2.1', ['greatsword', 1], ['greatsword', 1])).toEqual(['greatsword-1']);
  });

  it('is taken up again by whoever left it, or by another where it cannot be', () => {
    const { battle, me, pal } = hall('5.2.1');
    const lying = { ...torch(20), at: at(9, 9), by: 'pal' };
    battle.lights = { ...NO_LIGHTS, lying: [lying] };
    expect(gatherLamps(battle)).toEqual([{ is: 'lamp', who: 'pal', lamp: 'torch', does: 'taken' }]);
    expect([pal.lamp, battle.lights.lying]).toEqual([torch(20), []]);
    pal.lamp = undefined;
    pal.hp = 0;
    battle.lights = { ...NO_LIGHTS, lying: [lying] };
    gatherLamps(battle);
    expect(me.lamp).toEqual(torch(20));
  });

  it('is left where it lies by those with a light already, or without a hand for one', () => {
    const { battle, me, pal } = hall('5.2.1');
    battle.lights = { ...NO_LIGHTS, lying: [{ ...torch(20), at: at(9, 9), by: 'pal' }] };
    pal.lamp = torch(7);
    me.creature = dummy({ type: 'beast', actions: [] });
    battle.fighters = [me, pal];
    expect(gatherLamps(battle)).toEqual([]);
    expect([pal.lamp, battle.lights.lying]).toMatchObject([torch(7), [torch(20)]]);
    me.creature = dummy();
    pal.effects.push({ name: GRAPPLE, from: 'me', condition: 'grappled', until: 'spell' });
    const caught = { ...pal, id: 'caught' };
    battle.fighters = [me, pal, caught];
    expect(gatherLamps(battle)).toEqual([]);
    battle.fighters = [me, pal];
    expect(gatherLamps(battle)).toHaveLength(1);
  });
});

describe('hands that hold a light', () => {
  const ARMS = [
    { of: 'longsword', count: 1 },
    { of: 'greatsword', count: 1 },
  ] as const;

  /** A fighter with a longsword and a greatsword and a torch that burns, a foe before it. */
  function warrior(edition: RulesEdition, how: ArmedHow = {}): { battle: Battle; me: Fighter } {
    const { battle, me } = dueling(armedHero('fighter', edition, ARMS, { level: 5, ...how }), edition);
    battle.goods = { torch: 1 };
    battle.lights = NO_LIGHTS;
    me.lamp = torch();
    return { battle, me };
  }

  it.each(BOOKS)('strike with one hand as before, the light in the other, by %s', (edition) => {
    const { battle, me } = warrior(edition);
    handDoes(battle, me, 'Longsword', { targets: ['foe'] });
    expect(me.lamp).toEqual(torch());
  });

  it.each(BOOKS)('let go of the light for a weapon that takes both, by %s', (edition) => {
    const { battle, me } = warrior(edition);
    me.grip = [];
    handDoes(battle, me, 'Greatsword', { targets: ['foe'] });
    expect([me.lamp, battle.lights?.lying.map(({ id }) => id)]).toEqual([undefined, ['torch']]);
  });

  it('let the light fall with all else as their owner drops what it holds', () => {
    const { battle, me } = warrior('5.2.1');
    expect(dropHeld(battle, me)).toContainEqual({ is: 'lamp', who: 'me', lamp: 'torch', does: 'falls' });
    expect(me.lamp).toBeUndefined();
  });
});

/** A battle and the one of the party it is the turn of, to be handed on. */
function both({ battle, me }: { battle: Battle; me: Fighter }): [Battle, Fighter] {
  return [battle, me];
}
