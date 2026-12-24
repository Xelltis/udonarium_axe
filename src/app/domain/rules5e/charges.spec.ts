import { AskedNow, askingWith, PASS } from '@axe/domain/rules5e/asking';
import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { ETHEREAL, feetBetween, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { bestWithCharge } from '@axe/domain/rules5e/charge-worth';
import {
  blastOfThrow,
  castOfCharge,
  caughtByCharge,
  chargeDeeds,
  flightMeantBy,
  flightOf,
  mayHandTo,
  mayThrowTo,
  placeOfCharge,
} from '@axe/domain/rules5e/charges';
import { dismissable } from '@axe/domain/rules5e/dismissing';
import { dispelAt, leftIdOf } from '@axe/domain/rules5e/dispel';
import { doByHand, handUsesOf, takenBy } from '@axe/domain/rules5e/hand';
import type { Creature, CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { letDown, settleStanding } from '@axe/domain/rules5e/standing-settle';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { BENDING_POOL, bendingTrait } from '@axe/testing/rules5e-bending';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 40;
const at = (col: number, row = 10): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const BEAD = 'delayed-blast-fireball';
const GLOBE = 'freezing-sphere';

/** One who lays the bead or the globe, a friend beside it, and a foe far off, on open ground 200 feet across. */
function field(edition: RulesEdition, foe: Partial<Creature> = {}, traits: CreatureTrait[] = []): Battle {
  return battleOf(
    [
      ['me', casterOf({ [BEAD]: 7, [GLOBE]: 6 }, { hp: 200, traits }), 2, 10],
      ['pal', dummy({ hp: 200 }), 2, 11],
      ['foe', dummy({ hp: 400, ...foe }), 20, 10],
    ],
    { edition, ground: openGround(COLS, 20) }
  );
}

/** What is done by hand out of what a fighter may do, its turn being fresh, with what comes of it. */
function does(
  battle: Battle,
  who: Fighter,
  name: string,
  order: { at?: number; targets?: string[] } = {},
  draw = rolls(),
  way?: string
) {
  battle.turn = who.id;
  const use = handUsesOf(battle, who).find((one) => one.name === name && (way === undefined || one.way === way));
  return use ? doByHand(battle, who, { key: use.key, ...order }, draw) : undefined;
}

/** The bead laid at a cell by the first of the field. */
function laid(
  edition: RulesEdition,
  cell: number,
  foe?: Partial<Creature>,
  traits?: CreatureTrait[]
): { battle: Battle; me: Fighter } {
  const battle = field(edition, foe, traits);
  const me = fighterIn(battle, 'me');
  const cast = does(battle, me, BEAD, { at: cell })?.find(({ is }) => is === 'use');
  expect(cast).toMatchObject({ charge: 'laid', aim: cell });
  expect(cast).not.toHaveProperty('cells');
  return { battle, me };
}

const diceOf = (battle: Battle): string | undefined =>
  castOfCharge(battle, battle.standing[0])?.spell.fail?.damage?.[0].dice;

/** What a turn that ends asks whoever plays the one it asks, if it asks anything. */
function askedAt(battle: Battle, who: Fighter): string | undefined {
  battle.asking = askingWith(() => false, []);
  try {
    endTurn(battle, who, rolls());
  } catch (error) {
    if (error instanceof AskedNow) return error.asked.about.is;
    throw error;
  }
  return undefined;
}

describe('a bead of fire that waits', () => {
  it.each(BOOKS)('harms nobody as it is laid, and hangs there while its caster concentrates (%s)', (edition) => {
    const { battle, me } = laid(edition, at(20, 11));
    const foe = fighterIn(battle, 'foe');
    expect([foe.hp, me.holding, battle.standing.map(({ centre, cells }) => [centre, cells])]).toEqual([
      400,
      BEAD,
      [[at(20, 11), [at(20, 11)]]],
    ]);
  });

  it.each(BOOKS)('grows by a die as each turn of its caster ends, and goes off as that is let go (%s)', (edition) => {
    const { battle, me } = laid(edition, at(30, 10));
    expect(diceOf(battle)).toBe('12d6');
    endTurn(battle, me, rolls());
    endTurn(battle, fighterIn(battle, 'foe'), rolls());
    beginTurn(battle, me, rolls());
    endTurn(battle, me, rolls());
    expect(diceOf(battle)).toBe('14d6');
    fighterIn(battle, 'foe').at = at(28, 10);
    const beats = letDown(battle, me, rolls([1, 20], ...Array<readonly [number, number]>(14).fill([6, 6])));
    expect(beats.find(({ is }) => is === 'use')).toMatchObject({ charge: 'bursts', aim: at(30, 10) });
    expect(beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []))).toEqual(['foe']);
    expect(battle.standing).toEqual([]);
  });

  it.each(BOOKS)('deals all it has come to on a failed save (%s)', (edition) => {
    const { battle, me } = laid(edition, at(20, 11), { saves: [0, -20, 0, 0, 0, 0] });
    endTurn(battle, me, rolls());
    expect([battle.standing, 400 - fighterIn(battle, 'foe').hp]).toEqual([[], 13 * 4]);
  });

  it('is bigger out of a higher slot from the beginning', () => {
    const battle = field('5.2.1', { saves: [0, -20, 0, 0, 0, 0] });
    const me = fighterIn(battle, 'me');
    battle.turn = 'me';
    const { key } = handUsesOf(battle, me).find(({ name, slot }) => name === BEAD && slot === 8)!;
    doByHand(battle, me, { key, at: at(20, 11) }, rolls());
    expect(battle.standing[0].level).toBe(8);
    letDown(battle, me, rolls());
    expect(400 - fighterIn(battle, 'foe').hp).toBe(13 * 4);
  });

  it('goes off bent as it was cast, at no more cost, and is over then', () => {
    const traits = [{ name: 'Font of Magic', text: '', pool: BENDING_POOL, perDay: 10 }, bendingTrait('heightened')];
    const battle = field('5.2.1', {}, traits);
    const me = fighterIn(battle, 'me');
    const answers = (...picks: (readonly [about: string, name: string, pick: string])[]) =>
      askingWith(
        () => false,
        picks.map(([about, name, pick], nth) => ({ key: `${nth}/${about}/me/me//${name}`, pick }))
      );
    battle.asking = answers(['casts', 'Delayed Blast Fireball', 'heightened']);
    expect(does(battle, me, BEAD, { at: at(20, 11) })).toContainEqual({
      is: 'bends',
      who: 'me',
      name: 'Heightened Spell',
      spell: BEAD,
    });
    expect(me.used[BENDING_POOL]).toBe(2);
    expect(castOfCharge(battle, battle.standing[0])).toMatchObject({
      bends: [{ way: 'heightened' }],
      spell: { lasts: 0 },
    });
    battle.asking = answers(['gives', 'Heightened Spell', 'foe']);
    const save = letDown(battle, me, rolls()).find(({ is }) => is === 'save');
    expect(save).toMatchObject({ who: 'foe', roll: { mode: 'disadvantage' } });
    expect([battle.standing, me.used[BENDING_POOL]]).toEqual([[], 2]);
  });

  it('spares the friends in it by itself where it was cast with care', () => {
    const traits = [{ name: 'Font of Magic', text: '', pool: BENDING_POOL, perDay: 10 }, bendingTrait('careful')];
    const battle = field('5.2.1', {}, traits);
    const [me, pal, foe] = ['me', 'pal', 'foe'].map((id) => fighterIn(battle, id));
    pal.at = at(19, 11);
    battle.asking = askingWith(() => false, [{ key: '0/casts/me/me//Delayed Blast Fireball', pick: 'careful' }]);
    does(battle, me, BEAD, { at: at(20, 11) });
    battle.asking = undefined;
    letDown(battle, me, rolls());
    expect([pal.hp, foe.hp < 400]).toEqual([200, true]);
  });

  it('is bent by one left to itself neither as it is laid nor as it goes off, when that is too late', () => {
    const traits = [{ name: 'Font of Magic', text: '', pool: BENDING_POOL, perDay: 10 }, bendingTrait('careful')];
    const { battle, me } = laid('5.2.1', at(20, 11), {}, traits);
    const pal = fighterIn(battle, 'pal');
    pal.at = at(19, 11);
    letDown(battle, me, rolls());
    expect([pal.hp < 200, me.used[BENDING_POOL] ?? 0]).toEqual([true, 0]);
  });

  it.each(BOOKS)('goes off as its time is up (%s)', (edition) => {
    const { battle, me } = laid(edition, at(30, 3));
    battle.standing[0].turns = 1;
    const beats = [...endTurn(battle, me, rolls()), ...beginTurn(battle, me, rolls()), ...endTurn(battle, me, rolls())];
    expect(beats.filter((beat) => beat.is === 'use' && beat.charge === 'bursts')).toHaveLength(1);
    expect([battle.standing, me.holding]).toEqual([[], undefined]);
  });

  it.each([
    ['5.1', 0],
    ['5.2.1', 1],
  ] as const)('is gone without a sound where it is dispelled by the older rules alone (%s)', (edition, bursts) => {
    const { battle, me } = laid(edition, at(20, 11));
    const pal = fighterIn(battle, 'pal');
    const [left] = battle.standing;
    const beats = [
      ...dispelAt(battle, pal, { name: 'dispel-magic', level: 9, plus: 5, dc: 13 }, leftIdOf(left), rolls()),
      ...settleStanding(battle, rolls()),
    ];
    expect(beats.filter((beat) => beat.is === 'use' && beat.charge === 'bursts')).toHaveLength(bursts);
    expect([battle.standing, me.holding]).toEqual([[], undefined]);
  });
});

