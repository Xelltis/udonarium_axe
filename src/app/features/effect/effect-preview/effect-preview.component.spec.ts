import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EffectSceneLooksService } from '@axe/application/effect/effect-scene-looks.service';
import { EFFECT_STAGE_LOADER } from '@axe/application/effect/effect-stage-loader';
import { MotionService } from '@axe/application/ui/motion.service';
import { effectBlowsOf } from '@axe/domain/effect/effect-blows';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { sceneLingerMsOf } from '@axe/domain/effect/scene/effect-frame';
import type { EffectFrame } from '@axe/domain/effect/scene/effect-scene';
import {
  EFFECT_PREVIEW_REST_MS,
  EffectPreviewComponent,
  effectPreviewFrameAt,
} from '@axe/features/effect/effect-preview/effect-preview.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function presetOf(kind: string, durationMs = 1000): EffectPreset {
  const preset = new EffectPreset();
  preset.kind = kind;
  preset.durationMs = durationMs;
  preset.staggerMs = 0;
  return preset;
}

describe('effectPreviewFrameAt', () => {
  it('runs the effect, holding still as it strikes, rests, and starts it over', () => {
    const preset = presetOf('burst', 1000);
    const [blow] = effectBlowsOf(preset);
    const period = 1000 + blow.holdMs + sceneLingerMsOf(preset) + EFFECT_PREVIEW_REST_MS;

    expect(effectPreviewFrameAt(preset, 0)).toEqual({ round: 0, elapsed: 0 });
    expect(effectPreviewFrameAt(preset, blow.atMs + blow.holdMs / 2)).toEqual({ round: 0, elapsed: blow.atMs });
    expect(effectPreviewFrameAt(preset, 400)).toEqual({ round: 0, elapsed: 400 - blow.holdMs });
    expect(effectPreviewFrameAt(preset, period + 10)).toEqual({ round: 1, elapsed: 10 });
    expect(effectPreviewFrameAt(preset, -50)).toEqual({ round: 0, elapsed: 0 });
  });
});

