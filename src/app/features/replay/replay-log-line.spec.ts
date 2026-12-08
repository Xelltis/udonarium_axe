import { SAID_HIDDEN_NAME } from '@axe/domain/character/hidden-name';
import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  canViewReplayEvent,
  PUBLIC_VISIBILITY,
  type ReplayEvent,
  ReplayEventKind,
  type ReplayViewer,
} from '@axe/domain/replay/replay-event';
import { REPLAY_FROM_SEEN_BY, REPLAY_NAMED_TO } from '@axe/domain/replay/replay-read-back';
import {
  briefReplayLogLine,
  formatReplayElapsed,
  renderReplayLogLine,
  replayLineParams,
  type ReplayNameLookup,
  toReplayLogLine,
} from '@axe/features/replay/replay-log-line';

const names: ReplayNameLookup = {
  actorName: (userId) => ({ alice: 'アリス', bob: 'ボブ' })[userId] ?? userId,
  targetName: (identifier) => ({ c1: '盗賊', d1: 'ダイス' })[identifier] ?? identifier,
};

function event(
  kind: ReplayEventKind,
  detail: Record<string, unknown>,
  overrides: Partial<ReplayEvent> = {}
): ReplayEvent {
  return {
    seq: 1,
    at: 0,
    t: 0,
    kind,
    actorId: 'alice',
    targetId: 'c1',
    detail,
    visibility: PUBLIC_VISIBILITY,
    ...overrides,
  };
}

describe('formatReplayElapsed()', () => {
  it('writes an elapsed time the same way', () => {
    expect(formatReplayElapsed(0)).toBe('00:00:00');
    expect(formatReplayElapsed(65_000)).toBe('00:01:05');
    expect(formatReplayElapsed(3_725_000)).toBe('01:02:05');
  });

  it('reads a negative value as none', () => {
    expect(formatReplayElapsed(-5)).toBe('00:00:00');
  });
});

