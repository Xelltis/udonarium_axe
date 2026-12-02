import { ApplicationRef, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MotionService } from '@axe/application/ui/motion.service';
import { readPictureEffects } from '@axe/domain/character/picture-effect';
import { EffectPictureComponent } from '@axe/ui/components/effect-picture/effect-picture.component';
import { pictureTracks } from '@axe/ui/components/effect-picture/effect-picture-look';

@Component({
  imports: [EffectPictureComponent],
  template: `
    <ui-effect-picture [effects]="effects()" [moving]="true">
      <canvas data-testid="model-canvas"></canvas>
    </ui-effect-picture>
  `,
})
class ModelHostComponent {
  readonly effects = signal('color:tint/green');
}

/** An animation as the browser hands one back, which says when it was cancelled. */
interface PlayedAnimation {
  startTime: number | null;
  finished: Promise<never>;
  cancel: ReturnType<typeof vi.fn>;
}

describe('EffectPictureComponent', () => {
  let fixture: ComponentFixture<EffectPictureComponent>;
  let played: { target: Element; frames: Keyframe[]; options: KeyframeAnimationOptions; animation: PlayedAnimation }[];
  const realResizeObserver = globalThis.ResizeObserver;
  let sizeWatchers: ((entries: { contentRect: { width: number; height: number } }[]) => void)[];

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [EffectPictureComponent, ModelHostComponent] });
    played = [];
    sizeWatchers = [];
    // The browser this runs in cannot animate: each test that needs it lets it, as one that can.
    Reflect.deleteProperty(Element.prototype, 'animate');
    globalThis.ResizeObserver = class {
      constructor(watch: (entries: { contentRect: { width: number; height: number } }[]) => void) {
        sizeWatchers.push(watch);
      }
      observe(): void {}
      disconnect(): void {}
    } as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    fixture?.destroy();
    Reflect.deleteProperty(Element.prototype, 'animate');
    globalThis.ResizeObserver = realResizeObserver;
  });

  function letAnimate(): void {
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      writable: true,
      value(this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
        let refuse!: (reason: unknown) => void;
        const finished = new Promise<never>((_, reject) => (refuse = reject));
        const cancel = vi.fn(() => refuse(new DOMException('The animation was canceled.', 'AbortError')));
        const animation: PlayedAnimation = { startTime: null, finished, cancel };
        played.push({ target: this, frames, options, animation });
        return animation;
      },
    });
  }

  function draw(inputs: Record<string, unknown>, motion: 'on' | 'off' = 'on'): HTMLElement {
    TestBed.inject(MotionService).setting.set(motion);
    fixture = TestBed.createComponent(EffectPictureComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const figureOf = (host: HTMLElement) => host.firstElementChild as HTMLElement;
  const tintOf = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-testid="effect-picture-tint"]');
  const ringOf = (host: HTMLElement) => host.querySelector<HTMLElement>('[data-testid="effect-picture-ring"]');

  describe('a figure, standing whole', () => {
    it('draws the picture with its colours changed by its filter, at the height asked for', () => {
      const host = draw({ src: 'hero.png', effects: 'color:mono', pictureClass: 'max-w-none', pictureHeightPx: 250 });
      const picture = host.querySelector('img')!;

      expect(picture.getAttribute('src')).toBe('hero.png');
      expect(picture.style.filter).toBe('grayscale(1)');
      expect(picture.style.height).toBe('250px');
      expect(picture.classList).toContain('max-w-none');
      expect(tintOf(host)).toBeNull();
      expect(host.classList).toContain('w-fit');
    });

    it('lays a colour over the picture, cut to its shape, as far as the effects mix it in', () => {
      const host = draw({ src: 'hero.png', effects: 'color:tint/green' });
      const tint = tintOf(host)!;

      expect(tint.style.backgroundColor).toBe('rgb(46 125 50)');
      expect(Number(tint.style.opacity)).toBeCloseTo(0.45);
      expect(tint.getAttribute('style')).toContain('mask-image: url("hero.png")');
      expect(tint.getAttribute('style')).toContain('mask-size: 100% 100%');
    });

    it('fades the picture, and moves it to where a moving effect holds still, where it is not asked to move', () => {
      const host = draw({ src: 'hero.png', effects: 'fade:ghost motion:float', moving: false });

      expect(Number(figureOf(host).style.opacity)).toBeCloseTo(0.45);
      expect(figureOf(host).style.transform).toBe('translate(0%, -6%) rotate(0deg) scale(1)');
    });

    it('glows round its outline once its size is known', () => {
      const host = draw({ src: 'hero.png', effects: 'glow:yellow' });

      expect(figureOf(host).style.filter).toBe('');
      for (const watch of sizeWatchers) watch([{ contentRect: { width: 100, height: 300 } }]);
      fixture.detectChanges();

      expect(figureOf(host).style.filter).toBe(
        'drop-shadow(0 0 3px rgb(249 168 37)) drop-shadow(0 0 6px rgb(249 168 37))'
      );
      expect(ringOf(host)).toBeNull();
    });
  });

  describe('an icon, cut to a frame', () => {
    it('holds still however it is asked, its edge a ring inside the frame', () => {
      letAnimate();
      const host = draw({
        src: 'hero.png',
        framing: 'icon',
        effects: 'glow:pink motion:float blink:blink',
        moving: true,
      });

      expect(played).toEqual([]);
      expect(figureOf(host).style.transform).toBe('');
      expect(Number(figureOf(host).style.opacity)).toBeCloseTo(0.65);
      expect(ringOf(host)!.style.boxShadow).toContain('6cqmin');
      expect(figureOf(host).classList).toContain('@container-size');
      expect(host.classList).toContain('size-full');
    });

    it('cuts the colour laid over it to the picture as the frame cuts it, from the top', () => {
      const host = draw({ src: 'hero.png', framing: 'icon', effects: 'color:silhouette/black' });

      expect(tintOf(host)!.getAttribute('style')).toContain('mask-size: cover');
      expect(tintOf(host)!.getAttribute('style')).toContain('mask-position: 50% 0%');
    });
  });

  describe('moving', () => {
    it('plays each effect that moves from its keyframes, on the clock the page counts from', () => {
      letAnimate();
      const host = draw({ src: 'hero.png', effects: 'motion:sway blink:flash/red', moving: true });
      const tracks = pictureTracks(readPictureEffects('motion:sway blink:flash/red'), 0);

      expect(played.map(({ target }) => target)).toEqual([figureOf(host), tintOf(host)]);
      expect(played.map(({ frames }) => frames)).toEqual(tracks.map((track) => track.frames));
      expect(played.map(({ options }) => options)).toEqual([
        { duration: 2000, iterations: Infinity },
        { duration: 1000, iterations: Infinity },
      ]);
      expect(played.map(({ animation }) => animation.startTime)).toEqual([0, 0]);
    });

    it('holds its still look where it is not asked to move, or motion is stopped on this screen', () => {
      letAnimate();
      draw({ src: 'hero.png', effects: 'motion:sway', moving: false });
      fixture.destroy();
      draw({ src: 'hero.png', effects: 'motion:sway', moving: true }, 'off');

      expect(played).toEqual([]);
    });

    it('starts as motion is let go on this screen, and stops as it is stopped', () => {
      letAnimate();
      draw({ src: 'hero.png', effects: 'motion:hop', moving: true }, 'off');
      const motion = TestBed.inject(MotionService);

      motion.setting.set('on');
      fixture.detectChanges();
      expect(played).toHaveLength(1);

      motion.setting.set('off');
      fixture.detectChanges();
      expect(played[0].animation.cancel).toHaveBeenCalled();
    });

    it('plays nothing for effects that hold still', () => {
      letAnimate();
      draw({ src: 'hero.png', effects: 'color:mono glow:yellow fade:ghost', moving: true });

      expect(played).toEqual([]);
    });

    it('stops what it plays once it is taken away', () => {
      letAnimate();
      draw({ src: 'hero.png', effects: 'motion:pulse', moving: true });

      fixture.destroy();

      expect(played[0].animation.cancel).toHaveBeenCalled();
    });

    it('plays again on the page of a window it is moved to', () => {
      letAnimate();
      const host = draw({ src: 'hero.png', effects: 'motion:pulse', moving: true });
      const away = document.implementation.createHTMLDocument('panel window');

      away.body.appendChild(host);
      // The move comes with whatever the window shows drawn again, as a panel taken out is.
      fixture.componentRef.setInput('alt', 'ヒロ');
      TestBed.inject(ApplicationRef).tick();

      expect(played).toHaveLength(2);
      expect(played[0].animation.cancel).toHaveBeenCalled();
      expect(played[1].target.ownerDocument).toBe(away);
      document.body.appendChild(host);
    });
  });

  describe('something put inside instead of a picture', () => {
    it('changes its colours by a filter of its own, as shadePicture does, and lays no colour over it', () => {
      const host = TestBed.createComponent(ModelHostComponent);
      host.detectChanges();
      const root = host.nativeElement as HTMLElement;
      const figure = root.querySelector('ui-effect-picture')!.firstElementChild as HTMLElement;
      const filter = root.querySelector('filter')!;

      expect(root.querySelector('[data-testid="model-canvas"]')).not.toBeNull();
      expect(figure.style.filter).toBe(`url(#${filter.id})`);
      expect(filter.getAttribute('color-interpolation-filters')).toBe('sRGB');
      expect([...filter.children].map((matrix) => matrix.getAttribute('values')?.split(' ').length)).toEqual([20, 20]);
      expect(tintOf(root)).toBeNull();
      host.destroy();
    });
  });
});