describe('EffectPreviewComponent', () => {
  let fixture: ComponentFixture<EffectPreviewComponent>;
  let component: EffectPreviewComponent;
  let motion: MotionService;
  let frames: FrameRequestCallback[];
  let shown: EffectFrame[];
  let zooms: number[];
  let waiting: boolean;
  let made: boolean;

  beforeEach(async () => {
    // The 2D context of happy-dom has no drawing functions; what is checked is what is placed.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null as never);
    frames = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    shown = [];
    zooms = [];
    waiting = false;
    made = false;
    const stage = {
      show: (frame: EffectFrame) => shown.push(frame),
      waiting: () => waiting,
      resize: () => undefined,
      zoom: (out: number) => zooms.push(out),
      dispose: () => undefined,
    };
    TestBed.configureTestingModule({
      imports: [EffectPreviewComponent],
      providers: [
        ...TEST_PROVIDERS,
        {
          provide: EFFECT_STAGE_LOADER,
          useValue: () =>
            Promise.resolve({
              createEffectStage: () => {
                made = true;
                return Promise.resolve(stage);
              },
              createEffectOverlay: () => Promise.resolve(null),
            }),
        },
      ],
    });
    motion = TestBed.inject(MotionService);
    motion.setting.set('on');
    await TestBed.inject(EffectSceneLooksService).load();
    fixture = TestBed.createComponent(EffectPreviewComponent);
    component = fixture.componentInstance;
    // The time of the playback stands still until the small stage is made, so it is made first.
    fixture.detectChanges();
    await vi.waitFor(() => expect(made).toBe(true));
    for (let turn = 0; turn < 3; turn++) await Promise.resolve();
  });

  afterEach(() => {
    fixture.destroy();
    motion.setting.set('auto');
    vi.restoreAllMocks();
  });

  function show(preset: EffectPreset | null): void {
    fixture.componentRef.setInput('preset', preset);
    fixture.detectChanges();
  }

  /** Runs every frame asked for so far, at a time past the start of the playback. */
  function runFramesAt(sinceStartMs: number): void {
    for (const frame of frames.splice(0)) frame(1000 + sinceStartMs);
    fixture.detectChanges();
  }

  /** How much the small stage draws at this moment: its particles, bands and marks on the floor. */
  const drawnOnStage = () => {
    const frame = component.sceneFrame();
    return frame.motes.length + frame.ribbons.length + frame.floor.length;
  };

  it('plays nothing without an effect', () => {
    show(null);
    runFramesAt(300);

    expect(drawnOnStage()).toBe(0);
  });

  it('plays a look drawn in the scene on a small stage, about the stand-in, frame by frame', async () => {
    const preset = presetOf('burst');
    const [blow] = effectBlowsOf(preset);
    show(preset);
    // The stage is made once the preview is drawn, as what makes it is loaded.
    for (let turn = 0; turn < 5; turn++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }

    runFramesAt(300);
    expect(component.frame()).toEqual({ round: 0, elapsed: 300 - blow.holdMs });
    expect(drawnOnStage()).toBeGreaterThan(0);
    expect(component.sceneFrame().floor.every((mark) => Math.abs(mark.x) < 1 && Math.abs(mark.y) < 1)).toBe(true);
    expect(shown.at(-1)).toBe(component.sceneFrame());

    runFramesAt(600);
    expect(component.frame()).toEqual({ round: 0, elapsed: 600 - blow.holdMs });
  });

  it('plays it again from the start each round', () => {
    const preset = presetOf('burst');
    show(preset);
    const period = 1000 + effectBlowsOf(preset)[0].holdMs + sceneLingerMsOf(preset) + EFFECT_PREVIEW_REST_MS;

    runFramesAt(period + 300);

    expect(component.frame().round).toBe(1);
    expect(drawnOnStage()).toBeGreaterThan(0);
  });

  it('draws nothing in the rest between rounds, once what it leaves has cleared', () => {
    const preset = presetOf('burst');
    show(preset);

    runFramesAt(1000 + effectBlowsOf(preset)[0].holdMs + sceneLingerMsOf(preset) + EFFECT_PREVIEW_REST_MS / 2);

    expect(drawnOnStage()).toBe(0);
  });

  it('starts again from the beginning when another effect is chosen', () => {
    show(presetOf('burst'));
    runFramesAt(700);

    show(presetOf('heal'));

    expect(component.frame()).toEqual({ round: 0, elapsed: 0 });
    expect(cancelAnimationFrame).toHaveBeenCalled();
  });

  it('fires an aimed effect from a caster off to the front left of the stand-in', () => {
    show(presetOf('projectile'));

    runFramesAt(120);

    const frame = component.sceneFrame();
    const points = [...frame.motes, ...frame.ribbons.flatMap((ribbon) => ribbon.points)];
    expect(points.some((point) => point.x < -20 && point.y > 10)).toBe(true);
  });

  it('plays a run with a stage that cuts a piece’s picture on the small stage, all but the picture', () => {
    const run = presetOf('burst');
    run.stages = JSON.stringify([
      { role: 'impact', kind: 'frost', durationMs: 800 },
      { role: 'field', kind: 'dissolve', durationMs: 200 },
    ]);
    show(run);

    runFramesAt(300);

    expect(drawnOnStage()).toBeGreaterThan(0);
  });

  it('stands the camera further off for a larger effect, so that it stays in the box', async () => {
    show(presetOf('nova'));
    for (let turn = 0; turn < 5; turn++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    const usual = zooms.at(-1)!;

    const large = presetOf('nova');
    large.scale = 2;
    show(large);

    expect(zooms.at(-1)).toBeCloseTo(usual * 2);
  });

  it('follows an effect whose values are changed in place, playing it from the start with the new values', async () => {
    const preset = presetOf('nova');
    show(preset);
    for (let turn = 0; turn < 5; turn++) {
      await fixture.whenStable();
      fixture.detectChanges();
    }
    runFramesAt(700);
    const usual = zooms.at(-1)!;
    const before = component.sceneFrame();

    preset.scale = 2;
    fixture.componentRef.setInput('version', 1);
    fixture.detectChanges();

    expect(component.frame()).toEqual({ round: 0, elapsed: 0 });
    expect(zooms.at(-1)).toBeCloseTo(usual * 2);
    expect(component.sceneFrame()).not.toBe(before);
  });

  it('is a strip of its own height unless told to fill the box it is put in', () => {
    const stage = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="effect-preview-stage"]')!;
    show(null);
    expect(stage().classList.contains('h-28')).toBe(true);
    expect(stage().classList.contains('h-full')).toBe(false);

    fixture.componentRef.setInput('fill', true);
    fixture.detectChanges();

    expect(stage().classList.contains('h-28')).toBe(false);
    expect(stage().classList.contains('h-full')).toBe(true);
  });

  it('holds the playback while the stage readies the graphics card for what it was asked to show, and plays on from there', () => {
    const preset = presetOf('burst', 1000);
    show(preset);
    runFramesAt(100);
    expect(component.frame()).toEqual(effectPreviewFrameAt(preset, 100));

    waiting = true;
    runFramesAt(2100);
    runFramesAt(4100);
    expect(component.frame()).toEqual(effectPreviewFrameAt(preset, 100));

    waiting = false;
    runFramesAt(4200);
    expect(component.frame()).toEqual(effectPreviewFrameAt(preset, 200));
    expect(effectPreviewFrameAt(preset, 200)).not.toEqual(effectPreviewFrameAt(preset, 100));
  });

  it('marks the stage playing once the effect is seen to run, and not again until another is readied', () => {
    const playing = () =>
      fixture.nativeElement.querySelector('[data-testid="effect-preview-stage"]')?.getAttribute('data-playing');
    show(presetOf('burst', 1000));
    expect(playing()).toBe('false');

    runFramesAt(100);
    expect(playing()).toBe('true');

    waiting = true;
    show(presetOf('burst', 2000));
    runFramesAt(300);
    expect(playing()).toBe('false');
    waiting = false;
    runFramesAt(400);
    expect(playing()).toBe('true');
  });

  it('holds one still halfway through while motion is turned off', () => {
    motion.setting.set('off');
    show(presetOf('burst', 1000));
    runFramesAt(300);

    expect(component.frame()).toEqual({ round: 0, elapsed: 500 });
    expect(drawnOnStage()).toBeGreaterThan(0);
  });
});
