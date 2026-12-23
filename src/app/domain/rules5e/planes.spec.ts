import { type Battle, type Beat, type Fighter, foesOf, freshTurn } from '@axe/domain/rules5e/battle';
import { ETHEREAL, feetBetween, GROUND, isEthereal, openGround } from '@axe/domain/rules5e/battle-ground';
import { bestAim, takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { canSee, dropEffects, hasCondition } from '@axe/domain/rules5e/conditions';
import { IN_PLATE } from '@axe/domain/rules5e/gear-kit';
import { cellsToPutAt, doByHand, handReach, handUsesOf, prospectsOf } from '@axe/domain/rules5e/hand';
import { bring } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { settlePlanes, wayBack } from '@axe/domain/rules5e/planes';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { kegAt, kegsInReach } from '@axe/domain/rules5e/snares';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const HARDY = { hp: 500 };

/** Somebody whose turn it is does something it has, by its name or by the spell it casts. */
function does(battle: Battle, who: Fighter, what: string, aim = {}, draw = rolls(), slot?: number): Beat[] {
  const use = (['action', 'bonus'] as const)
    .flatMap((as) => usesOf(battle, who, as))
    .find(
      ({ action, cast }) => (cast?.spell.id ?? action.name) === what && (slot === undefined || cast?.level === slot)
    );
  if (!use) throw new Error(`no ${what}`);
  return perform(battle, who, use, aim, draw);
}

/** Has whoever it is take the whole of its turn by itself. */
function takesTurn(battle: Battle, who: Fighter, draw = rolls()): Beat[] {
  battle.turn = who.id;
  const beats = beginTurn(battle, who, draw);
  for (let step = takeStep(battle, who, draw); step; step = takeStep(battle, who, draw)) beats.push(...step);
  return [...beats, ...endTurn(battle, who, draw)];
}

const kindsOf = (beats: readonly Beat[]): string[] => beats.map(({ is }) => is);

describe('the ethereal plane', () => {
  it('has nobody on it put a light to powder that lies on the ground', () => {
    const battle = battleOf([['a', dummy(HARDY), 5, 5]]);
    battle.snares = [kegAt('k', at(7, 5), 0)];
    const a = fighterIn(battle, 'a');
    expect(kegsInReach(battle, a)).toHaveLength(1);
    a.within = ETHEREAL;
    expect(kegsInReach(battle, a)).toEqual([]);
  });

  describe.each(EDITIONS)('of %s', (edition) => {
    const monster = (id: string): Creature => rulesShelf(edition).monster(id);
    const spiderAt = (col: number, over: Parameters<typeof battleOf>[1] = {}): { battle: Battle; foe: Fighter } => {
      const battle = battleOf(
        [
          ['foe', monster('phase-spider'), col, 5],
          ['a', dummy(HARDY), 5, 5],
        ],
        { edition, ...over }
      );
      return { battle, foe: fighterIn(battle, 'foe') };
    };

    it('takes a phase spider over with a bonus action, out of the reach of everybody on the ground', () => {
      const { battle, foe } = spiderAt(6);

      const beats = does(battle, foe, 'Ethereal Jaunt');

      expect(beats).toContainEqual({ is: 'crosses', who: 'foe', name: 'Ethereal Jaunt' });
      expect(isEthereal(foe)).toBe(true);
      expect(foe.spent.bonus).toBe(true);
      expect(foe.spent.action).toBeFalsy();
      expect(foesOf(battle, fighterIn(battle, 'a'))).toEqual([]);
      expect(foesOf(battle, foe)).toEqual([]);
    });

    it('brings it back by the same, to the nearest space where somebody has come to stand in its own', () => {
      const { battle, foe } = spiderAt(8);
      const a = fighterIn(battle, 'a');
      does(battle, foe, 'Ethereal Jaunt');
      a.at = foe.at;
      foe.spent = freshTurn();

      const beats = does(battle, foe, 'Ethereal Jaunt');

      expect(beats).toContainEqual({ is: 'crosses', who: 'foe', name: 'Ethereal Jaunt', back: true });
      expect(isEthereal(foe)).toBe(false);
      expect(feetBetween(battle.ground.grid, foe, a)).toBe(5);
      expect(foe.hp).toBe(foe.maxHp);
    });

    it('lasts as long as a creature likes that crosses over by itself', () => {
      const { battle, foe } = spiderAt(8);
      does(battle, foe, 'Ethereal Jaunt');

      for (let round = 0; round < 12; round++) {
        beginTurn(battle, foe, rolls());
        endTurn(battle, foe, rolls());
      }

      expect(isEthereal(foe)).toBe(true);
    });

    it('lets go of whatever had hold of one that goes over, and of whom that had hold of', () => {
      const { battle, foe } = spiderAt(6);
      const a = fighterIn(battle, 'a');
      bring(battle, foe, { is: 'grappled', escape: 12 }, { name: 'Grapple', by: 'a' });

      does(battle, foe, 'Ethereal Jaunt');

      expect(hasCondition(foe, 'grappled')).toBe(false);
      expect(a.spent.action).toBeFalsy();
    });

    it('ends what lasts between two only while both are there, whichever of them goes', () => {
      const { battle, foe } = spiderAt(6);
      const a = fighterIn(battle, 'a');
      a.effects.push({ name: 'Charm', from: 'foe', condition: 'charmed', whileAlive: 'here' });
      foe.effects.push({ name: 'Charm', from: 'a', condition: 'charmed', whileAlive: 'here' });
      foe.effects.push({ name: 'Curse', from: 'a', condition: 'poisoned', whileAlive: true });

      does(battle, foe, 'Ethereal Jaunt');

      expect([a, foe].map((one) => hasCondition(one, 'charmed'))).toEqual([false, false]);
      expect(hasCondition(foe, 'poisoned')).toBe(true);
    });

    it('has what lies on the ground catch one that comes back into it', () => {
      const { battle, foe } = spiderAt(6);
      does(battle, foe, 'Ethereal Jaunt');
      foe.spent = freshTurn();
      const cells = [...battle.ground.cells.keys()];
      battle.standing.push({
        spell: 'cloudkill',
        from: 'a',
        cells,
        centre: 0,
        level: 5,
        dc: 30,
        bonus: 0,
        plus: 0,
        turns: 100,
      });

      expect(kindsOf(does(battle, foe, 'Ethereal Jaunt'))).toContain('save');
    });

    it('is gone about in through walls, and through whoever is on the ground', () => {
      const ground = openGround(COLS, COLS);
      for (let row = 0; row < COLS; row++) ground.cells[at(10, row)] = GROUND.solid | GROUND.opaque;
      const { battle, foe } = spiderAt(12, { ground });
      expect(reachFor(battle, foe, 60, 0).feet[at(6, 5)]).toBe(Infinity);

      does(battle, foe, 'Ethereal Jaunt');

      expect(reachFor(battle, foe, 60, 0).feet[at(6, 5)]).toBeLessThanOrEqual(30);
      expect(reachFor(battle, foe, 60, 0).feet[at(4, 5)]).toBeLessThanOrEqual(40);
    });

    it('is seen off to 60 feet from the ground, and seen onto by nobody there but by what sees there', () => {
      const battle = battleOf(
        [
          ['foe', monster('phase-spider'), 4, 5],
          ['near', dummy(HARDY), 14, 5],
          ['far', dummy(HARDY), 19, 5],
          ['ghost', monster('ghost'), 6, 9],
        ],
        { edition }
      );
      const [foe, near, far, ghost] = ['foe', 'near', 'far', 'ghost'].map((id) => fighterIn(battle, id));
      does(battle, foe, 'Ethereal Jaunt');

      expect(canSee(battle, foe, near)).toBe(true);
      expect(canSee(battle, foe, far)).toBe(false);
      expect(canSee(battle, near, foe)).toBe(false);
      expect(canSee(battle, ghost, foe)).toBe(true);
    });

    it('hides a ghost there from nobody on the ground', () => {
      const battle = battleOf(
        [
          ['foe', monster('ghost'), 8, 5],
          ['a', dummy(HARDY), 5, 5],
        ],
        { edition }
      );
      const ghost = fighterIn(battle, 'foe');
      ghost.effects.push({ name: 'etherealness', from: 'foe', boon: { ethereal: true } });
      settlePlanes(battle, rolls());

      expect(isEthereal(ghost)).toBe(true);
      expect(canSee(battle, fighterIn(battle, 'a'), ghost)).toBe(true);
    });

    it('has a nightmare bring three of its own side along, no farther from it than 5 feet', () => {
      const battle = battleOf(
        [
          ['foe', monster('nightmare'), 8, 5],
          ...([1, 2, 3, 4] as const).map((one): Parameters<typeof battleOf>[0][number] => [
            `foe${one}`,
            dummy(HARDY),
            7,
            3 + one,
          ]),
          ['foe-far', dummy(HARDY), 15, 5],
          ['a', dummy(HARDY), 10, 5],
        ],
        { edition }
      );
      const foe = fighterIn(battle, 'foe');

      does(battle, foe, 'Ethereal Stride', { targets: ['foe-far', 'a', 'foe1', 'foe2', 'foe3', 'foe4'] });

      expect(battle.fighters.filter(isEthereal).map(({ id }) => id)).toEqual(['foe', 'foe1', 'foe2', 'foe3']);
      expect(foe.spent.action).toBe(true);
      foe.spent = freshTurn();
      does(battle, foe, 'Ethereal Stride', { targets: ['foe1'] });
      foe.spent = freshTurn();
      does(battle, foe, 'Ethereal Stride', { targets: ['foe-far'] });
      expect(battle.fighters.filter(isEthereal).map(({ id }) => id)).toEqual(['foe', 'foe2', 'foe3']);
    });

    it('has a phase spider bite and slip away by itself, and come across to bite again', () => {
      const { battle, foe } = spiderAt(9);

      const first = takesTurn(battle, foe);

      expect(kindsOf(first)).toContain('attack');
      expect(kindsOf(first).indexOf('crosses')).toBeGreaterThan(kindsOf(first).indexOf('attack'));
      expect(isEthereal(foe)).toBe(true);

      fighterIn(battle, 'a').at = at(5, 11);
      const second = takesTurn(battle, foe);
      const did = kindsOf(second).filter((is) => is === 'crosses' || is === 'attack');
      expect(did.slice(0, 2)).toEqual(['crosses', 'attack']);
      expect(did.filter((is) => is === 'crosses')).toHaveLength(1);
      expect(isEthereal(foe)).toBe(false);
    });

    it('has a phase spider go on striking at one it met there, and come back where there is room for it', () => {
      const { battle, foe } = spiderAt(6);
      const met = fighterIn(battle, 'a');
      does(battle, foe, 'Ethereal Jaunt');
      met.effects.push({ name: 'etherealness', from: 'a', boon: { ethereal: true } });
      settlePlanes(battle, rolls());
      const there = takesTurn(battle, foe);
      expect(kindsOf(there)).toContain('attack');
      expect([kindsOf(there).includes('crosses'), isEthereal(foe)]).toEqual([false, true]);

      dropEffects(met, () => true);
      settlePlanes(battle, rolls());
      foe.at = met.at;
      const back = takesTurn(battle, foe);
      const crossing = kindsOf(back).indexOf('crosses');
      expect(back.slice(0, crossing).some((beat) => beat.is === 'walk')).toBe(true);
      expect(kindsOf(back.slice(crossing + 1))[0]).toBe('attack');
    });

    it('has a phase spider beside two go on at the one there with it, and come back where it stands for the other', () => {
      const battle = battleOf(
        [
          ['foe', monster('phase-spider'), 6, 5],
          ['a', dummy(HARDY), 5, 5],
          ['b', dummy(HARDY), 8, 5],
        ],
        { edition }
      );
      const [foe, there] = [fighterIn(battle, 'foe'), fighterIn(battle, 'b')];
      does(battle, foe, 'Ethereal Jaunt');
      there.effects.push({ name: 'etherealness', from: 'b', boon: { ethereal: true } });
      settlePlanes(battle, rolls());
      const first = takesTurn(battle, foe);
      expect(first.flatMap((beat) => (beat.is === 'attack' ? [beat.target] : []))).toContain('b');
      expect(kindsOf(first)).not.toContain('crosses');

      there.dead = true;
      const back = kindsOf(takesTurn(battle, foe));
      expect(back.slice(0, back.indexOf('attack'))).not.toContain('walk');
      expect(back).toContain('crosses');
    });

    it('is not worth a turn to one that crosses over with its action, for all it has to do so with', () => {
      const battle = battleOf(
        [
          ['foe', monster('nightmare'), 6, 5],
          ['a', dummy(HARDY), 7, 5],
        ],
        { edition }
      );
      const foe = fighterIn(battle, 'foe');
      const use = usesOf(battle, foe, 'action').find(({ action }) => action.kind === 'crosses')!;
      expect(bestAim(battle, foe, use, temperOf(foe)).worth).toBe(0);
    });

    it('has a phase spider come back into a passage beside whoever it is at, and into no wall', () => {
      const ground = openGround(COLS, COLS);
      for (let col = 0; col < COLS; col++) for (const row of [3, 6]) ground.cells[at(col, row)] = GROUND.solid;
      const { battle, foe } = spiderAt(10, { ground });
      fighterIn(battle, 'a').at = at(12, 4);
      does(battle, foe, 'Ethereal Jaunt');
      foe.at = at(12, 9);
      const back = takesTurn(battle, foe);
      const crossing = back.findIndex(({ is }) => is === 'crosses');
      const walked = back.slice(0, crossing).flatMap((beat) => (beat.is === 'walk' ? beat.way : []));
      expect(Math.floor(walked[walked.length - 1] / COLS)).toBe(4);
      expect(kindsOf(back)).toContain('attack');
    });

    it('has a ghost strike whoever is beside it, and spend its action on going over by no means', () => {
      const battle = battleOf(
        [
          ['foe', monster('ghost'), 6, 5],
          ['a', dummy(HARDY), 5, 5],
        ],
        { edition }
      );
      const beats = kindsOf(takesTurn(battle, fighterIn(battle, 'foe')));
      expect([beats.includes('crosses'), beats.includes('attack') || beats.includes('save')]).toEqual([false, true]);
      fighterIn(battle, 'a').at = at(19, 19);
      expect(kindsOf(takesTurn(battle, fighterIn(battle, 'foe')))).not.toContain('crosses');
    });

    it('has a phase spider out of the reach of everybody go nearer unseen, and stay there', () => {
      const { battle, foe } = spiderAt(18);
      fighterIn(battle, 'a').at = at(0, 19);
      does(battle, foe, 'Ethereal Jaunt');
      const far = feetBetween(battle.ground.grid, { at: foe.at, span: foe.span }, fighterIn(battle, 'a'));

      takesTurn(battle, foe);

      expect(isEthereal(foe)).toBe(true);
      expect(feetBetween(battle.ground.grid, { at: foe.at, span: foe.span }, fighterIn(battle, 'a'))).toBeLessThan(
        far - 30
      );
    });
  });

  describe.each(EDITIONS)('of %s by the spell', (edition) => {
    const cast = (slot: number): { battle: Battle; me: Fighter; use: () => Beat[] } => {
      const battle = battleOf(
        [
          ['me', casterOf({ etherealness: slot }, HARDY), 5, 5],
          ...([1, 2, 3, 4, 5, 6] as const).map((one): Parameters<typeof battleOf>[0][number] => [
            `b${one}`,
            dummy(HARDY),
            4 + one,
            6,
          ]),
          ['foe', dummy(HARDY), 5, 4],
        ],
        { edition }
      );
      const me = fighterIn(battle, 'me');
      const targets = ['foe', 'b1', 'b2', 'b3', 'b4', 'b5', 'b6'];
      return { battle, me, use: () => does(battle, me, 'etherealness', { targets }, rolls(), slot) };
    };

    it('may be cast out of any slot from its own level up, as it takes more along out of a higher one', () => {
      const { battle, me } = cast(7);

      const slots = usesOf(battle, me, 'action').flatMap(({ cast: one }) => (one ? [one.level] : []));

      expect(slots).toEqual([7, 8, 9]);
    });

    it('takes nobody along out of a slot of its own level', () => {
      const { battle, me, use } = cast(7);

      use();

      expect(battle.fighters.filter(isEthereal)).toEqual([me]);
    });

    it('takes three for each level above its own, the caster one of them, of those near who are willing', () => {
      const { battle, use } = cast(8);

      use();

      expect(battle.fighters.filter(isEthereal).map(({ id }) => id)).toEqual(['me', 'b1', 'b2']);
    });

    it('takes none along that are farther off than 10 feet', () => {
      const { battle, use } = cast(9);

      use();

      expect(battle.fighters.filter(isEthereal).map(({ id }) => id)).toEqual(['me', 'b1', 'b2', 'b3']);
    });

    it('does nothing for one cast on that plane', () => {
      const { battle, me, use } = cast(7);
      use();
      const { crossed } = me;
      me.spent = freshTurn();

      const beats = does(battle, me, 'etherealness', {}, rolls(), 8);

      expect(kindsOf(beats)).not.toContain('crosses');
      expect(me.crossed).toEqual(crossed);
      expect(battle.fighters.filter(isEthereal)).toEqual([me]);
    });

    it('brings one back where it has gone since, and harms it for each foot it is moved out of a space taken', () => {
      const ground = openGround(COLS, COLS);
      for (const cell of [
        at(12, 5),
        at(13, 5),
        at(11, 5),
        at(12, 4),
        at(12, 6),
        at(11, 4),
        at(11, 6),
        at(13, 4),
        at(13, 6),
      ])
        ground.cells[cell] = GROUND.solid;
      const { battle, me, use } = cast(7);
      battle.ground = ground;
      use();
      me.at = at(12, 5);

      dropEffects(me, ({ boon }) => boon?.ethereal !== undefined);
      const beats = settlePlanes(battle, rolls());

      expect(isEthereal(me)).toBe(false);
      expect(ground.cells[me.at]).toBe(0);
      expect(feetBetween(ground.grid, { at: at(12, 5), span: 1 }, me)).toBe(10);
      expect(me.maxHp - me.hp).toBe(20);
      expect(kindsOf(beats)).toEqual(['crosses', 'walk', 'hurt']);
    });
  });

  describe.each([
    ['5.1', 20, 11],
    ['5.2.1', 6, 4],
  ] as const)('of %s by blinking', (edition: RulesEdition, die, least) => {
    const blinking = (): { battle: Battle; me: Fighter } => {
      const battle = battleOf(
        [
          ['me', casterOf({ blink: 3 }, HARDY), 5, 5],
          ['foe', dummy(HARDY), 6, 5],
        ],
        { edition }
      );
      const me = fighterIn(battle, 'me');
      does(battle, me, 'blink');
      return { battle, me };
    };

    it('takes one out as its turn ends, on the die it rolls, and leaves it be on less', () => {
      const { battle, me } = blinking();

      expect(endTurn(battle, me, rolls([least - 1, die]))).toContainEqual({
        is: 'flickers',
        who: 'me',
        name: 'blink',
        face: least - 1,
        die,
        least,
      });
      expect(isEthereal(me)).toBe(false);

      endTurn(battle, me, rolls([least, die]));
      expect(isEthereal(me)).toBe(true);
    });

    it('brings one back as its turn begins, to where it was, to go to a space within 10 feet of that', () => {
      const { battle, me } = blinking();
      endTurn(battle, me, rolls([die, die]));

      beginTurn(battle, me, rolls());

      expect(isEthereal(me)).toBe(false);
      expect(me.at).toBe(at(5, 5));
      expect(wayBack(me)).toMatchObject({ kind: 'step', distance: 10, about: at(5, 5) });
      const use = usesOf(battle, me, 'bonus').find(({ action }) => action.name === 'coming-back')!;
      perform(battle, me, use, { at: at(3, 5) }, rolls());
      expect(me.at).toBe(at(3, 5));
      expect(wayBack(me)).toBeUndefined();
      expect(me.spent.bonus).toBeFalsy();
    });

    it('has one back where it left, wherever it has gone since, or beside whoever has taken that, unharmed', () => {
      const { battle, me } = blinking();
      endTurn(battle, me, rolls([die, die]));
      me.at = at(9, 9);
      beginTurn(battle, me, rolls());
      expect(me.at).toBe(at(5, 5));

      endTurn(battle, me, rolls([die, die]));
      fighterIn(battle, 'foe').at = at(5, 5);
      beginTurn(battle, me, rolls());
      expect(feetBetween(battle.ground.grid, me, fighterIn(battle, 'foe'))).toBe(5);
      expect(me.hp).toBe(me.maxHp);
      expect(wayBack(me)).toMatchObject({ about: at(5, 5) });
    });

    it('is over for one that would go over being there already, and leaves it there by what else has it there', () => {
      const { battle, me } = blinking();
      me.effects.push({ name: 'etherealness', from: 'me', boon: { ethereal: true } });
      settlePlanes(battle, rolls());

      endTurn(battle, me, rolls([least, die]));

      expect(me.effects.map(({ name }) => name)).toEqual(['etherealness']);
      expect(isEthereal(me)).toBe(true);
    });

    it('is over for one whose spell has run out while it was out', () => {
      const { battle, me } = blinking();
      endTurn(battle, me, rolls([die, die]));

      battle.turn = 'foe';
      dropEffects(me, ({ name }) => name === 'blink');
      settlePlanes(battle, rolls());

      expect(isEthereal(me)).toBe(false);
      expect(wayBack(me)).toBeUndefined();
    });

    it('takes a hurt one that is by itself away from whoever is beside it', () => {
      const { battle, me } = blinking();
      endTurn(battle, me, rolls([die, die]));
      me.hp = 20;

      beginTurn(battle, me, rolls());
      takeStep(battle, me, rolls());

      expect(feetBetween(battle.ground.grid, me, fighterIn(battle, 'foe'))).toBe(15);
    });
  });

  describe.each([
    ['5.1', 100],
    ['5.2.1', 4800],
  ] as const)('of %s by armour that takes its wearer there', (edition, turns) => {
    const PLATE = 'plate-armour-of-etherealness';
    const armoured = (): { battle: Battle; me: Fighter } => {
      const wearer = withGear(dummy({ ...HARDY, tags: [IN_PLATE] }), [PLATE], edition);
      const battle = battleOf(
        [
          ['me', wearer, 5, 5],
          ['foe', dummy(HARDY), 6, 5],
        ],
        { edition }
      );
      return { battle, me: fighterIn(battle, 'me') };
    };

    it('does so once a day, for as long as its book has it, and back again with another action', () => {
      const { battle, me } = armoured();
      does(battle, me, PLATE);
      expect(isEthereal(me)).toBe(true);
      expect(me.effects.find(({ boon }) => boon?.ethereal)?.turns).toBe(turns);
      expect(() => does(battle, me, 'back-to-the-ground')).toThrow();

      me.spent = freshTurn();
      does(battle, me, 'back-to-the-ground');

      expect(isEthereal(me)).toBe(false);
      expect(me.spent.action).toBe(true);
      me.spent = freshTurn();
      expect(() => does(battle, me, PLATE)).toThrow();
    });

    it('is left alone by one who acts by itself', () => {
      const { battle, me } = armoured();

      takesTurn(battle, me);

      expect(isEthereal(me)).toBe(false);
    });
  });

  describe('by hand', () => {
    const party = (creature: Creature): { battle: Battle; me: Fighter } => {
      const battle = battleOf(
        [
          ['me', creature, 5, 5],
          ['near', dummy(HARDY), 6, 5],
          ['far', dummy(HARDY), 12, 5],
          ['foe', dummy(HARDY), 5, 6],
        ],
        { edition: '5.2.1' }
      );
      return { battle, me: fighterIn(battle, 'me') };
    };

    it.each([
      ['the spell out of a higher slot', casterOf({ etherealness: 8 }, HARDY), 'action/spell/etherealness/8', 2],
      ['a stride', rulesShelf('5.2.1').monster('nightmare'), 'action/deed/Ethereal Stride', 3],
    ] as const)('takes those along who are picked near enough by %s, or nobody', (_what, creature, key, most) => {
      const { battle, me } = party(creature);
      const use = handUsesOf(battle, me).find((one) => one.key === key);

      expect(use).toMatchObject({ asks: 'ally', most, alone: true });
      expect(prospectsOf(battle, me, key, handReach(battle, me)).map(({ who }) => who)).not.toContain('foe');
      expect(doByHand(battle, me, { key, targets: ['far'] }, rolls())).toBeNull();
      expect(doByHand(battle, me, { key, targets: ['foe'] }, rolls())).toBeNull();
      const other = party(creature);
      doByHand(other.battle, other.me, { key }, rolls());
      expect(other.battle.fighters.filter(isEthereal).map(({ id }) => id)).toEqual(['me']);

      doByHand(battle, me, { key, targets: ['near'] }, rolls());
      expect(battle.fighters.filter(isEthereal).map(({ id }) => id)).toEqual(['me', 'near']);
    });

    it('asks nobody who comes along of what takes nobody', () => {
      const { battle, me } = party(rulesShelf('5.2.1').monster('phase-spider'));

      const use = handUsesOf(battle, me).find(({ key }) => key === 'bonus/deed/Ethereal Jaunt');

      expect(use).toMatchObject({ asks: 'nothing', isReady: true });
      expect(use?.alone).toBeUndefined();
    });

    it('chooses the space one that blinks comes back to, about where it was and not where it has gone since', () => {
      const { battle, me } = party(casterOf({ blink: 3 }, HARDY));
      does(battle, me, 'blink');
      endTurn(battle, me, rolls([6, 6]));
      beginTurn(battle, me, rolls());
      const key = 'bonus/deed/coming-back';

      const cells = cellsToPutAt(battle, me, key);

      expect([at(3, 5), at(7, 7), at(5, 3)].every((cell) => cells.includes(cell))).toBe(true);
      expect([at(2, 5), at(8, 5), at(6, 5), at(5, 6)].some((cell) => cells.includes(cell))).toBe(false);
      expect(doByHand(battle, me, { key, at: at(9, 5) }, rolls())).toBeNull();
      doByHand(battle, me, { key, at: at(7, 7) }, rolls());
      expect(me.at).toBe(at(7, 7));
      expect(handUsesOf(battle, me).map((one) => one.key)).not.toContain(key);
    });
  });
});
