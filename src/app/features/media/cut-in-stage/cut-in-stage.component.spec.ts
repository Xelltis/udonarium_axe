import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShownPictureUrls } from '@axe/application/media/shown-picture-urls';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { chatFontWanted$ } from '@axe/core/event/domain-events';
import { blobMoves } from '@axe/core/storage/animated-image';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { encodeCutInTracks } from '@axe/domain/media/cut-in-keyframe';
import { CutInLayer } from '@axe/domain/media/cut-in-layer';
import { writeLetterDetail } from '@axe/domain/media/cut-in-letter-detail';
import { letterGlyphAt, scrambleSeedOf } from '@axe/domain/media/cut-in-letter-glyph';
import { letterFrames, letterSpecOf } from '@axe/domain/media/cut-in-letter-motion';
import { CutInScene } from '@axe/domain/media/cut-in-scene';
import { CutInStageComponent } from '@axe/features/media/cut-in-stage/cut-in-stage.component';
import { movingPngBlob } from '@axe/testing/moving-picture-blob';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('CutInStageComponent', () => {
  let fixture: ComponentFixture<CutInStageComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [CutInStageComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    // Each test says for itself whether the browser can animate, by calling stubAnimate or
    // not. Taken away here as well as afterwards, since the one that runs first would
    // otherwise be the only one to meet a browser that can.
    Reflect.deleteProperty(Element.prototype, 'animate');
    fixture = TestBed.createComponent(CutInStageComponent);
  });

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'animate');
  });

  function makeScene(durationMs = 1000): CutInScene {
    const scene = new CutInScene();
    scene.initialize();
    scene.cutInIdentifier = 'cut-1';
    scene.durationMs = durationMs;
    return scene;
  }

  function addLayer(scene: CutInScene, fields: Partial<CutInLayer> = {}): CutInLayer {
    const layer = new CutInLayer();
    layer.initialize();
    Object.assign(layer, fields);
    scene.appendChild(layer);
    return layer;
  }

  function show(scene: CutInScene | null, playing = true, playheadMs = 0, startOffsetMs = 0): void {
    fixture.componentRef.setInput('scene', scene);
    fixture.componentRef.setInput('sceneWidth', 640);
    fixture.componentRef.setInput('sceneHeight', 360);
    fixture.componentRef.setInput('playing', playing);
    fixture.componentRef.setInput('playheadMs', playheadMs);
    fixture.componentRef.setInput('startOffsetMs', startOffsetMs);
    fixture.detectChanges();
  }

  describe('the fonts that come with the tool', () => {
    it('fetches one a text layer is set in before drawing it', () => {
      const asked: string[] = [];
      const stop = chatFontWanted$.subscribe((font) => asked.push(font));
      const scene = makeScene();
      addLayer(scene, { kind: 'text', text: '血', fontFamily: '"Chidare Mincho", serif' });
      addLayer(scene, { kind: 'text', text: 'a', fontFamily: '"Yu Gothic", sans-serif' });
      show(scene);
      stop();

      expect(asked).toEqual(['blood']);
    });

    it('fetches none for lettering in the screen’s own fonts, nor for a picture', () => {
      const asked: string[] = [];
      const stop = chatFontWanted$.subscribe((font) => asked.push(font));
      const scene = makeScene();
      addLayer(scene, { kind: 'text', text: 'a', fontFamily: '' });
      addLayer(scene, { kind: 'image', fontFamily: '"Chidare Mincho", serif' });
      show(scene);
      stop();

      expect(asked).toEqual([]);
    });
  });

  function layerElements(): HTMLElement[] {
    return [...fixture.nativeElement.querySelectorAll('.origin-top-left > div')] as HTMLElement[];
  }

  /**
   * Lets the browser animate, with animations that, as a browser's do, say they ended only once
   * they are: canceling one is what rejects its `finished`.
   */
  function stubAnimate(): ReturnType<typeof vi.fn> {
    const animate = vi.fn(() => {
      let abort!: (reason: unknown) => void;
      const finished = new Promise<never>((_, reject) => (abort = reject));
      return {
        cancel: vi.fn(() => abort(new DOMException('The animation was canceled.', 'AbortError'))),
        pause: vi.fn(),
        play: vi.fn(),
        currentTime: 0,
        finished,
      };
    });
    Object.defineProperty(Element.prototype, 'animate', { value: animate, configurable: true, writable: true });
    return animate;
  }

  it('draws nothing without a scene', () => {
    show(null);

    expect(layerElements()).toHaveLength(0);
  });

  it('draws one element for each layer', () => {
    const scene = makeScene();
    addLayer(scene, { name: '背景' });
    addLayer(scene, { name: '立ち絵' });

    show(scene);

    expect(layerElements()).toHaveLength(2);
  });

  it('leaves out a layer that is hidden', () => {
    const scene = makeScene();
    addLayer(scene);
    addLayer(scene, { hidden: true });

    show(scene);

    expect(layerElements()).toHaveLength(1);
  });

  it('gives each layer its box and the point it turns around', () => {
    const scene = makeScene();
    addLayer(scene, { width: 200, height: 100, anchorX: 0, anchorY: 1 });

    show(scene);

    const element = layerElements()[0];
    expect(element.style.width).toBe('200px');
    expect(element.style.height).toBe('100px');
    expect(element.style.transformOrigin).toBe('0% 100%');
  });

  it('hands the keyframes and the length of the scene to the browser', () => {
    const animate = stubAnimate();
    const scene = makeScene(2500);
    addLayer(scene, {
      tracks: encodeCutInTracks({
        x: [
          { t: 0, v: -400, e: 'linear' },
          { t: 1000, v: 0 },
        ],
      }),
    });

    show(scene);

    expect(animate).toHaveBeenCalledTimes(1);
    const [frames, options] = animate.mock.calls[0] as [
      { offset: number; transform: string }[],
      KeyframeAnimationOptions,
    ];
    expect(options).toEqual({ duration: 2500, fill: 'both', iterations: 1 });
    expect(frames[0].transform).toContain('translate(-400px');
    expect(frames[frames.length - 1].offset).toBe(1);
  });

  it('runs a looping scene without end', () => {
    const animate = stubAnimate();
    const scene = makeScene();
    scene.sceneLoop = true;
    addLayer(scene);

    show(scene);

    const [, options] = animate.mock.calls[0] as [unknown, KeyframeAnimationOptions];
    expect(options.iterations).toBe(Infinity);
  });

  it('starts a replicated scene at the shared playback offset', () => {
    const animate = stubAnimate();
    const scene = makeScene();
    addLayer(scene);

    show(scene, true, 0, 125);

    const [, options] = animate.mock.calls[0] as [unknown, KeyframeAnimationOptions];
    expect(options.delay).toBe(-125);
  });

  it('holds the animation at the scrubber rather than playing it', () => {
    const animate = stubAnimate();
    const scene = makeScene();
    addLayer(scene);

    show(scene, false, 600);

    const handle = animate.mock.results[0].value as { pause: ReturnType<typeof vi.fn>; currentTime: number };
    expect(handle.pause).toHaveBeenCalled();
    expect(handle.currentTime).toBe(600);
  });

  it('paints one moment where the browser cannot animate', () => {
    const scene = makeScene(1000);
    addLayer(scene, {
      tracks: encodeCutInTracks({
        x: [
          { t: 0, v: 0, e: 'linear' },
          { t: 1000, v: 100 },
        ],
      }),
    });

    show(scene, false, 500);

    expect(layerElements()[0].style.transform).toContain('translate(50px');
  });

  it('cuts a layer down to the outline it was given', () => {
    const scene = makeScene();
    addLayer(scene, { clip: 'slant' });
    addLayer(scene, { clip: 'none' });

    show(scene);

    const [cut, whole] = layerElements();
    expect(cut.style.clipPath).toContain('polygon(');
    expect(whole.style.clipPath).toBe('');
  });

  it('draws a layer whole under an outline it does not know', () => {
    const scene = makeScene();
    addLayer(scene, { clip: 'trapezoid' as never });

    show(scene);

    expect(layerElements()[0].style.clipPath).toBe('');
  });

  it('leans a layer the way it was told to', () => {
    const scene = makeScene();
    addLayer(scene, { skewXDeg: 20 });

    show(scene, false, 0);

    expect(layerElements()[0].style.transform).toContain('skew(20deg');
  });

  it('lets a layer in a part at a time when it is told to', () => {
    const scene = makeScene();
    addLayer(scene, { wipeShape: 'chevronRight', wipe: 0.4 });

    show(scene, false, 0);

    const wipe = fixture.nativeElement.querySelector('.origin-top-left > div > div') as HTMLElement;
    expect(wipe.style.clipPath).toContain('polygon(');
    expect(wipe.style.clipPath).toContain('40%');
  });

  it('lets a layer be taken away as well as let in, on an outline of its own', () => {
    const scene = makeScene();
    addLayer(scene, { wipeShape: 'chevronRight', wipe: 1, crumbleShape: 'crumbleLeft', crumble: 0.6 });

    show(scene, false, 0);

    const wipe = fixture.nativeElement.querySelector('.origin-top-left > div > div') as HTMLElement;
    const crumble = fixture.nativeElement.querySelector('.origin-top-left > div > div > div') as HTMLElement;
    expect(wipe.style.clipPath).toContain('polygon(');
    expect(crumble.style.clipPath).toContain('polygon(');
    expect(crumble.style.clipPath).not.toBe(wipe.style.clipPath);
  });

  it('leaves a layer whole where it has no wipe', () => {
    const scene = makeScene();
    addLayer(scene);

    show(scene, false, 0);

    const wipe = fixture.nativeElement.querySelector('.origin-top-left > div > div') as HTMLElement;
    expect(wipe.style.clipPath).toBe('');
  });

  it('sets a text layer downwards when it is told to', () => {
    const scene = makeScene();
    addLayer(scene, { kind: 'text', text: 'ブチッ', vertical: true, letterSpacingPx: -10 });

    show(scene, false, 0);

    const words = fixture.nativeElement.querySelector('.whitespace-pre-wrap') as HTMLElement;
    expect(words.style.writingMode).toBe('vertical-rl');
    expect(words.style.textOrientation).toBe('upright');
    expect(words.style.letterSpacing).toBe('-10px');
  });

  it('writes a text layer as it was typed, with nothing before or after it', () => {
    const scene = makeScene();
    addLayer(scene, { kind: 'text', text: 'ドン\nッ！' });

    show(scene, false, 0);

    const words = fixture.nativeElement.querySelector('.whitespace-pre-wrap') as HTMLElement;
    expect(words.textContent).toBe('ドン\nッ！');
  });

  it('draws a layer whose letters come on one at a time a letter to a span, each on the layer\u2019s clock', () => {
    const animate = stubAnimate();
    const scene = makeScene(2000);
    addLayer(scene, { kind: 'text', text: 'いく\nぞ', letterMotion: 'fade', letterStaggerMs: 100, startMs: 500 });

    show(scene, false, 700);

    const letters = [...fixture.nativeElement.querySelectorAll('[data-letter-rank]')] as HTMLElement[];
    expect(letters.map((letter) => [letter.textContent, letter.dataset['letterRank']])).toEqual([
      ['い', '0'],
      ['く', '1'],
      ['ぞ', '2'],
    ]);
    expect(fixture.nativeElement.querySelectorAll('.whitespace-pre-wrap br')).toHaveLength(1);

    const letterCalls = animate.mock.calls.filter((_, at) => animate.mock.contexts[at] instanceof HTMLSpanElement);
    expect(letterCalls).toHaveLength(3);
    const [frames, options] = letterCalls[1] as [{ offset: number; opacity: number }[], KeyframeAnimationOptions];
    expect(options.duration).toBe(2000);
    expect(frames.find((frame) => frame.offset === 600 / 2000)!.opacity).toBe(0);

    const handles = animate.mock.results.map(
      (result) => result.value as { pause: ReturnType<typeof vi.fn>; currentTime: number }
    );
    expect(handles.every((handle) => handle.pause.mock.calls.length > 0 && handle.currentTime === 700)).toBe(true);
  });

  it('writes a layer with a motion this version does not know as it was typed', () => {
    const scene = makeScene();
    addLayer(scene, { kind: 'text', text: 'ドン', letterMotion: 'from-a-newer-version' });

    show(scene, false, 0);

    expect(fixture.nativeElement.querySelector('[data-letter-rank]')).toBeNull();
    expect((fixture.nativeElement.querySelector('.whitespace-pre-wrap') as HTMLElement).textContent).toBe('ドン');
  });

  describe('letters set finer', () => {
    function letterSpans(): HTMLElement[] {
      return [...fixture.nativeElement.querySelectorAll('[data-letter-rank]')] as HTMLElement[];
    }

    it('hands the browser each letter’s keyframes for the letters it drew, over the layer’s time on screen, as the video reads them', () => {
      const animate = stubAnimate();
      const scene = makeScene(2000);
      const layer = addLayer(scene, {
        kind: 'text',
        text: 'いくぞ',
        letterMotion: 'pop',
        startMs: 200,
        endMs: 1600,
        fontSizePx: 40,
        letterDetail: writeLetterDetail('', { order: 'center', dir: 'left', exit: 'back', tilt: 10 }),
      });

      show(scene);

      const letterCalls = animate.mock.calls.filter((_, at) => animate.mock.contexts[at] instanceof HTMLSpanElement);
      const run = { spec: letterSpecOf(layer), count: 3, sizePx: 40, onScreenMs: 1400 };
      expect(letterCalls.map(([frames]) => frames)).toEqual(
        [0, 1, 2].map((index) => letterFrames(run, index, { startMs: 200, endMs: 1600 }, 2000))
      );
    });

    it('draws a layer whose letters only lean a letter at a time, leaning where nothing may move', () => {
      const scene = makeScene();
      addLayer(scene, { kind: 'text', text: 'ドン', letterDetail: writeLetterDetail('', { tilt: 20 }) });

      show(scene);

      expect(letterSpans().map((letter) => letter.style.transform)).toEqual([
        'translate(0px, 0px) rotate(-20deg) scale(1)',
        'translate(0px, 0px) rotate(20deg) scale(1)',
      ]);
    });

    it('shows every letter whole and sharp on a playing screen where nothing may move', () => {
      const scene = makeScene();
      addLayer(scene, { kind: 'text', text: 'ドン', letterMotion: 'custom' });

      show(scene);

      expect(letterSpans().map((letter) => [letter.style.opacity, letter.style.filter])).toEqual([
        ['1', ''],
        ['1', ''],
      ]);
    });

    it('stands each letter as it stands at the playhead in a preview where nothing may move', () => {
      const scene = makeScene(2000);
      addLayer(scene, { kind: 'text', text: 'ドン', letterMotion: 'custom', fontSizePx: 40 });

      show(scene, false, 0);
      const [first] = letterSpans();
      expect(first.style.transform).toBe('translate(0px, -120px) rotate(-90deg) scale(3)');
      expect(first.style.opacity).toBe('0');
      expect(first.style.filter).toBe('blur(6px)');

      fixture.componentRef.setInput('playheadMs', 1500);
      fixture.detectChanges();
      expect(first.style.transform).toBe('translate(0px, 0px) rotate(0deg) scale(1)');
      expect(first.style.opacity).toBe('1');
      expect(first.style.filter).toBe('');
    });

    it('draws words holding letters written right to left whole, however their letters were told to move', () => {
      const scene = makeScene();
      addLayer(scene, { kind: 'text', text: 'שלום', letterMotion: 'pop' });

      show(scene, false, 0);

      expect(letterSpans()).toHaveLength(0);
      expect((fixture.nativeElement.querySelector('.whitespace-pre-wrap') as HTMLElement).textContent).toBe('שלום');
    });

    it('draws words of more letters than it may move whole', () => {
      const scene = makeScene();
      addLayer(scene, { kind: 'text', text: 'あ'.repeat(1001), letterMotion: 'pop' });

      show(scene, false, 0);

      expect(letterSpans()).toHaveLength(0);
    });
  });

  describe('decoding letters', () => {
    const WORDS = 'ACCESS 許可';

    function letterSpans(): HTMLElement[] {
      return [...fixture.nativeElement.querySelectorAll('[data-letter-rank]')] as HTMLElement[];
    }

    /** What each letter shows: the glyph over it where one is written, else its own letter. */
    function shown(): string[] {
      return letterSpans().map(
        (letter) => letter.lastElementChild!.textContent || letter.firstElementChild!.textContent!
      );
    }

    function decodingLayer(scene: CutInScene, fields: Partial<CutInLayer> = {}): CutInLayer {
      return addLayer(scene, {
        kind: 'text',
        text: WORDS,
        letterMotion: 'decode',
        letterStaggerMs: 80,
        letterDurationMs: 400,
        startMs: 200,
        ...fields,
      });
    }

    function glyphsAt(layer: CutInLayer, sinceMs: number): string[] {
      const run = { spec: letterSpecOf(layer), count: 9, sizePx: layer.fontSizePx, onScreenMs: 1800 };
      return [...WORDS].map((letter, index) => letterGlyphAt(run, scrambleSeedOf(WORDS), index, letter, sinceMs));
    }

    it('shows each letter at the playhead as it decodes, its own letter keeping its place under the glyph', () => {
      const scene = makeScene(2000);
      const layer = decodingLayer(scene);

      show(scene, false, 200 + 450);

      expect(letterSpans()).toHaveLength(9);
      expect(shown()).toEqual(glyphsAt(layer, 450));
      expect(shown()[0]).toBe('A');
      expect(shown()[1]).not.toBe('C');
      const [first, second] = letterSpans();
      expect(second.firstElementChild!.textContent).toBe('C');
      expect((second.firstElementChild as HTMLElement).style.opacity).toBe('0');
      expect((first.firstElementChild as HTMLElement).style.opacity).toBe('');
      expect(second.lastElementChild!.getAttribute('aria-hidden')).toBe('true');
      expect(second.lastElementChild!.hasAttribute('data-letter-rank')).toBe(false);

      fixture.componentRef.setInput('playheadMs', 200 + 1040);
      fixture.detectChanges();
      expect(shown().join('')).toBe(WORDS);
      expect(letterSpans().every((letter) => letter.lastElementChild!.textContent === '')).toBe(true);
    });

    it('shows the letters themselves where nothing may move, in a preview and played', () => {
      TestBed.inject(MotionService).setting.set('off');
      const scene = makeScene(2000);
      decodingLayer(scene);

      show(scene, false, 300);
      expect(shown().join('')).toBe(WORDS);

      fixture.componentRef.setInput('playing', true);
      fixture.detectChanges();
      expect(shown().join('')).toBe(WORDS);
      TestBed.inject(MotionService).setting.set('auto');
    });

    it('follows the layer’s own animation where it plays, and stops once every letter has settled', () => {
      let progress = 0;
      const timing = vi.fn(() => ({ progress }));
      Object.defineProperty(Element.prototype, 'animate', {
        value: vi.fn(() => ({
          cancel: vi.fn(),
          pause: vi.fn(),
          play: vi.fn(),
          currentTime: 0,
          finished: new Promise<never>(() => undefined),
          effect: { getComputedTiming: timing },
        })),
        configurable: true,
        writable: true,
      });
      const frames: FrameRequestCallback[] = [];
      const request = vi.spyOn(globalThis, 'requestAnimationFrame').mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
      });
      const cancel = vi.spyOn(globalThis, 'cancelAnimationFrame').mockImplementation(() => undefined);
      const drawFrames = () => {
        for (const frame of frames.splice(0)) frame(0);
      };
      const scene = makeScene(2000);
      const layer = decodingLayer(scene);

      show(scene);
      expect(shown()).toEqual(glyphsAt(layer, 0));

      progress = (200 + 450) / 2000;
      drawFrames();
      expect(shown()).toEqual(glyphsAt(layer, 450));

      progress = (200 + 1040) / 2000;
      drawFrames();
      expect(shown().join('')).toBe(WORDS);

      const read = timing.mock.calls.length;
      progress = 0.5;
      drawFrames();
      expect(timing.mock.calls.length).toBe(read);
      request.mockRestore();
      cancel.mockRestore();
    });
  });

  describe('a cut-in played for a speaker', () => {
    const speaker = { characterId: 'hero', imageIdentifier: 'hero-face', name: 'ヒロ' };

    beforeEach(() => {
      for (const identifier of ['hero-face', 'stand-in']) {
        ImageStorage.instance.add({
          identifier,
          name: `${identifier}.png`,
          type: 'image/png',
          blob: null,
          url: `blob:${identifier}`,
          thumbnail: { type: '', blob: null, url: '' },
        });
      }
    });

    afterEach(() => {
      ImageStorage.instance.delete('hero-face');
      ImageStorage.instance.delete('stand-in');
    });

    function picture(): string | null {
      return (fixture.nativeElement.querySelector('img') as HTMLImageElement | null)?.getAttribute('src') ?? null;
    }

    it('shows the speaker\u2019s portrait in a portrait\u2019s place, and the layer\u2019s own picture otherwise', () => {
      const scene = makeScene();
      addLayer(scene, { kind: 'image', portraitSlot: true, imageIdentifier: 'stand-in' });

      fixture.componentRef.setInput('speaker', speaker);
      show(scene, false, 0);
      expect(picture()).toBe('blob:hero-face');

      fixture.componentRef.setInput('speaker', null);
      fixture.detectChanges();
      expect(picture()).toBe('blob:stand-in');
    });

    it('shows a grey head and shoulders where there is neither, and leaves an ordinary layer as it was', () => {
      const scene = makeScene();
      const slot = addLayer(scene, { kind: 'image', portraitSlot: true });
      show(scene, false, 0);
      expect(picture()).toMatch(/^data:image\/svg\+xml/);

      slot.portraitSlot = false;
      slot.imageIdentifier = 'stand-in';
      fixture.componentRef.setInput('speaker', speaker);
      TestBed.inject(ObjectChangeService).notifyChanged(slot.identifier);
      fixture.detectChanges();
      expect(picture()).toBe('blob:stand-in');
    });

    it('sets the speaker\u2019s portrait as they fitted it, and leaves the stand-in to the layer\u2019s framing', () => {
      const scene = makeScene();
      addLayer(scene, { kind: 'image', portraitSlot: true, imageIdentifier: 'stand-in', objectFit: 'cover' });
      const fitted = () => fixture.nativeElement.querySelector('img[data-portrait-fit]') as HTMLImageElement | null;

      fixture.componentRef.setInput('speaker', { ...speaker, fit: { scale: 2, x: 0.1, y: -0.25 } });
      show(scene, false, 0);
      expect(fitted()?.style.transform).toBe('translate(10%, -25%) scale(2)');
      expect(fitted()?.parentElement?.classList).toContain('overflow-hidden');

      fixture.componentRef.setInput('speaker', { ...speaker, imageIdentifier: 'gone', fit: { scale: 2, x: 0, y: 0 } });
      fixture.detectChanges();
      expect(fitted()).toBeNull();
      expect(picture()).toBe('blob:stand-in');
      expect((fixture.nativeElement.querySelector('img') as HTMLImageElement).style.objectFit).toBe('cover');
    });

    it('says the speaker\u2019s name where a text layer asks for it, and a stand-in where there is nobody', () => {
      const scene = makeScene();
      addLayer(scene, { kind: 'text', text: '{character}、参戦！' });

      fixture.componentRef.setInput('speaker', speaker);
      show(scene, false, 0);
      const words = () => (fixture.nativeElement.querySelector('.whitespace-pre-wrap') as HTMLElement).textContent;
      expect(words()).toBe('ヒロ、参戦！');

      fixture.componentRef.setInput('speaker', null);
      fixture.detectChanges();
      expect(words()).toBe('？？？、参戦！');
    });
  });

  describe('words telling the time', () => {
    /** A few seconds before a quarter to ten in the evening, where the test runs. */
    const EVENING = new Date(2026, 11, 2, 21, 44, 58).getTime();

    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(EVENING);
      fixture.destroy();
      fixture = TestBed.createComponent(CutInStageComponent);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function words(): string {
      return (fixture.nativeElement.querySelector('.whitespace-pre-wrap') as HTMLElement).textContent ?? '';
    }

    function shownFor(playbackMs: number, shownAtMs = EVENING): void {
      fixture.componentRef.setInput('clockSpan', { shownAtMs, playbackMs, countsFromMs: shownAtMs });
    }

    function second(): void {
      vi.advanceTimersByTime(1000);
      fixture.detectChanges();
    }

    it('writes them again each second the cut-in shows, counting from when it came up', () => {
      const scene = makeScene();
      addLayer(scene, { kind: 'text', text: '{time} {elapsed} {remaining}' });
      shownFor(5_000);

      show(scene);
      expect(words()).toBe('21:44 0:00 0:05');

      second();
      expect(words()).toBe('21:44 0:01 0:04');

      second();
      expect(words()).toBe('21:45 0:02 0:03');
    });

    it('writes a stand-in for how long is left where the cut-in does not close of itself', () => {
      const scene = makeScene();
      addLayer(scene, { kind: 'text', text: '{elapsed} {remaining}' });
      shownFor(0);

      show(scene);
      second();

      expect(words()).toBe('0:01 --:--');
    });

    it('reads the playhead in a preview, counting down to the time the cut-in plays for', () => {
      const scene = makeScene();
      addLayer(scene, { kind: 'text', text: '{elapsed} {remaining}' });
      fixture.componentRef.setInput('previewPlaybackMs', 90_000);

      show(scene, false, 61_000);
      expect(words()).toBe('1:01 0:29');

      fixture.componentRef.setInput('playheadMs', 0);
      fixture.componentRef.setInput('previewPlaybackMs', 0);
      fixture.detectChanges();
      expect(words()).toBe('0:00 --:--');
    });

    it('sets a clock going for words that tell the time alone, and stops it as the stage goes', () => {
      const scene = makeScene();
      const layer = addLayer(scene, { kind: 'text', text: '{character}、参戦！ {date}' });
      shownFor(5_000);
      show(scene);
      const quiet = vi.getTimerCount();

      vi.advanceTimersByTime(5_000);
      fixture.detectChanges();
      expect(vi.getTimerCount()).toBe(quiet);
      expect(words()).toBe('？？？、参戦！ {date}');

      layer.text = '残り{remaining}';
      TestBed.inject(ObjectChangeService).notifyChanged(layer.identifier);
      fixture.detectChanges();
      expect(vi.getTimerCount()).toBe(quiet + 1);

      fixture.destroy();
      vi.advanceTimersByTime(5_000);
      expect(vi.getTimerCount()).toBe(quiet);
    });

    it('keeps letters coming on one at a time where they were as a figure changes, and sets a letter gained going at the same moment', () => {
      const animate = stubAnimate();
      const scene = makeScene(2000);
      addLayer(scene, { kind: 'text', text: '{elapsed}', letterMotion: 'fade' });
      shownFor(0, EVENING - 8_000);

      show(scene);
      const letters = () => [...fixture.nativeElement.querySelectorAll('[data-letter-rank]')] as HTMLElement[];
      const before = letters();
      expect(before.map((letter) => letter.textContent).join('')).toBe('0:08');
      expect(animate).toHaveBeenCalledTimes(1 + 4);
      const layerHandle = animate.mock.results[0].value as { currentTime: number };
      layerHandle.currentTime = 1_234;

      second();
      expect(
        letters()
          .map((letter) => letter.textContent)
          .join('')
      ).toBe('0:09');
      expect(letters()).toEqual(before);
      expect(animate).toHaveBeenCalledTimes(1 + 4);

      shownFor(0, EVENING - 598_000);
      fixture.detectChanges();
      expect(
        letters()
          .map((letter) => letter.textContent)
          .join('')
      ).toBe('9:59');

      const settled = animate.mock.calls.length;
      second();
      expect(
        letters()
          .map((letter) => letter.textContent)
          .join('')
      ).toBe('10:00');
      const fresh = animate.mock.results.slice(settled).map((result) => result.value as { currentTime: number });
      expect(fresh).toHaveLength(5);
      expect(animate.mock.contexts.slice(settled).every((target) => target instanceof HTMLSpanElement)).toBe(true);
      expect(fresh.every((handle) => handle.currentTime === 1_234)).toBe(true);
    });

    it('stands a letter gained as a figure changes the way the others stand, where nothing may move', () => {
      const scene = makeScene(2000);
      addLayer(scene, {
        kind: 'text',
        text: '{elapsed}',
        letterDetail: writeLetterDetail('', { tilt: 10, tiltMode: 'uniform' }),
      });
      shownFor(0, EVENING - 599_000);
      const letters = () => [...fixture.nativeElement.querySelectorAll('[data-letter-rank]')] as HTMLElement[];

      show(scene);
      expect(
        letters()
          .map((letter) => letter.textContent)
          .join('')
      ).toBe('9:59');

      second();
      expect(
        letters()
          .map((letter) => letter.textContent)
          .join('')
      ).toBe('10:00');
      expect(letters().map((letter) => letter.style.transform)).toEqual(
        Array(5).fill('translate(0px, 0px) rotate(10deg) scale(1)')
      );
    });
  });

  it('refuses to let the browser drag a layer picture away', () => {
    const scene = makeScene();
    addLayer(scene, { imageIdentifier: 'nothing' });

    show(scene);

    const stage = fixture.nativeElement.querySelector('.overflow-hidden') as HTMLElement;
    const dragstart = new Event('dragstart', { bubbles: true, cancelable: true });
    stage.dispatchEvent(dragstart);

    expect(dragstart.defaultPrevented).toBe(true);
  });

  it('places the scene inside the room it is given, as the editor measures it', () => {
    const scene = makeScene();
    addLayer(scene);

    show(scene);

    expect(fixture.componentInstance.fit()).toEqual({ scale: 1, offsetX: 0, offsetY: 0 });
    expect(fixture.componentInstance.sceneTransform()).toBe('translate(0px, 0px) scale(1)');
  });
});

