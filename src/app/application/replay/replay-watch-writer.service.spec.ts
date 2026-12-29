import { TestBed } from '@angular/core/testing';
import { ReplayFontLoader } from '@axe/application/replay/replay-font-loader.service';
import { ReplayLibraryService } from '@axe/application/replay/replay-library.service';
import type { ReplayVideoRecording } from '@axe/application/replay/replay-video-studio.service';
import { ReplayWatchWriterService, type WatchChoice } from '@axe/application/replay/replay-watch-writer.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import {
  GM_ONLY_VISIBILITY,
  PLAYERS_VISIBILITY,
  PUBLIC_VISIBILITY,
  type ReplayEvent,
  ReplayEventKind,
  type ReplayVisibility,
} from '@axe/domain/replay/replay-event';
import { ReplayVideoPacing } from '@axe/domain/replay/video/replay-video-timeline';
import { readWatchHead, WATCH_BOARDS_NAME, WATCH_HEAD_NAME } from '@axe/domain/replay/watch/watch-file';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { strFromU8, unzipSync } from 'fflate';

let seq = 0;

function say(name: string, text: string, visibility: ReplayVisibility = PUBLIC_VISIBILITY, more = {}): ReplayEvent {
  seq += 1;
  return {
    seq,
    at: seq * 1000,
    t: seq * 1000,
    kind: ReplayEventKind.ChatMessage,
    actorId: `user-${name}`,
    detail: { text, name, from: `user-${name}`, tabIdentifier: 'main', imageIdentifier: 'face', ...more },
    visibility,
  };
}

const choice: WatchChoice = {
  settings: { lang: 'ja', pacing: ReplayVideoPacing.Reading, readingSpeed: 1, tabs: null, withOpening: true },
  withSound: false,
  renames: [],
};

describe('ReplayWatchWriterService', () => {
  let writer: ReplayWatchWriterService;

  beforeEach(() => {
    seq = 0;
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: ReplayLibraryService, useValue: { keyframeBefore: vi.fn().mockResolvedValue(null) } },
        { provide: ReplayFontLoader, useValue: { load: vi.fn().mockResolvedValue(true) } },
      ],
    });
    writer = TestBed.inject(ReplayWatchWriterService);
    const face = { blob: new Blob(['face'], { type: 'image/png' }), url: '' };
    vi.spyOn(TestBed.inject(ImageStorage), 'get').mockImplementation(
      (identifier) => (identifier === 'face' ? face : null) as ReturnType<ImageStorage['get']>
    );
  });

  async function write(events: ReplayEvent[], more: Partial<WatchChoice> = {}) {
    const recording: ReplayVideoRecording = {
      id: 1,
      roomName: '霧の港',
      startedAt: 0,
      manifest: null,
      events,
      userId: 'user-アキラ',
    };
    const shares: number[] = [];
    const blob = await writer.write(recording, { ...choice, ...more }, (share) => shares.push(share));
    const entries = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const told = Object.entries(entries)
      .filter(([name]) => name.endsWith('.json'))
      .map(([, bytes]) => strFromU8(bytes))
      .join('\n');
    return {
      names: Object.keys(entries),
      told,
      shares,
      head: readWatchHead(JSON.parse(strFromU8(entries[WATCH_HEAD_NAME]))),
    };
  }

  it('puts what a reader needs first, first, and the pictures after', async () => {
    const { names, head, shares } = await write([say('アキラ', '扉は開いている')]);

    expect(names[0]).toBe(WATCH_HEAD_NAME);
    expect(names.slice(1, 5).every((name) => name.startsWith('look-'))).toBe(true);
    expect(names[5]).toBe(WATCH_BOARDS_NAME);
    expect(names.slice(6)).toEqual(['images/0.png']);
    expect(head).toMatchObject({ title: '霧の港', images: { face: 'images/0.png' } });
    expect(shares.at(-1)).toBe(1);
    expect(shares).toEqual([...shares].sort((a, b) => a - b));
  });

  it('holds nothing kept from the guests of the table, whoever writes it', async () => {
    const { told } = await write([
      say('アキラ', '扉は開いている'),
      say('アキラ', '黒幕は執事', GM_ONLY_VISIBILITY as ReplayVisibility),
      say('アキラ', '合言葉は月', { kind: 'direct', to: ['user-アキラ', 'user-ミナ'] }),
      say('アキラ', '次の宿はどうする', PLAYERS_VISIBILITY),
    ]);

    expect(told).toContain('扉は開いている');
    for (const kept of ['黒幕は執事', '合言葉は月', '次の宿はどうする']) expect(told).not.toContain(kept);
    expect(told).not.toContain('user-アキラ');
  });

  it('tells a name as another over a line and within it, even where the line is broken in the middle of it', async () => {
    const lines = Array.from({ length: 40 }, (_, at) => say('アキラ', `${'あ'.repeat(at)}アキラが行く`));
    const { told } = await write(lines, { renames: [{ from: 'アキラ', to: 'PL1' }] });

    const spoken = [...told.matchAll(/"lines":(\[[^\]]*\])/g)].map(([, one]) => (JSON.parse(one) as string[]).join(''));
    expect(spoken.length).toBeGreaterThan(100);
    expect(spoken.join('\n')).not.toContain('アキラ');
    expect(told).toContain('"speaker":"PL1"');
    expect(told).not.toContain('"speaker":"アキラ"');
  });
});