describe('toReplayLogLine()', () => {
  it('writes a background sound started and stopped, naming the sound', () => {
    const started = toReplayLogLine(
      event(ReplayEventKind.MediaBackgroundSound, { isPlaying: true }, { targetId: 'rain' }),
      { ...names, targetName: (identifier) => (identifier === 'rain' ? '雨音' : identifier) }
    );
    expect(started.key).toBe('feature.replay.line.bgsStart');
    expect(started.params['target']).toBe('雨音');
    expect(started.icon).toBe('waves');

    const stopped = toReplayLogLine(event(ReplayEventKind.MediaBackgroundSound, { isPlaying: false }), names);
    expect(stopped.key).toBe('feature.replay.line.bgsStop');
  });

  it('writes a jingle as one, naming it, apart from a change of track', () => {
    const jingle = toReplayLogLine(
      event(ReplayEventKind.MediaBgm, { isPlaying: true, startTime: 0, once: true }, { targetId: 'fanfare' }),
      { ...names, targetName: (identifier) => (identifier === 'fanfare' ? 'ファンファーレ' : identifier) }
    );
    expect(jingle.key).toBe('feature.replay.line.jingle');
    expect(jingle.params['target']).toBe('ファンファーレ');

    const over = toReplayLogLine(
      event(ReplayEventKind.MediaBgm, { isPlaying: false, startTime: 0, once: true }, { targetId: 'fanfare' }),
      { ...names, targetName: (identifier) => (identifier === 'fanfare' ? 'ファンファーレ' : identifier) }
    );
    expect(over.key).toBe('feature.replay.line.jingleEnd');
    expect(over.params['target']).toBe('ファンファーレ');

    const track = toReplayLogLine(event(ReplayEventKind.MediaBgm, { isPlaying: true, startTime: 42 }), names);
    expect(track.key).toBe('feature.replay.line.bgmStart');
  });

  it('writes a move as from one place to another', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.ObjectMove, {
        from: { name: 'table', x: 0, y: 25.4, z: 0 },
        to: { name: 'table', x: 100.4, y: 49.6, z: 0 },
      }),
      names
    );
    expect(line.key).toBe('feature.replay.line.move');
    expect(line.params).toEqual({ actor: 'アリス', target: '盗賊', fromX: 0, fromY: 25, toX: 100, toY: 50 });
    expect(line.icon).toBe('open_with');
  });

  it('writes the height into a move that changes it', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.ObjectMove, {
        from: { name: 'table', x: 0, y: 0, z: 0 },
        to: { name: 'table', x: 0, y: 0, z: 30 },
      }),
      names
    );
    expect(line.key).toBe('feature.replay.line.moveHeight');
    expect(line.params['fromZ']).toBe(0);
    expect(line.params['toZ']).toBe(30);
  });

  it('writes the face into a move across a wall', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.ObjectMove, {
        from: { name: 'table', x: 0, y: 0, z: 0 },
        to: { name: 'table', x: 0, y: 0, z: 0, surface: 'north-wall' },
      }),
      names
    );
    expect(line.key).toBe('feature.replay.line.moveSurface');
    expect(line.paramKeys).toEqual({
      fromSurface: 'feature.replay.surface.floor',
      toSurface: 'feature.replay.surface.north-wall',
    });
  });

  it('writes the place into a move that changes it', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.ObjectMove, {
        from: { name: 'table', x: 0, y: 0, z: 0 },
        to: { name: 'd1', x: 0, y: 0, z: 0 },
      }),
      names
    );
    expect(line.key).toBe('feature.replay.line.movePlace');
    expect(line.paramKeys).toEqual({ fromPlace: 'feature.replay.place.table' });
    expect(line.params['toPlace']).toBe('ダイス');
  });

  it('writes a move to an unknown place as a plain move', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.ObjectMove, { to: { name: 'table', x: 10, y: 20, z: 0 } }),
      names
    );
    expect(line.key).toBe('feature.replay.line.move');
  });

  it('leaves an unnamed place as its identifier', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.ObjectMove, {
        from: { name: 'table', x: 0, y: 0, z: 0 },
        to: { name: 'unknown-stack', x: 0, y: 0, z: 0 },
      }),
      names
    );
    expect(line.params['toPlace']).toBe('unknown-stack');
  });

  describe('a hand', () => {
    const holders: ReplayNameLookup = {
      ...names,
      holderName: (holder) => ({ alice: 'アリス', '@c1': '盗賊' })[holder] ?? '',
    };
    const into = (place: string) =>
      toReplayLogLine(
        event(ReplayEventKind.ObjectMove, {
          from: { name: 'table', x: 0, y: 0, z: 0 },
          to: { name: place, x: 0, y: 0, z: 0 },
        }),
        holders
      );
    const t = (key: string, params: Record<string, unknown> = {}) => `${key}(${JSON.stringify(params)})`;

    it('is called the hand of whoever holds it, a seat or a character, and never by its code', () => {
      expect(replayLineParams(into('hand:alice'), t, 'ja')['toPlace']).toBe(
        t('feature.replay.place.handOf', { holder: 'アリス' })
      );
      expect(replayLineParams(into('hand:@c1'), t, 'ja')['toPlace']).toBe(
        t('feature.replay.place.handOf', { holder: '盗賊' })
      );
    });

    it('is called a hand where the recording knows its holder by no name', () => {
      for (const place of ['hand:u-0f3a', 'hand:@gone']) {
        const line = into(place);
        expect(line.paramKeys?.['toPlace']).toBe('feature.replay.place.hand');
        expect(JSON.stringify(line.params)).not.toContain(place.slice('hand:'.length));
      }
    });
  });

  describe('a name the reading keeps from a reader', () => {
    const t = (key: string, params?: Record<string, unknown>) => `${key} ${JSON.stringify(params ?? {})}`;
    const bobAlone = { kind: 'direct', to: ['bob'] };
    const told = (kept: Record<string, unknown>) => ({ [REPLAY_NAMED_TO]: kept });
    const lookup: ReplayNameLookup = {
      ...names,
      ownerName: (identifier) => (identifier === 'c1-hp' ? '盗賊' : ''),
      holderName: (holder) => (holder === '@c1' ? '盗賊' : ''),
      kindOf: (identifier) => (identifier === 'k1' ? 'card' : 'character'),
    };
    const ALICE: ReplayViewer = { userId: 'alice', role: PeerRole.Player };
    const A_GUEST: ReplayViewer = { userId: '', role: PeerRole.Guest };
    const BOB: ReplayViewer = { userId: 'bob', role: PeerRole.Player };
    const THE_GM: ReplayViewer = { userId: 'gm', role: PeerRole.GameMaster };
    const read = (line: ReplayEvent, viewer?: ReplayViewer) =>
      renderReplayLogLine(toReplayLogLine(line, lookup, viewer), t, 'ja');

    /** Every way a line names a piece, each with the piece's name kept to one player. */
    const LINES: Readonly<Record<string, ReplayEvent>> = {
      'whose turn it is': event(ReplayEventKind.TurnChange, { round: 2, phase: 'turn', ...told({ c1: bobAlone }) }),
      'the piece an effect is cast from': event(
        ReplayEventKind.EffectCast,
        { caster: 'c1', targets: ['d1'], ...told({ c1: bobAlone }) },
        { targetId: 'fx' }
      ),
      'a piece an effect is cast at': event(
        ReplayEventKind.EffectCast,
        { caster: '', targets: ['d1', 'c1'], ...told({ c1: bobAlone }) },
        { targetId: 'fx' }
      ),
      'the piece a changed value is part of': event(
        ReplayEventKind.ObjectValue,
        { name: 'HP', current: { from: 12, to: 7 }, ...told({ 'c1-hp': bobAlone, c1: bobAlone }) },
        { targetId: 'c1-hp' }
      ),
      'the character whose hand a card leaves': event(
        ReplayEventKind.ObjectMove,
        { from: { name: 'hand:@c1' }, to: { name: 'table', x: 0, y: 0 }, ...told({ c1: bobAlone }) },
        { targetId: 'card-a' }
      ),
    };

    it.each(Object.entries(LINES))(
      'keeps the name in %s from a reader the table keeps the piece from',
      (_way, line) => {
        for (const viewer of [ALICE, A_GUEST]) {
          expect(read(line, viewer)).not.toContain('盗賊');
          expect(canViewReplayEvent(line, viewer)).toBe(true);
        }
        expect(read(line)).not.toContain('盗賊');
      }
    );

    it.each(Object.entries(LINES))('tells the name in %s to those the table names the piece to', (_way, line) => {
      expect(read(line, BOB)).toContain('盗賊');
      expect(read(line, THE_GM)).toContain('盗賊');
    });

    it('calls a piece kept from a reader by the marks a hidden name goes by, and a card a card', () => {
      const turn = toReplayLogLine(LINES['whose turn it is'], lookup, ALICE);
      const card = toReplayLogLine(
        event(ReplayEventKind.ObjectValue, { name: 'name', ...told({ k1: bobAlone }) }, { targetId: 'k1' }),
        lookup,
        ALICE
      );

      expect(turn.params['target']).toBe(SAID_HIDDEN_NAME);
      expect(turn.key).toBe('feature.replay.line.turn');
      expect(replayLineParams(card, t, 'ja')['target']).toContain('feature.replay.target.unseenCard');
    });

    it('tells where a moved piece set out from only to those who saw it there', () => {
      const move = event(ReplayEventKind.ObjectMove, {
        from: { name: 'table', x: 100, y: 200 },
        to: { name: 'table', x: 300, y: 400 },
        [REPLAY_FROM_SEEN_BY]: bobAlone,
      });
      const fromPlace = event(ReplayEventKind.ObjectMove, {
        from: { name: 'concealed' },
        to: { name: 'table', x: 300, y: 400 },
        [REPLAY_FROM_SEEN_BY]: bobAlone,
      });

      for (const viewer of [ALICE, A_GUEST, undefined]) {
        expect(toReplayLogLine(move, lookup, viewer).key).toBe('feature.replay.line.moveTo');
        expect(read(move, viewer)).not.toMatch(/100|200/);
        expect(toReplayLogLine(fromPlace, lookup, viewer).key).toBe('feature.replay.line.movePlaceTo');
        expect(read(fromPlace, viewer)).not.toContain('concealed');
      }
      for (const viewer of [BOB, THE_GM]) {
        expect(toReplayLogLine(move, lookup, viewer).params).toMatchObject({ fromX: 100, fromY: 200 });
        expect(read(fromPlace, viewer)).toContain('concealed');
      }
      expect(briefReplayLogLine(toReplayLogLine(move, lookup, ALICE)).key).toBe('feature.replay.line.moveBrief');
    });
  });

  it('writes a line as its speaker and its words', () => {
    const line = toReplayLogLine(event(ReplayEventKind.ChatMessage, { name: '盗賊', text: 'こんばんは' }), names);
    expect(line.key).toBe('feature.replay.line.chat');
    expect(line.params['speaker']).toBe('盗賊');
    expect(line.params['text']).toBe('こんばんは');
  });

  it('falls back to the persons name for a line with no speaker', () => {
    const line = toReplayLogLine(event(ReplayEventKind.ChatMessage, { name: '', text: 'やあ' }), names);
    expect(line.params['speaker']).toBe('アリス');
  });

  it('writes a resource change as the values before and after', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.ObjectValue, { name: 'HP', current: { from: 12, to: 7 } }),
      names
    );
    expect(line.key).toBe('feature.replay.line.value');
    expect(line.params).toEqual({ actor: 'アリス', target: '盗賊', name: 'HP', from: '12', to: '7' });
  });

  it('writes a change to a piece’s value under the piece’s name', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.ObjectValue, { name: 'HP', current: { from: 12, to: 7 } }, { targetId: 'c1-hp' }),
      { ...names, targetName: (id) => (id === 'c1-hp' ? 'HP' : id), ownerName: (id) => (id === 'c1-hp' ? '盗賊' : '') }
    );
    expect(line.params).toMatchObject({ target: '盗賊', name: 'HP', from: '12', to: '7' });
  });

  it('writes a turn as an angle', () => {
    const line = toReplayLogLine(event(ReplayEventKind.ObjectRotate, { rotate: { from: 0, to: 90.2 } }), names);
    expect(line.params['angle']).toBe(90);
  });

  it('writes locking and unlocking as separate lines', () => {
    expect(toReplayLogLine(event(ReplayEventKind.ObjectLock, { locked: true }), names).key).toBe(
      'feature.replay.line.lock'
    );
    expect(toReplayLogLine(event(ReplayEventKind.ObjectLock, { locked: false }), names).key).toBe(
      'feature.replay.line.unlock'
    );
  });

  it('writes the effects laid on a piece’s picture changing as a line of its own, naming the piece', () => {
    const line = toReplayLogLine(event(ReplayEventKind.ObjectLook, { from: '', to: 'blink:flash/green' }), names);

    expect(line).toMatchObject({ key: 'feature.replay.line.look', params: { actor: 'アリス', target: '盗賊' } });
  });

  it('writes a change of owner as their name', () => {
    const line = toReplayLogLine(event(ReplayEventKind.ObjectOwner, { from: '', to: 'bob' }), names);
    expect(line.params['owner']).toBe('ボブ');
  });

  it('writes a marker as a heading', () => {
    const line = toReplayLogLine(event(ReplayEventKind.Marker, { label: '第二幕' }, { targetId: undefined }), names);
    expect(line.key).toBe('feature.replay.line.marker');
    expect(line.params['label']).toBe('第二幕');
  });

  it('writes an effect as its name and its targets', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.EffectCast, { caster: '', targets: ['c1'] }, { targetId: 'preset-fire' }),
      { ...names, targetName: (id) => ({ c1: '盗賊', 'preset-fire': '火炎' })[id] ?? '' }
    );
    expect(line.key).toBe('feature.replay.line.effectOn');
    expect(line.params['effect']).toBe('火炎');
    expect(line.params['targets']).toBe('盗賊');
  });

  it('writes an effect with a caster as cast by them', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.EffectCast, { caster: 'c1', targets: ['c2', 'c3'] }, { targetId: 'preset-fire' }),
      { ...names, targetName: (id) => ({ c1: '術者', c2: '敵A', c3: '敵B', 'preset-fire': '火炎' })[id] ?? '' }
    );
    expect(line.key).toBe('feature.replay.line.effectFrom');
    expect(line.params['caster']).toBe('術者');
    expect(line.lists?.['targets']).toEqual(['敵A', '敵B']);
  });

  it('writes one whose target is unknown all the same', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.EffectCast, { caster: '', targets: [] }, { targetId: 'preset-fire' }),
      { ...names, targetName: (id) => (id === 'preset-fire' ? '火炎' : '') }
    );
    expect(line.key).toBe('feature.replay.line.effect');
    expect(line.params['effect']).toBe('火炎');
  });

  it('marks a hidden event as hidden', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.ChatMessage, { text: 'ないしょ' }, { visibility: { kind: 'direct', to: ['bob'] } }),
      names
    );
    expect(line.isSecret).toBe(true);
  });

  it('does not fall over on a kind it does not know', () => {
    const line = toReplayLogLine(event('object.unknown' as ReplayEventKind, {}), names);
    expect(line.key).toBe('feature.replay.line.update');
    expect(line.icon).toBe('radio_button_unchecked');
  });
});