describe('CutInStageComponent within a showing of its own', () => {
  beforeEach(async () => {
    const standIn = movingPngBlob();
    await blobMoves(standIn);
    TestBed.configureTestingModule({
      imports: [CutInStageComponent],
      providers: [...TEST_PROVIDERS, ShownPictureUrls],
    }).compileComponents();
    ImageStorage.instance.add({
      identifier: 'stand-in',
      name: 'stand-in.png',
      type: 'image/png',
      blob: standIn,
      url: 'blob:held-stand-in',
      thumbnail: { type: '', blob: null, url: '' },
    });
  });

  afterEach(() => {
    ImageStorage.instance.delete('stand-in');
    ImageStorage.instance.delete('hero-face');
  });

  it('shows the speaker’s portrait in a portrait’s place from the showing’s own URL too', async () => {
    const face = movingPngBlob();
    await blobMoves(face);
    ImageStorage.instance.add({
      identifier: 'hero-face',
      name: 'hero-face.png',
      type: 'image/png',
      blob: face,
      url: 'blob:held-hero-face',
      thumbnail: { type: '', blob: null, url: '' },
    });
    const fixture = TestBed.createComponent(CutInStageComponent);
    const scene = new CutInScene();
    scene.initialize();
    scene.cutInIdentifier = 'cut-2';
    scene.durationMs = 1000;
    const layer = new CutInLayer();
    layer.initialize();
    Object.assign(layer, { kind: 'image', portraitSlot: true, imageIdentifier: 'stand-in' });
    scene.appendChild(layer);
    fixture.componentRef.setInput('scene', scene);
    fixture.componentRef.setInput('sceneWidth', 640);
    fixture.componentRef.setInput('sceneHeight', 360);
    fixture.componentRef.setInput('playing', false);
    fixture.componentRef.setInput('speaker', { characterId: 'hero', imageIdentifier: 'hero-face', name: 'ヒロ' });
    fixture.detectChanges();

    const shown = (fixture.nativeElement.querySelector('img') as HTMLImageElement | null)?.getAttribute('src') ?? '';

    expect(shown).toBe(TestBed.inject(ShownPictureUrls).urlOf(ImageStorage.instance.get('hero-face')));
    expect(shown).not.toBe('blob:held-hero-face');
    scene.destroy();
  });

  it('shows its pictures from the showing’s own URLs, for a moving picture to play from its start', () => {
    const fixture = TestBed.createComponent(CutInStageComponent);
    const scene = new CutInScene();
    scene.initialize();
    scene.cutInIdentifier = 'cut-1';
    scene.durationMs = 1000;
    const layer = new CutInLayer();
    layer.initialize();
    Object.assign(layer, { kind: 'image', imageIdentifier: 'stand-in' });
    scene.appendChild(layer);
    fixture.componentRef.setInput('scene', scene);
    fixture.componentRef.setInput('sceneWidth', 640);
    fixture.componentRef.setInput('sceneHeight', 360);
    fixture.componentRef.setInput('playing', false);
    fixture.detectChanges();

    const shown = (fixture.nativeElement.querySelector('img') as HTMLImageElement | null)?.getAttribute('src') ?? '';

    expect(shown).toBe(TestBed.inject(ShownPictureUrls).urlOf(ImageStorage.instance.get('stand-in')));
    expect(shown).not.toBe('blob:held-stand-in');
    scene.destroy();
  });
});
