import { proficiencyOf } from '@axe/domain/rules5e/gear-kit';
import { withLearnt } from '@axe/domain/rules5e/learnt';
import { heroOf } from '@axe/testing/rules5e-adventurers';

describe('what somebody has been taught', () => {
  const hero = heroOf('fighter', 5, '5.1');

  it('is the languages and the tools it did not know', () => {
    const known = hero.tongues ?? [];
    const taught = withLearnt(hero, ['draconic', 'smiths-tools', known[0]]);
    expect(taught.tongues).toEqual([...known, ...(known.includes('draconic') ? [] : ['draconic'])]);
    expect(taught.tools?.['smiths-tools']).toBe(hero.tools?.['smiths-tools'] ?? proficiencyOf(hero));
  });

  it('leaves alone what nothing was taught of', () => {
    const { tongues: _, tools: __, ...untaught } = hero;
    expect(withLearnt(untaught, ['draconic']).tools).toBeUndefined();
    expect(withLearnt(untaught, ['smiths-tools']).tongues).toBeUndefined();
  });

  it('is nothing for one that was taught nothing, which stays the very creature it was', () => {
    expect(withLearnt(hero, undefined)).toBe(hero);
    expect(withLearnt(hero, [])).toBe(hero);
  });

  it('leaves the bonus somebody has with a tool already as it is', () => {
    const skilled = { ...hero, tools: { 'thieves-tools': 6 } };
    expect(withLearnt(skilled, ['thieves-tools']).tools).toEqual({ 'thieves-tools': 6 });
  });
});