describe('whether the caster has the bead go off', () => {
  it('is asked of whoever plays it as its own turn ends, and at the end of another’s where others are in it now', () => {
    const { battle, me } = laid('5.2.1', at(20, 12));
    const foe = fighterIn(battle, 'foe');
    expect(askedAt(battle, foe)).toBe('bursts');
    const key = ['0', 'bursts', 'me', 'me', '', 'Delayed Blast Fireball'].join('/');
    battle.standing[0].charge = {};
    battle.asking = askingWith(() => false, [{ key, pick: PASS }]);
    endTurn(battle, foe, rolls());
    expect(askedAt(battle, foe)).toBeUndefined();
    expect(askedAt(battle, me)).toBe('bursts');
    fighterIn(battle, 'pal').at = at(19, 12);
    expect(askedAt(battle, foe)).toBe('bursts');
  });

  it('is not asked where nobody but its caster’s own is in it, nor of what is held in the hand', () => {
    const { battle, me } = laid('5.2.1', at(4, 10));
    expect(askedAt(battle, me)).toBeUndefined();
    const other = field('5.2.1');
    const holder = fighterIn(other, 'me');
    does(other, holder, GLOBE, {}, rolls(), 'globe-kept');
    fighterIn(other, 'foe').at = at(4, 10);
    expect([other.standing.length, askedAt(other, holder)]).toEqual([1, undefined]);
  });

  it('is left at no by whoever says so, with the bead there still', () => {
    const { battle, me } = laid('5.2.1', at(20, 12));
    const key = ['0', 'bursts', 'me', 'me', '', 'Delayed Blast Fireball'].join('/');
    battle.asking = askingWith(() => false, [{ key, pick: PASS }]);
    endTurn(battle, me, rolls());
    expect([battle.standing.length, me.holding]).toEqual([1, BEAD]);
  });

  it('is settled by one left to itself: at once on foes, not on its own friends, nor on nobody', () => {
    const goes = (move: (battle: Battle) => void, traits?: CreatureTrait[]): boolean => {
      const { battle, me } = laid('5.2.1', at(20, 12), {}, traits);
      move(battle);
      endTurn(battle, me, rolls());
      return battle.standing.length < 1;
    };
    expect(goes(() => undefined)).toBe(true);
    expect(goes((battle) => (fighterIn(battle, 'foe').at = at(39, 0)))).toBe(false);
    expect(goes((battle) => ([fighterIn(battle, 'pal').at, fighterIn(battle, 'me').at] = [at(19), at(21)]))).toBe(
      false
    );
    const toPal = (battle: Battle) => (fighterIn(battle, 'pal').at = at(21));
    expect(goes(toPal)).toBe(false);
    expect(goes(toPal, [{ name: 'Sculpt Spells', text: '', does: 'sculptSpells' }])).toBe(true);
  });
});

