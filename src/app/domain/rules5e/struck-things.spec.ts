import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { wearBetweenFights } from '@axe/domain/rules5e/between-fights';
import { isReady } from '@axe/domain/rules5e/blows';
import { hasThing, restoreThings, thingsLeft, thingToHoldWith, thingToLayBy } from '@axe/domain/rules5e/had-things';
import type { AttackAction, DamageKind, RulesEdition } from '@axe/domain/rules5e/rules-data';
import {
  hadIdOf,
  harmThing,
  spotOf,
  thingHolding,
  thingIn,
  thingOfId,
  thingsAbout,
  tieIdOf,
} from '@axe/domain/rules5e/struck-things';
import { outlookAtThing } from '@axe/domain/rules5e/thing-outlook';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, mayFree, perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { does, doesTo, HIT, type Met, met, ONE, TWENTY, under, useOf } from '@axe/testing/rules5e-met';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;

/** A blow struck from near for so much of a kind. */
function blowOf(type: DamageKind, amount = 6, over: Partial<AttackAction> = {}): AttackAction {
  const hit = { damage: [{ dice: `${amount}`, type }] };
  return { kind: 'attack', name: `Blow of ${type}`, text: '', to: 'melee', bonus: 4, reach: 5, hit, ...over };
}

/** Has one strike at a thing with a blow of its of a name. */
function strikeAt(
  battle: Battle,
  who: Fighter,
  id: string,
  name: string,
  ...dice: (readonly [number, number])[]
): Beat[] {
  who.spent = freshTurn();
  const use = usesOf(battle, who, 'action').find(({ action }) => action.name === name);
  if (!use) throw new Error(`no ${name}`);
  return perform(battle, who, use, { targets: [id] }, rolls(...dice));
}

const struckIn = (beats: readonly Beat[]) => beats.filter((beat) => beat.is === 'struck');

/** One caught in the webs of a spider or the like, beside a friend with a blow of each of some kinds. */
function webbed(edition: RulesEdition, monster: string, kinds: DamageKind[] = ['slashing']): Met & { id: string } {
  const actions = kinds.map((kind) => blowOf(kind));
  const at = met(edition, monster, { actions }, { friend: { actions } });
  const web = at.foe.creature.actions!.find(({ name }) => /^Web/.test(name))!;
  does(at, web.name, edition === '5.1' ? HIT : ONE);
  return { ...at, id: tieIdOf('a', at.a.effects[0]) };
}

