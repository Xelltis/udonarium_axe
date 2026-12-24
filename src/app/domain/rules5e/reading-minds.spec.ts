import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { mayReadMind } from '@axe/domain/rules5e/reading-minds';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Learnt } from '@axe/domain/rules5e/telling';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SPELL = 'detect-thoughts';
type Dice = Parameters<typeof rolls>;

/**
 * One who reads minds on the left of a wall with a door in it, a foe who talks behind the door, and another in its own
 * room, in a fight that is on.
 */
function room(edition: RulesEdition, behind: Partial<Creature> = {}, near: Partial<Creature> = {}): Battle {
  const ground = openGround(COLS, 10);
  for (let row = 0; row < 10; row++) ground.cells[cell(4, row)] = GROUND.solid | GROUND.opaque;
  ground.cells[cell(4, 1)] = GROUND.door | GROUND.opaque;
  const battle = battleOf(
    [
      ['me', casterOf({ [SPELL]: 3 }), 1, 1],
      ['foeNear', dummy({ tongues: ['goblin'], ...near }), 1, 4],
      ['foeDoor', dummy({ tongues: ['goblin'], ...behind }), 5, 1],
    ],
    { edition, ground }
  );
  battle.round = 1;
  return battle;
}

/** Has somebody do something of a spell on its turn of a round, and answers what it learnt and what came of it. */
function does(
  battle: Battle,
  way: string,
  { who = 'me', at, dice = [] }: { readonly who?: string; readonly at?: string; readonly dice?: Dice } = {}
): { readonly beats: Beat[]; readonly learnt: Learnt[] } | null {
  const me = fighterIn(battle, who);
  battle.turn = who;
  me.spent = { feet: 0, dashed: 0, walks: 0 };
  const mine = handUsesOf(battle, me).filter((one) => one.name === SPELL && (one.way ?? '') === way && one.isReady);
  const use = mine.find(({ slot }) => slot === undefined) ?? mine[0];
  if (!use) return null;
  const beats = doByHand(battle, me, { key: use.key, ...(at ? { targets: [at] } : {}) }, rolls(...dice));
  return beats && { beats, learnt: beats.flatMap((beat) => (beat.is === 'learns' ? [beat.learnt] : [])) };
}

const isHolding = (battle: Battle): boolean => fighterIn(battle, 'me').holding === SPELL;
const probed = ({ effects }: Fighter): boolean => effects.some(({ boon }) => boon?.probed);