describe('reading a line in the reader’s language', () => {
  const words: Record<string, string> = {
    'common.chat.logClearedBy': '{{user}}さんがログを消しました',
    'feature.role.gm': 'ゲームマスター',
    'feature.replay.face.back': '裏',
  };
  const t = (key: string, params: Record<string, unknown> = {}): string =>
    (words[key] ?? key).replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(params[name] ?? ''));

  it('decodes a notice the tool packed for translation', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.ChatMessage, { name: 'System', text: '@i18n:common.chat.logClearedBy:{"user":"GM"}' }),
      names
    );

    expect(replayLineParams(line, t, 'ja')['text']).toBe('GMさんがログを消しました');
  });

  it('names a role rather than showing its code', () => {
    const line = toReplayLogLine(event(ReplayEventKind.PeerRoleChange, { role: 'gm' }), names);

    expect(replayLineParams(line, t, 'ja')['role']).toBe('ゲームマスター');
  });

  it('names the side a card or coin was turned to, and leaves a die’s number as it is', () => {
    const card = toReplayLogLine(event(ReplayEventKind.ObjectFace, { from: 0, to: 1 }), names);
    const die = toReplayLogLine(event(ReplayEventKind.ObjectFace, { to: '1' }), names);

    expect(replayLineParams(card, t, 'ja')['face']).toBe('裏');
    expect(replayLineParams(die, t, 'ja')['face']).toBe('1');
  });

  it('joins the targets of an effect the way the language joins a list', () => {
    const line = toReplayLogLine(
      event(ReplayEventKind.EffectCast, { targets: ['c1', 'd1'] }, { targetId: 'preset' }),
      names
    );

    expect(replayLineParams(line, t, 'ja')['targets']).toBe('盗賊、ダイス');
    expect(replayLineParams(line, t, 'en')['targets']).toBe('盗賊 and ダイス');
  });

  it('renders the whole line with those parameters', () => {
    const line = toReplayLogLine(event(ReplayEventKind.PeerRoleChange, { role: 'gm' }), names);

    const t = (key: string, params?: Record<string, unknown>): string =>
      params ? `${key}:${String(params['role'])}` : key;

    expect(renderReplayLogLine(line, t, 'ja')).toBe('feature.replay.line.role:feature.role.gm');
  });
});