describe('webs that hold somebody', () => {
  it.each([
    ['5.1', 'giant-spider'],
    ['5.1', 'ettercap'],
    ['5.2.1', 'giant-spider'],
    ['5.2.1', 'ettercap'],
  ] as const)('are struck at armour class 10 and hold nobody once their 5 hit points are gone (%s %s)', (book, one) => {
    const { battle, a, friend, id } = webbed(book, one);
    expect(under(a)).toEqual(['restrained']);
    expect(thingIn(battle, id)).toMatchObject({ ac: 10, hp: 5, holds: 'a' });
    const missed = strikeAt(battle, friend, id, 'Blow of slashing', [5, 20]);
    expect(missed.find((beat) => beat.is === 'attack')).toMatchObject({ target: id, ac: 10, hit: false });
    const beats = strikeAt(battle, friend, id, 'Blow of slashing', [6, 20]);
    expect(struckIn(beats)).toMatchObject([{ who: id, by: 'friend', amount: 6, hp: 0, broken: true }]);
    expect(beats).toContainEqual(expect.objectContaining({ is: 'condition', condition: 'restrained', on: false }));
    expect(under(a)).toEqual([]);
    expect(thingIn(battle, id)).toBeUndefined();
  });

  it('may be struck by the one they hold, with their hold on that one telling', () => {
    const { battle, a, id } = webbed('5.2.1', 'giant-spider');
    const beats = strikeAt(battle, a, id, 'Blow of slashing', [18, 20], [7, 20]);
    expect(beats.find((beat) => beat.is === 'attack')).toMatchObject({ hit: true, roll: { mode: 'disadvantage' } });
    expect(under(a)).toEqual([]);
  });

  it.each(['5.1', '5.2.1'] as const)('make one seen again who strikes at them unseen by a spell, by %s', (edition) => {
    const { battle, friend, id } = webbed(edition, 'giant-spider');
    const { gives } = rulesShelf(edition).spellOf('invisibility')!;
    friend.effects = [{ name: 'invisibility', from: 'friend', boon: gives }];
    strikeAt(battle, friend, id, 'Blow of slashing', ONE);
    expect(friend.effects).toEqual([]);
  });

  it('keep what they have left between one blow and the next', () => {
    const { battle, a, friend, id } = webbed('5.2.1', 'ettercap');
    friend.creature = { ...friend.creature, actions: [blowOf('slashing', 3)] };
    expect(struckIn(strikeAt(battle, friend, id, 'Blow of slashing', HIT))).toMatchObject([{ hp: 2, broken: false }]);
    expect(under(a)).toEqual(['restrained']);
    expect(thingIn(battle, id)?.hp).toBe(2);
    strikeAt(battle, friend, id, 'Blow of slashing', HIT);
    expect(under(a)).toEqual([]);
  });

  it.each([
    ['5.1', 'giant-spider', { bludgeoning: 0, poison: 0, psychic: 0, fire: 12, slashing: 6 }],
    ['5.1', 'ettercap', { bludgeoning: 0, poison: 0, psychic: 0, fire: 12, slashing: 6 }],
    ['5.2.1', 'giant-spider', { bludgeoning: 6, poison: 0, psychic: 0, fire: 12, slashing: 6 }],
    ['5.2.1', 'ettercap', { bludgeoning: 0, poison: 0, psychic: 0, fire: 12, slashing: 6 }],
  ] as const)('take of each kind what the books say (%s %s)', (book, one, dealt) => {
    const kinds = Object.keys(dealt) as DamageKind[];
    const taken = kinds.map((kind) => {
      const { battle, friend, id } = webbed(book, one, kinds);
      const [beat] = struckIn(strikeAt(battle, friend, id, `Blow of ${kind}`, HIT));
      return [kind, beat?.is === 'struck' ? beat.amount : undefined];
    });
    expect(Object.fromEntries(taken)).toEqual(dealt);
  });

  it('are struck with a spell that is made on a thing, and with no other', () => {
    const { battle, id } = webbed('5.2.1', 'giant-spider');
    const friend = fighterIn(battle, 'friend');
    friend.creature = casterOf({ 'fire-bolt': 0, 'guiding-bolt': 1 });
    const castAt = (spell: string): Beat[] => {
      friend.spent = freshTurn();
      const use = usesOf(battle, friend, 'action').find(({ cast }) => cast?.spell.id === spell)!;
      return perform(battle, friend, use, { targets: [id] }, rolls(HIT, HIT, [3, 10]));
    };
    expect(struckIn(castAt('guiding-bolt'))).toEqual([]);
    expect(struckIn(castAt('fire-bolt'))).toMatchObject([{ who: id, amount: 6, broken: true }]);
  });
});

/** A roper six spaces off one it holds, with a friend halfway between them. */
function grabbed(edition: RulesEdition): { battle: Battle; a: Fighter; friend: Fighter; foe: Fighter; name: string } {
  const actions = [blowOf('slashing', 10), blowOf('poison')];
  const strong = dummy({ hp: 500, actions, scores: [20, 10, 10, 10, 10, 10] });
  const battle = battleOf(
    [
      ['foe', rulesShelf(edition).monster('roper'), 10, 5],
      ['a', dummy({ hp: 500, actions }), 3, 5],
      ['friend', strong, 6, 6],
    ],
    { edition }
  );
  const [foe, a, friend] = ['foe', 'a', 'friend'].map((id) => fighterIn(battle, id));
  const name = edition === '5.1' ? 'Tendril' : 'Tentacle';
  doesTo({ battle, foe, a, friend }, a, name, HIT);
  return { battle, a, friend, foe, name };
}

