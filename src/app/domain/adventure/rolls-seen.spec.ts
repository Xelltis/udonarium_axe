import { type BattleScene, scenesOf } from '@axe/domain/adventure/beat-look';
import { initiativeSeen, rolledPartsOf, type RollSeen } from '@axe/domain/adventure/rolls-seen';
import type { Beat, RollShown } from '@axe/domain/rules5e/battle';
import type { DiceThrown } from '@axe/domain/rules5e/rules-dice';

const d20 = (face: number, bonus = 5): RollShown => ({ faces: [face], mode: 'plain', bonus, total: face + bonus });
const dice = (...faces: number[]): DiceThrown => ({ sides: 6, faces, plus: 3 });

function attack(face: number, over: Partial<Extract<Beat, { is: 'attack' }>> = {}): Beat {
  const roll = d20(face);
  const hit = roll.total >= 13;
  const told = { is: 'attack', who: 'a', target: 'b', name: 'Bite', roll, ac: 13, hit, crit: false } as const;
  return { ...told, far: false, types: ['piercing'], ...over };
}

function save(who: string, face: number, name = 'Bite'): Beat {
  return { is: 'save', who, name, ability: 'con', dc: 13, roll: d20(face), made: face + 5 >= 13 };
}

function hurt(who: string, thrown: DiceThrown | null, name = 'Bite', by = 'a'): Beat {
  const told = {
    is: 'hurt',
    who,
    by,
    name,
    amount: 9,
    parts: [{ type: 'fire', amount: 9 }],
    hp: 1,
    tempHp: 0,
  } as const;
  return { ...told, parts: [...told.parts], ...(thrown ? { thrown: [thrown] } : {}) };
}

const use = (over: Partial<Extract<Beat, { is: 'use' }>> = {}): Beat => ({
  is: 'use',
  who: 'a',
  name: 'Breath',
  as: 'action',
  targets: ['b', 'c'],
  ...over,
});

const scene = (head: Beat, ...then: Beat[]): BattleScene => ({ head, then });

/** Who rolled for what in each part, and which of what came of it is known once they have. */
function told(of: BattleScene): string[] {
  const rolled = (rolls: readonly RollSeen[]): string => rolls.map(({ who, to }) => `${who}:${to}`).join(' ');
  return rolledPartsOf(of).map(
    ({ tests, sums, beats }) => `${rolled(tests)} | ${rolled(sums)} | ${beats.map(({ is }) => is).join(' ')}`
  );
}

describe('what is rolled in a thing done, part by part', () => {
  it('is a roll to hit, then the dice of the harm with all that comes of them', () => {
    expect(told(scene(attack(15), hurt('b', dice(4)), { is: 'down', who: 'b' }))).toEqual([
      'a:attack | a:harm | hurt down',
    ]);
    expect(told(scene(attack(2)))).toEqual(['a:attack |  | ']);
  });

  it('goes on with a save against what a blow carries, only once the blow has landed', () => {
    const bitten = scene(attack(15), hurt('b', dice(4)), save('b', 3), hurt('b', dice(2, 2)), { is: 'down', who: 'b' });
    expect(told(bitten)).toEqual(['a:attack | a:harm | hurt', 'b:save | a:harm | save hurt down']);
    expect(told(scene(attack(15), save('b', 3)))).toEqual(['a:attack |  | ', 'b:save |  | save']);
  });

  it('has everybody a blast catches save at once, from one throw of its dice', () => {
    const fire = dice(6, 5, 4);
    const blast = scene(
      use(),
      save('b', 2, 'Breath'),
      hurt('b', fire, 'Breath'),
      save('c', 12, 'Breath'),
      hurt('c', { ...fire, plus: 0 }, 'Breath')
    );
    expect(told(blast)).toEqual(['b:save c:save | a:harm | save hurt save hurt']);
    const [{ sums }] = rolledPartsOf(blast);
    expect(sums).toMatchObject([{ at: undefined, total: 18 }]);
    expect(sums[0].dice.map(({ face }) => face)).toEqual([6, 5, 4]);
  });

  it('throws the dice a spell has for each of those it comes to together, whoever saves from something between', () => {
    const bolts = scene(use(), hurt('b', dice(1), 'bolts'), save('b', 12, 'Bless'), hurt('c', dice(2), 'bolts'));
    expect(told(bolts)).toEqual([' | a:harm a:harm | hurt save hurt', 'b:save |  | ']);
    expect(rolledPartsOf(bolts)[0].sums.map(({ at }) => at)).toEqual(['b', 'c']);
  });

  it('is a throw apart for what hurts whoever struck the blow', () => {
    const burnt = scene(attack(15), hurt('b', dice(4)), hurt('a', dice(1), 'fire-shield', 'b'));
    expect(told(burnt)).toEqual(['a:attack | a:harm | hurt', ' | b:harm | hurt']);
  });

  it('says all there is to say of what no dice were thrown for', () => {
    expect(told(scene({ is: 'walk', who: 'a', way: [1, 2], feet: 5, how: 'walk' }))).toEqual([' |  | ']);
    expect(
      told(scene(use(), hurt('b', null), { is: 'condition', who: 'b', name: 'x', condition: 'prone', on: true }))
    ).toEqual([' |  | hurt condition']);
  });

  it('is told whole for what the rules make of a turn', () => {
    const beats = [use(), attack(15, { name: 'Breath' }), hurt('b', dice(4), 'Breath'), attack(3)];
    expect(scenesOf(beats).map(told)).toEqual([['a:attack | a:harm | hurt'], ['a:attack |  | ']]);
  });
});

