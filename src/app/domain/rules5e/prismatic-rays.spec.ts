import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { bestAim, saveOutlook, temperOf } from '@axe/domain/rules5e/choose';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { againstOf, rayOdds, raysFor } from '@axe/domain/rules5e/harm';
import type { Creature, CreatureTrait, RulesEdition, SaveAsked, Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.2.1', '5.1'];
const COLS = 20;
const cell = (col: number, row: number) => row * COLS + col;
const SPRAY = 'prismatic-spray';
const COLOURS = ['red', 'orange', 'yellow', 'green', 'blue', 'indigo', 'violet'];

/** The face of a d8 that picks the ray of a colour. */
const ray = (colour: string): [number, number] => [COLOURS.indexOf(colour) + 1, 8];
/** The face that picks the ray of a colour on a die rolled again for an 8, as a die of seven faces. */
const again = (colour: string): [number, number] => [COLOURS.indexOf(colour) + 1, 7];
const EIGHT: [number, number] = [8, 8];
const FAIL: [number, number] = [1, 20];
const MAKE: [number, number] = [20, 20];

/** The dice of one ray's harm, as many as the book has, every one of them a six. */
const sixes = (edition: RulesEdition) => Array.from({ length: edition === '5.1' ? 10 : 12 }, () => [6, 6] as const);
/** What a ray deals with every die of it a six, or a four, as the draws given none come up. */
const full = (edition: RulesEdition, face = 6) => (edition === '5.1' ? 10 : 12) * face;

const trait = (does: CreatureTrait['does'], more: Partial<CreatureTrait> = {}): CreatureTrait => ({
  name: `${does}`,
  text: '',
  does,
  ...more,
});

/** One who casts a prismatic spray from a slot of its level. */
function sprayer(over: Partial<Creature> = {}): Creature {
  return dummy({
    hp: 200,
    ...over,
    actions: [
      ...dummy().actions!,
      {
        kind: 'spells',
        name: 'Spellcasting',
        text: '',
        dc: 15,
        bonus: 7,
        spells: [{ spell: SPRAY, slot: 7 }],
        slots: { 7: 1 },
      },
    ],
  });
}

/** A fight in which `me` stands to spray the foes `foeA` and `foeB` before it. */
function fightOf(edition: RulesEdition, me: Partial<Creature> = {}, foe: Partial<Creature> = {}): Battle {
  const battle = battleOf(
    [
      ['me', sprayer(me), 2, 10],
      ['foeA', dummy({ hp: 200, ...foe }), 5, 10],
      ['foeB', dummy({ hp: 200, ...foe }), 6, 10],
    ],
    { edition, ground: openGround(COLS, COLS) }
  );
  battle.turn = 'me';
  return battle;
}

/** Has `me` spray the foes before it, with the draws given. */
function spray(battle: Battle, draw: Draw): Beat[] {
  const me = fighterIn(battle, 'me');
  const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === SPRAY);
  if (!use) throw new Error('no spray');
  return perform(battle, me, use, { at: cell(10, 10) }, draw);
}

/** The colours of the rays that struck one. */
const raysOn = (beats: readonly Beat[], who: string) =>
  beats.flatMap((beat) => (beat.is === 'ray' && beat.who === who ? beat.colours : []));

/** Ends one's turn and starts it again, the draws given as it ends. */
function turnOf(battle: Battle, who: string, ends: Draw): void {
  const one = fighterIn(battle, who);
  beginTurn(battle, one, rolls());
  endTurn(battle, one, ends);
}

