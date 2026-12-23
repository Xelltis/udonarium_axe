import type { Battle } from '@axe/domain/rules5e/battle';
import { type BattleGround, openGround } from '@axe/domain/rules5e/battle-ground';
import { chanceToSave } from '@axe/domain/rules5e/battle-rolls';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { CreatureTrait, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { underSky } from '@axe/domain/rules5e/skies';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];
const SPELL = 'call-lightning';

/** One who calls down lightning on a foe that never saves, under the sky given. */
function under(edition: RulesEdition, sky: Pick<BattleGround, 'outdoors' | 'stormy'>, slot = 3): Battle {
  const foe = dummy({ hp: 400, saves: [0, -20, 0, 0, 0, 0] });
  return battleOf(
    [
      ['me', casterOf({ [SPELL]: slot }, { hp: 200 }), 2, 10],
      ['foe', foe, 12, 10],
    ],
    { edition, ground: { ...openGround(COLS, COLS), ...sky } }
  );
}

/** The bolt it may call at present: another out of the cloud it has, or the first out of one it casts. */
const useIn = (battle: Battle) => {
  const uses = handUsesOf(battle, fighterIn(battle, 'me')).filter(({ name, isReady }) => name === SPELL && isReady);
  return uses.find(({ again }) => again !== undefined) ?? uses[0];
};
/** What a bolt called in its caster’s next turn deals the foe, every die of it coming up a 6. */
function struck(battle: Battle): number | undefined {
  const me = fighterIn(battle, 'me');
  battle.round++;
  beginTurn(battle, me, rolls());
  const use = useIn(battle);
  const beats = use && doByHand(battle, me, { key: use.key, at: at(12, 10) }, rolls());
  return beats ? dealtTo(beats, 'foe')['lightning'] : undefined;
}

describe('lightning called down out of a cloud', () => {
  it('needs a sky for its cloud by the older rules alone, and is told of as not ready where there is none', () => {
    const [older, newer] = BOOKS.map((edition) => under(edition, {}));
    expect([useIn(older), useIn(newer)?.isReady]).toEqual([undefined, true]);
    const told = handUsesOf(older, fighterIn(older, 'me')).filter(({ name }) => name === SPELL);
    expect(told.length).toBeGreaterThan(0);
    expect(told.some(({ isReady }) => isReady)).toBe(false);
    expect(useIn(under('5.1', { outdoors: true }))?.isReady).toBe(true);
  });

  it('is looked for as under the sky for one that knows a spell of it alone, whatever it casts that with', () => {
    const [indoors, outdoors] = [under('5.1', {}), under('5.1', { outdoors: true })];
    const skyOf = (battle: Battle, id: string) => underSky(battle, fighterIn(battle, id));
    expect(skyOf(indoors, 'me')).toEqual({ ...indoors.ground, outdoors: true });
    expect([skyOf(indoors, 'foe'), skyOf(outdoors, 'me')].map((ground) => ground.outdoors)).toEqual([undefined, true]);
    expect([skyOf(indoors, 'foe') === indoors.ground, skyOf(outdoors, 'me') === outdoors.ground]).toEqual([true, true]);
    const me = fighterIn(indoors, 'me');
    const [casting, ...others] = me.creature.actions!;
    me.creature = { ...me.creature, actions: others, bonus: [casting] };
    expect(skyOf(indoors, 'me').outdoors).toBe(true);
  });

  it.each(BOOKS)(
    'deals a die more for as long as it lasts where it is cast in a storm out of doors (%s)',
    (edition) => {
      expect(struck(under(edition, { outdoors: true }))).toBe(18);
      const stormy = under(edition, { outdoors: true, stormy: true });
      expect(struck(stormy)).toBe(24);
      stormy.ground = { ...stormy.ground, stormy: undefined };
      expect(struck(stormy)).toBe(24);
      const later = under(edition, { outdoors: true });
      expect(struck(later)).toBe(18);
      later.ground = { ...later.ground, stormy: true };
      expect(struck(later)).toBe(18);
    }
  );
});

describe('a cloud of stench', () => {
  const DWARF: CreatureTrait = { name: 'Dwarven Resilience', text: '', does: 'dwarvenResilience' };
  const oddsIn = (edition: RulesEdition, name: string, traits: CreatureTrait[]): number => {
    const battle = battleOf([['me', dummy({ traits }), 2, 2]], { edition });
    return chanceToSave(battle, fighterIn(battle, 'me'), 'con', 11, { name, spell: true, by: 'foe' });
  };

  it('is saved against as poison by the older rules, though it neither harms nor poisons', () => {
    expect(oddsIn('5.1', 'stinking-cloud', [])).toBe(0.5);
    expect(oddsIn('5.1', 'stinking-cloud', [DWARF])).toBe(0.75);
    expect(oddsIn('5.1', 'cloudkill', [DWARF])).toBe(0.5);
    expect(oddsIn('5.2.1', 'stinking-cloud', [DWARF])).toBe(0.5);
  });

  it('leaves be whom no poison touches, by what they are or by something on them', () => {
    const lost = (proof: 'none' | 'born' | 'given'): boolean => {
      const foe = dummy({ hp: 100, saves: [0, 0, -20, 0, 0, 0], ...(proof === 'born' ? { immune: ['poison'] } : {}) });
      const battle = battleOf(
        [
          ['me', casterOf({ 'stinking-cloud': 3 }), 2, 10],
          ['foe', foe, 12, 10],
        ],
        { edition: '5.1' }
      );
      const me = fighterIn(battle, 'me');
      const other = fighterIn(battle, 'foe');
      if (proof === 'given') other.effects.push({ name: 'x', from: 'foe', boon: { immune: ['poison'] } });
      const { key } = handUsesOf(battle, me).find(({ name }) => name === 'stinking-cloud')!;
      doByHand(battle, me, { key, at: at(12, 10) }, rolls());
      endTurn(battle, me, rolls());
      battle.turn = 'foe';
      beginTurn(battle, other, rolls());
      return other.spent.action === true;
    };
    expect([lost('none'), lost('born'), lost('given')]).toEqual([true, false, false]);
  });
});
