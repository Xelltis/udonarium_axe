import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { canSee, stopHolding } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { seesThrough } from '@axe/domain/rules5e/mere-images';
import type { AttackAction, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { ROUNDS_WITHOUT_END, RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { enemyZonesOf, shiftReachOf } from '@axe/domain/rules5e/standing-spells';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, perform, usesOf } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';
import { worthOfZone } from '@axe/domain/rules5e/zone-worth';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 80;
const at = (col: number, row: number): number => row * COLS + col;
const STUDY = 'action/plain/study';

const BOW: AttackAction = {
  kind: 'attack',
  name: 'Longbow',
  text: '',
  to: 'ranged',
  bonus: 5,
  range: [150, 600],
  hit: { damage: [{ dice: '1d8+3', type: 'piercing' }] },
};

/** One who casts an image between itself and a foe well away from it, with a friend beside each of them. */
function fight(edition: RulesEdition, spell: string, slot: number, foe: Partial<Creature> = {}): Battle {
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: slot }, { hp: 60 }), 5, 10],
      ['b', dummy({ hp: 60 }), 5, 12],
      ['foe', dummy({ hp: 90, ...foe }), 15, 10],
      ['foe2', dummy({ hp: 90 }), 15, 12],
    ],
    { edition, ground: openGround(COLS, 24) }
  );
  battle.turn = 'a';
  return battle;
}

function useOf(battle: Battle, spell: string, way: string, slot?: number): Use {
  return usesOf(battle, fighterIn(battle, 'a'), 'action').find(
    ({ cast, standing }) =>
      cast?.spell.id === spell && !standing && cast.way === way && (slot === undefined || cast.slot === slot)
  )!;
}

function cast(battle: Battle, spell: string, way: string, spot: number, slot?: number): Beat[] {
  fighterIn(battle, 'a').spent = freshTurn();
  return perform(battle, fighterIn(battle, 'a'), useOf(battle, spell, way, slot), { at: spot }, rolls());
}

const sees = (battle: Battle, one: string, other: string): boolean =>
  canSee(battle, fighterIn(battle, one), fighterIn(battle, other));
const madeOut = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'madeOut' ? [beat.who] : []));

