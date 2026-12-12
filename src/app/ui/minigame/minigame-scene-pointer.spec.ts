import {
  MinigameScenePointer,
  type MinigameScenePointerHost,
  SCENE_LONG_PRESS_MS,
  SCENE_TAP_TIP_MS,
} from '@axe/ui/minigame/minigame-scene-pointer';

/** A scene split down the middle: the left half is 'a', the right half is 'b', and 'b' may not be pressed. */
class Host implements MinigameScenePointerHost<string> {
  readonly pressed: string[] = [];
  readonly lifted: string[] = [];
  pointAt(x: number): string | null {
    if (x < 0 || x >= 200) return null;
    return x < 100 ? 'a' : 'b';
  }
  describe(point: string, touch: boolean): { title: string; hint: string } | null {
    return point === 'a' ? { title: 'A', hint: touch ? 'tap' : 'click' } : null;
  }
  same(a: string, b: string): boolean {
    return a === b;
  }
  press(point: string): void {
    this.pressed.push(point);
  }
  lift(point: string): void {
    this.lifted.push(point);
  }
}

describe('MinigameScenePointer', () => {
  let host: Host;
  let pointer: MinigameScenePointer<string>;
  let canvas: HTMLElement;

  function event(
    type: string,
    x: number,
    { touch = false, button = 0 }: { touch?: boolean; button?: number } = {}
  ): PointerEvent {
    return new PointerEvent(type, { clientX: x + 10, clientY: 30, button, pointerType: touch ? 'touch' : 'mouse' });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    host = new Host();
    pointer = new MinigameScenePointer(host);
    canvas = document.createElement('div');
    vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 10, 200, 100));
  });

  afterEach(() => {
    pointer.dispose();
    vi.useRealTimers();
  });

  it('lights what the pointer is on and tells what a press does, where it may be pressed', () => {
    pointer.move(event('pointermove', 40), canvas);
    expect(pointer.lit()).toBe('a');
    expect(pointer.tip()).toEqual({ title: 'A', hint: 'click', x: 40, y: 20, width: 200, touch: false });

    pointer.move(event('pointermove', 140), canvas);
    expect(pointer.lit()).toBeNull();
    expect(pointer.tip()).toBeNull();

    pointer.move(event('pointermove', 40), canvas);
    pointer.leave(event('pointerleave', 40));
    expect(pointer.lit()).toBeNull();
    expect(pointer.tip()).toBeNull();
  });

  it('presses what a click went down and came up on, and nothing for a drag or a click on what may not be pressed', () => {
    pointer.down(event('pointerdown', 40), canvas);
    pointer.up(event('pointerup', 44), canvas);
    expect(host.pressed).toEqual(['a']);

    pointer.down(event('pointerdown', 40), canvas);
    pointer.up(event('pointerup', 60), canvas);
    pointer.down(event('pointerdown', 140), canvas);
    pointer.up(event('pointerup', 140), canvas);
    pointer.up(event('pointerup', 40), canvas);
    expect(host.pressed).toEqual(['a']);
  });

  it('takes back from what a right click is on, keeping the menu of the browser off the scene', () => {
    const right = new MouseEvent('contextmenu', { clientX: 50, clientY: 30, cancelable: true });
    pointer.contextMenu(right, canvas);
    expect(host.lifted).toEqual(['a']);
    expect(right.defaultPrevented).toBe(true);

    pointer.contextMenu(new MouseEvent('contextmenu', { clientX: 150, clientY: 30, cancelable: true }), canvas);
    expect(host.lifted).toEqual(['a']);
  });

  it('presses on a tap of a finger and shows its words for a while, lighting nothing as a finger hovers', () => {
    pointer.move(event('pointermove', 40, { touch: true }), canvas);
    expect(pointer.tip()).toBeNull();

    pointer.down(event('pointerdown', 40, { touch: true }), canvas);
    pointer.up(event('pointerup', 42, { touch: true }), canvas);
    pointer.leave(event('pointerleave', 42, { touch: true }));
    expect(host.pressed).toEqual(['a']);
    expect(pointer.tip()).toMatchObject({ hint: 'tap', x: 40, touch: true });
    expect(pointer.lit()).toBe('a');

    vi.advanceTimersByTime(SCENE_TAP_TIP_MS);
    expect(pointer.tip()).toBeNull();
    expect(pointer.lit()).toBeNull();
  });

  it('takes back once from what a finger rests on, and presses nothing as it is lifted', () => {
    pointer.down(event('pointerdown', 40, { touch: true }), canvas);
    vi.advanceTimersByTime(SCENE_LONG_PRESS_MS - 1);
    expect(host.lifted).toEqual([]);

    vi.advanceTimersByTime(1);
    expect(host.lifted).toEqual(['a']);
    expect(pointer.tip()).toMatchObject({ hint: 'tap' });

    pointer.up(event('pointerup', 40, { touch: true }), canvas);
    vi.advanceTimersByTime(SCENE_LONG_PRESS_MS);
    expect(host.pressed).toEqual([]);
    expect(host.lifted).toEqual(['a']);
  });

  it('drops a press the browser takes over, so that it neither presses nor takes back', () => {
    pointer.down(event('pointerdown', 40, { touch: true }), canvas);
    pointer.cancel();
    vi.advanceTimersByTime(SCENE_LONG_PRESS_MS);
    pointer.up(event('pointerup', 40, { touch: true }), canvas);
    expect(host.pressed).toEqual([]);
    expect(host.lifted).toEqual([]);
  });
});
