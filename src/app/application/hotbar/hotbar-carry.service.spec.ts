import { type HotbarCarried, HotbarCarryService, type HotbarTaker } from '@axe/application/hotbar/hotbar-carry.service';
import { emptyHotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';

describe('HotbarCarryService', () => {
  let service: HotbarCarryService;
  const line: HotbarCarried = { draft: emptyHotbarSlotDraft('chat'), name: '命中', picture: '' };
  const taker = (takes = true) => ({
    over: vi.fn<HotbarTaker['over']>(),
    drop: vi.fn<HotbarTaker['drop']>(() => takes),
    done: vi.fn<HotbarTaker['done']>(),
  });

  beforeEach(() => (service = new HotbarCarryService()));

  it('carries nothing while no bar stands to take it', () => {
    expect(service.mayCarry()).toBe(false);
    const stop = service.standBy(taker());
    expect(service.mayCarry()).toBe(true);
    stop();
    expect(service.mayCarry()).toBe(false);
  });

  it('shows the bar what is carried as it goes, and hands it over where it is let go of', () => {
    const bar = taker();
    service.standBy(bar);

    service.begin(line, 10, 20);
    service.move(30, 40);
    expect(bar.over.mock.calls).toEqual([
      [line, 10, 20],
      [line, 30, 40],
    ]);

    expect(service.drop(30, 40)).toBe(true);
    expect(bar.drop).toHaveBeenCalledExactlyOnceWith(line, 30, 40);
    expect(bar.done).toHaveBeenCalledOnce();
    service.move(50, 60);
    expect(bar.over).toHaveBeenCalledTimes(2);
  });

  it('tells the bar once what it was shown is given up, by whoever carries it or by the bar going', () => {
    const bar = taker();
    const stop = service.standBy(bar);
    service.begin(line, 0, 0);
    service.cancel();
    service.cancel();
    expect(bar.done).toHaveBeenCalledOnce();

    service.begin(line, 0, 0);
    stop();
    expect(bar.done).toHaveBeenCalledTimes(2);
    expect(service.drop(0, 0)).toBe(false);
    expect(bar.drop).not.toHaveBeenCalled();
  });

  it('is not stopped by a bar whose place another has taken', () => {
    const stop = service.standBy(taker());
    const next = taker(false);
    service.standBy(next);
    stop();

    service.begin(line, 0, 0);
    expect(service.drop(0, 0)).toBe(false);
    expect(next.drop).toHaveBeenCalledOnce();
  });
});
