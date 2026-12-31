import { type GlideStep, ViewGlide } from '@axe/features/map-editor/editor/map-editor-glide';

describe('ViewGlide', () => {
  const steps: GlideStep[] = [];
  let glide: ViewGlide;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'],
    });
    steps.length = 0;
    glide = new ViewGlide((step) => steps.push(step));
  });
  afterEach(() => {
    glide.stop();
    vi.useRealTimers();
  });

  const went = (way: 'right' | 'ahead' | 'turn') => steps.reduce((sum, step) => sum + step[way], 0);

  it('goes on for as long as it is held, coming to its speed and to rest smoothly', () => {
    glide.hold('ArrowRight', { right: 1 });
    vi.advanceTimersByTime(1000);
    expect(went('right')).toBeGreaterThan(700);
    expect(went('right')).toBeLessThan(900);
    expect(steps[0].right).toBeLessThan(steps[20].right);

    glide.letGo('ArrowRight');
    const held = went('right');
    vi.advanceTimersByTime(2000);
    expect(went('right') - held).toBeGreaterThan(10);
    expect(went('right') - held).toBeLessThan(120);
    const count = steps.length;
    vi.advanceTimersByTime(1000);
    expect(steps.length).toBe(count);
  });

  it('goes a little way at a tap, and both ways at once with two held', () => {
    glide.hold('ArrowUp', { ahead: 1 });
    glide.letGo('ArrowUp');
    vi.advanceTimersByTime(1000);
    expect(went('ahead')).toBeGreaterThan(60);

    steps.length = 0;
    glide.hold('ArrowUp', { ahead: 1 });
    glide.hold('ArrowLeft', { right: -1 });
    vi.advanceTimersByTime(500);
    expect(went('ahead')).toBeCloseTo(-went('right'), 3);
  });

  it('goes on where it is held again right after a tap, for as long as it is', () => {
    glide.hold('pad ahead', { ahead: 1 });
    vi.advanceTimersByTime(50);
    glide.letGo('pad ahead');
    vi.advanceTimersByTime(50);
    glide.hold('pad ahead', { ahead: 1 });
    vi.advanceTimersByTime(1000);
    expect(went('ahead')).toBeGreaterThan(700);

    glide.letGo('pad ahead');
    vi.advanceTimersByTime(2000);
    const count = steps.length;
    vi.advanceTimersByTime(500);
    expect(steps.length).toBe(count);
  });

  it('stops at once where told to, whatever is held', () => {
    glide.hold('pad turnLeft', { turn: 1 });
    vi.advanceTimersByTime(300);
    glide.stop();
    const count = steps.length;
    vi.advanceTimersByTime(1000);
    expect(steps.length).toBe(count);
  });
});