describe('the image of something that is not there', () => {
  it('hides what is behind it from all but its caster, friend and foe, till they make it out', () => {
    for (const edition of RULES_EDITIONS) {
      for (const [spell, slot, way] of [
        ['minor-illusion', 0, 'image'],
        ['silent-image', 1, 'image-15'],
        ['major-image', 3, 'image-20'],
      ] as const) {
        const battle = fight(edition, spell, slot);
        expect([sees(battle, 'foe', 'a'), sees(battle, 'a', 'foe')]).toEqual([true, true]);
        cast(battle, spell, way, at(10, 10));
        expect([sees(battle, 'foe', 'a'), sees(battle, 'a', 'foe')], `${edition} ${spell}`).toEqual([false, true]);
        fighterIn(battle, 'b').at = at(5, 9);
        fighterIn(battle, 'b').at = at(6, 10);
        expect([sees(battle, 'b', 'foe'), sees(battle, 'foe', 'foe2')]).toEqual([false, true]);
      }
    }
  });

  it('is as large as its caster has it, up to what the spell makes', () => {
    const cells = (spell: string, slot: number): number[] =>
      usesOf(fight('5.1', spell, slot), fighterIn(fight('5.1', spell, slot), 'a'), 'action')
        .filter(({ cast }) => cast?.slot === slot || (slot === 0 && cast))
        .map(({ cast }) => cast?.spell.area?.size ?? 0);
    expect([cells('silent-image', 1), cells('major-image', 3)]).toEqual([
      [15, 10, 5],
      [20, 15, 10, 5],
    ]);
    for (const [way, spaces] of [
      ['image-15', 9],
      ['image-10', 4],
      ['image-5', 1],
    ] as const) {
      const battle = fight('5.1', 'silent-image', 1);
      const a = fighterIn(battle, 'a');
      cast(battle, 'silent-image', way, at(10, 10));
      expect(battle.standing[0].cells).toHaveLength(spaces);
      a.spent = freshTurn();
      const shift = usesOf(battle, a, 'action').find(({ action }) => action.kind === 'shift')!;
      perform(battle, a, shift, { at: at(12, 10) }, rolls());
      expect([battle.standing[0].centre, battle.standing[0].cells?.length]).toEqual([at(12, 10), spaces]);
    }
  });

  it('is made out by whoever goes into it, and by whoever it comes over', () => {
    for (const edition of RULES_EDITIONS) {
      const battle = fight(edition, 'silent-image', 1);
      cast(battle, 'silent-image', 'image-15', at(10, 10));
      const foe = fighterIn(battle, 'foe');
      foe.at = at(12, 10);
      battle.turn = 'foe';
      expect(madeOut(walk(battle, foe, [at(12, 10), at(11, 10)], 30, rolls()))).toEqual(['foe']);
      expect([sees(battle, 'foe', 'a'), sees(battle, 'foe2', 'a')]).toEqual([true, false]);
      const over = fight(edition, 'silent-image', 1);
      expect(madeOut(cast(over, 'silent-image', 'image-15', at(15, 11)))).toEqual(['foe', 'foe2']);
      expect(sees(over, 'foe', 'a')).toBe(true);
    }
  });

  it('is made out by an action looking into it, with a check as hard as its caster’s spells are to withstand', () => {
    for (const edition of RULES_EDITIONS) {
      for (const [face, made] of [
        [12, false],
        [13, true],
      ] as const) {
        const battle = fight(edition, 'silent-image', 1);
        const foe = fighterIn(battle, 'foe');
        cast(battle, 'silent-image', 'image-15', at(10, 10));
        beginTurn(battle, foe, rolls());
        const beats = doByHand(battle, foe, { key: STUDY }, rolls([face, 20]))!;
        expect(beats).toContainEqual(
          expect.objectContaining({ is: 'save', who: 'foe', ability: 'int', dc: 13, check: true, made })
        );
        expect([madeOut(beats), sees(battle, 'foe', 'a'), foe.spent.action]).toEqual([made ? ['foe'] : [], made, true]);
      }
    }
  });

  it('takes in neither truesight nor what goes by another sense than sight, near enough to it', () => {
    for (const senses of [{ truesight: 30 }, { blindsight: 30 }]) {
      const battle = fight('5.2.1', 'silent-image', 1, { senses });
      expect(madeOut(cast(battle, 'silent-image', 'image-15', at(10, 10)))).toEqual(['foe']);
      expect(sees(battle, 'foe', 'a')).toBe(true);
      const far = fight('5.2.1', 'silent-image', 1, { senses: { truesight: 10 } });
      expect(madeOut(cast(far, 'silent-image', 'image-15', at(10, 10)))).toEqual([]);
    }
  });

  it('may be looked into only by one that sees it and takes it for real', () => {
    const battle = fight('5.2.1', 'silent-image', 1);
    const foe = fighterIn(battle, 'foe');
    const offers = (id: string): boolean => {
      battle.turn = id;
      fighterIn(battle, id).spent = freshTurn();
      return handUsesOf(battle, fighterIn(battle, id)).some(({ key, isReady }) => key === STUDY && isReady);
    };
    expect(offers('foe')).toBe(false);
    cast(battle, 'silent-image', 'image-15', at(10, 10));
    expect([offers('foe'), offers('a')]).toEqual([true, false]);
    foe.effects.push({ name: 'Dust', from: 'a', condition: 'blinded' });
    expect(offers('foe')).toBe(false);
    foe.effects = [];
    doPlain(battle, foe, 'study', 'action', rolls([20, 20]));
    expect(seesThrough(battle.standing[0], foe)).toBe(true);
    expect(offers('foe')).toBe(false);
  });

  it('goes with an action to anywhere in range of its caster, and one only while its caster is in range of it', () => {
    for (const [spell, slot, range] of [
      ['silent-image', 1, 60],
      ['major-image', 3, 120],
    ] as const) {
      const battle = fight('5.1', spell, slot);
      const a = fighterIn(battle, 'a');
      cast(battle, spell, 'image-5', at(8, 10));
      const [standing] = battle.standing;
      const { cells } = shiftReachOf(battle, standing);
      const cols = cells.filter((cell) => Math.floor(cell / COLS) === 10).map((cell) => cell % COLS);
      expect([Math.min(...cols), Math.max(...cols)]).toEqual([0, 5 + range / 5]);
      a.spent = freshTurn();
      const shift = usesOf(battle, a, 'action').find(({ action }) => action.kind === 'shift')!;
      expect(madeOut(perform(battle, a, shift, { at: at(15, 10) }, rolls()))).toEqual(['foe']);
      a.at = at(60, 10);
      expect(shiftReachOf(battle, standing).cells.length > 0).toBe(spell === 'silent-image');
    }
  });

  it('is kept up without concentrating on it, till it is dispelled, out of a slot high enough', () => {
    for (const [edition, from] of [
      ['5.1', 6],
      ['5.2.1', 4],
    ] as const) {
      for (const slot of [from - 1, from]) {
        const battle = fight(edition, 'major-image', 3);
        const a = fighterIn(battle, 'a');
        cast(battle, 'major-image', 'image-20', at(10, 10), slot);
        expect([a.holding, battle.standing.length]).toEqual([slot === from ? undefined : 'major-image', 1]);
        expect(battle.standing[0].turns >= ROUNDS_WITHOUT_END - 1).toBe(slot === from);
        stopHolding(battle, a);
        expect(battle.standing).toHaveLength(slot === from ? 1 : 0);
      }
    }
  });

  it('is one at a time for the cantrip, which takes no concentration', () => {
    for (const edition of RULES_EDITIONS) {
      const battle = fight(edition, 'minor-illusion', 0);
      cast(battle, 'minor-illusion', 'image', at(8, 10));
      cast(battle, 'minor-illusion', 'image', at(9, 10));
      expect(battle.standing.map(({ centre }) => centre)).toEqual([at(9, 10)]);
      expect(fighterIn(battle, 'a').holding).toBeUndefined();
    }
  });
});