describe('a prismatic spray', () => {
  it('picks a ray of the colour a d8 comes up for each it strikes, two more on an 8 as a d7 rolls them', () => {
    const table = rulesShelf('5.2.1').spellOf(SPRAY)!.rayTable!;
    const colours = (draw: Draw) => raysFor(table, draw).map((one) => one.colour);
    expect([
      colours(rolls([3, 8])),
      colours(rolls(EIGHT, [7, 7], [1, 7])),
      colours(rolls(EIGHT, [2, 7], [2, 7])),
    ]).toEqual([['yellow'], ['violet', 'red'], ['orange', 'orange']]);
  });

  it.each(EDITIONS)(
    'strikes each in its cone with the ray its own die picks, the harm of a colour thrown once for all it strikes, %s',
    (edition) => {
      const same = spray(fightOf(edition), rolls(ray('red'), FAIL, ...sixes(edition), ray('red'), MAKE));
      expect([raysOn(same, 'foeA'), raysOn(same, 'foeB'), raysOn(same, 'me')]).toEqual([['red'], ['red'], []]);
      expect([dealtTo(same, 'foeA'), dealtTo(same, 'foeB')]).toEqual([
        { fire: full(edition) },
        { fire: full(edition) / 2 },
      ]);
      const apart = spray(fightOf(edition), rolls(ray('blue'), FAIL, ...sixes(edition), ray('green'), FAIL));
      expect([dealtTo(apart, 'foeA'), dealtTo(apart, 'foeB')]).toEqual([
        { cold: full(edition) },
        { poison: full(edition, 4) },
      ]);
    }
  );

  it.each(EDITIONS)('strikes one it comes up an 8 for with two rays, on the one save, %s', (edition) => {
    const battle = fightOf(edition);
    const beats = spray(battle, rolls(EIGHT, again('indigo'), again('violet'), FAIL, ray('orange'), MAKE));
    const foeA = fighterIn(battle, 'foeA');
    expect(raysOn(beats, 'foeA')).toEqual(['indigo', 'violet']);
    expect(beats.filter((beat) => beat.is === 'save' && beat.who === 'foeA')).toHaveLength(1);
    expect([hasCondition(foeA, 'restrained'), hasCondition(foeA, 'blinded'), dealtTo(beats, 'foeA')]).toEqual([
      true,
      true,
      {},
    ]);
    expect(dealtTo(beats, 'foeB')).toEqual({ acid: full(edition, 4) / 2 });
  });

  it.each(EDITIONS)(
    'holds one the indigo ray restrains till it makes three saves at the ends of its turns, or turns it to stone on three failures, %s',
    (edition) => {
      const stoned = fightOf(edition);
      spray(stoned, rolls(ray('indigo'), FAIL, ray('blue'), MAKE));
      const foeA = fighterIn(stoned, 'foeA');
      turnOf(stoned, 'foeA', rolls(FAIL));
      turnOf(stoned, 'foeA', rolls(MAKE));
      turnOf(stoned, 'foeA', rolls(FAIL));
      expect([hasCondition(foeA, 'restrained'), hasCondition(foeA, 'petrified')]).toEqual([true, false]);
      turnOf(stoned, 'foeA', rolls(FAIL));
      expect([hasCondition(foeA, 'restrained'), hasCondition(foeA, 'petrified')]).toEqual([false, true]);
      const freed = fightOf(edition);
      spray(freed, rolls(ray('indigo'), FAIL, ray('blue'), MAKE));
      const held = fighterIn(freed, 'foeA');
      for (let turn = 0; turn < 3; turn++) turnOf(freed, 'foeA', rolls(MAKE));
      expect([hasCondition(held, 'restrained'), hasCondition(held, 'petrified')]).toEqual([false, false]);
    }
  );

  it.each(EDITIONS)(
    "blinds one the violet ray strikes till its caster's next turn starts, and sends it away for good on a failed save then, %s",
    (edition) => {
      const outcome = (save: [number, number]) => {
        const battle = fightOf(edition);
        spray(battle, rolls(ray('violet'), FAIL, ray('blue'), MAKE));
        const me = fighterIn(battle, 'me');
        const foeA = fighterIn(battle, 'foeA');
        endTurn(battle, me, rolls());
        battle.round++;
        beginTurn(battle, me, rolls(save));
        return [hasCondition(foeA, 'blinded'), foeA.gone === true];
      };
      expect([outcome(FAIL), outcome(MAKE)]).toEqual([
        [false, true],
        [false, false],
      ]);
    }
  );

  it.each(EDITIONS)(
    'is grave to one as the rays that strike it are, for whether it resists the save, %s',
    (edition) => {
      const resists = { traits: [trait('legendaryResistance', { perDay: 1 })] };
      const beats = spray(fightOf(edition, {}, resists), rolls(ray('indigo'), FAIL, ray('blue'), FAIL));
      const chosen = (who: string) => beats.some((beat) => beat.is === 'save' && beat.who === who && beat.chosen);
      expect([chosen('foeA'), chosen('foeB')]).toEqual([true, false]);
    }
  );

  it.each(EDITIONS)(
    'spares one able to dodge each ray it makes its save against, and half of each it fails, %s',
    (edition) => {
      const spry = { traits: [trait('evasion')] };
      const battle = fightOf(edition, {}, spry);
      const beats = spray(
        battle,
        rolls(EIGHT, again('red'), again('indigo'), MAKE, ...sixes(edition), ray('blue'), FAIL)
      );
      expect([dealtTo(beats, 'foeA'), hasCondition(fighterIn(battle, 'foeA'), 'restrained')]).toEqual([{}, false]);
      expect(dealtTo(beats, 'foeB')).toEqual({ cold: full(edition, 4) / 2 });
    }
  );

  it.each(EDITIONS)('adds what one akin to a kind of harm adds only to the rays of that kind, %s', (edition) => {
    const draws = () =>
      rolls(EIGHT, again('red'), again('orange'), FAIL, ...sixes(edition), ...sixes(edition), ray('red'), MAKE);
    const scores = [10, 10, 10, 10, 10, 18];
    const plain = spray(fightOf(edition, { scores }), draws());
    const akin = spray(fightOf(edition, { scores, traits: [trait('elementalAffinity', { deals: 'fire' })] }), draws());
    expect([dealtTo(akin, 'foeA'), dealtTo(plain, 'foeA')]).toEqual([
      { fire: full(edition) + 4, acid: full(edition) },
      { fire: full(edition), acid: full(edition) },
    ]);
    expect([dealtTo(akin, 'foeB'), dealtTo(plain, 'foeB')]).toEqual([
      { fire: full(edition) / 2 + 2 },
      { fire: full(edition) / 2 },
    ]);
    const later = spray(
      fightOf(edition, { scores, traits: [trait('elementalAffinity', { deals: 'fire' })] }),
      rolls(ray('orange'), FAIL, ...sixes(edition), ray('red'), FAIL, ...sixes(edition))
    );
    expect([dealtTo(later, 'foeA'), dealtTo(later, 'foeB')]).toEqual([
      { acid: full(edition) },
      { fire: full(edition) + 4 },
    ]);
  });

  it.each(EDITIONS)(
    'adds what an evoker adds to one roll of its harm, that of the first ray it strikes with that deals harm, %s',
    (edition) => {
      const evoker = { scores: [10, 10, 10, 18, 10, 10], traits: [trait('empoweredEvocation')] };
      const two = spray(
        fightOf(edition, evoker),
        rolls(EIGHT, again('red'), again('orange'), FAIL, ...sixes(edition), ...sixes(edition), ray('orange'), FAIL)
      );
      expect([dealtTo(two, 'foeA'), dealtTo(two, 'foeB')]).toEqual([
        { fire: full(edition) + 4, acid: full(edition) },
        { acid: full(edition) },
      ]);
      const after = spray(fightOf(edition, evoker), rolls(ray('indigo'), FAIL, ray('red'), FAIL, ...sixes(edition)));
      expect([dealtTo(after, 'foeA'), dealtTo(after, 'foeB')]).toEqual([{}, { fire: full(edition) + 4 }]);
    }
  );

  it.each(EDITIONS)(
    'lets one hardy against poison make its save against the green ray as its book has it, %s',
    (edition) => {
      const hardy = { traits: [trait('dwarvenResilience')] };
      const beats = spray(fightOf(edition, {}, hardy), rolls(ray('green'), FAIL, MAKE));
      const save = beats.find((beat) => beat.is === 'save' && beat.who === 'foeA');
      expect(save?.is === 'save' && save.made).toBe(edition === '5.1');
    }
  );

  it.each(EDITIONS)('tells the kinds of harm of all its rays as it is cast, %s', (edition) => {
    const beats = spray(fightOf(edition), rolls());
    const used = beats.find((beat) => beat.is === 'use');
    expect(used?.is === 'use' && used.types).toEqual(['fire', 'acid', 'lightning', 'poison', 'cold']);
  });

  it.each(EDITIONS)('looks for as much harm from its rays as each strikes on average, %s', (edition) => {
    const battle = fightOf(edition);
    const me = fighterIn(battle, 'me');
    const foe = fighterIn(battle, 'foeA');
    const table = battle.spellOf(SPRAY)!.rayTable!;
    const asked: SaveAsked = { save: 'dex', dc: 15, rayTable: table };
    const against = againstOf(asked, { name: SPRAY, spell: true }, 'me');
    const all = saveOutlook(battle, me, asked, foe, 15, against).harm;
    const red = saveOutlook(battle, me, { save: 'dex', dc: 15, ...table[0] }, foe, 15, against).harm;
    expect(rayOdds(7)).toBeCloseTo(9 / 56);
    expect(all).toBeCloseTo(5 * (9 / 56) * red);
  });

  it.each(EDITIONS)(
    'is worth to a caster what each ray is by how often it strikes, what its rays lay counted too, %s',
    (edition) => {
      const spell = rulesShelf(edition).spellOf(SPRAY)!;
      const table = spell.rayTable!;
      const worthOf = (spray?: Spell): number => {
        const battle = battleOf(
          [
            ['foeMe', sprayer(), 2, 10],
            ['heroA', dummy({ hp: 200 }), 5, 10],
            ['heroB', dummy({ hp: 200 }), 6, 10],
          ],
          { edition, ground: openGround(COLS, COLS) }
        );
        const books = battle.spellOf;
        if (spray) battle.spellOf = (id) => (id === SPRAY ? spray : books(id));
        const me = fighterIn(battle, 'foeMe');
        battle.turn = 'foeMe';
        const use = usesOf(battle, me, 'action').find((one) => one.cast?.spell.id === SPRAY)!;
        return bestAim(battle, me, use, temperOf(me)).worth;
      };
      const harmless = { ...spell, rayTable: table.map((one) => ({ ...one, fail: { damage: one.fail.damage } })) };
      expect(worthOf()).toBeGreaterThan(worthOf(harmless));
      const reds = { ...spell, rayTable: table.map(() => table[0]) };
      const red = { ...spell, rayTable: undefined, fail: table[0].fail, half: true };
      expect(worthOf(reds)).toBeCloseTo(worthOf(red) * 7 * (9 / 56));
    }
  );
});
