import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import { takeStep, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { isOutOfSight, rollToHide } from '@axe/domain/rules5e/hiding';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import type { BoonGiven, Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { doPlain, perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const HALL = { cols: 20, wall: 3 };

/** A hall with a wall across it, so that whoever is on one side of it sees nobody on the other. */
function walled(over: Partial<BattleGround> = {}): BattleGround {
  const ground = openGround(HALL.cols, HALL.cols);
  for (let row = 0; row < HALL.cols; row++) ground.cells[row * HALL.cols + HALL.wall] = GROUND.solid | GROUND.opaque;
  return { ...ground, ...over };
}

function boonOf(boon: BoonGiven): Creature['traits'] {
  return [{ name: 'Nature', text: '', boon }];
}

describe('hiding', () => {
  /** Somebody at the near side of the wall, and a foe on the far side of it, or in plain sight of them. */
  function apart(
    edition: RulesEdition,
    {
      creature = dummy(),
      foeCol = 6,
      ground = walled(),
    }: { creature?: Creature; foeCol?: number; ground?: BattleGround } = {}
  ): { battle: Battle; me: Fighter; foe: Fighter } {
    const battle = battleOf(
      [
        ['me', creature, 1, 5],
        ['foe', dummy(), foeCol, 5],
      ],
      { edition, ground }
    );
    return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
  }
  const tries = (battle: Battle, me: Fighter, face: number): Extract<Beat, { is: 'hide' }> => {
    const [, beat] = doPlain(battle, me, 'hide', 'action', rolls([face, 20]));
    return beat as Extract<Beat, { is: 'hide' }>;
  };

  it('takes fifteen by the newer rules, and as much as it comes to by the older', () => {
    const newer = apart('5.2.1');
    expect(tries(newer.battle, newer.me, 14)).toMatchObject({ total: 14, dc: 15, failed: 'short' });
    expect(newer.me.hidden).toBeUndefined();
    newer.me.spent.action = undefined;
    const made = tries(newer.battle, newer.me, 15);
    expect([made.failed, newer.me.hidden]).toEqual([undefined, 15]);
    const older = apart('5.1');
    const low = tries(older.battle, older.me, 2);
    expect([low.dc, low.failed, older.me.hidden]).toEqual([undefined, undefined, 2]);
  });

  it('comes to nothing in plain sight, with nothing rolled', () => {
    const { battle, me } = apart('5.1', { foeCol: 2 });
    expect(tries(battle, me, 20)).toEqual({ is: 'hide', who: 'me', total: 0, failed: 'seen' });
    expect(me.hidden).toBeUndefined();
  });

  it('works in the dark on those who see nothing in it, and on those lying senseless', () => {
    const dark = openGround(HALL.cols, HALL.cols);
    dark.cells.fill(GROUND.dark);
    const { battle, me, foe } = apart('5.2.1', { ground: dark });
    expect(isOutOfSight(battle, me)).toBe(true);
    foe.creature = { ...foe.creature, senses: { darkvision: 60 } };
    expect(isOutOfSight(battle, me)).toBe(false);
    foe.effects.push({ name: 'Sleep', from: 'me', condition: 'unconscious' });
    expect(isOutOfSight(battle, me)).toBe(true);
    foe.effects = [{ name: 'Hold', from: 'me', condition: 'paralyzed' }];
    expect(isOutOfSight(battle, me)).toBe(false);
  });

  it('is not made easier by having hidden before, once in plain sight', () => {
    const { battle, me } = apart('5.1', { foeCol: 2 });
    me.hidden = 25;
    expect(isOutOfSight(battle, me)).toBe(false);
  });

  it('is open to the invisible anywhere by the older rules, and by the newer only out of sight', () => {
    const ways = (['5.1', '5.2.1'] as const).map((edition) => {
      const { battle, me } = apart(edition, { foeCol: 2 });
      me.effects.push({ name: 'Invisibility', from: 'me', condition: 'invisible' });
      return isOutOfSight(battle, me);
    });
    expect(ways).toEqual([true, false]);
  });

  it('ends as a spell with words is cast, and goes on past one without any', () => {
    const cast = (spell: string, at: number): number | undefined => {
      const { battle, me } = apart('5.2.1', { creature: casterOf({ [spell]: 3 }) });
      me.hidden = 18;
      const use = handUsesOf(battle, me).find(({ key }) => key.includes(`/spell/${spell}/`));
      const beats = doByHand(battle, me, { key: use!.key, targets: ['me'], at }, rolls());
      expect(beats?.length).toBeGreaterThan(0);
      return me.hidden;
    };
    expect([cast('bless', 0), cast('hypnotic-pattern', 10 * HALL.cols + 1)]).toEqual([undefined, 18]);
  });

  it('ends as a spell with words is begun that takes many turns to cast', () => {
    const { battle, me } = apart('5.1', { creature: casterOf({ 'conjure-elemental': 5 }) });
    me.hidden = 18;
    const use = usesOf(battle, me, 'action').find(({ cast }) => cast?.spell.id === 'conjure-elemental')!;
    expect(use.chants).toBeDefined();
    perform(battle, me, use, {}, rolls());
    expect(me.hidden).toBeUndefined();
  });

  it('goes the better where a coat is hard to tell from what is about', () => {
    const mode = (blendsIn: BoonGiven['blendsIn'], over: Partial<BattleGround>): string => {
      const { battle, me } = apart('5.1', { creature: dummy({ traits: boonOf({ blendsIn }) }), ground: walled(over) });
      return rollToHide(battle, me, rolls()).mode;
    };
    const pond = { waters: new Map([[5 * HALL.cols + 1, 10]]) };
    expect([mode('rocky', { land: 'rocky' }), mode('rocky', { land: 'snowy' }), mode('rocky', {})]).toEqual([
      'advantage',
      'plain',
      'plain',
    ]);
    expect([mode('snowy', { land: 'snowy' }), mode('water', pond), mode('water', {})]).toEqual([
      'advantage',
      'advantage',
      'plain',
    ]);
    expect(mode(undefined, {})).toBe('plain');
  });

  it('has one who went unseen well enough roll the better for who acts first, by the newer rules', () => {
    const mode = (edition: RulesEdition, hidden?: number): string => {
      const { battle, me } = apart(edition);
      me.hidden = hidden;
      return rollInitiative(battle, [me], [], rolls())[0].mode;
    };
    expect([mode('5.2.1', 15), mode('5.2.1', 14), mode('5.2.1'), mode('5.1', 25)]).toEqual([
      'advantage',
      'plain',
      'plain',
      'plain',
    ]);
  });
});

describe('one that hides of its own will', () => {
  /** A goblin that shoots from this side of the wall, and an enemy across a gap in it, seen from some of the rows. */
  function ambush(row: number, hidden?: number): { battle: Battle; me: Fighter } {
    const ground = walled();
    for (let one = 0; one < 5; one++) ground.cells[one * HALL.cols + HALL.wall] = 0;
    const battle = battleOf(
      [
        ['me', rulesShelf('5.2.1').monster('goblin-warrior'), 1, row],
        ['foe', dummy(), 10, 2],
      ],
      { ground }
    );
    const me = fighterIn(battle, 'me');
    me.spent.action = true;
    me.hidden = hidden;
    return { battle, me };
  }
  const steps = (battle: Battle, me: Fighter): Beat[] => {
    const told: Beat[] = [];
    for (let beats = takeStep(battle, me, rolls()); beats; beats = takeStep(battle, me, rolls())) told.push(...beats);
    return told;
  };
  const triesOf = (beats: readonly Beat[]): number => beats.filter(({ is }) => is === 'hide').length;

  it('goes where nobody has it in sight to do it, and tries nothing it would be seen at', () => {
    const { battle, me } = ambush(2);
    expect(isOutOfSight(battle, me)).toBe(false);
    const beats = steps(battle, me);
    expect([isOutOfSight(battle, me), triesOf(beats), me.hidden !== undefined]).toEqual([true, 1, true]);
    const pinned = ambush(2);
    pinned.me.spent.feet = 30;
    pinned.me.spent.walks = 9;
    expect(triesOf(steps(pinned.battle, pinned.me))).toBe(0);
  });

  it('does not hide over again', () => {
    const { battle, me } = ambush(15, 20);
    expect([triesOf(steps(battle, me)), me.hidden]).toEqual([0, 20]);
  });
});

describe('what some do as a bonus action', () => {
  const quicklyOf = (battle: Battle, id: string): string[] =>
    usesOf(battle, fighterIn(battle, id), 'bonus').map(({ action }) => action.name);

  it('is what the books give each of them', () => {
    const doing = (edition: RulesEdition, monster: string): string[] =>
      quicklyOf(battleOf([['me', rulesShelf(edition).monster(monster), 5, 5]], { edition }), 'me');
    const all = ['Dash', 'Disengage', 'Hide'];
    const both = ['Disengage', 'Hide'];
    expect([doing('5.1', 'spy'), doing('5.2.1', 'spy'), doing('5.2.1', 'assassin')]).toEqual([all, all, all]);
    expect([doing('5.1', 'goblin'), doing('5.2.1', 'goblin-boss'), doing('5.2.1', 'tiger')]).toEqual([
      both,
      both,
      both,
    ]);
    expect(doing('5.2.1', 'vampire-spawn')).toEqual(['Dash', 'Disengage']);
    expect(doing('5.1', 'orc')).toEqual(['Dash']);
  });

  it('is for a shadow to hide, in dim light or in the dark alone', () => {
    const inLight = (edition: RulesEdition, kind: number): string[] => {
      const ground = openGround(20, 20);
      ground.cells.fill(kind);
      return quicklyOf(battleOf([['me', rulesShelf(edition).monster('shadow'), 5, 5]], { edition, ground }), 'me');
    };
    for (const edition of ['5.1', '5.2.1'] as const) {
      expect([0, GROUND.dim, GROUND.dark].map((kind) => inLight(edition, kind))).toEqual([[], ['Hide'], ['Hide']]);
    }
  });

  it('takes the bonus action and leaves the action', () => {
    const battle = battleOf([['me', rulesShelf('5.2.1').monster('goblin-warrior'), 5, 5]], { ground: walled() });
    const me = fighterIn(battle, 'me');
    doByHand(battle, me, { key: 'bonus/deed/Hide' }, rolls([15, 20]));
    expect([me.spent.bonus, me.spent.action, me.hidden]).toEqual([true, undefined, 15 + 6]);
    expect(quicklyOf(battle, 'me')).toEqual([]);
  });

  it('has one that plays for itself hide as its turn ends where nobody sees it, and not in plain sight', () => {
    const ends = (col: number): number | undefined => {
      const battle = battleOf(
        [
          ['foe1', rulesShelf('5.2.1').monster('goblin-warrior'), 1, 5],
          ['me', dummy(), col, 5],
        ],
        { ground: walled() }
      );
      const goblin = fighterIn(battle, 'foe1');
      Object.assign(goblin.spent, { action: true, feet: 1000 });
      for (let step = 0; step < 5; step++) if (!takeStep(battle, goblin, rolls([15, 20]))) break;
      return goblin.hidden;
    };
    expect([ends(8), ends(2)]).toEqual([21, undefined]);
  });

  it('has it go where nobody sees it to hide there, sooner than farther off in plain sight', () => {
    const ground = openGround(20, 20);
    for (let col = 0; col < 8; col++) ground.cells[5 * 20 + col] = GROUND.solid | GROUND.opaque;
    const flees = (monster: string): number | undefined => {
      const battle = battleOf(
        [
          ['foe1', rulesShelf('5.2.1').monster(monster), 8, 4],
          ['me', dummy(), 8, 9],
        ],
        { ground }
      );
      const one = fighterIn(battle, 'foe1');
      one.spent.action = true;
      for (let step = 0; step < 6; step++) if (!takeStep(battle, one, rolls([15, 20]))) break;
      return one.hidden;
    };
    expect(flees('goblin-warrior')).toBe(21);
  });

  it('has a goblin that slips out of reach keep away from its enemies', () => {
    const keeps = (edition: RulesEdition, id: string): boolean => {
      const battle = battleOf([['me', rulesShelf(edition).monster(id), 5, 5]], { edition });
      return temperOf(fighterIn(battle, 'me')).keepsAway;
    };
    expect([keeps('5.1', 'goblin'), keeps('5.2.1', 'goblin-warrior')]).toEqual([true, true]);
  });
});