describe('a roll as it is seen', () => {
  const only = (head: Beat, ...then: Beat[]): RollSeen => {
    const [{ tests, sums }] = rolledPartsOf(scene(head, ...then));
    return [...tests, ...sums][0];
  };
  const attackOf = (roll: RollShown, over: Partial<Extract<Beat, { is: 'attack' }>> = {}): RollSeen =>
    only(attack(15, { roll, ...over }));

  it('tells which of two dice counts, and what is laid on the one who rolled', () => {
    const boons: DiceThrown[] = [
      { sides: 4, faces: [3], plus: 0 },
      { sides: 4, faces: [1], plus: 0, less: true },
    ];
    const seen = attackOf({ faces: [4, 17], mode: 'advantage', bonus: 7, total: 24, boons });
    expect(seen.dice).toEqual([
      { sides: 20, face: 4, as: 'idle' },
      { sides: 20, face: 17 },
      { sides: 4, face: 3 },
      { sides: 4, face: 1, as: 'less' },
    ]);
    expect([seen.plus, seen.total, seen.against, seen.at]).toEqual([5, 24, 13, 'b']);
    expect(attackOf({ faces: [4, 17], mode: 'disadvantage', bonus: 5, total: 9 }).dice.map(({ as }) => as)).toEqual([
      undefined,
      'idle',
    ]);
    expect(attackOf({ faces: [8, 8], mode: 'advantage', bonus: 5, total: 13 }).dice.map(({ as }) => as)).toEqual([
      undefined,
      'idle',
    ]);
  });

  it('tells a hit, a telling blow, a miss and a fumble apart', () => {
    const came = (face: number, over: Partial<Extract<Beat, { is: 'attack' }>>): RollSeen['came'] =>
      attackOf(d20(face), over).came;
    expect([
      came(15, { hit: true }),
      came(20, { hit: true, crit: true }),
      came(2, { hit: false }),
      came(1, { hit: false }),
    ]).toEqual(['hit', 'crit', 'miss', 'fumble']);
    const badly = attackOf({ faces: [1, 14], mode: 'disadvantage', bonus: 5, total: 6 }, { hit: false });
    const well = attackOf({ faces: [1, 5], mode: 'advantage', bonus: 5, total: 10 }, { hit: false });
    expect([badly.came, well.came]).toEqual(['fumble', 'miss']);
  });

  it('adds up the dice of harm of every kind, with whom it came to', () => {
    const fire: Beat = {
      is: 'hurt',
      who: 'b',
      by: 'a',
      name: 'Bite',
      amount: 7,
      parts: [
        { type: 'piercing', amount: 5 },
        { type: 'fire', amount: 2, as: 'half' },
      ],
      hp: 1,
      tempHp: 0,
      thrown: [
        { sides: 8, faces: [3], plus: 2 },
        { sides: 6, faces: [4], plus: 0 },
      ],
    };
    const [{ sums }] = rolledPartsOf(scene(attack(15), fire));
    expect(sums).toEqual([
      {
        who: 'a',
        to: 'harm',
        name: 'Bite',
        at: 'b',
        dice: [
          { sides: 8, face: 3 },
          { sides: 6, face: 4 },
        ],
        plus: 2,
        total: 9,
        types: ['piercing', 'fire'],
      },
    ]);
  });

  it('is of a death save against ten, and of none where somebody was only struck', () => {
    const death = (made: boolean, more: object = {}): Beat => ({
      is: 'deathSave',
      who: 'a',
      saved: 0,
      failed: 1,
      made,
      ...more,
    });
    const roll = { faces: [9, 3], mode: 'advantage', bonus: 2, total: 11, boons: [dice(2)] } as const;
    expect(only(death(true, { roll }))).toMatchObject({ who: 'a', to: 'death', against: 10, total: 11, came: 'made' });
    expect(only(death(true, { roll })).dice).toHaveLength(3);
    expect(only(death(false, { roll })).came).toBe('failed');
    expect(only(death(false))).toBeUndefined();
  });

  it('is of healing and of what shields somebody, by whoever gives it', () => {
    const healed: Beat = { is: 'heal', who: 'b', by: 'a', name: 'cure', amount: 5, hp: 9, thrown: [dice(2)] };
    expect(only(use(), healed)).toMatchObject({ who: 'a', to: 'heal', name: 'cure', at: 'b', total: 5 });
    const drunk = only(use(), { ...healed, who: 'a' } as Beat);
    expect(drunk.at).toBeUndefined();
    const shielded: Beat = { is: 'shielded', who: 'a', amount: 5, tempHp: 5, thrown: [dice(2)] };
    expect(only(use({ name: 'armour' }), shielded)).toMatchObject({ who: 'a', to: 'shield', name: 'armour' });
  });

  it('is of a hand at a trap or a lock and of going unseen, where a roll was made', () => {
    const tried = (roll?: RollShown): Beat => ({ is: 'disarm', who: 'a', name: 'net', dc: 12, made: true, roll });
    expect(only(tried(d20(9)))).toMatchObject({ to: 'disarm', name: 'net', against: 12, came: 'made' });
    expect(only(tried())).toBeUndefined();
    const lock = (made: boolean): Beat => ({ is: 'unlock', who: 'a', dc: 15, roll: d20(9), made, cells: [1] });
    expect([lock(true), lock(false)].map((one) => only(one))).toMatchObject([
      { who: 'a', to: 'unlock', name: '', against: 15, came: 'made' },
      { who: 'a', to: 'unlock', name: '', against: 15, came: 'failed' },
    ]);
    const hidden: Beat = { is: 'hide', who: 'a', total: 14, roll: d20(9) };
    expect(rolledPartsOf(scene(hidden))[0].tests).toMatchObject([{ to: 'hide', total: 14, name: '' }]);
  });

  it('is of finding the way, or something to eat, by the name of that', () => {
    const sought = (made: boolean): Beat => ({ is: 'travels', who: 'a', name: 'Foraging', dc: 10, roll: d20(9), made });
    expect([sought(true), sought(false)].map((one) => only(one))).toMatchObject([
      { who: 'a', to: 'wild', name: 'Foraging', against: 10, came: 'made' },
      { who: 'a', to: 'wild', name: 'Foraging', against: 10, came: 'failed' },
    ]);
  });

  it('is of who acts first, against nothing', () => {
    const seen = initiativeSeen({ who: 'a', faces: [3, 12], mode: 'disadvantage', bonus: 2, total: 5 });
    expect(seen).toMatchObject({ who: 'a', to: 'initiative', plus: 2, total: 5 });
    expect([seen.against, seen.dice.map(({ as }) => as)]).toEqual([undefined, [undefined, 'idle']]);
  });
});
