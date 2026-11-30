import { TestBed } from '@angular/core/testing';
import { FirstStepsService } from '@axe/application/ui/first-steps.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

describe('FirstStepsService', () => {
  const KEY = STORAGE_KEYS.firstSteps;
  const service = () => TestBed.inject(FirstStepsService);

  beforeEach(() => localStorage.removeItem(KEY));
  afterEach(() => {
    localStorage.removeItem(KEY);
    vi.restoreAllMocks();
  });

  it('shows the steps, open and with none done, in a browser that has kept nothing', () => {
    expect(service().hidden()).toBe(false);
    expect(service().folded()).toBe(false);
    expect(service().isDone('player:name')).toBe(false);
  });

  it('marks a step as done by hand and takes the mark off again, one seat’s step apart from another’s', () => {
    const steps = service();
    steps.toggleDone('player:name');

    expect(steps.isDone('player:name')).toBe(true);
    expect(steps.isDone('guest:name')).toBe(false);

    steps.toggleDone('player:name');
    expect(steps.isDone('player:name')).toBe(false);
  });

  it('stays put away once it is, until it is asked back, and comes back open with its marks', () => {
    const steps = service();
    steps.toggleDone('gameMaster:room');
    steps.toggleFolded();
    steps.hide();
    TestBed.resetTestingModule();

    expect(service().hidden()).toBe(true);

    service().show();
    expect(service().hidden()).toBe(false);
    expect(service().folded()).toBe(false);
    expect(service().isDone('gameMaster:room')).toBe(true);
  });

  it('keeps the fold for the next time the browser opens', () => {
    service().toggleFolded();
    TestBed.resetTestingModule();

    expect(service().folded()).toBe(true);
  });

  it.each([
    ['nothing JSON can read', 'broken'],
    ['something that is not an object', '7'],
    ['marks that are not a list', JSON.stringify({ done: 'player:name', hidden: 'true' })],
  ])('shows the steps as they come when it finds %s', (_what, stored) => {
    localStorage.setItem(KEY, stored);

    expect(service().hidden()).toBe(false);
    expect(service().isDone('player:name')).toBe(false);
  });

  it('still marks for this session in a browser that will not keep it', () => {
    const steps = service();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('refused');
    });

    expect(() => steps.toggleDone('player:name')).not.toThrow();
    expect(steps.isDone('player:name')).toBe(true);
  });
});