describe('the sound of something that is not there', () => {
  it('hides nothing, and may be looked into by whoever hears it', () => {
    const battle = fight('5.2.1', 'minor-illusion', 0);
    const foe = fighterIn(battle, 'foe');
    expect(madeOut(cast(battle, 'minor-illusion', 'sound', at(15, 10)))).toEqual([]);
    expect(sees(battle, 'foe', 'a')).toBe(true);
    beginTurn(battle, foe, rolls());
    foe.effects.push({ name: 'Bang', from: 'a', condition: 'deafened' });
    expect(handUsesOf(battle, foe).some(({ key }) => key === STUDY)).toBe(false);
    foe.effects = [];
    expect(madeOut(doPlain(battle, foe, 'study', 'action', rolls([20, 20])))).toEqual(['foe']);
  });
});

describe('those who play themselves about an image', () => {
  it('put one before foes that shoot, and not before those that do not, nor a second', () => {
    for (const edition of RULES_EDITIONS) {
      const worth = (battle: Battle): number => {
        const a = fighterIn(battle, 'a');
        a.spent = freshTurn();
        return bestAim(battle, a, useOf(battle, 'silent-image', 'image-15'), temperOf(a)).worth;
      };
      const battle = fight(edition, 'silent-image', 1, { actions: [BOW] });
      expect(worth(battle)).toBeGreaterThan(0);
      cast(battle, 'silent-image', 'image-15', at(10, 10));
      expect(worth(battle)).toBeLessThanOrEqual(0);
      expect(worth(fight(edition, 'silent-image', 1))).toBeLessThanOrEqual(0);
      const keen = fight(edition, 'silent-image', 1, { actions: [BOW], senses: { truesight: 120 } });
      expect(worth(keen)).toBeLessThanOrEqual(0);
    }
  });

  it('put no second one there as a cantrip that is over once it is cast again, nor count themselves taken in', () => {
    const battle = fight('5.2.1', 'minor-illusion', 0, { actions: [BOW], hp: 20 });
    const a = fighterIn(battle, 'a');
    const looks = (way: string) => {
      a.spent = freshTurn();
      return bestAim(battle, a, useOf(battle, 'minor-illusion', way), temperOf(a));
    };
    const { worth, aim } = looks('image');
    expect([worth > 0, looks('sound').worth > 0]).toEqual([true, false]);
    expect(madeOut(cast(battle, 'minor-illusion', 'image', aim.at!))).toEqual([]);
    expect([sees(battle, 'foe', 'a'), looks('image').worth > 0]).toEqual([false, false]);
  });

  it('reckon with those it hides somebody from, which its caster is none of, and with nothing for a sound', () => {
    const worth = (way: string, foe?: Partial<Creature>): number => {
      const battle = fight('5.2.1', 'minor-illusion', 0, foe);
      const { spell } = useOf(battle, 'minor-illusion', way).cast!;
      return worthOfZone({ battle, fighter: fighterIn(battle, 'a'), spell, cells: new Set([at(10, 10)]) });
    };
    expect(worth('image', { actions: [BOW] })).toBeGreaterThan(0);
    expect([worth('image'), worth('sound', { actions: [BOW] })]).toEqual([0, 0]);
  });

  it('go round one they take for real, whoever left it, and through one they know for what it is', () => {
    const battle = fight('5.2.1', 'silent-image', 1);
    cast(battle, 'silent-image', 'image-15', at(10, 10));
    const shuns = (id: string): boolean =>
      enemyZonesOf(battle, fighterIn(battle, id)).some((cells) => cells.has(at(10, 10)));
    expect(['a', 'b', 'foe'].map(shuns)).toEqual([false, true, true]);
    battle.standing[0].madeOut = ['foe', 'b'];
    expect(['b', 'foe'].map(shuns)).toEqual([false, false]);
  });

  it('look into one that hides every foe from them, where they can get no nearer', () => {
    const battle = fight('5.2.1', 'silent-image', 1, { speed: { walk: 0 } });
    battle.fighters = battle.fighters.filter(({ id }) => id !== 'b');
    cast(battle, 'silent-image', 'image-15', at(10, 10));
    const foe = fighterIn(battle, 'foe');
    beginTurn(battle, foe, rolls());
    const beats = takeStep(battle, foe, rolls([20, 20]))!;
    expect([madeOut(beats), foe.spent.action]).toEqual([['foe'], true]);
  });
});
