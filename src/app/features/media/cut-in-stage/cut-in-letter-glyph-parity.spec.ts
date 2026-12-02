import { TestBed } from '@angular/core/testing';
import { CutInLayer } from '@axe/domain/media/cut-in-layer';
import { writeLetterDetail } from '@axe/domain/media/cut-in-letter-detail';
import { CutInScene } from '@axe/domain/media/cut-in-scene';
import { cutInScenesOf } from '@axe/domain/replay/replay-cut-in-scene';
import {
  decodeReplayKeyframe,
  encodeReplayKeyframe,
  replayObjectSnapshotsOf,
} from '@axe/domain/replay/replay-keyframe';
import { CutInStageComponent } from '@axe/features/media/cut-in-stage/cut-in-stage.component';
import { paintReplayCutInScene } from '@axe/infrastructure/replay/replay-cut-in-painter';
import { recorder } from '@axe/testing/canvas-recorder';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const WORDS = 'ACCESS 許可\n접근 ★';

/**
 * A decoding layer shows the same glyphs on a screen and in a replay video at the same moment after it
 * came on, as each works them out on its own: the stage from its playhead, the video from its frame.
 */
describe('the glyphs of decoding letters on a screen and in a replay video', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [CutInStageComponent], providers: [...TEST_PROVIDERS] });
    Reflect.deleteProperty(Element.prototype, 'animate');
  });

  function decodingScene(): { scene: CutInScene; layer: CutInLayer } {
    const scene = new CutInScene();
    scene.initialize();
    scene.cutInIdentifier = 'cut-1';
    scene.durationMs = 6000;
    const layer = new CutInLayer();
    layer.initialize();
    Object.assign(layer, {
      kind: 'text',
      text: WORDS,
      width: 900,
      height: 300,
      startMs: 250,
      endMs: 5600,
      letterMotion: 'decode',
      letterStaggerMs: 90,
      letterDetail: writeLetterDetail('', { order: 'center', exit: 'back' }),
    });
    scene.appendChild(layer);
    return { scene, layer };
  }

  /** The glyph of each letter the stage shows at a moment of the scene, in reading order, gone ones left out. */
  function onScreenAt(scene: CutInScene, ms: number): string[] {
    const fixture = TestBed.createComponent(CutInStageComponent);
    fixture.componentRef.setInput('scene', scene);
    fixture.componentRef.setInput('sceneWidth', 960);
    fixture.componentRef.setInput('sceneHeight', 540);
    fixture.componentRef.setInput('playing', false);
    fixture.componentRef.setInput('playheadMs', ms);
    fixture.detectChanges();
    const letters = [...fixture.nativeElement.querySelectorAll('[data-letter-rank]')] as HTMLElement[];
    const shown = letters
      .filter((letter) => letter.style.opacity !== '0')
      .map((letter) => letter.lastElementChild!.textContent || letter.firstElementChild!.textContent!);
    fixture.destroy();
    return shown;
  }

  /** The glyph of each letter a replay video draws at a moment of the scene, in reading order. */
  function inVideoAt(scene: CutInScene, layer: CutInLayer, ms: number): string[] {
    const recorded = decodeReplayKeyframe(encodeReplayKeyframe(replayObjectSnapshotsOf([scene, layer])));
    const replayed = cutInScenesOf(recorded).get('cut-1')!;
    const { ctx } = recorder();
    const drawn: string[] = [];
    const fillText = ctx.fillText.bind(ctx);
    ctx.fillText = (text: string, x: number, y: number) => {
      drawn.push(text);
      fillText(text, x, y);
    };
    const area = { x: 0, y: 0, width: 960, height: 540 };
    paintReplayCutInScene(ctx, area, replayed, { imageOf: () => null }, ms, {
      shownAtMs: 0,
      playbackMs: 3000,
      countsFromMs: 0,
    });
    return drawn;
  }

  it('match at every moment the layer is on, coming on, settled and going back', () => {
    const { scene, layer } = decodingScene();

    for (const ms of [250, 300, 520, 777, 1100, 1500, 2300, 4300, 4700, 5100, 5599]) {
      const screen = onScreenAt(scene, ms);
      const video = inVideoAt(scene, layer, ms);
      expect(
        screen.filter((glyph) => glyph !== ' '),
        `${ms}`
      ).toEqual(video.filter((glyph) => glyph !== ' '));
    }
    expect(onScreenAt(scene, 300).join('')).not.toBe(WORDS.replace('\n', ''));
    expect(onScreenAt(scene, 2300).join('')).toBe(WORDS.replace('\n', ''));
    expect(onScreenAt(scene, 5100).join('')).not.toBe(WORDS.replace('\n', ''));
  });

  /**
   * The stage keeps each letter's own box and centres the glyph in a box as large laid over it, which a
   * browser sets from the start, running over the end, where the glyph is wider than the box. The video
   * sets a glyph by that rule (`glyphShiftOver`): this keeps the stage's side of it as the video reads it.
   */
  it('lay each glyph over the box of its own letter, centred in it', () => {
    const { scene } = decodingScene();
    const fixture = TestBed.createComponent(CutInStageComponent);
    fixture.componentRef.setInput('scene', scene);
    fixture.componentRef.setInput('sceneWidth', 960);
    fixture.componentRef.setInput('sceneHeight', 540);
    fixture.componentRef.setInput('playing', false);
    fixture.componentRef.setInput('playheadMs', 300);
    fixture.detectChanges();
    const letters = [...fixture.nativeElement.querySelectorAll('[data-letter-rank]')] as HTMLElement[];

    expect(letters.length).toBeGreaterThan(0);
    for (const letter of letters) {
      const own = letter.firstElementChild as HTMLElement;
      const over = letter.lastElementChild as HTMLElement;
      expect(letter.classList).toContain('relative');
      expect(letter.classList).toContain('inline-block');
      expect(own.classList.contains('absolute')).toBe(false);
      expect([...over.classList]).toEqual(expect.arrayContaining(['absolute', 'inset-0', 'text-center']));
    }
    fixture.destroy();
  });
});
