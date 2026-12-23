import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { canSee, hasCondition, stopHolding } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf, takenBy } from '@axe/domain/rules5e/hand';
import { hears, isHushedAt } from '@axe/domain/rules5e/hushed';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { enemyZonesOf } from '@axe/domain/rules5e/standing-spells';
import { harmOfTreading } from '@axe/domain/rules5e/trodden-ground';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor, walk } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 40;
const cell = (col: number, row: number) => row * COLS + col;

const BOW: AttackAction = {
  kind: 'attack',
  name: 'Bow',
  text: '',
  to: 'ranged',
  bonus: 4,
  range: [80, 320],
  hit: { damage: [{ dice: '1d8+2', type: 'piercing' }] },
};
const PUSHER: AttackAction = { ...dummy().actions![0], hit: { push: 10 } } as AttackAction;

/** A caster of some spells far from a foe and a friend of it, on wide open ground or the ground given. */
function fight(
  edition: RulesEdition,
  spells: Readonly<Record<string, number>>,
  { foe = {}, ground = openGround(COLS, 20) }: { foe?: Partial<Creature>; ground?: BattleGround } = {}
): Battle {
  return battleOf(
    [
      ['a', casterOf(spells, { hp: 100 }), 2, 10],
      ['foe', dummy({ hp: 100, ...foe }), 20, 10],
      ['b', dummy({ hp: 100 }), 4, 10],
    ],
    { edition, ground }
  );
}

/** What a fighter casts of a spell, from a slot where one is told. */
function castOf(battle: Battle, who: Fighter, spell: string, slot?: number): Use {
  const found = usesOf(battle, who, 'action').find(
    ({ cast, standing }) => cast?.spell.id === spell && !standing && (slot === undefined || cast.slot === slot)
  );
  if (!found) throw new Error(`no ${spell}`);
  return found;
}

/** Has the first of a fight cast a spell with its middle at a cell. */
function lay(battle: Battle, spell: string, at: number, slot?: number): Beat[] {
  const who = fighterIn(battle, 'a');
  return perform(battle, who, castOf(battle, who, spell, slot), { at }, rolls());
}

/** Has a fighter walk some cells to the right, as far as so many feet take it. */
function stride(battle: Battle, id: string, steps: number, draw = rolls(), feet = 200): Beat[] {
  const who = fighterIn(battle, id);
  const way = Array.from({ length: steps + 1 }, (_, step) => who.at + step);
  battle.turn = id;
  return walk(battle, who, way, feet, draw);
}

describe('fog that lies on the ground', () => {
  it.each(EDITIONS)(
    'hides whoever is in it from outside, and what is outside or past it from in it (%s)',
    (edition) => {
      const battle = fight(edition, { 'fog-cloud': 1 });
      const [a, foe, b] = ['a', 'foe', 'b'].map((id) => fighterIn(battle, id));
      expect(canSee(battle, a, foe)).toBe(true);
      lay(battle, 'fog-cloud', cell(20, 10));
      expect(canSee(battle, a, foe)).toBe(false);
      expect(canSee(battle, foe, a)).toBe(false);
      b.at = cell(30, 10);
      expect(canSee(battle, a, b)).toBe(false);
      b.at = cell(4, 10);
      expect(canSee(battle, a, b)).toBe(true);
    }
  );

  it.each(EDITIONS)('grows by twenty feet for each level of slot above the first (%s)', (edition) => {
    const across = (slot: number): number => {
      const battle = fight(edition, { 'fog-cloud': slot });
      lay(battle, 'fog-cloud', cell(20, 10), slot);
      const cols = battle.standing[0].cells!.filter((at) => Math.floor(at / COLS) === 10).map((at) => at % COLS);
      return Math.max(...cols) - 20;
    };
    expect([across(1), across(2), across(3)]).toEqual([4, 8, 12]);
  });

  it('goes round corners by the older rules alone', () => {
    const ground = openGround(COLS, 20);
    for (let row = 0; row < 20; row++) if (row !== 13) ground.cells[cell(21, row)] |= GROUND.solid | GROUND.opaque;
    const reaches = (edition: RulesEdition): boolean => {
      const battle = fight(edition, { 'fog-cloud': 1 }, { ground });
      lay(battle, 'fog-cloud', cell(20, 12));
      return battle.standing[0].cells!.includes(cell(22, 12));
    };
    expect(reaches('5.1')).toBe(true);
    expect(reaches('5.2.1')).toBe(false);
  });

  it.each(EDITIONS)('is dispersed by a strong wind, and ends as its caster lets it go (%s)', (edition) => {
    const battle = fight(edition, { 'fog-cloud': 1 }, { foe: casterOf({ 'gust-of-wind': 2 }) });
    lay(battle, 'fog-cloud', cell(12, 10));
    const foe = fighterIn(battle, 'foe');
    const beats = perform(battle, foe, castOf(battle, foe, 'gust-of-wind'), { at: cell(10, 10) }, rolls());
    expect(beats.some((beat) => beat.is === 'blown' && beat.spell === 'fog-cloud')).toBe(true);
    expect(battle.standing.map(({ spell }) => spell)).toEqual(['gust-of-wind']);
    const other = fight(edition, { 'fog-cloud': 1 });
    lay(other, 'fog-cloud', cell(20, 10));
    stopHolding(other, fighterIn(other, 'a'));
    expect(other.standing).toEqual([]);
  });

  it('is put by a hand anywhere in range, those in it told', () => {
    const battle = fight('5.2.1', { 'fog-cloud': 1 });
    const a = fighterIn(battle, 'a');
    const use = handUsesOf(battle, a).find(({ name }) => name === 'fog-cloud');
    expect(use?.asks).toBe('place');
    expect(takenBy(battle, a, use!.key, cell(20, 10))?.caught.map(({ who }) => who)).toEqual(['foe']);
  });

  it('is worth casting on those who strike from afar, and not on those who come close', () => {
    const worth = (foe: Partial<Creature>): number => {
      const battle = fight('5.2.1', { 'fog-cloud': 1 }, { foe });
      const a = fighterIn(battle, 'a');
      a.maxHp = 20;
      return bestAim(battle, a, castOf(battle, a, 'fog-cloud'), temperOf(a)).worth;
    };
    expect(worth({ actions: [BOW] })).toBeGreaterThan(0);
    expect(worth({})).toBeLessThanOrEqual(0);
  });
});