describe('the tendrils of a roper', () => {
  it.each(['5.1', '5.2.1'] as const)(
    'let go of whom they hold once broken, the roper dealt nothing (%s)',
    (edition) => {
      const { battle, a, friend, foe, name } = grabbed(edition);
      const id = hadIdOf(foe, name, 0);
      expect(under(a)).toContain('grappled');
      expect(thingIn(battle, id)).toMatchObject({ ac: 20, hp: 10, holds: 'a', of: 'foe' });
      expect(struckIn(strikeAt(battle, friend, id, 'Blow of poison', TWENTY))).toMatchObject([{ amount: 0, hp: 10 }]);
      strikeAt(battle, friend, id, 'Blow of slashing', TWENTY);
      expect(under(a)).toEqual([]);
      expect(foe.hp).toBe(foe.maxHp);
      expect(thingsLeft(foe, name)).toEqual([0, 10, 10, 10, 10, 10]);
    }
  );

  it('are within reach of one who stands beside where they run, and not of one who stands off', () => {
    const { battle, friend, foe } = grabbed('5.1');
    const struck = thingIn(battle, hadIdOf(foe, 'Tendril', 0))!;
    expect(spotOf(battle, friend, struck).feet).toBe(5);
    friend.at = cell(4, 9);
    expect(spotOf(battle, friend, struck).feet).toBe(20);
    expect(spotOf(battle, friend, { ...struck, spots: [foe] }).feet).toBe(30);
  });

  it.each(['5.1', '5.2.1'] as const)('grow back as the next turn of the roper begins (%s)', (edition) => {
    const { battle, foe, name } = grabbed(edition);
    harmThing(battle, thingIn(battle, hadIdOf(foe, name, 0))!, [{ type: 'slashing', amount: 10 }], { name: 'x' });
    harmThing(battle, thingIn(battle, hadIdOf(foe, name, 1))!, [{ type: 'slashing', amount: 4 }], { name: 'x' });
    expect(thingsLeft(foe, name)).toEqual([0, 6, 10, 10, 10, 10]);
    const beats = beginTurn(battle, foe, rolls());
    expect(beats).toContainEqual({ is: 'thingBack', who: 'foe', name, count: 1 });
    expect(thingsLeft(foe, name)).toEqual([10, 6, 10, 10, 10, 10]);
  });

  it('are what the roper strikes with: none while all are broken, and nobody new while all that are left hold', () => {
    const { battle, a, friend, foe } = grabbed('5.1');
    const at: Met = { battle, foe, a, friend };
    foe.things = { Tendril: [10, 0, 0, 0, 0, 0] };
    foe.spent = freshTurn();
    expect(useOf(at, 'Tendril')).toBeDefined();
    doesTo(at, friend, 'Tendril', HIT);
    expect(under(friend)).toEqual([]);
    harmThing(battle, thingIn(battle, hadIdOf(foe, 'Tendril', 0))!, [{ type: 'slashing', amount: 10 }], { name: 'x' });
    expect(hasThing(foe, 'Tendril')).toBe(false);
    foe.spent = freshTurn();
    expect(useOf(at, 'Tendril')).toBeUndefined();
  });

  it('take another for each one they hold', () => {
    const { battle, a, friend, foe } = grabbed('5.1');
    doesTo({ battle, foe, a, friend }, friend, 'Tendril', HIT);
    expect(thingHolding(battle, a, a.effects[0])?.id).toBe('had:foe|Tendril|0');
    expect(thingHolding(battle, friend, friend.effects[0])?.id).toBe('had:foe|Tendril|1');
  });

  it('are broken with an action and a check of strength by another where the older book says so', () => {
    const { battle, a, friend, foe } = grabbed('5.1');
    friend.spent = freshTurn();
    expect(mayFree(battle, friend, a)).toBe(true);
    expect(doPlain(battle, friend, 'free', 'action', rolls([9, 20]), 'a')).toContainEqual(
      expect.objectContaining({ is: 'save', who: 'friend', ability: 'str', dc: 15, made: false })
    );
    expect(under(a)).toContain('grappled');
    friend.spent = freshTurn();
    doPlain(battle, friend, 'free', 'action', rolls([10, 20]), 'a');
    expect(under(a)).toEqual([]);
    expect(thingsLeft(foe, 'Tendril')[0]).toBe(0);
    friend.at = cell(6, 9);
    doesTo({ battle, foe, a, friend }, a, 'Tendril', HIT);
    expect(mayFree(battle, friend, a)).toBe(false);
  });

  it('are broken by no check by the newer book', () => {
    const { battle, a, friend } = grabbed('5.2.1');
    expect(mayFree(battle, friend, a)).toBe(false);
  });

  it('are shown to strike at once for each one held, and one alone of those that hold nobody', () => {
    const { battle, foe } = grabbed('5.1');
    foe.things = { Tendril: [10, 10, 3, 0, 10, 10] };
    expect(thingsAbout(battle).map(({ id }) => id)).toEqual(['had:foe|Tendril|0', 'had:foe|Tendril|2']);
    foe.dead = true;
    expect(thingsAbout(battle)).toEqual([]);
  });
});