describe('a bead that is touched', () => {
  const touchedBy = (edition: RulesEdition, face: number, to: number, foeAt = at(30, 3)) => {
    const { battle } = laid(edition, at(10, 10));
    const pal = fighterIn(battle, 'pal');
    pal.at = at(11, 10);
    fighterIn(battle, 'foe').at = foeAt;
    const beats = does(battle, pal, 'touch-bead', { at: to }, rolls([face, 20]));
    return { battle, pal, beats };
  };

  it.each(BOOKS)('goes off at once where the save fails, ending the concentration (%s)', (edition) => {
    const { battle, pal, beats } = touchedBy(edition, 2, at(17));
    expect(beats?.some((beat) => beat.is === 'use' && beat.charge === 'bursts')).toBe(true);
    expect([pal.hp < 200, battle.standing, fighterIn(battle, 'me').holding]).toEqual([true, [], undefined]);
  });

  it.each(BOOKS)('is thrown up to 40 feet where it is made, and hangs where it comes to (%s)', (edition) => {
    const { battle, pal, beats } = touchedBy(edition, 19, at(19));
    expect(beats?.map(({ is }) => is)).toEqual(['use', 'save', 'charge']);
    expect([battle.standing[0].centre, pal.hp, fighterIn(battle, 'me').holding]).toEqual([at(19), 200, BEAD]);
  });

  it.each(BOOKS)('goes off as it strikes a creature on its way (%s)', (edition) => {
    const { battle } = touchedBy(edition, 19, at(18), at(16));
    expect([battle.standing.length, fighterIn(battle, 'foe').hp, fighterIn(battle, 'pal').hp]).toEqual([1, 400, 200]);
    const thrown = touchedBy(edition, 19, at(16), at(16)).battle;
    expect([thrown.standing.length, fighterIn(thrown, 'foe').hp < 400, fighterIn(thrown, 'pal').hp]).toEqual([
      0,
      true,
      200,
    ]);
  });

  it('is thrown past where somebody stands that whoever throws it does not see, and goes off against that one', () => {
    const { battle } = laid('5.2.1', at(10, 10));
    const [pal, foe] = [fighterIn(battle, 'pal'), fighterIn(battle, 'foe')];
    pal.at = at(11, 10);
    foe.at = at(16, 10);
    foe.effects.push({ name: 'invisibility', from: 'foe', condition: 'invisible' });
    const [deed] = chargeDeeds(battle, pal, 'free');
    expect(blastOfThrow(battle, pal, deed, at(18))).toEqual({ cells: [at(18)], caught: [] });
    does(battle, pal, 'touch-bead', { at: at(18) }, rolls([19, 20]));
    expect([battle.standing, foe.hp < 400]).toEqual([[], true]);
  });

  it('may be left where it hangs, whoever stands there and whoever touches it', () => {
    const { battle, beats } = touchedBy('5.2.1', 19, at(10));
    expect([beats?.map(({ is }) => is), battle.standing[0].centre]).toEqual([['use', 'save'], at(10)]);
    const pal = fighterIn(battle, 'pal');
    pal.spent = freshTurn();
    fighterIn(battle, 'foe').at = at(10);
    const [deed] = chargeDeeds(battle, pal, 'free');
    expect(blastOfThrow(battle, pal, deed, at(10))).toEqual({ cells: [at(10)], caught: [] });
    pal.span = 2;
    pal.at = at(9, 9);
    expect(mayThrowTo(battle, pal, deed, at(10))).toBe(true);
  });

  it('may be thrown at a wall, and at nothing behind that or behind somebody in the way', () => {
    const { battle } = laid('5.2.1', at(10, 10));
    const pal = fighterIn(battle, 'pal');
    pal.at = at(11, 10);
    fighterIn(battle, 'foe').at = at(14, 13);
    battle.ground.cells.fill(GROUND.solid, at(15, 10), at(17, 10));
    const [deed] = chargeDeeds(battle, pal, 'free');
    const mayAt = (...cells: number[]) => cells.map((cell) => mayThrowTo(battle, pal, deed, cell));
    expect(mayAt(at(15), at(16), at(17))).toEqual([true, false, false]);
    expect(mayAt(at(14, 13), at(15, 14))).toEqual([true, false]);
    expect(blastOfThrow(battle, pal, deed, at(16))).toBeNull();
  });

  it('is out of reach round a corner', () => {
    const { battle } = laid('5.2.1', at(10, 10));
    const pal = fighterIn(battle, 'pal');
    pal.at = at(11, 11);
    expect(chargeDeeds(battle, pal, 'free')).toHaveLength(1);
    battle.ground = structuredClone(battle.ground);
    battle.ground.cells[at(10, 11)] = battle.ground.cells[at(11, 10)] = GROUND.solid | GROUND.opaque;
    expect(chargeDeeds(battle, pal, 'free')).toEqual([]);
  });

  it('is no gain to one left to itself where it would only hang nearer a foe', () => {
    const { battle } = laid('5.2.1', at(10, 10));
    const [pal, foe] = [fighterIn(battle, 'pal'), fighterIn(battle, 'foe')];
    pal.at = at(11, 10);
    pal.creature = { ...pal.creature, immune: ['fire'] };
    const worthWith = (col: number): number => {
      foe.at = at(col, 10);
      return bestWithCharge(battle, pal, chargeDeeds(battle, pal, 'free')[0]).worth;
    };
    expect([worthWith(18) > 0, worthWith(22)]).toEqual([true, 0]);
  });

  it('is thrown off by one left to itself out of its own midst, the more so the surer of itself, and left on foes', () => {
    const bestOf = (dex: number, foeAt?: number) => {
      const { battle } = laid('5.2.1', at(1, 0));
      const [pal, foe] = [fighterIn(battle, 'pal'), fighterIn(battle, 'foe')];
      pal.at = at(0, 0);
      pal.creature = { ...pal.creature, saves: [0, dex, 0, 0, 0, 0], ...(foeAt ? { immune: ['fire'] } : {}) };
      foe.at = foeAt ?? at(39, 19);
      const best = bestWithCharge(battle, pal, chargeDeeds(battle, pal, 'free')[0]);
      return { ...best, far: feetBetween(battle.ground.grid, pal, { at: best.aim.at ?? pal.at, span: 1 }) };
    };
    const [sure, unsure] = [bestOf(4), bestOf(0)];
    expect([sure.worth > unsure.worth, unsure.worth > 0]).toEqual([true, true]);
    expect([sure.far > 30, unsure.far > 30]).toEqual([true, true]);
    const onFoe = bestOf(0, at(2, 0));
    expect([onFoe.worth, onFoe.aim]).toEqual([0, {}]);
  });

  it('is not to be thrown farther than 40 feet, nor touched from farther off than 5', () => {
    const { battle } = laid('5.2.1', at(10, 10));
    const pal = fighterIn(battle, 'pal');
    pal.at = at(11, 10);
    const [deed] = chargeDeeds(battle, pal, 'free');
    expect([mayThrowTo(battle, pal, deed, at(19)), mayThrowTo(battle, pal, deed, at(20))]).toEqual([true, false]);
    pal.at = at(12, 10);
    expect(chargeDeeds(battle, pal, 'free')).toEqual([]);
  });

  it('costs nothing once a turn, and the action after that', () => {
    const { battle } = laid('5.2.1', at(10, 10));
    const pal = fighterIn(battle, 'pal');
    pal.at = at(11, 10);
    expect([chargeDeeds(battle, pal, 'free').length, chargeDeeds(battle, pal, 'action').length]).toEqual([1, 0]);
    does(battle, pal, 'touch-bead', { at: at(11, 12) }, rolls([19, 20]));
    expect(pal.spent.handled).toBe(true);
    expect([chargeDeeds(battle, pal, 'free').length, chargeDeeds(battle, pal, 'action').length]).toEqual([0, 0]);
    battle.standing[0].centre = at(12, 10);
    expect([chargeDeeds(battle, pal, 'free').length, chargeDeeds(battle, pal, 'action').length]).toEqual([0, 1]);
  });

  it('shows beforehand whom it would come over where it is thrown at somebody', () => {
    const { battle } = laid('5.2.1', at(10, 10));
    const pal = fighterIn(battle, 'pal');
    pal.at = at(11, 10);
    fighterIn(battle, 'foe').at = at(17, 10);
    const use = handUsesOf(battle, pal).find(({ name }) => name === 'touch-bead')!;
    const caughtAt = (cell: number) => takenBy(battle, pal, use.key, cell)?.caught.map(({ who }) => who);
    expect([caughtAt(at(17)), caughtAt(at(14))]).toEqual([['foe'], []]);
  });
});

