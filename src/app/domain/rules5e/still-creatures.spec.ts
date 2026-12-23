import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { bestAim, temperOf, worthOfSavesAt } from '@axe/domain/rules5e/choose';
import { doByHand, foundBy, handUsesOf } from '@axe/domain/rules5e/hand';
import { die } from '@axe/domain/rules5e/harm';
import type { CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const FAIL: [number, number] = [2, 20];
const MADE: [number, number] = [15, 20];
const FIRE = { damage: [{ dice: '1d6', type: 'fire' as const }] };

/** Has a fighter lie dying. */
function fell(one: Fighter): Fighter {
  one.hp = 0;
  one.effects.push({ name: 'Unconscious', from: one.id, condition: 'unconscious' });
  return one;
}

/** A caster of the other side with one of the party in reach of it, who lies dying. */
function beside(edition: RulesEdition, spells: Record<string, number>, traits: CreatureTrait[] = []) {
  const battle = battleOf(
    [
      ['foe', casterOf(spells, { hp: 200, traits }), 5, 5],
      ['fallen', dummy({ hp: 40 }), 6, 5],
    ],
    { edition, ground: openGround(COLS, COLS) }
  );
  return { battle, fallen: fell(fighterIn(battle, 'fallen')) };
}

function lay(battle: Battle, spell: string, cell: number): Beat[] {
  battle.turn = 'foe';
  const foe = fighterIn(battle, 'foe');
  const { key } = handUsesOf(battle, foe).find(({ name }) => name === spell)!;
  return doByHand(battle, foe, { key, at: cell }, rolls())!;
}

const asked = (beats: readonly Beat[]): string[] => beats.flatMap((beat) => (beat.is === 'save' ? [beat.who] : []));

describe('one with no hit points left, being a creature still', () => {
  it.each([
    ['5.1', 'start'],
    ['5.2.1', 'end'],
  ] as const)(
    'is asked by what lies about it as its turns go by, and takes a failure by its harm (%s)',
    (edition, when) => {
      const { battle, fallen } = beside(edition, { moonbeam: 2 });
      lay(battle, 'moonbeam', fallen.at);
      fallen.failed = 0;
      const begun = beginTurn(battle, fallen, rolls(MADE, FAIL));
      const ended = endTurn(battle, fallen, rolls(FAIL));
      expect([asked(begun), asked(ended)]).toEqual(when === 'start' ? [['fallen'], []] : [[], ['fallen']]);
      expect([fallen.failed, fallen.dead]).toEqual([1, undefined]);
    }
  );

  it.each(EDITIONS)(
    'is out of it no more once it is dead, nor taken hold of where it lies out of it (%s)',
    (edition) => {
      const { battle, fallen } = beside(edition, { cloudkill: 5 });
      lay(battle, 'cloudkill', at(15, 15));
      expect(asked([...beginTurn(battle, fallen, rolls(MADE)), ...endTurn(battle, fallen, rolls())])).toEqual([]);
      battle.standing[0].centre = fallen.at;
      battle.standing[0].cells = [fallen.at];
      fallen.failed = 2;
      expect(asked(beginTurn(battle, fallen, rolls(FAIL)))).toEqual([]);
      expect(fallen.dead).toBe(true);
    }
  );

  it('burns, and has come due on it what comes due, as anybody’s turn starts', () => {
    const { battle, fallen } = beside('5.1', {});
    fallen.effects.push({ name: 'x', from: 'foe', burns: FIRE });
    fallen.effects.push({ name: 'y', from: 'foe', until: 'targetStart', later: FIRE.damage });
    beginTurn(battle, fallen, rolls(MADE));
    expect(fallen.failed).toBe(2);
    expect(fallen.effects.some(({ name }) => name === 'y')).toBe(false);
  });

  it.each(['start', 'end', 'ownEnd'] as const)('is in the aura of another, whatever its time is (%s)', (time) => {
    const save = { save: 'con' as const, dc: 30, half: true };
    const aura = { name: 'Aura', text: '', does: 'aura' as const, fail: FIRE };
    const own = { ...aura, at: time, ...(time === 'ownEnd' ? save : {}) } as CreatureTrait;
    const { battle, fallen } = beside('5.1', {}, [own]);
    const foe = fighterIn(battle, 'foe');
    const beats = [...beginTurn(battle, foe, rolls()), ...endTurn(battle, foe, rolls())];
    expect(dealtTo(beats, 'fallen')).toEqual({ fire: expect.any(Number) });
    expect(fallen.failed).toBe(1);
  });

  it('is asked by what is about another as its own turn starts there', () => {
    const { battle, fallen } = beside('5.1', {}, [
      { name: 'Aura', text: '', does: 'aura', save: 'con', dc: 30, fail: FIRE },
    ]);
    expect(asked(beginTurn(battle, fallen, rolls(MADE)))).toEqual(['fallen']);
    expect(fallen.failed).toBe(1);
  });

  it('is caught by what bursts out of one that dies beside it', () => {
    const { battle, fallen } = beside('5.1', {}, [
      {
        name: 'Death Burst',
        text: '',
        does: 'deathBurst',
        save: 'con',
        dc: 30,
        area: { shape: 'emanation', size: 10 },
        fail: FIRE,
      },
    ]);
    die(battle, fighterIn(battle, 'foe'), rolls());
    expect(fallen.failed).toBe(1);
  });

  it.each(EDITIONS)('goes down where the ground splits under it (%s)', (edition) => {
    const { battle, fallen } = beside(edition, { earthquake: 8 });
    const foe = fighterIn(battle, 'foe');
    foe.at = at(1, 18);
    foe.creature = { ...foe.creature, speed: { walk: 30, fly: 30 } };
    foe.up = 10;
    lay(battle, 'earthquake', fallen.at);
    fallen.failed = 0;
    endTurn(battle, foe, () => 0);
    beginTurn(battle, foe, () => (fallen.at % COLS) / 100);
    const isOver = battle.snares!.some(({ cells }) => cells.includes(at(6, 5)));
    expect([isOver, (fallen.up ?? 0) < 0]).toEqual([isOver, isOver]);
    if (edition === '5.2.1') expect(isOver).toBe(true);
  });
});

describe('a friend who lies dying', () => {
  /** What a fireball that takes in a friend is worth to one, as that friend is. */
  const worth = (over: Partial<Fighter>, side: 'party' | 'foes' = 'party'): number => {
    const battle = battleOf(
      [
        ['me', casterOf({ fireball: 3 }), 2, 5],
        ['pal', dummy({ hp: 60 }), 12, 5],
      ],
      { edition: '5.1', ground: openGround(COLS, COLS) }
    );
    const [me, pal] = battle.fighters;
    if (over.hp === 0) fell(pal);
    Object.assign(pal, over, { side });
    const { cast } = foundBy(battle, me, handUsesOf(battle, me).find(({ name }) => name === 'fireball')!.key)!.use!;
    return worthOfSavesAt(battle, { fighter: me, caster: me }, cast!, cast!.spell.area!, pal.at, [pal]);
  };

  it('is counted by one left to itself, the more the nearer to its death that one is, but no foe is', () => {
    const [dying, last] = [worth({ hp: 0 }), worth({ hp: 0, failed: 2 })];
    expect(dying).toBeLessThan(0);
    expect(last).toBeCloseTo(dying * 3);
    expect(worth({ hp: 0 }, 'foes')).toBe(0);
    expect(worth({})).toBeLessThan(0);
  });

  it.each(EDITIONS)(
    'is kept clear of the fire beside a wall, the nearer to its death the more, but where it dies of none (%s)',
    (edition) => {
      const undying = { name: 'Undying', text: '', undying: true } as CreatureTrait;
      const wallWorth = (failed?: number, traits?: CreatureTrait[]): number => {
        const around = [-1, 0, 1].flatMap((down) => [-1, 0, 1].map((across) => [12 + across, 10 + down] as const));
        const battle = battleOf(
          [
            ['me', casterOf({ 'wall-of-fire': 4 }), 2, 10],
            ['foe', dummy({ hp: 200 }), 12, 10],
            ...around
              .filter(([col, row]) => col !== 12 || row !== 10)
              .map(([col, row], nth) => [`pal${nth}`, dummy({ hp: 60, traits }), col, row] as const),
          ],
          { edition, ground: openGround(COLS, COLS) }
        );
        const me = fighterIn(battle, 'me');
        for (const pal of battle.fighters.filter(({ id }) => id.startsWith('pal'))) {
          if (failed === undefined) pal.dead = true;
          else fell(pal).failed = failed;
        }
        const use = foundBy(battle, me, handUsesOf(battle, me).find(({ name }) => name === 'wall-of-fire')!.key)!.use!;
        return bestAim(battle, me, use, temperOf(me)).worth;
      };
      expect(wallWorth()).toBeGreaterThan(wallWorth(0));
      expect(wallWorth(0)).toBeGreaterThan(wallWorth(2));
      expect(wallWorth(0, [undying])).toBeCloseTo(wallWorth());
    }
  );
});