describe('the rope of an erinyes', () => {
  const roped = (): Met => {
    const at = met('5.2.1', 'erinyes', {}, { friend: { actions: [blowOf('slashing', 45)] } });
    does(at, 'Entangling Rope', ONE);
    return at;
  };

  it('holds whom it entangled till it is broken, after which nobody is entangled till a rest has mended it', () => {
    const at = roped();
    const { battle, a, foe, friend } = at;
    const id = hadIdOf(foe, 'Magic Rope', 0);
    expect(under(a)).toEqual(['restrained']);
    expect(thingIn(battle, id)).toMatchObject({ ac: 20, hp: 90, holds: 'a' });
    strikeAt(battle, friend, id, 'Blow of slashing', [19, 20]);
    expect(under(a)).toEqual(['restrained']);
    strikeAt(battle, friend, id, 'Blow of slashing', [19, 20]);
    expect(under(a)).toEqual([]);
    beginTurn(battle, foe, rolls());
    expect(useOf(at, 'Entangling Rope')).toBeUndefined();
    wearBetweenFights(battle, 599, rolls());
    expect(hasThing(foe, 'Magic Rope')).toBe(false);
    expect(wearBetweenFights(battle, 600, rolls())).toContainEqual({
      is: 'thingBack',
      who: 'foe',
      name: 'Magic Rope',
      count: 1,
    });
    foe.spent = freshTurn();
    expect(useOf(at, 'Entangling Rope')).toBeDefined();
  });

  it('is let go with a bonus action, as it entangles another, whatever comes of that, and as the erinyes dies', () => {
    const let_ = roped();
    does(let_, 'Release Rope');
    expect(under(let_.a)).toEqual([]);
    let_.foe.spent = freshTurn();
    expect(useOf(let_, 'Release Rope')).toBeUndefined();
    const again = roped();
    const four = Array.from({ length: 4 }, () => [1, 6] as const);
    doesTo(again, again.friend, 'Entangling Rope', ...four, TWENTY);
    expect([under(again.a), under(again.friend)]).toEqual([[], []]);
    const dead = roped();
    dead.foe.hp = 1;
    strikeAt(dead.battle, dead.friend, 'foe', 'Blow of slashing', TWENTY);
    expect(dead.foe.dead).toBe(true);
    expect(under(dead.a)).toEqual([]);
  });
});

describe('the soul bag of a night hag', () => {
  it('takes half of any damage, is needed to haunt with, and is made anew after 7 days', () => {
    const at = met('5.2.1', 'night-hag', {}, { friend: { actions: [blowOf('slashing', 41)] } });
    const { battle, foe, friend } = at;
    const haunting = foe.creature.actions!.find(({ name }) => name === 'Nightmare Haunting')!;
    expect(isReady(foe, haunting)).toBe(true);
    const id = hadIdOf(foe, 'Soul Bag', 0);
    expect(thingIn(battle, id)).toMatchObject({ ac: 15, hp: 20 });
    const [beat] = struckIn(strikeAt(battle, friend, id, 'Blow of slashing', HIT));
    expect(beat).toMatchObject({ amount: 20, parts: [{ type: 'slashing', as: 'half' }], broken: true });
    expect(isReady(foe, haunting)).toBe(false);
    const day = (24 * 60 * 60) / 6;
    wearBetweenFights(battle, 6 * day, rolls());
    expect(hasThing(foe, 'Soul Bag')).toBe(false);
    expect(wearBetweenFights(battle, day, rolls())).toContainEqual(expect.objectContaining({ is: 'thingBack' }));
    expect(hasThing(foe, 'Soul Bag')).toBe(true);
    expect(foe.things).toBeUndefined();
  });
});

