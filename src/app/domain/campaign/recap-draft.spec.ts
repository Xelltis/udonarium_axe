import { draftRecap, type RecapWords, writeRecap } from '@axe/domain/campaign/recap-draft';
import {
  GM_ONLY_VISIBILITY,
  PUBLIC_VISIBILITY,
  type ReplayEvent,
  ReplayEventKind,
  type ReplayVisibility,
} from '@axe/domain/replay/replay-event';

const MINUTE = 60_000;
const WORDS: RecapWords = {
  elapsed: (ms) => `${ms / MINUTE}分`,
  fought: (rounds) => `${rounds}ラウンド`,
  opened: 'はじまり',
  closed: '最後に',
  line: ({ name, text }) => `${name}「${text}」`,
};

let seq = 0;

function event(
  kind: ReplayEventKind,
  detail: Record<string, unknown>,
  visibility: ReplayVisibility = PUBLIC_VISIBILITY
): ReplayEvent {
  seq++;
  return { seq, at: seq * MINUTE, t: seq * MINUTE, kind, actorId: 'gm', detail, visibility };
}

const say = (name: string, text: string, visibility?: ReplayVisibility) =>
  event(ReplayEventKind.ChatMessage, { name, text, from: 'gm', tag: '' }, visibility);

describe('draftRecap', () => {
  beforeEach(() => (seq = 0));

  it('tells an evening by its marks, each with what was said there first, and how it ended', () => {
    const events = [
      say('GM', '霧の濃い朝だ'),
      event(ReplayEventKind.Marker, { label: '灯台' }),
      say('GM', '扉が\n開いている'),
      say('アキラ', '入ろう'),
      event(ReplayEventKind.TurnChange, { round: 2 }),
      say('ミナ', 'また来よう'),
    ];

    const draft = draftRecap(events, { startedAt: 0, endedAt: 90 * MINUTE, targets: [] });

    expect(writeRecap(draft, WORDS)).toBe(
      '90分\n\nはじまり\nGM「霧の濃い朝だ」\n\n■ 灯台\nGM「扉が 開いている」\n\n2ラウンド\n\n最後に\nミナ「また来よう」'
    );
  });

  it('leaves out what only some saw, what the tool said and what is no line at all', () => {
    const events = [
      say('GM', '黒幕は町長', GM_ONLY_VISIBILITY),
      say('ミナ', 'ひみつ', { kind: 'direct', to: ['gm'] }),
      event(ReplayEventKind.Marker, { label: '町長の罪' }, GM_ONLY_VISIBILITY),
      event(ReplayEventKind.ChatMessage, { name: 'System', text: '入室しました', from: 'System', tag: '' }),
      event(ReplayEventKind.ChatDice, { name: 'アキラ', text: '1d100 → 5', from: 'System-BCDice' }),
      say('アキラ', '着いた'),
    ];

    const { parts, last } = draftRecap(events, { startedAt: 0, endedAt: null, targets: [] });

    expect(parts).toEqual([{ heading: '', opening: { name: 'アキラ', text: '着いた' } }]);
    expect(last).toBeNull();
  });

  it('goes by the tables moved between where nothing was marked, and cuts a long line short', () => {
    const targets = [{ identifier: 't2', aliasName: 'game-table', name: '洞窟', sinceSeq: 0 }];
    const events = [event(ReplayEventKind.TableChange, { from: 't1', to: 't2' }), say('GM', 'あ'.repeat(200))];

    const { parts } = draftRecap(events, { startedAt: 0, endedAt: null, targets });

    expect(parts).toEqual([{ heading: '洞窟', opening: { name: 'GM', text: `${'あ'.repeat(90)}…` } }]);
  });
});
