import { ChangeDetectionStrategy, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { BalloonShape } from '@axe/domain/chat/balloon-shape';
import { BalloonOutlineComponent } from '@axe/ui/balloon/balloon-outline.component';

/** The size of the box, of the room its words are given and of the words laid out in it, in px. */
const laid = { box: 0, height: 0, room: 0, words: 0 };

@Component({
  selector: 'ui-spec-balloon',
  template: `<div class="box" style="font-size: 16px">
    <ui-balloon-outline [shape]="shape()" [ground]="ground()" />
    <p><span data-balloon-fit>台詞</span></p>
  </div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BalloonOutlineComponent],
})
class BalloonHostComponent {
  readonly shape = signal<BalloonShape>('normal');
  readonly ground = signal('');
  readonly outline = viewChild.required(BalloonOutlineComponent);
}

describe('BalloonOutlineComponent', () => {
  beforeEach(() => {
    const isWords = (element: HTMLElement) => element.hasAttribute('data-balloon-fit');
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (isWords(this)) return laid.words;
      return this.style.width ? parseFloat(this.style.width) * 16 : laid.box;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => laid.height);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => laid.room);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function draw(sizes: typeof laid) {
    Object.assign(laid, sizes);
    const fixture = TestBed.createComponent(BalloonHostComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, host: fixture.componentInstance, box: root.querySelector<HTMLElement>('.box')!, root };
  }

  it('draws the shape behind the words, and says how far it reaches out of the box', () => {
    const { fixture, host, root } = draw({ box: 160, height: 40, room: 120, words: 120 });
    expect(root.querySelector('[data-balloon-shape="normal"] path')).not.toBeNull();
    expect(root.querySelector('ui-balloon-outline')?.getAttribute('aria-hidden')).toBe('true');
    const plain = host.outline().reach();

    host.shape.set('scream');
    fixture.detectChanges();
    expect(root.querySelector('[data-balloon-shape="scream"] path')).not.toBeNull();
    expect(host.outline().reach().side).toBeGreaterThan(plain.side);
    expect(host.outline().fullReach()).toBeGreaterThan(0);
  });

  it('fills the body with the ground it is given, and with its own again once it is given none', () => {
    const { fixture, host, root } = draw({ box: 160, height: 40, room: 120, words: 120 });
    const fills = () => [...root.querySelectorAll('path')].map((path) => path.getAttribute('fill'));
    const own = fills();

    host.ground.set('#30a46c');
    fixture.detectChanges();
    expect(fills()).toEqual(own.map(() => '#30a46c'));

    host.ground.set('');
    fixture.detectChanges();
    expect(fills()).toEqual(own);
  });

  it('draws nothing round a box not laid out, which reaches nowhere', () => {
    const { host, root } = draw({ box: 0, height: 0, room: 0, words: 0 });
    expect(root.querySelector('path')).toBeNull();
    expect(host.outline().reach()).toEqual({ side: 0, above: 0, below: 0 });
  });

  it('draws a box left wider than its words in to the widest line of them', () => {
    const { box } = draw({ box: 400, height: 80, room: 360, words: 230 });
    expect(box.style.width).toBe(`${(400 - 130 + 1) / 16}em`);
  });

  it('leaves a box its words fill as wide as it is', () => {
    const { box } = draw({ box: 160, height: 40, room: 120, words: 119 });
    expect(box.style.width).toBe('');
  });

  it('points the tail back to a speaker the box was slid off', () => {
    const { fixture, host, root } = draw({ box: 160, height: 40, room: 120, words: 120 });
    const drawn = () => [...root.querySelectorAll('path')].map((path) => path.getAttribute('d'));
    const before = drawn();
    host.outline().pointAt(-50);
    fixture.detectChanges();
    expect(drawn()).not.toEqual(before);
  });
});
