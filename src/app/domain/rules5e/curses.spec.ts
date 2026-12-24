import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { checkModeOf, conditionsOf } from '@axe/domain/rules5e/conditions';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { inflict } from '@axe/domain/rules5e/harm';
import type { Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
type Face = [face: number, sides: number];

/** A caster of the spells named, each from the level of slot told. */
function caster(spells: Readonly<Record<string, number>>, over: Partial<Creature> = {}): Creature {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'wis',
    dc: 13,
    bonus: 5,
    spells: Object.entries(spells).map(([spell, slot]) => ({ spell, slot })),
    slots: { 1: 4, 2: 3, 3: 3, 4: 3, 5: 2, 6: 1, 7: 1, 8: 1, 9: 1 },
  };
  return dummy({ actions: [casting, ...dummy().actions!], scores: [10, 10, 10, 10, 16, 10], ...over });
}

/** One that casts with a friend by it, and a foe beside them both. */
function fight(edition: RulesEdition, mine: Creature, theirs: Partial<Creature> = {}) {
  const battle = battleOf(
    [
      ['me', mine, 5, 10],
      ['friend', dummy({ hp: 200 }), 6, 11],
      ['foe', dummy({ hp: 200, ...theirs }), 6, 10],
    ],
    { edition }
  );
  const [me, friend, foe] = ['me', 'friend', 'foe'].map((id) => fighterIn(battle, id));
  return { battle, me, friend, foe };
}

/** Has one take its turn doing one thing, the dice coming up as told. */
function does(battle: Battle, who: Fighter, key: string, targets: string[], ...faces: Face[]): Beat[] | null {
  battle.turn = who.id;
  who.spent = { ...who.spent, action: false, bonus: false };
  beginTurn(battle, who, rolls());
  return doByHand(battle, who, { key, targets }, rolls(...faces));
}

const curse = (battle: Battle, me: Fighter, way: string, level = 3): Beat[] | null =>
  does(battle, me, `action/spell/bestow-curse/${level}/${way}`, ['foe'], [1, 20]);
const isCursed = (one: Fighter): boolean => one.effects.some(({ ails }) => ails === 'curse');
const CLUB = 'action/blow/Club';

describe('the curse a caster lays by its touch', () => {
  it.each(EDITIONS)('is one of nine, chosen as it is cast (%s)', (edition) => {
    const { battle, me } = fight(edition, caster({ 'bestow-curse': 3 }));
    beginTurn(battle, me, rolls());
    const ways = handUsesOf(battle, me).flatMap(({ name, slot, way }) =>
      name === 'bestow-curse' && slot === 3 ? [way] : []
    );
    expect(ways).toEqual(['str', 'dex', 'con', 'int', 'wis', 'cha', 'attacks', 'turns', 'harm']);
  });

  it.each(EDITIONS)('has one roll the checks and the saves of one ability worse, and no others (%s)', (edition) => {
    const { battle, me, foe } = fight(edition, caster({ 'bestow-curse': 3 }));
    curse(battle, me, 'dex');
    expect([checkModeOf(battle, foe, 'dex'), checkModeOf(battle, foe, 'str')]).toEqual(['disadvantage', 'plain']);
    const saveOf = (ability: 'dex' | 'str'): string => {
      const { beat } = rollSave(battle, foe, ability, 13, { name: 'fireball', by: 'me', spell: true }, rolls());
      return beat.is === 'save' ? beat.roll.mode : '';
    };
    expect([saveOf('dex'), saveOf('str')]).toEqual(['disadvantage', 'plain']);
  });

  it.each(['5.1', '5.2.1'] as const)(
    'deals 1d8 more to one its caster strikes, but not to one a friend does (%s)',
    (edition) => {
      const blow = 6;
      const { battle, me, friend, foe } = fight(edition, caster({ 'bestow-curse': 3 }));
      curse(battle, me, 'harm');
      endTurn(battle, me, rolls());
      const mine = does(battle, me, CLUB, ['foe'], [15, 20], [4, 6], [7, 8])!;
      expect(dealtTo(mine, 'foe')).toEqual({ bludgeoning: blow, necrotic: 7 });
      const theirs = does(battle, friend, CLUB, ['foe'], [15, 20], [4, 6], [7, 8])!;
      expect(dealtTo(theirs, 'foe')).toEqual({ bludgeoning: blow });
      expect(foe.hp).toBe(200 - 2 * blow - 7);
    }
  );

  it.each([
    ['5.1', 4],
    ['5.2.1', 8],
  ] as const)(
    'deals it with a spell of the caster too, halved with the rest by the older rules alone (%s)',
    (edition, more) => {
      const { battle, me, foe } = fight(edition, caster({ 'bestow-curse': 3 }));
      curse(battle, me, 'harm');
      const half = { magical: true, share: 0.5, curses: true };
      const effect = { damage: [{ dice: '2d6', type: 'fire' as const }] };
      const beats = inflict(
        battle,
        me,
        foe,
        effect,
        { name: 'fireball', by: 'me' },
        half,
        rolls([4, 6], [5, 6], [8, 8])
      );
      const { fire = 0, necrotic = 0 } = dealtTo(beats, 'foe');
      expect([fire, necrotic]).toEqual([4, more]);
    }
  );

  it.each(EDITIONS)('lasts longer from a higher slot, held by nobody from the fifth level (%s)', (edition) => {
    const lasting = (level: number) => {
      const { battle, me, foe } = fight(edition, caster({ 'bestow-curse': level }));
      curse(battle, me, 'attacks', level);
      return [foe.effects.find(({ ails }) => ails === 'curse')?.turns, me.holding ?? null];
    };
    expect([3, 4, 5, 6, 7, 8, 9].map(lasting)).toEqual([
      [10, 'bestow-curse'],
      [100, 'bestow-curse'],
      [4800, null],
      [4800, null],
      [14400, null],
      [14400, null],
      [Number.MAX_SAFE_INTEGER, null],
    ]);
  });
});

