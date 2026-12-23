import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { checkWithTools, hasThievesTools } from '@axe/domain/rules5e/thieves-tools';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

const TOOLS = 'thieves-tools';
const CARRIED: Creature['traits'] = [{ name: 'Thieves’ Tools', text: '', does: 'thievesTools' }];

/** The check one makes with what it has of tools and of skill, of dexterity 16 and a bonus of proficiency of 2. */
function checkOf(over: Partial<Creature>, edition: RulesEdition) {
  const deft = dummy({ scores: [10, 16, 10, 10, 10, 10], ...over });
  const battle = battleOf([['me', deft, 5, 5]], { edition });
  return checkWithTools(battle, fighterIn(battle, 'me'));
}

describe('a check with thieves’ tools', () => {
  it('adds the proficiency with the tools by the older rules, twice over for an expert, and is harder without', () => {
    expect(checkOf({ traits: CARRIED }, '5.1')).toEqual({ ability: 'dex', plus: 5, isTrained: true, tool: TOOLS });
    expect(checkOf({ traits: CARRIED, tools: { [TOOLS]: 4 } }, '5.1')).toMatchObject({ plus: 7 });
    expect(checkOf({}, '5.1')).toEqual({ ability: 'dex', worse: 1 });
  });

  it('is of sleight of hand by the newer, better for one proficient with both, and has either proficiency in it', () => {
    const skills = { 'sleight-of-hand': 5 };
    const both = checkOf({ traits: CARRIED, skills }, '5.2.1');
    expect(both).toEqual({ ability: 'dex', skill: 'sleight-of-hand', tool: TOOLS, better: 1 });
    expect(checkOf({ skills }, '5.2.1')).toEqual({ ability: 'dex', skill: 'sleight-of-hand' });
    const toolsAlone = checkOf({ traits: CARRIED }, '5.2.1');
    expect(toolsAlone).toEqual({ ability: 'dex', skill: 'sleight-of-hand', plus: 5, isTrained: true, tool: TOOLS });
  });

  it('is made with a set the party has by whoever has none, better for one who knows how to use them', () => {
    const withSet = (over: Partial<Creature>, edition: RulesEdition) => {
      const battle = battleOf([['me', dummy({ scores: [10, 16, 10, 10, 10, 10], ...over }), 5, 5]], { edition });
      battle.goods = { [TOOLS]: 1 };
      return checkWithTools(battle, fighterIn(battle, 'me'));
    };
    expect(withSet({}, '5.1')).toEqual({ ability: 'dex', tool: TOOLS });
    expect(withSet({ tools: { [TOOLS]: 2 } }, '5.1')).toMatchObject({ plus: 5, isTrained: true, tool: TOOLS });
    expect(withSet({}, '5.2.1')).toEqual({ ability: 'dex', skill: 'sleight-of-hand', tool: TOOLS });
  });

  it('is doubly good for a rogue of the older rules that has made them its expertise, and plain for another', () => {
    const plusOf = (picks: Record<string, string>): number | undefined => {
      const battle = battleOf([['me', heroOf('rogue', 1, '5.1', picks, 'one'), 5, 5]], { edition: '5.1' });
      const me = fighterIn(battle, 'me');
      expect(hasThievesTools(me)).toBe(true);
      return checkWithTools(battle, me).plus;
    };
    const [expert, plain] = [
      { 'expertise@1.1': TOOLS, 'expertise@1.2': 'stealth' },
      { 'expertise@1.1': 'stealth', 'expertise@1.2': 'perception' },
    ].map(plusOf);
    expect(expert! - plain!).toBe(2);
  });
});
