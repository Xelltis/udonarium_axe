import {
  type ChatPickRow,
  filterPickRows,
  groupPickRows,
  RECENT_SPEAKER_LINES,
  recentSpeakersOf,
  speakerRows,
} from '@axe/features/chat/chat-input/chat-pick-list';
import { describe, expect, it } from 'vitest';

const row = (id: string, name = id, group?: string): ChatPickRow => ({ id, name, group });
const line = (sendFrom: string, isSendFromSelf = true) => ({ sendFrom, isSendFromSelf });
const headings = { recent: 'recent', others: 'others' };

describe('filterPickRows', () => {
  it('keeps every row for a blank query', () => {
    expect(filterPickRows([row('a'), row('b')], '  ').map((one) => one.id)).toEqual(['a', 'b']);
  });

  it('keeps the rows whose name holds every word, whatever the kana or the case', () => {
    const rows = [row('1', 'アリス'), row('2', 'ボルド'), row('3', 'Alice Liddell')];
    expect(filterPickRows(rows, 'ありす').map((one) => one.id)).toEqual(['1']);
    expect(filterPickRows(rows, 'ALICE lid').map((one) => one.id)).toEqual(['3']);
    expect(filterPickRows(rows, 'zzz')).toEqual([]);
  });
});

describe('groupPickRows', () => {
  it('gathers the rows of a group together with their places in the list', () => {
    const groups = groupPickRows([row('a', 'a', 'x'), row('b', 'b', 'x'), row('c', 'c', 'y')]);
    expect(groups.map((group) => group.heading)).toEqual(['x', 'y']);
    expect(groups[1].rows).toEqual([{ row: row('c', 'c', 'y'), index: 2 }]);
  });

  it('lists rows without a heading as one group', () => {
    expect(groupPickRows([row('a'), row('b')])).toEqual([
      {
        heading: null,
        rows: [
          { row: row('a'), index: 0 },
          { row: row('b'), index: 1 },
        ],
      },
    ]);
  });
});

describe('recentSpeakersOf', () => {
  it('reads the speakers this seat spoke as, latest first and each once', () => {
    const lines = [line('a'), line('b'), line('x', false), line('a'), line('c')];
    expect(recentSpeakersOf(lines)).toEqual(['c', 'a', 'b']);
    expect(recentSpeakersOf(lines, 2)).toEqual(['c', 'a']);
  });

  it('passes over lines without a speaker and reads only the latest lines', () => {
    const old = Array.from({ length: RECENT_SPEAKER_LINES }, () => line(''));
    expect(recentSpeakersOf([line('a'), ...old])).toEqual([]);
    expect(recentSpeakersOf([...old, line('b')])).toEqual(['b']);
  });
});

describe('speakerRows', () => {
  it('lists those spoken as lately first under their heading and the rest after', () => {
    const rows = speakerRows([row('a'), row('b'), row('c')], ['c', 'gone', 'a'], headings);
    expect(rows.map((one) => [one.id, one.group])).toEqual([
      ['c', 'recent'],
      ['a', 'recent'],
      ['b', 'others'],
    ]);
  });

  it('goes without headings where none were spoken as lately', () => {
    expect(speakerRows([row('a'), row('b')], ['gone'], headings)).toEqual([row('a'), row('b')]);
  });
});