describe('a place no sound is made in', () => {
  const mage = (): Creature => casterOf({ bane: 1, 'fire-bolt': 0 }, { hp: 60 });

  it.each(EDITIONS)('deafens those wholly in it, keeps thunder off them, and ends as they leave it (%s)', (edition) => {
    const battle = fight(edition, { silence: 2, shatter: 2 });
    const foe = fighterIn(battle, 'foe');
    lay(battle, 'silence', cell(20, 10));
    expect(hasCondition(foe, 'deafened')).toBe(true);
    const a = fighterIn(battle, 'a');
    a.spent = freshTurn();
    battle.standing[0].held = undefined;
    a.holding = undefined;
    const beats = perform(battle, a, castOf(battle, a, 'shatter'), { at: cell(20, 10) }, rolls());
    expect(dealtTo(beats, 'foe')['thunder'] ?? 0).toBe(0);
    stride(battle, 'foe', 8);
    expect(hasCondition(foe, 'deafened')).toBe(false);
  });

  it.each(EDITIONS)('takes hold of friends too, and of nobody partly out of it (%s)', (edition) => {
    const battle = fight(edition, { silence: 2 }, { foe: { size: 'large' } });
    const foe = fighterIn(battle, 'foe');
    const b = fighterIn(battle, 'b');
    foe.span = 2;
    foe.at = cell(24, 10);
    b.at = cell(20, 12);
    lay(battle, 'silence', cell(20, 10));
    expect([foe, b].map((one) => hasCondition(one, 'deafened'))).toEqual([false, true]);
  });

  it.each(EDITIONS)('lets no spell that takes words be cast in it, but those that take none (%s)', (edition) => {
    const spells = { silence: 2, bane: 1, counterspell: 3, 'minor-illusion': 0 };
    const battle = fight(edition, spells, { foe: casterOf({ bane: 1, 'hypnotic-pattern': 3 }) });
    const foe = fighterIn(battle, 'foe');
    const names = (): string[] => usesOf(battle, foe, 'action').flatMap(({ cast }) => (cast ? [cast.spell.id] : []));
    expect(names()).toEqual(expect.arrayContaining(['bane', 'hypnotic-pattern']));
    lay(battle, 'silence', cell(20, 10));
    expect(names()).toEqual(['hypnotic-pattern']);
  });

  it('is heard into and out of by nobody, nor past where it stops the way, but round it', () => {
    const battle = fight('5.2.1', { silence: 2 });
    const [a, foe, b] = ['a', 'foe', 'b'].map((id) => fighterIn(battle, id));
    lay(battle, 'silence', cell(20, 10));
    expect([hears(battle, a, foe), hears(battle, foe, a), hears(battle, a, b)]).toEqual([false, false, true]);
    b.at = cell(30, 10);
    expect(hears(battle, a, b)).toBe(true);
    for (let col = 0; col < COLS; col++)
      for (const row of [8, 12]) battle.ground.cells[cell(col, row)] |= GROUND.solid | GROUND.opaque;
    expect(hears(battle, a, b)).toBe(false);
  });

  it('is not what keeps one from hearing through a wall', () => {
    const battle = fight('5.2.1', { silence: 2 });
    const [a, foe] = ['a', 'foe'].map((id) => fighterIn(battle, id));
    for (let row = 0; row < 20; row++) battle.ground.cells[cell(10, row)] |= GROUND.solid | GROUND.opaque;
    lay(battle, 'silence', cell(5, 4));
    expect([hears(battle, a, foe), hears(battle, foe, a)]).toEqual([true, true]);
  });

  it('keeps no words from one that is partly out of it', () => {
    const battle = fight('5.2.1', { silence: 2 });
    lay(battle, 'silence', cell(20, 10));
    const at = (col: number) => isHushedAt(battle, { at: cell(col, 10), span: 2 });
    expect([at(22), at(24)]).toEqual([true, false]);
  });

  it('is turned on one that casts, who gets out of it to cast', () => {
    const battle = fight('5.2.1', { silence: 2 }, { foe: mage() });
    const a = fighterIn(battle, 'a');
    const foe = fighterIn(battle, 'foe');
    const { worth, aim } = bestAim(battle, a, castOf(battle, a, 'silence'), temperOf(a));
    expect(worth).toBeGreaterThan(0);
    perform(battle, a, castOf(battle, a, 'silence'), aim, rolls());
    expect(hasCondition(foe, 'deafened')).toBe(true);
    foe.at = cell(18, 10);
    beginTurn(battle, foe, rolls());
    const beats: Beat[] = [];
    for (let step = takeStep(battle, foe, rolls()); step; step = takeStep(battle, foe, rolls())) beats.push(...step);
    expect(beats.some((beat) => beat.is === 'use' && beat.spell !== undefined)).toBe(true);
    expect(hasCondition(foe, 'deafened')).toBe(false);
  });

  it('is kept out of by those who cast alone', () => {
    const zones = (foe: Partial<Creature>): number => {
      const battle = fight('5.2.1', { silence: 2 }, { foe });
      lay(battle, 'silence', cell(14, 10));
      return enemyZonesOf(battle, fighterIn(battle, 'foe')).length;
    };
    expect([zones(mage()), zones({})]).toEqual([1, 0]);
  });

  it('is worth nothing against those who cast nothing', () => {
    const battle = fight('5.2.1', { silence: 2 });
    const a = fighterIn(battle, 'a');
    expect(bestAim(battle, a, castOf(battle, a, 'silence'), temperOf(a)).worth).toBeLessThanOrEqual(0);
  });
});