describe('something thrown', () => {
  it('stops against a wall before it, and goes over the heads of those lower down', () => {
    const battle = field('5.2.1');
    const pal = fighterIn(battle, 'pal');
    battle.ground.cells[at(6, 11)] = GROUND.solid;
    expect(flightOf(battle, pal, at(8, 11))).toEqual({ at: at(5, 11), strikes: true });
    battle.ground.cells[at(6, 11)] = 0;
    fighterIn(battle, 'foe').at = at(5, 11);
    expect(flightOf(battle, pal, at(8, 11))).toEqual({ at: at(5, 11), strikes: true });
    pal.up = 10;
    expect(flightOf(battle, pal, at(8, 11))).toEqual({ at: at(8, 11), strikes: false });
    expect(flightOf(battle, pal, at(5, 11))).toEqual({ at: at(5, 11), strikes: true });
  });

  it('stops where two walls meet at a corner, and against nobody who is inside of another', () => {
    const battle = field('5.2.1');
    const [pal, foe] = [fighterIn(battle, 'pal'), fighterIn(battle, 'foe')];
    foe.at = at(5, 11);
    foe.within = 'me';
    expect(flightOf(battle, pal, at(8, 11))).toEqual({ at: at(8, 11), strikes: false });
    foe.within = ETHEREAL;
    expect(flightOf(battle, pal, at(8, 11)).strikes).toBe(false);
    pal.within = ETHEREAL;
    expect(flightOf(battle, pal, at(8, 11))).toEqual({ at: at(5, 11), strikes: true });
    pal.within = undefined;
    battle.ground = structuredClone(battle.ground);
    for (const cell of [at(4, 12), at(3, 13)]) battle.ground.cells[cell] = GROUND.solid | GROUND.opaque;
    expect(flightOf(battle, pal, at(5, 14))).toEqual({ at: at(3, 12), strikes: true });
  });

  it('is meant to go past those not seen, but for its thrower’s own, whom that one knows to be there', () => {
    const battle = field('5.2.1');
    const pal = fighterIn(battle, 'pal');
    const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
    for (const one of [me, foe]) one.effects.push({ name: 'invisibility', from: one.id, condition: 'invisible' });
    foe.at = at(5, 11);
    expect(flightMeantBy(battle, pal, at(8, 11))).toEqual({ at: at(8, 11), strikes: false });
    me.at = at(6, 11);
    expect(flightMeantBy(battle, pal, at(8, 11))).toEqual({ at: at(6, 11), strikes: true });
  });
});