describe('what ends a curse, or what else is on somebody', () => {
  it.each(EDITIONS)('is the spell that lifts every curse at once (%s)', (edition) => {
    const { battle, me, foe } = fight(edition, caster({ 'bestow-curse': 5 }), {
      actions: caster({ 'remove-curse': 3 }).actions,
    });
    curse(battle, me, 'str', 5);
    curse(battle, me, 'harm', 5);
    expect(foe.effects.filter(({ ails }) => ails === 'curse')).toHaveLength(1);
    foe.effects.push({ ...foe.effects.find(({ ails }) => ails === 'curse')!, name: 'another' });
    does(battle, foe, 'action/spell/remove-curse/3', ['foe']);
    expect(isCursed(foe)).toBe(false);
  });

  it.each(EDITIONS)('is one thing alone of those the greater restoring ends, the one asked for (%s)', (edition) => {
    const { battle, me, foe } = fight(edition, caster({ 'bestow-curse': 5 }), {
      actions: caster({ 'greater-restoration': 5 }).actions,
    });
    curse(battle, me, 'str', 5);
    foe.effects.push(
      { name: 'charm-person', from: 'me', condition: 'charmed' },
      { name: 'feeblemind', from: 'me', boon: { scores: { int: 1, cha: 1 }, curedBy: ['greater-restoration'] } }
    );
    does(battle, foe, 'action/spell/greater-restoration/5/curse', ['foe']);
    expect([isCursed(foe), conditionsOf(foe), foe.effects.some(({ boon }) => boon?.scores)]).toEqual([
      false,
      ['charmed'],
      true,
    ]);
    does(battle, foe, 'action/spell/greater-restoration/5/charmed', ['foe']);
    expect([conditionsOf(foe), foe.effects.some(({ boon }) => boon?.scores)]).toEqual([[], true]);
  });

  it.each(EDITIONS)('is the sort asked for before one the spell is told of by name, that next (%s)', (edition) => {
    const { battle, foe } = fight(edition, caster({}), { actions: caster({ 'greater-restoration': 5 }).actions });
    foe.effects.push(
      { name: 'befuddlement', from: 'me', boon: { curedBy: ['greater-restoration'] } },
      { name: 'charm-person', from: 'me', condition: 'charmed' }
    );
    const left = () => foe.effects.map(({ name }) => name);
    does(battle, foe, 'action/spell/greater-restoration/5/charmed', ['foe']);
    expect(left()).toEqual(['befuddlement']);
    does(battle, foe, 'action/spell/greater-restoration/5/charmed', ['foe']);
    expect(left()).toEqual([]);
  });

  it.each(EDITIONS)('gives back what was taken of the most hit points, and tells how much (%s)', (edition) => {
    const { battle, foe } = fight(edition, caster({}), { actions: caster({ 'greater-restoration': 5 }).actions });
    Object.assign(foe, { maxHp: 180, sapped: [{ name: 'Slam', from: 'me', amount: 20, till: 'magic' }], hp: 150 });
    const beats = does(battle, foe, 'action/spell/greater-restoration/5/maxHp', ['foe'])!;
    expect(beats).toContainEqual({ is: 'restored', who: 'foe', name: 'greater-restoration', amount: 20 });
    expect([foe.maxHp, foe.hp, foe.sapped]).toEqual([200, 150, undefined]);
  });

  it.each(EDITIONS)('is worth casting to one choosing for itself only on one with something to end (%s)', (edition) => {
    const { battle, me, friend } = fight(edition, caster({ 'remove-curse': 3, 'greater-restoration': 5 }));
    beginTurn(battle, me, rolls());
    const worth = (spell: string): number =>
      Math.max(
        ...usesOf(battle, me, 'action')
          .filter(({ cast }) => cast?.spell.id === spell)
          .map((use) => bestAim(battle, me, use, temperOf(me)).worth)
      );
    expect(worth('remove-curse')).toBeLessThanOrEqual(0);
    friend.effects.push({
      name: 'bestow-curse',
      from: 'foe',
      until: 'spell',
      turns: 10,
      ails: 'curse',
      boon: { wavers: 'nothing' },
    });
    expect(worth('remove-curse')).toBeGreaterThan(0);
    friend.effects = [];
    expect(worth('greater-restoration')).toBeLessThanOrEqual(0);
    friend.sapped = [{ name: 'Life Drain', from: 'foe', amount: 60, till: 'rest' }];
    expect(worth('greater-restoration')).toBeGreaterThan(0);
  });
});