describe('ground grown over with spikes', () => {
  it.each(EDITIONS)('harms for each five feet gone over it, in it and into it, at twice the going (%s)', (edition) => {
    const battle = fight(edition, { 'spike-growth': 2 });
    lay(battle, 'spike-growth', cell(27, 10));
    const foe = fighterIn(battle, 'foe');
    battle.standing[0].knownTo!.push('b');
    const beats = stride(battle, 'foe', 5);
    expect(foe.at).toBe(cell(25, 10));
    expect(beats.filter((beat) => beat.is === 'hurt')).toHaveLength(3);
    expect(dealtTo(beats, 'foe')).toEqual({ piercing: 18 });
    expect(foe.spent.feet).toBe(2 * 5 + 3 * 10);
  });

  it('harms one pushed over it, and neither one that flies nor one that teleports onto it', () => {
    const battle = fight('5.2.1', { 'spike-growth': 2 }, { foe: { speed: { walk: 30, fly: 30 } } });
    const [a, foe, b] = ['a', 'foe', 'b'].map((id) => fighterIn(battle, id));
    lay(battle, 'spike-growth', cell(27, 10));
    expect(stride(battle, 'foe', 6).filter((beat) => beat.is === 'hurt')).toEqual([]);
    a.creature = { ...a.creature, actions: [...a.creature.actions!, { ...PUSHER, name: 'Shove' }] };
    a.at = cell(21, 10);
    b.at = cell(22, 10);
    a.spent.action = false;
    battle.turn = 'a';
    const shove = usesOf(battle, a, 'action').find(({ action }) => action.name === 'Shove')!;
    const beats = perform(battle, a, shove, { targets: ['b'] }, rolls([19, 20]));
    expect(b.at).toBe(cell(24, 10));
    expect(beats.filter((beat) => beat.is === 'hurt' && beat.name === 'spike-growth')).toHaveLength(2);
    expect(foe.hp).toBe(100);
  });

  it('is known to those who saw it cast alone, and to others as it harms them, where they stop', () => {
    const ground = openGround(COLS, 20);
    for (let row = 0; row < 20; row++) if (row !== 10) ground.cells[cell(12, row)] |= GROUND.solid | GROUND.opaque;
    const battle = fight('5.2.1', { 'spike-growth': 2 }, { ground });
    const [foe, b] = ['foe', 'b'].map((id) => fighterIn(battle, id));
    foe.at = cell(16, 2);
    b.at = cell(3, 3);
    lay(battle, 'spike-growth', cell(27, 10));
    expect(battle.standing[0].knownTo).toEqual(['a', 'foe']);
    battle.standing[0].knownTo = ['a'];
    expect(enemyZonesOf(battle, foe)).toEqual([]);
    foe.at = cell(20, 10);
    const beats = stride(battle, 'foe', 6);
    expect(foe.at).toBe(cell(23, 10));
    expect(beats.filter((beat) => beat.is === 'hurt')).toHaveLength(1);
    expect(battle.standing[0].knownTo).toEqual(['a', 'foe']);
    expect(enemyZonesOf(battle, foe)).toHaveLength(1);
  });

  it('is looked for once by the older rules as one is about to come onto it, who stops where it finds it', () => {
    const at = (face: number) => {
      const battle = fight('5.1', { 'spike-growth': 2 });
      lay(battle, 'spike-growth', cell(27, 10));
      battle.standing[0].knownTo = ['a'];
      const beats = stride(battle, 'foe', 6, rolls([face, 20]));
      return { beats, battle, foe: fighterIn(battle, 'foe') };
    };
    const found = at(13);
    expect(found.beats.filter((beat) => beat.is === 'save')).toMatchObject([{ made: true, dc: 13, check: true }]);
    expect(found.foe.at).toBe(cell(22, 10));
    expect(found.battle.standing[0].knownTo).toEqual(['a', 'foe']);
    const missed = at(12);
    expect(missed.beats.filter((beat) => beat.is === 'save')).toMatchObject([{ made: false }]);
    expect(missed.foe.at).toBe(cell(23, 10));
    missed.foe.at = cell(20, 10);
    expect(stride(missed.battle, 'foe', 6).some(({ is }) => is === 'save')).toBe(false);
  });

  it('is found by one that takes the time to search, from wherever it sees any of it', () => {
    const after = (face: number): readonly string[] | undefined => {
      const battle = fight('5.2.1', { 'spike-growth': 2 });
      lay(battle, 'spike-growth', cell(27, 10));
      battle.standing[0].knownTo = ['a'];
      const foe = fighterIn(battle, 'foe');
      battle.turn = 'foe';
      foe.spent = freshTurn();
      const beats = doByHand(battle, foe, { key: 'action/plain/search' }, rolls([face, 20]))!;
      expect(beats.some((beat) => beat.is === 'spotted' && beat.name === 'spike-growth')).toBe(face === 13);
      return battle.standing[0].knownTo;
    };
    expect([after(12), after(13)]).toEqual([['a'], ['a', 'foe']]);
  });

  it('is gone round by one that knows of it, where there is a way', () => {
    const battle = fight('5.2.1', { 'spike-growth': 2 });
    lay(battle, 'spike-growth', cell(27, 10));
    const foe = fighterIn(battle, 'foe');
    const dread = (): number => reachFor(battle, foe, 60).dread[cell(25, 10)];
    expect(dread()).toBeGreaterThan(0);
    battle.standing[0].knownTo = ['a'];
    expect(dread()).toBe(0);
    expect(stride(battle, 'foe', 3).some(({ is }) => is === 'save')).toBe(false);
    battle.standing[0].knownTo = ['a', 'foe'];
    foe.at = cell(20, 10);
    foe.up = 5;
    expect(harmOfTreading(battle, foe)).toBeUndefined();
  });

  it('is worth casting under foes on their feet', () => {
    const worth = (foe: Partial<Creature>): number => {
      const battle = fight('5.2.1', { 'spike-growth': 2 }, { foe });
      const a = fighterIn(battle, 'a');
      return bestAim(battle, a, castOf(battle, a, 'spike-growth'), temperOf(a)).worth;
    };
    expect(worth({})).toBeGreaterThan(5);
    expect(worth({ speed: { walk: 0, fly: 30 } })).toBeLessThanOrEqual(0);
  });
});
