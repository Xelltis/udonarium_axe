import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { ReplayBoardScene } from '@axe/domain/replay/replay-board-view';
import type { ReplayVideoSegment } from '@axe/domain/replay/video/replay-video-timeline';
import { packBoards } from '@axe/domain/replay/watch/watch-boards';
import { WATCH_BOARDS_NAME, WATCH_FILE_KIND, WATCH_HEAD_NAME } from '@axe/domain/replay/watch/watch-file';
import { WatchPageComponent } from '@axe/features/watch/watch-page/watch-page.component';
import { BorrowedGlobals } from '@axe/testing/borrowed-globals';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';
import { strToU8, zipSync } from 'fflate';

const FILE = 'https://a.example/port.axe-watch.zip';

const moment = { boardFrom: 0, boardTo: 0, chapter: '', background: '', focus: [] };

function segmentsOf(lineAt: number): ReplayVideoSegment[] {
  return [
    { ...moment, kind: 'chapter', seq: 1, startMs: 0, durationMs: lineAt, title: '霧の港', subtitle: '' },
    {
      ...moment,
      kind: 'line',
      seq: 2,
      startMs: lineAt,
      durationMs: 2000,
      mode: 'speech',
      speaker: 'PL1',
      color: '',
      portrait: '',
      portraitEffects: '',
      pages: [{ lines: ['扉は', '開いている'], startMs: 0, durationMs: 2000 }],
      stage: [],
    },
    {
      ...moment,
      kind: 'dice',
      seq: 3,
      startMs: lineAt + 2000,
      durationMs: 3000,
      speaker: 'PL1',
      color: '',
      portrait: '',
      portraitEffects: '',
      comment: '1d100',
      steps: ['(1D100)'],
      result: '42',
      outcome: 'none',
      isSecret: false,
      stage: [],
    },
  ] as unknown as ReplayVideoSegment[];
}

function replay(): Uint8Array<ArrayBuffer> {
  const json = (value: unknown) => strToU8(JSON.stringify(value));
  const look = (lineAt: number) =>
    json({ segments: segmentsOf(lineAt), totalMs: lineAt + 5000, sound: { effects: [], music: [] } });
  const looks = ['novel', 'tabletop'].flatMap((style) =>
    ['wide', 'upright'].map((way) => ({ style, way, entry: `look-${style}-${way}.json` }))
  );
  const head = {
    kind: WATCH_FILE_KIND,
    version: 1,
    title: '第一夜',
    startedAt: 0,
    lang: 'ja',
    looks,
    images: {},
    sounds: {},
  };
  return zipSync({
    [WATCH_HEAD_NAME]: json(head),
    ...Object.fromEntries(looks.map(({ style, entry }) => [entry, look(style === 'novel' ? 1000 : 4000)])),
    [WATCH_BOARDS_NAME]: json(packBoards(new Map<number, ReplayBoardScene | null>([[0, null]]))),
  }) as Uint8Array<ArrayBuffer>;
}