describe('reading minds', () => {
  it.each(BOOKS)('reads what is on the mind of one it sees, whose nearest enemy it is, by %s', (edition) => {
    const battle = room(edition);
    const said = does(battle, 'read', { at: 'foeNear' });
    expect(said?.learnt).toEqual([{ is: 'mind', of: 'foeNear', thoughts: [{ is: 'foe', who: 'me' }] }]);
    expect(isHolding(battle)).toBe(true);
  });

  it.each(BOOKS)('tells whom it fears, what it keeps up and that it is hurt, by %s', (edition) => {
    const battle = room(edition);
    const near = fighterIn(battle, 'foeNear');
    near.effects = [{ name: 'fear', from: 'me', condition: 'frightened' }];
    near.holding = 'bless';
    near.hp = 1;
    const [learnt] = does(battle, 'read', { at: 'foeNear' })!.learnt;
    expect(learnt).toEqual({
      is: 'mind',
      of: 'foeNear',
      thoughts: [{ is: 'fears', who: 'me' }, { is: 'spell', name: 'bless' }, { is: 'hurt' }, { is: 'foe', who: 'me' }],
    });
  });

  it.each(BOOKS)('reads nobody it does not see till it has felt for them, by %s', (edition) => {
    const battle = room(edition);
    expect(does(battle, 'read', { at: 'foeDoor' })).toBeNull();
    expect(does(battle, 'sense')?.learnt).toEqual([{ is: 'minds', many: 1 }]);
    expect(does(battle, 'read', { at: 'foeDoor' })?.learnt).toEqual([expect.objectContaining({ of: 'foeDoor' })]);
  });

  it('feels none past a wall, nor farther off than thirty feet', () => {
    const battle = room('5.2.1');
    const door = fighterIn(battle, 'foeDoor');
    door.at = cell(8, 1);
    expect(does(battle, 'sense')?.learnt).toEqual([{ is: 'minds', many: 0 }]);
    door.at = cell(5, 6);
    expect(does(battle, 'sense')?.learnt).toEqual([{ is: 'minds', many: 0 }]);
  });

  it('reads nothing of one with no language, and by the older book nothing of the dullest or of one that speaks none', () => {
    const dull = { scores: [10, 10, 10, 3, 10, 10] as Creature['scores'] };
    const read = (edition: RulesEdition, near: Partial<Creature>): string =>
      does(room(edition, {}, near), 'read', { at: 'foeNear' })!.learnt[0].is;
    expect(BOOKS.map((edition) => read(edition, { tongues: [] }))).toEqual(['mindless', 'mindless']);
    expect(BOOKS.map((edition) => read(edition, dull))).toEqual(['mindless', 'mind']);
    expect(BOOKS.map((edition) => read(edition, { mute: true }))).toEqual(['mindless', 'mind']);
  });

  it.each(BOOKS)('probes deeper on a failed save, which the one probed knows of, by %s', (edition) => {
    const battle = room(edition, {}, { vulnerable: ['fire'] });
    expect(does(battle, 'probe')).toBeNull();
    does(battle, 'read', { at: 'foeNear' });
    battle.round = 2;
    const said = does(battle, 'probe', { dice: [[1, 20]] });
    expect(said?.learnt).toEqual([
      {
        is: 'mind',
        of: 'foeNear',
        deep: true,
        thoughts: [
          { is: 'foe', who: 'me' },
          { is: 'dreads', kinds: ['fire'] },
        ],
      },
    ]);
    expect([isHolding(battle), probed(fighterIn(battle, 'foeNear'))]).toEqual([true, true]);
  });

  it.each(BOOKS)('is over once the one probed makes its save, by %s', (edition) => {
    const battle = room(edition);
    does(battle, 'read', { at: 'foeNear' });
    battle.round = 2;
    expect(does(battle, 'probe', { dice: [[20, 20]] })?.learnt).toEqual([]);
    expect([isHolding(battle), battle.standing.length]).toEqual([false, 0]);
  });

  it('probes by the newer book on the turn after it read alone, and by the older on any', () => {
    const probes = BOOKS.map((edition) => {
      const battle = room(edition);
      does(battle, 'read', { at: 'foeNear' });
      return [1, 2, 3].map((round) => {
        battle.round = round;
        const me = fighterIn(battle, 'me');
        me.spent = { feet: 0, dashed: 0, walks: 0 };
        battle.turn = 'me';
        return handUsesOf(battle, me).some(({ way }) => way === 'probe');
      });
    });
    expect(probes).toEqual([
      [true, true, true],
      [false, true, false],
    ]);
  });

  /** A foe probed by one book, and it shutting the other out by the dice given. */
  const shutsOut = (edition: RulesEdition, dice: Dice): boolean => {
    const battle = room(edition);
    does(battle, 'read', { at: 'foeNear' });
    battle.round = 2;
    does(battle, 'probe', { dice: [[1, 20]] });
    expect(does(battle, '', { who: 'foeNear', dice })).not.toBeNull();
    expect(probed(fighterIn(battle, 'foeNear'))).toBe(isHolding(battle));
    return !isHolding(battle);
  };

  it('is shut out by a check of intelligence against that of its caster by the older book', () => {
    expect(
      shutsOut('5.1', [
        [10, 20],
        [11, 20],
      ])
    ).toBe(true);
    expect(
      shutsOut('5.1', [
        [10, 20],
        [10, 20],
      ])
    ).toBe(false);
  });

  it('is shut out by a check of arcana against the difficulty of the spell by the newer', () => {
    expect(shutsOut('5.2.1', [[13, 20]])).toBe(true);
    expect(shutsOut('5.2.1', [[12, 20]])).toBe(false);
  });

  it('lets a mind go as its attention turns to another, who can do nothing about it then', () => {
    const battle = room('5.1');
    does(battle, 'sense');
    does(battle, 'read', { at: 'foeNear' });
    does(battle, 'probe', { dice: [[1, 20]] });
    expect(probed(fighterIn(battle, 'foeNear'))).toBe(true);
    does(battle, 'read', { at: 'foeDoor' });
    expect(probed(fighterIn(battle, 'foeNear'))).toBe(false);
    expect(does(battle, '', { who: 'foeNear' })).toBeNull();
    expect(isHolding(battle)).toBe(true);
  });

  it('may be read with no fight on, when one probed has nothing to do with it yet', () => {
    const battle = room('5.2.1');
    const me = fighterIn(battle, 'me');
    const read = asideUsesOf(battle, me).find(({ way }) => way === 'read')!;
    const beats = doAside(battle, me, { key: read.key, targets: ['foeNear'] }, rolls());
    expect(beats?.find((beat) => beat.is === 'learns')).toMatchObject({
      learnt: { is: 'mind', of: 'foeNear', thoughts: [{ is: 'calm' }] },
    });
    expect(asideUsesOf(battle, me).some(({ way }) => way === 'probe')).toBe(true);
  });

  it('turns to nobody who is farther off than thirty feet, or is the caster itself', () => {
    const battle = room('5.2.1');
    const [me, near] = ['me', 'foeNear'].map((id) => fighterIn(battle, id));
    near.at = cell(1, 7);
    expect(mayReadMind(battle, me, near, {})).toBe(true);
    near.at = cell(1, 8);
    expect(mayReadMind(battle, me, near, {})).toBe(false);
    expect(mayReadMind(battle, me, me, {})).toBe(false);
  });
});
