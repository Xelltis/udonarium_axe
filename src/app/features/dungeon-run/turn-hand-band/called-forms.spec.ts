import type { HandUse } from '@axe/domain/rules5e/hand';
import { calledFormsOf, calledKindsOf } from '@axe/features/dungeon-run/turn-hand-band/called-forms';

const use = (way: string): HandUse => ({
  key: `action/spell/find-familiar/1/${way}`,
  as: 'action',
  sort: 'spell',
  name: 'find-familiar',
  asks: 'place',
  most: 1,
  times: 1,
  isReady: true,
  way,
  isForm: true,
  isCalled: true,
});
const WAYS = ['imp', 'owl@celestial', 'owl@fey', 'owl@fiend', 'cat@celestial', 'cat@fey', 'cat@fiend'].map(use);
const wayOf = ({ way }: HandUse): string | undefined => way;

describe('the ways of calling a familiar', () => {
  it('are told once for each creature, of the kind taken up', () => {
    expect(calledFormsOf(WAYS, use('owl@fey')).map(wayOf)).toEqual(['imp', 'owl@fey', 'cat@fey']);
    expect(calledFormsOf(WAYS, use('imp')).map(wayOf)).toEqual(['imp', 'owl@celestial', 'cat@celestial']);
  });

  it('are told once for each kind the creature taken up may be of', () => {
    expect(calledKindsOf(WAYS, use('cat@fiend')).map(wayOf)).toEqual(['cat@celestial', 'cat@fey', 'cat@fiend']);
    expect(calledKindsOf(WAYS, use('imp'))).toEqual([]);
  });
});
