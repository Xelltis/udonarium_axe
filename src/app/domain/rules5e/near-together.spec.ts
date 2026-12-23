import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { bestAim, temperOf } from '@axe/domain/rules5e/choose';
import { doByHand, handUsesOf, picksWith } from '@axe/domain/rules5e/hand';
import type { RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const HOLD = 'action/spell/hold-person/3';
const SPLASH = 'action/spell/acid-splash/0';

/** One who casts what is turned on several at once, with foes on the row at the columns given. */
function fight(edition: RulesEdition, columns: readonly number[]): { battle: Battle; me: Fighter } {
  const casting: SpellsAction = {
    kind: 'spells',
    name: 'Spellcasting',
    text: '',
    ability: 'int',
    dc: 13,
    bonus: 5,
    spells: [{ spell: 'hold-person', slot: 2 }, { spell: 'acid-splash' }],
    slots: { 2: 1, 3: 1 },
  };
  const battle = battleOf(
    [
      ['me', dummy({ actions: [casting] }), 10, 10],
      ...columns.map((col, nth) => [`foe${nth}`, dummy({ type: 'humanoid', hp: 100 }), col, 5] as const),
    ],
    { edition }
  );
  return { battle, me: fighterIn(battle, 'me') };
}

const cast = ({ battle, me }: ReturnType<typeof fight>, key: string, targets: string[]) =>
  doByHand(battle, me, { key, targets }, rolls());

describe('those a spell is cast on at once', () => {
  it('are within so many feet of one another as the older rules have it, and anywhere in range by the newer', () => {
    expect(cast(fight('5.1', [4, 11]), HOLD, ['foe0', 'foe1'])).toBeNull();
    expect(cast(fight('5.1', [5, 11]), HOLD, ['foe0', 'foe1'])).not.toBeNull();
    expect(cast(fight('5.2.1', [4, 16]), HOLD, ['foe0', 'foe1'])).not.toBeNull();
    for (const id of ['charm-person', 'command', 'hold-person', 'hold-monster']) {
      expect([rulesShelf('5.1').spellOf(id)?.within, rulesShelf('5.2.1').spellOf(id)?.within]).toEqual([30, undefined]);
    }
  });

  it('are each near every other, not only the last', () => {
    const slots = (one: ReturnType<typeof fight>) => {
      (one.me.creature.actions![0] as SpellsAction).slots![4] = 1;
      return one;
    };
    const three = ['foe0', 'foe1', 'foe2'];
    const key = 'action/spell/hold-person/4';
    expect(cast(slots(fight('5.1', [4, 16, 10])), key, three)).toBeNull();
    expect(cast(slots(fight('5.1', [7, 13, 10])), key, three)).not.toBeNull();
  });

  it('are two next to one another at most for the acid of the older rules', () => {
    const most = (edition: RulesEdition) => {
      const { battle, me } = fight(edition, [10]);
      return handUsesOf(battle, me).find(({ key }) => key === SPLASH)!.most;
    };
    expect(most('5.1')).toBe(2);
    expect(cast(fight('5.1', [9, 10]), SPLASH, ['foe0', 'foe1'])).not.toBeNull();
    expect(cast(fight('5.1', [8, 10]), SPLASH, ['foe0', 'foe1'])).toBeNull();
  });

  it('are picked with whoever is picked last, those too far from them put out', () => {
    const { battle, me } = fight('5.1', [4, 9, 16]);
    expect(picksWith(battle, me, HOLD, ['foe0'], 'foe1')).toEqual(['foe0', 'foe1']);
    expect(picksWith(battle, me, HOLD, ['foe0', 'foe1'], 'foe2')).toEqual(['foe2']);
    const newer = fight('5.2.1', [4, 9, 16]);
    expect(picksWith(newer.battle, newer.me, HOLD, ['foe0', 'foe1'], 'foe2')).toEqual(['foe0', 'foe1', 'foe2']);
  });

  it('are chosen so by one that casts it by itself: those worth the most together', () => {
    const aimed = (columns: readonly number[], hp: readonly number[]) => {
      const { battle, me } = fight('5.1', columns);
      hp.forEach((each, nth) => Object.assign(fighterIn(battle, `foe${nth}`), { hp: each, maxHp: each }));
      const use = usesOf(battle, me, 'action').find(
        ({ cast: one }) => one?.spell.id === 'hold-person' && one.slot === 3
      )!;
      return bestAim(battle, me, use, temperOf(me)).aim.targets;
    };
    expect(aimed([3, 14, 15], [60, 50, 50])).toEqual(['foe1', 'foe2']);
    expect(aimed([10, 14, 15], [60, 50, 40])).toEqual(['foe0', 'foe1']);
  });
});
