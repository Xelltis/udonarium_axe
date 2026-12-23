import { type AskAbout, AskedNow, askingWith, decide, decides, PASS } from '@axe/domain/rules5e/asking';
import type { Battle } from '@axe/domain/rules5e/battle';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

describe('asking', () => {
  const ABOUT: AskAbout = { is: 'leaves', who: 'foe' };
  const OPTIONS = [
    { id: 'one', name: 'One' },
    { id: 'two', name: 'Two' },
  ];
  const fight = (): Battle =>
    battleOf([
      ['a', dummy(), 1, 1],
      ['foe', dummy(), 2, 1],
    ]);
  const asked = (battle: Battle, who = 'a', about = ABOUT): string =>
    decide(battle, fighterIn(battle, who), about, OPTIONS, () => 'two');
  const thrown = (does: () => unknown): AskedNow => {
    try {
      does();
    } catch (error) {
      if (error instanceof AskedNow) return error;
    }
    throw new Error('nobody was asked');
  };

  it('leaves everybody to themselves where nobody is there to be asked at all', () => {
    expect(asked(fight())).toBe('two');
  });

  it('asks only those a hand plays, in the middle of whatever is being done', () => {
    const battle = fight();
    battle.asking = askingWith(({ side }) => side === 'foes', []);
    expect(asked(battle, 'foe')).toBe('two');
    const { asked: one, answers } = thrown(() => asked(battle));
    expect(one).toEqual({ key: '0/leaves/a/foe//', who: 'a', about: ABOUT, options: OPTIONS });
    expect(answers).toEqual([]);
  });

  it('goes by what was answered in turn, and asks the next thing after that', () => {
    const battle = fight();
    const { key } = thrown(() => asked({ ...battle, asking: askingWith(() => false, []) })).asked;
    battle.asking = askingWith(() => false, [{ key, pick: 'one' }]);
    expect(asked(battle)).toBe('one');
    const next = thrown(() => asked(battle));
    expect(next.asked.key).not.toBe(key);
    expect(next.answers).toEqual([{ key, pick: 'one' }]);
  });

  it('lets an answer go, and all after it, that is to something else or picks what is not offered', () => {
    const battle = fight();
    const { key } = thrown(() => asked({ ...battle, asking: askingWith(() => false, []) })).asked;
    for (const answer of [
      { key: 'something else', pick: 'one' },
      { key, pick: 'three' },
    ]) {
      battle.asking = askingWith(() => false, [answer, { key: 'later', pick: 'one' }]);
      expect(thrown(() => asked(battle)).answers).toEqual([]);
    }
  });

  it('takes nothing at all for an answer, and tells whether one thing is done', () => {
    const battle = fight();
    const does = () => decides(battle, fighterIn(battle, 'a'), ABOUT, OPTIONS[0], () => true);
    expect(does()).toBe(true);
    battle.asking = askingWith(() => false, []);
    const { key } = thrown(does).asked;
    battle.asking = askingWith(() => false, [{ key, pick: PASS }]);
    expect(does()).toBe(false);
  });
});
