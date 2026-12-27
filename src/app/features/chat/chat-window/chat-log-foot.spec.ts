import { ChatLogFoot } from '@axe/features/chat/chat-window/chat-log-foot';

describe('ChatLogFoot', () => {
  let log: HTMLElement;
  let box: { clientWidth: number; clientHeight: number; scrollHeight: number };
  let tellSize: () => void;
  let frames: Map<number, FrameRequestCallback>;
  let drawNewest: ReturnType<typeof vi.fn<() => void>>;
  let moved: ReturnType<typeof vi.fn<() => void>>;
  let foot: ChatLogFoot;
  let stop: () => void;

  const distance = () => box.scrollHeight - box.clientHeight - log.scrollTop;
  const scroll = () => log.dispatchEvent(new Event('scroll'));
  /** Draws the frames asked for, one after another, each after what `meanwhile` does. */
  const draw = (count: number, meanwhile: (frame: number) => void = () => undefined) => {
    for (let at = 0; at < count; at++) {
      meanwhile(at);
      const due = [...frames.values()];
      frames.clear();
      for (const call of due) call(0);
    }
  };
  /** Gives the log another size, its lines broken anew and the scroll cut short, as the browser does. */
  const resize = (width: number, height: number, lines: number, cutTo = 0) => {
    box = { clientWidth: width, clientHeight: height, scrollHeight: lines };
    log.scrollTop = cutTo;
  };

  beforeEach(() => {
    log = document.createElement('div');
    document.body.appendChild(log);
    box = { clientWidth: 640, clientHeight: 360, scrollHeight: 1100 };
    for (const name of ['clientWidth', 'clientHeight', 'scrollHeight'] as const) {
      Object.defineProperty(log, name, { get: () => box[name] });
    }
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(tell: (entries: unknown[]) => void) {
          tellSize = () => tell([{ contentRect: { width: box.clientWidth, height: box.clientHeight } }]);
        }
        observe(): void {}
        disconnect(): void {}
      }
    );
    frames = new Map();
    let last = 0;
    const view = document.defaultView!;
    vi.spyOn(view, 'requestAnimationFrame').mockImplementation((call) => {
      frames.set(++last, call);
      return last;
    });
    vi.spyOn(view, 'cancelAnimationFrame').mockImplementation((id) => void frames.delete(id));
    drawNewest = vi.fn<() => void>();
    moved = vi.fn<() => void>();
    foot = new ChatLogFoot(log, { drawNewest, moved });
    stop = foot.watch();
    tellSize();
    log.scrollTop = 740;
    scroll();
  });

  afterEach(() => {
    stop();
    log.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('keeps the log at its foot through the scrolls the browser makes on the way to another size', () => {
    resize(290, 135, 1600);
    scroll();
    tellSize();
    scroll();
    resize(470, 135, 905);
    scroll();
    tellSize();
    scroll();
    draw(5);

    expect(distance()).toBeLessThanOrEqual(1);
    expect(drawNewest).toHaveBeenCalledTimes(2);
  });

  it('goes after the foot for as long as lines go on being drawn', () => {
    resize(470, 360, 900);
    tellSize();
    draw(12, (at) => {
      if (at < 6) box.scrollHeight += 40;
    });

    expect(distance()).toBeLessThanOrEqual(1);
    expect(frames.size).toBe(0);
  });

  it('tells its window where it stands once it has come to rest, and not on the way', () => {
    moved.mockClear();
    resize(470, 360, 900);
    scroll();
    tellSize();
    scroll();
    expect(moved).not.toHaveBeenCalled();

    draw(5);
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('stays at its foot made lower or higher, with no line drawn anew', () => {
    resize(640, 90, 1100, 740);
    tellSize();
    draw(5);

    expect(distance()).toBeLessThanOrEqual(1);
    expect(drawNewest).not.toHaveBeenCalled();
  });

  it('stays where its reader has scrolled up to', () => {
    log.dispatchEvent(new Event('wheel'));
    log.scrollTop = 200;
    scroll();

    resize(470, 360, 1300, 200);
    tellSize();
    draw(5);

    expect(log.scrollTop).toBe(200);
    expect(drawNewest).not.toHaveBeenCalled();
  });

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])('is let go of by a %s while it settles', (name) => {
    resize(470, 360, 900);
    tellSize();
    draw(1);

    log.dispatchEvent(new Event(name));
    log.scrollTop = 100;
    scroll();
    draw(5);
    expect(log.scrollTop).toBe(100);

    resize(640, 360, 1100, 100);
    tellSize();
    draw(5);
    expect(log.scrollTop).toBe(100);
  });

  it('is let go of for a line looked up', () => {
    resize(470, 360, 900);
    tellSize();

    foot.letGo();
    log.scrollTop = 60;
    scroll();
    draw(5);

    expect(log.scrollTop).toBe(60);
  });

  it('is at its foot again as it is brought back into sight', () => {
    resize(0, 0, 0);
    tellSize();
    scroll();
    resize(640, 360, 1100);
    tellSize();
    draw(5);

    expect(distance()).toBeLessThanOrEqual(1);
  });

  it('asks for no more frames once its window is gone', () => {
    resize(470, 360, 900);
    tellSize();
    stop();

    expect(frames.size).toBe(0);
  });
});
