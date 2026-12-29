import type { ReplayBoardScene } from '@axe/domain/replay/replay-board-view';
import { packBoards } from '@axe/domain/replay/watch/watch-boards';
import { WATCH_BOARDS_NAME, WATCH_FILE_KIND, WATCH_HEAD_NAME } from '@axe/domain/replay/watch/watch-file';
import { WatchReader, WatchReadError } from '@axe/features/watch/watch-reader';
import { strToU8, zipSync } from 'fflate';

const head = {
  kind: WATCH_FILE_KIND,
  version: 1,
  title: '霧の港',
  startedAt: 0,
  lang: 'ja',
  looks: [{ style: 'novel', way: 'wide', entry: 'look.json' }],
  images: { face: 'images/0.webp', lost: 'images/1.webp' },
  sounds: { bell: 'sounds/0.mpeg' },
};

function zipOf(first: unknown = head): Uint8Array {
  const json = (value: unknown) => strToU8(JSON.stringify(value));
  return zipSync(
    {
      [WATCH_HEAD_NAME]: json(first),
      'look.json': json({ segments: [], totalMs: 9, sound: { effects: [], music: [] } }),
      [WATCH_BOARDS_NAME]: json(packBoards(new Map<number, ReplayBoardScene | null>([[0, null]]))),
      'images/0.webp': strToU8('face'),
      'sounds/0.mpeg': strToU8('bell'),
    },
    { level: 0 }
  );
}

/** Where the pictures begin in the file, everything it is laid out by standing before them. */
function picturesIn(zip: Uint8Array): number {
  const said = new TextDecoder('latin1').decode(zip);
  return said.indexOf('images/0.webp', said.indexOf(WATCH_BOARDS_NAME));
}

describe('WatchReader', () => {
  it('is laid out before its pictures are here, and gives each as it comes', async () => {
    const zip = zipOf();
    const picturesAt = picturesIn(zip);
    const reader = new WatchReader();
    reader.push(zip.slice(0, picturesAt));
    await reader.whenLaidOut;
    expect(reader.head?.title).toBe('霧の港');
    expect(reader.looks.get('look.json')?.totalMs).toBe(9);
    expect([...reader.boards.keys()]).toEqual([0]);

    const face = reader.image('face');
    reader.push(zip.slice(picturesAt));
    reader.end();
    expect(await (await face)?.text()).toBe('face');
    expect((await face)?.type).toBe('image/webp');
    expect((await reader.sound('bell'))?.type).toBe('audio/mpeg');
  });

  it('gives nothing for a picture the file turns out not to hold, or never named', async () => {
    const reader = new WatchReader();
    const zip = zipOf();
    reader.push(zip.slice(0, picturesIn(zip)));
    const lost = reader.image('lost');
    reader.push(zip.slice(picturesIn(zip)));
    reader.end();
    expect(await lost).toBeNull();
    expect(await reader.image('nobody')).toBeNull();
  });

  it('tells a file of a later app from one that holds no replay', async () => {
    for (const [first, problem] of [
      [{ ...head, version: 99 }, 'newer'],
      [{ kind: 'something else' }, 'none'],
    ] as const) {
      const reader = new WatchReader();
      expect(() => reader.push(zipOf(first))).toThrow(WatchReadError);
      await expect(reader.whenLaidOut).rejects.toMatchObject({ problem });
    }
  });

  it('says so of what is no zip at all', async () => {
    const reader = new WatchReader();
    reader.push(strToU8('<!doctype html><p>not here'));
    expect(() => reader.end()).toThrow(WatchReadError);
    await expect(reader.whenLaidOut).rejects.toMatchObject({ problem: 'none' });
  });

  it('tells a file cut short from one that holds no replay', async () => {
    const reader = new WatchReader();
    const zip = zipOf();
    const boardsAt = new TextDecoder('latin1').decode(zip).indexOf(WATCH_BOARDS_NAME);
    reader.push(zip.slice(0, boardsAt + WATCH_BOARDS_NAME.length + 4));
    expect(() => reader.end()).toThrow();
    await expect(reader.whenLaidOut).rejects.not.toBeInstanceOf(WatchReadError);
  });

  it('is given up on for the reason it stopped coming, and waits for nothing more of it', async () => {
    const reader = new WatchReader();
    const zip = zipOf();
    reader.push(zip.slice(0, picturesIn(zip)));
    const face = reader.image('face');
    reader.giveUp(new Error('the line was lost'));
    expect(await face).toBeNull();
    await expect(reader.whenLaidOut).resolves.toBeUndefined();
  });
});