describe('which of what a creature has it takes hold with', () => {
  it('is the one that holds that one already, or else the one with the most left', () => {
    const { battle, a, friend, foe } = grabbed('5.1');
    expect(thingToHoldWith(battle, foe, a, 'Tendril')).toBe(0);
    foe.things = { Tendril: [10, 3, 0, 8, 8, 2] };
    expect(thingToHoldWith(battle, foe, friend, 'Tendril')).toBe(3);
    foe.things = { Tendril: [10, 0, 0, 0, 0, 0] };
    expect(thingToHoldWith(battle, foe, friend, 'Tendril')).toBeUndefined();
    expect(thingToLayBy(battle, foe, friend, { thing: 'Tendril' })).toBeNull();
    expect(thingToLayBy(battle, foe, friend, {})).toBeUndefined();
  });

  it('is mended of damage by a rest, and by the turn of a creature only where it is broken', () => {
    const { foe } = grabbed('5.1');
    foe.things = { Tendril: [0, 4, 10, 10, 10, 10] };
    expect(restoreThings(foe, 'rest')).toEqual([]);
    expect(restoreThings(foe, 'turn')).toEqual([{ is: 'thingBack', who: 'foe', name: 'Tendril', count: 1 }]);
    expect(thingsLeft(foe, 'Tendril')).toEqual([10, 4, 10, 10, 10, 10]);
    const { foe: erinyes } = met('5.2.1', 'erinyes');
    erinyes.things = { 'Magic Rope': [40] };
    expect(restoreThings(erinyes, 'rest')).toEqual([{ is: 'thingBack', who: 'foe', name: 'Magic Rope', count: 1 }]);
    expect(erinyes.things).toBeUndefined();
  });
});

describe('an attack the book has made at creatures alone, or at such as are some way', () => {
  it('is made at no thing', () => {
    const { battle, friend, id } = webbed('5.2.1', 'giant-spider');
    const struck = thingIn(battle, id)!;
    const chanceOf = (over: Partial<AttackAction>): number =>
      outlookAtThing(battle, friend, blowOf('slashing', 6, over), struck).chance;
    expect(chanceOf({})).toBe(0.75);
    expect(chanceOf({ creaturesOnly: true })).toBe(0);
    expect(chanceOf({ needs: ['grappled'] })).toBe(0);
    expect(chanceOf({ onlyAt: 'a' })).toBe(0);
  });

  it('is likelier to miss a thing by what is before it', () => {
    const { battle, friend, foe, a, id } = webbed('5.2.1', 'giant-spider');
    friend.at = a.at + 6;
    foe.at = a.at + 5 * battle.ground.grid.cols;
    const shot = blowOf('piercing', 6, { to: 'ranged', range: [80, 320] });
    const chance = (): number => outlookAtThing(battle, friend, shot, thingIn(battle, id)!).chance;
    const open = chance();
    const cells = battle.ground.cells.slice();
    cells[a.at + 3] |= GROUND.barred;
    battle.ground = { ...battle.ground, cells };
    expect(chance()).toBeCloseTo(open - 0.25);
  });
});

describe('the names things go by as targets', () => {
  it('tell which thing it is of whom, and nothing of the name of a creature', () => {
    expect(thingOfId('tie:a|foe|Web')).toEqual({ is: 'tie', who: 'a', from: 'foe', name: 'Web' });
    expect(thingOfId('had:foe|Tendril|1')).toEqual({ is: 'had', of: 'foe', name: 'Tendril', nth: 1 });
    expect(thingOfId('had:foe|Magic Rope')).toEqual({ is: 'had', of: 'foe', name: 'Magic Rope' });
    expect(thingOfId('foe')).toBeUndefined();
  });

  it('are of nothing there once nobody is held, or for one more than a creature has', () => {
    const { battle, a, id } = webbed('5.1', 'ettercap');
    a.effects = [];
    expect(thingIn(battle, id)).toBeUndefined();
    expect(thingIn(battle, 'had:foe|Tendril|0')).toBeUndefined();
  });
});

describe('where a thing is struck at', () => {
  it('is the nearest of its places in sight, rather than a nearer one behind a wall', () => {
    const ground = openGround(COLS, COLS);
    for (const row of [2, 3, 4, 5, 6, 7, 8]) ground.cells[cell(5, row)] |= GROUND.solid | GROUND.sealed;
    const battle = battleOf([['a', dummy(), 4, 5]], { ground });
    const spots = [cell(6, 5), cell(4, 9)].map((at) => ({ at, span: 1 }));
    const struck = { id: 'x', spots, hp: 1, ac: 10, takes: {}, isPlain: true };
    expect(spotOf(battle, fighterIn(battle, 'a'), struck)).toMatchObject({ feet: 20, at: { at: cell(4, 9) } });
  });
});
