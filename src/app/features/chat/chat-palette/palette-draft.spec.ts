import { PaletteDraft } from '@axe/features/chat/chat-palette/palette-draft';

const PALETTE = ['はじめ', '◆◆戦闘', '2d6 斬る', '2d6 突く', '◆◆補助', 'ヒール'].join('\n');

describe('PaletteDraft', () => {
  let draft: PaletteDraft;

  beforeEach(() => (draft = new PaletteDraft()));

  it('opens the tab alone at the line that was in sight, and writes back no more than it', () => {
    expect(draft.open(PALETTE, 1, 3)).toBe(2);
    expect([draft.scope(), draft.tabName(), draft.text()]).toEqual(['tab', '戦闘', '◆◆戦闘\n2d6 斬る\n2d6 突く']);

    draft.text.set('◆◆戦闘\n2d6 斬る\n3d6 突く');
    const since = PALETTE.replace('ヒール', 'ヒール改').replace('はじめ', 'はじめ\n次');

    expect(draft.rewritten(since, 2)).toEqual({ text: since.replace('2d6 突く', '3d6 突く'), line: 4 });
  });

  it('goes on with the whole and back to the tab the reader is at, with what was written kept', () => {
    draft.open(PALETTE, 1, 2);
    draft.text.set('◆◆戦闘\n新しい行\n2d6 斬る\n2d6 突く');

    expect(draft.turnTo('all', 1)).toBe(2);
    expect(draft.text()).toBe(PALETTE.replace('◆◆戦闘', '◆◆戦闘\n新しい行'));

    expect(draft.turnTo('tab', 6)).toBe(1);
    expect([draft.tabName(), draft.text()]).toEqual(['補助', '◆◆補助\nヒール']);
    draft.text.set('◆◆補助\nヒール改');

    expect(draft.rewritten(PALETTE, 1)).toEqual({
      text: PALETTE.replace('◆◆戦闘', '◆◆戦闘\n新しい行').replace('ヒール', 'ヒール改'),
      line: 6,
    });
  });

  it('opens the whole of a palette with no tabs, and leaves one nothing was written in as it stands by now', () => {
    expect(draft.open('2d6\n1d100', -1, 1)).toBe(1);
    expect([draft.scope(), draft.tabName(), draft.text()]).toEqual(['all', null, '2d6\n1d100']);

    expect(draft.rewritten('2d6\n1d100\n書き足された', 1).text).toBe('2d6\n1d100\n書き足された');
  });
});