describe('WatchPageComponent', () => {
  const borrowed = new BorrowedGlobals();
  const asked = vi.fn<typeof fetch>();
  let fixture: ComponentFixture<WatchPageComponent>;

  beforeEach(() => {
    asked.mockReset();
    asked.mockImplementation(async (address) =>
      String(address) === FILE ? new Response(replay()) : new Response('', { status: 404 })
    );
    borrowed.lend('fetch', asked);
    TestBed.configureTestingModule({ imports: [WatchPageComponent], providers: [...TEST_PROVIDERS] });
  });
  afterEach(() => {
    fixture.destroy();
    borrowed.giveBack();
    location.hash = '';
  });

  const at = <T extends HTMLElement>(id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${id}"]`);
  const askedFor = () =>
    asked.mock.calls.map(([address]) => String(address)).filter((address) => /^https/.test(address));

  function open(hash: string): void {
    location.hash = hash;
    fixture = TestBed.createComponent(WatchPageComponent);
    fixture.detectChanges();
  }

  async function show(): Promise<void> {
    open(`#watch?u=${encodeURIComponent(FILE)}`);
    at('watch-show')!.click();
    await waitFor(() => {
      fixture.detectChanges();
      return at('watch-canvas') !== null || at('watch-problem') !== null;
    });
  }

  function seek(ms: number): void {
    const time = at<HTMLInputElement>('watch-time')!;
    time.valueAsNumber = ms;
    time.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('says where it would read from, and asks nothing of it until told to', () => {
    open(`#watch?u=${encodeURIComponent(FILE)}`);
    expect(fixture.nativeElement.textContent).toContain('a.example');
    expect(askedFor()).toEqual([]);
  });

  it('shows the replay once told to, in the looks it was laid out in', async () => {
    await show();
    expect(askedFor()).toEqual([FILE]);
    expect(at('watch-canvas')!.getAttribute('aria-label')).toBe('第一夜');
    expect(at('watch-clock')!.textContent).toBe('0:00 / 0:06');
    expect(at('watch-style-novel')!.getAttribute('aria-pressed')).toBe('true');
    expect(at('watch-sound')).toBeNull();
  });

  it('lays a button over the picture to begin it by, and nothing over it once it was begun', async () => {
    await show();
    at('watch-play')!.click();
    fixture.detectChanges();
    expect(at('watch-play')).toBeNull();
    seek(1500);
    at('watch-toggle')!.click();
    fixture.detectChanges();
    expect(at('watch-toggle')!.textContent).toContain('play_arrow');
    expect(at('watch-play')).toBeNull();
  });

  it('goes on from the same moment in another look, though it comes at another time there', async () => {
    await show();
    seek(1500);
    at('watch-style-tabletop')!.click();
    fixture.detectChanges();
    expect(at<HTMLInputElement>('watch-time')!.value).toBe('4000');
  });

  it('goes to a mark put in the recording', async () => {
    await show();
    seek(2500);
    at('watch-marks-toggle')!.click();
    fixture.detectChanges();
    at('watch-marks')!.querySelector('button')!.click();
    fixture.detectChanges();
    expect(at('watch-clock')!.textContent).toBe('0:00 / 0:06');
    expect(at('watch-marks')).toBeNull();
  });

  it('tells what is said and rolled to whoever has it read out, while it plays', async () => {
    await show();
    seek(1200);
    expect(at('watch-said')!.textContent).toBe('');
    at('watch-toggle')!.click();
    fixture.detectChanges();
    expect(at('watch-said')!.textContent).toBe('PL1: 扉は開いている');
    seek(3300);
    expect(at('watch-said')!.textContent).toBe('PL1: 1d100 42');
  });

  it('is worked by the keys, those on a button being the button’s own', async () => {
    await show();
    const press = (key: string, target: EventTarget = document.body) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      fixture.detectChanges();
    };
    press('ArrowRight');
    expect(at('watch-clock')!.textContent).toBe('0:05 / 0:06');
    press('ArrowLeft');
    expect(at('watch-clock')!.textContent).toBe('0:00 / 0:06');
    const isPlaying = () => at('watch-toggle')!.textContent!.includes('pause');
    press(' ', at('watch-full')!);
    expect(isPlaying()).toBe(false);
    press(' ');
    expect(isPlaying()).toBe(true);
  });

  it('says why nothing can be shown', async () => {
    open('#watch?u=nonsense');
    expect(at('watch-show')).toBeNull();
    const unusable = at('watch-problem')!.textContent;
    fixture.destroy();

    asked.mockImplementation(async () => new Response('', { status: 404 }));
    await show();
    expect(at('watch-problem')!.textContent).toContain('a.example');
    expect(at('watch-problem')!.textContent).not.toBe(unusable);
    fixture.destroy();

    open(`#watch?u=${encodeURIComponent('https://github.com/a/b/releases/download/v1/port.axe-watch.zip')}`);
    expect(at('watch-show')).toBeNull();
    expect(at('watch-problem')!.textContent).toContain('GitHub');
  });
});
