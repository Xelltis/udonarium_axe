import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FaintConcealedService } from '@axe/application/tabletop/faint-concealed.service';
import { FaintPressEntry, FaintPressService } from '@axe/features/tabletop/board-switch/faint-press.service';
import { faintPressEntryOf, fetchFaintPressAhead } from '@axe/features/tabletop/board-switch/faint-press-entry';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('faintPressEntryOf', () => {
  const faint = new Set<string>();
  let press: ReturnType<typeof vi.fn<(event: MouseEvent) => void>>;
  let openMenu: ReturnType<typeof vi.fn<() => void>>;
  let entryOf: ReturnType<typeof vi.fn<(identifier: string) => FaintPressEntry | undefined>>;
  let injector: Injector;

  beforeEach(() => {
    faint.clear();
    press = vi.fn();
    openMenu = vi.fn();
    entryOf = vi.fn(() => ({ element: null, press, openMenu }));
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(FaintConcealedService, {
      useValue: { isFaint: (identifier: string) => faint.has(identifier) },
    });
    TestBed.overrideProvider(FaintPressService, { useValue: { entryOf } });
    injector = TestBed.inject(Injector);
  });

  it('hands nothing on for a thing this seat does not draw faint', () => {
    expect(faintPressEntryOf('chest', injector)).toBeUndefined();
  });

  it('passes a click and a right click on to what takes them once it is fetched, and at once after', async () => {
    faint.add('chest');
    const entry = faintPressEntryOf('chest', injector);
    expect(entry?.element).toBeNull();
    const click = new MouseEvent('click');
    entry?.press(click);
    await fetchFaintPressAhead();
    await Promise.resolve();
    expect(entryOf).toHaveBeenCalledWith('chest');
    expect(press).toHaveBeenCalledExactlyOnceWith(click);
    entry?.openMenu();
    expect(openMenu).toHaveBeenCalledOnce();
  });

  it('does nothing where the thing has stopped being drawn faint by the time a press is taken', async () => {
    faint.add('chest');
    await fetchFaintPressAhead();
    const entry = faintPressEntryOf('chest', injector);
    entryOf.mockReturnValue(undefined);
    expect(() => entry?.press(new MouseEvent('click'))).not.toThrow();
    expect(() => entry?.openMenu()).not.toThrow();
    expect(press).not.toHaveBeenCalled();
    expect(openMenu).not.toHaveBeenCalled();
  });
});