describe('a globe of cold kept in the hand', () => {
  const kept = (edition: RulesEdition) => {
    const battle = field(edition);
    const me = fighterIn(battle, 'me');
    const beats = does(battle, me, GLOBE, {}, rolls(), 'globe-kept');
    me.spent = freshTurn();
    return { battle, me, pal: fighterIn(battle, 'pal'), foe: fighterIn(battle, 'foe'), beats };
  };

  it.each(BOOKS)('is held by its caster with nobody harmed and nothing concentrated on (%s)', (edition) => {
    const { battle, me, beats } = kept(edition);
    expect(beats).toEqual(expect.arrayContaining([expect.objectContaining({ is: 'charge', does: 'kept' })]));
    expect([me.holding, battle.standing.map(({ carried, turns }) => [carried, turns])]).toEqual([
      undefined,
      [['me', 10]],
    ]);
  });

  it('is wherever its holder is, and no spell to be dispelled or ended any more', () => {
    const { battle, me, pal } = kept('5.2.1');
    const [left] = battle.standing;
    me.at = at(7, 7);
    expect(placeOfCharge(battle, left)).toBe(at(7, 7));
    dispelAt(battle, pal, { name: 'dispel-magic', level: 9, plus: 5, dc: 13 }, leftIdOf(left), rolls());
    expect([battle.standing, dismissable(battle, me)]).toEqual([[left], []]);
    me.gone = true;
    expect(placeOfCharge(battle, left)).toBeUndefined();
  });

  it('takes an action to be thrown, and what one may handle in a turn for the rest, or an action after that', () => {
    const { battle, me } = kept('5.2.1');
    const namesOf = (as: 'action' | 'free'): string[] => chargeDeeds(battle, me, as).map(({ name }) => name);
    expect([namesOf('free'), namesOf('action')]).toEqual([['give-globe', 'lay-globe-down'], ['throw-globe']]);
    me.spent.handled = true;
    expect([namesOf('free'), namesOf('action')]).toEqual([[], ['throw-globe', 'give-globe', 'lay-globe-down']]);
    battle.standing.push({ ...battle.standing[0], level: 7 });
    expect(namesOf('action')).toHaveLength(3);
  });

  it('is only set down by one without hands, and handed to no such one, nor to one down, far off or of the others', () => {
    const { battle, me, pal, foe } = kept('5.2.1');
    const handless = { ...pal.creature, type: 'beast' as const, actions: [] };
    const mayHand = (change: Partial<Fighter>): boolean => mayHandTo(battle, me, Object.assign({ ...pal }, change));
    expect([{}, { creature: handless }, { hp: 0 }, { at: at(5, 11) }, { side: foe.side }].map(mayHand)).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);
    me.creature = { ...me.creature, type: 'beast', actions: [] };
    expect(chargeDeeds(battle, me, 'free').map(({ name }) => name)).toEqual(['lay-globe-down']);
    does(battle, me, 'lay-globe-down');
    expect(chargeDeeds(battle, pal, 'free').map(({ name }) => name)).toEqual(['take-globe-up']);
    pal.creature = handless;
    expect(chargeDeeds(battle, pal, 'free')).toEqual([]);
  });

  it.each(BOOKS)('is thrown up to 40 feet and goes off where it lands (%s)', (edition) => {
    const { battle, me, foe } = kept(edition);
    foe.at = at(12, 10);
    expect(does(battle, me, 'throw-globe', { at: at(11, 10) })).toBeNull();
    const beats = does(battle, me, 'throw-globe', { at: at(10, 10) })!;
    expect(beats.map(({ is }) => is)).toEqual(expect.arrayContaining(['charge', 'use', 'save']));
    expect(Object.keys(dealtTo(beats, 'foe'))).toEqual(['cold']);
    expect(battle.standing).toEqual([]);
  });

  it('is thrown by one left to itself at the most of its foes, and at nothing where there is none about', () => {
    const { battle, me, pal, foe } = kept('5.2.1');
    for (const one of [me, pal]) one.creature = { ...one.creature, immune: ['cold'] };
    me.at = at(20, 10);
    foe.gone = true;
    const best = () => bestWithCharge(battle, me, chargeDeeds(battle, me, 'action')[0]);
    expect(best()).toEqual({ worth: 0, aim: {} });
    foe.gone = false;
    foe.at = at(9, 10);
    const one = best();
    expect([one.worth > 0, one.aim.at! % COLS <= 21]).toEqual([true, true]);
    battle.fighters.push(...[10, 11, 12].map((row) => ({ ...foe, id: `foe${row}`, at: at(39, row) })));
    const more = best();
    expect([more.worth > one.worth, more.aim.at! % COLS >= 27]).toEqual([true, true]);
  });

  it('is handed to a friend within reach, who throws it, at the difficulty of its caster', () => {
    const { battle, me, pal, foe } = kept('5.2.1');
    expect(does(battle, me, 'give-globe', { targets: ['foe'] })).toBeNull();
    does(battle, me, 'give-globe', { targets: ['pal'] });
    expect([battle.standing[0].carried, me.spent.handled]).toEqual(['pal', true]);
    expect(handUsesOf(battle, me).some(({ name }) => name === 'throw-globe')).toBe(false);
    foe.at = at(9, 11);
    const beats = does(battle, pal, 'throw-globe', { at: at(9, 11) })!;
    expect(beats.find(({ is }) => is === 'charge')).toMatchObject({ who: 'pal', does: 'thrown' });
    expect(beats.filter(({ is }) => is === 'save').every((beat) => 'dc' in beat && beat.dc === 13)).toBe(true);
  });

  it('is set down and taken up by its own side alone, without going off', () => {
    const { battle, me, pal, foe } = kept('5.2.1');
    does(battle, me, 'lay-globe-down');
    expect(battle.standing[0]).toMatchObject({ centre: me.at, cells: [me.at] });
    foe.at = at(3, 10);
    expect(handUsesOf(battle, foe).some(({ name }) => name === 'take-globe-up')).toBe(false);
    does(battle, pal, 'take-globe-up');
    expect([battle.standing[0].carried, battle.standing[0].centre]).toEqual(['pal', undefined]);
  });

  it('falls out of the hand of whoever goes down, and goes off only as its minute is up', () => {
    const { battle, me, foe } = kept('5.2.1');
    foe.at = at(5, 10);
    me.hp = 0;
    expect(settleStanding(battle, rolls())).toEqual([{ is: 'charge', who: 'me', spell: GLOBE, does: 'falls' }]);
    expect(battle.standing[0]).toMatchObject({ carried: undefined, centre: me.at, cells: [me.at] });
    expect(caughtByCharge(battle, battle.standing[0]).map(({ id }) => id)).toEqual(['me', 'pal', 'foe']);
    battle.standing[0].turns = 1;
    const beats = [...endTurn(battle, me, rolls()), ...beginTurn(battle, me, rolls()), ...endTurn(battle, me, rolls())];
    expect(beats.filter((beat) => beat.is === 'use' && beat.charge === 'bursts')).toHaveLength(1);
  });
});
