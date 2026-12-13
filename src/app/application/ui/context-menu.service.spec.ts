import { ViewContainerRef } from '@angular/core';
import { inject, TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import {
  ContextMenuAction,
  ContextMenuRadialGroup,
  ContextMenuSeparator,
  ContextMenuService,
} from '@axe/application/ui/context-menu.service';
import { CONTEXT_MENU_LOADER, FOUR_WAY_RADIAL_MENU_LOADER } from '@axe/application/ui/overlay-components';

class PlainMenuStub {}

/** A place to put a menu that records what was put there, and what each menu shown was told. */
function placeForMenus(): { createComponent: ReturnType<typeof vi.fn>; shown: { title: string }[] } {
  const shown: { title: string }[] = [];
  return {
    shown,
    createComponent: vi.fn(() => {
      const told = { position: { x: 0, y: 0 }, title: '' };
      shown.push(told);
      return { injector: { get: () => told }, onDestroy: () => undefined, destroy: () => undefined };
    }),
    injector: {},
  } as unknown as { createComponent: ReturnType<typeof vi.fn>; shown: { title: string }[] };
}

/** Lets a fetch already answered hand its answer on. */
async function arrived(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
}

describe('ContextMenuService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ContextMenuService, { provide: CONTEXT_MENU_LOADER, useValue: () => Promise.resolve(PlainMenuStub) }],
    });
  });

  it('should ...', inject([ContextMenuService], (service: ContextMenuService) => {
    expect(service).toBeTruthy();
  }));

  describe('a guest', () => {
    beforeEach(() => {
      vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(false);
    });

    afterEach(() => vi.restoreAllMocks());

    it('is opened no ordinary menu', async () => {
      const place = placeForMenus();

      TestBed.inject(ContextMenuService).open({ x: 1, y: 1 }, [{ name: 'a' }], undefined, {
        parentViewContainerRef: place as unknown as ViewContainerRef,
      });
      await arrived();

      expect(place.createComponent).not.toHaveBeenCalled();
    });

    it('is opened a menu that says it is fit for a guest', async () => {
      const place = placeForMenus();

      TestBed.inject(ContextMenuService).open({ x: 1, y: 1 }, [{ name: 'a' }], undefined, {
        parentViewContainerRef: place as unknown as ViewContainerRef,
        forGuests: true,
      });
      await arrived();

      expect(place.createComponent).toHaveBeenCalledOnce();
    });
  });

  describe('the plain menu', () => {
    function openIn(service: ContextMenuService, place: ReturnType<typeof placeForMenus>, title: string): void {
      service.open({ x: 1, y: 1 }, [{ name: 'a' }], title, {
        parentViewContainerRef: place as unknown as ViewContainerRef,
        forGuests: true,
      });
    }

    it('is fetched the first time a menu opens, and kept for the next, which opens at once', async () => {
      const load = vi.fn(() => Promise.resolve(PlainMenuStub));
      TestBed.overrideProvider(CONTEXT_MENU_LOADER, { useValue: load });
      const service = TestBed.inject(ContextMenuService);
      const place = placeForMenus();

      openIn(service, place, 'first');
      expect(place.createComponent).not.toHaveBeenCalled();
      await arrived();

      expect(place.createComponent).toHaveBeenCalledTimes(1);
      expect(place.createComponent.mock.calls[0][0]).toBe(PlainMenuStub);
      expect(place.shown.map((menu) => menu.title)).toEqual(['first']);

      openIn(service, place, 'next');

      expect(load).toHaveBeenCalledTimes(1);
      expect(place.shown.map((menu) => menu.title)).toEqual(['first', 'next']);
    });

    it('opens no menu that arrives after it was closed, and only the last of those asked for meanwhile', async () => {
      const service = TestBed.inject(ContextMenuService);
      const place = placeForMenus();

      openIn(service, place, 'closed');
      service.close();
      await arrived();
      expect(place.createComponent).not.toHaveBeenCalled();

      const again = TestBed.runInInjectionContext(() => new ContextMenuService());
      openIn(again, place, 'earlier');
      openIn(again, place, 'later');
      await arrived();

      expect(place.shown.map((menu) => menu.title)).toEqual(['later']);
    });

    it('fetched ahead, opens the first menu as it is asked for, and is not fetched again', async () => {
      const load = vi.fn(() => Promise.resolve(PlainMenuStub));
      TestBed.overrideProvider(CONTEXT_MENU_LOADER, { useValue: load });
      const service = TestBed.inject(ContextMenuService);
      const place = placeForMenus();

      await service.fetchPlainMenuAhead();
      openIn(service, place, 'first');

      expect(place.createComponent).toHaveBeenCalledTimes(1);
      expect(place.createComponent.mock.calls[0][0]).toBe(PlainMenuStub);
      await service.fetchPlainMenuAhead();
      expect(load).toHaveBeenCalledTimes(1);
    });

    it('fetched ahead in vain, is fetched again by the first menu asked for', async () => {
      const load = vi
        .fn<() => Promise<typeof PlainMenuStub>>()
        .mockReturnValueOnce(Promise.reject(new Error('gone')))
        .mockReturnValue(Promise.resolve(PlainMenuStub));
      TestBed.overrideProvider(CONTEXT_MENU_LOADER, { useValue: load });
      const service = TestBed.inject(ContextMenuService);
      const place = placeForMenus();

      await expect(service.fetchPlainMenuAhead()).resolves.toBeUndefined();
      openIn(service, place, 'first');
      await arrived();

      expect(load).toHaveBeenCalledTimes(2);
      expect(place.shown.map((menu) => menu.title)).toEqual(['first']);
    });

    it('opens nothing where it cannot be fetched', async () => {
      TestBed.overrideProvider(CONTEXT_MENU_LOADER, { useValue: () => Promise.reject(new Error('gone')) });
      const place = placeForMenus();

      openIn(TestBed.inject(ContextMenuService), place, 'lost');
      await arrived();

      expect(place.createComponent).not.toHaveBeenCalled();
    });
  });

  describe('the four-way menu', () => {
    class FourWayMenuStub {}

    function openingWith(service: ContextMenuService): ReturnType<typeof vi.fn> {
      return vi
        .spyOn(service as unknown as { openComponent: (...args: unknown[]) => void }, 'openComponent')
        .mockImplementation(() => undefined);
    }

    it('is fetched the first time it is asked for, and kept for the next', async () => {
      const load = vi.fn(() => Promise.resolve(FourWayMenuStub));
      TestBed.overrideProvider(FOUR_WAY_RADIAL_MENU_LOADER, { useValue: load });
      const service = TestBed.inject(ContextMenuService);
      const opened = openingWith(service);

      service.openRadial({ x: 10, y: 20 }, [], []);
      expect(opened).not.toHaveBeenCalled();
      await Promise.resolve();
      await Promise.resolve();

      expect(load).toHaveBeenCalledTimes(1);
      expect(opened).toHaveBeenCalledTimes(1);
      expect(opened.mock.calls[0][0]).toBe(FourWayMenuStub);

      service.openRadial({ x: 10, y: 20 }, [], []);

      expect(load).toHaveBeenCalledTimes(1);
      expect(opened).toHaveBeenCalledTimes(2);
    });

    it('opens nothing where no way to fetch it was handed in', async () => {
      const service = TestBed.inject(ContextMenuService);
      const opened = openingWith(service);

      service.openRadial({ x: 10, y: 20 }, [], []);
      await Promise.resolve();
      await Promise.resolve();

      expect(opened).not.toHaveBeenCalled();
    });
  });

  describe('entries marked with what they write', () => {
    /** What a menu opened with these entries and groups shows, as the menu it opens reads them. */
    function shownFrom(
      actions: ContextMenuAction[],
      radialGroups: ContextMenuRadialGroup[] = []
    ): { actions: ContextMenuAction[]; radialGroups: ContextMenuRadialGroup[] } {
      const shown = { position: { x: 0, y: 0 }, actions: [] as ContextMenuAction[], radialGroups: [] };
      const place = {
        length: 0,
        injector: {},
        createComponent: () => ({ injector: { get: () => shown }, onDestroy: () => undefined }),
      };
      (TestBed.inject(ContextMenuService) as unknown as { openComponent: (...args: unknown[]) => void }).openComponent(
        PlainMenuStub,
        { x: 1, y: 1 },
        actions,
        radialGroups,
        0,
        true,
        1,
        1,
        0,
        0,
        undefined,
        undefined,
        place as unknown as ViewContainerRef
      );
      return shown;
    }

    beforeEach(() => {
      const permission = TestBed.inject(RolePermissionService);
      vi.spyOn(permission, 'canEditTabletop').mockReturnValue(true);
      vi.spyOn(permission, 'canHandle').mockImplementation((object) => object !== 'theirs');
    });

    afterEach(() => vi.restoreAllMocks());

    it('offers one only where the reader may handle what it writes, leaving no stray separator', () => {
      const copy = { name: 'copy', writes: 'theirs' };
      const shown = shownFrom(
        [{ name: 'detail' }, ContextMenuSeparator, copy, ContextMenuSeparator, { name: 'lock', writes: 'mine' }],
        [{ name: 'object', icon: 'settings', actions: [copy, { name: 'target' }] }]
      );

      expect(shown.actions.map((entry) => entry.name)).toEqual(['detail', '', 'lock']);
      expect(shown.radialGroups.map((group) => group.actions.map((entry) => entry.name))).toEqual([['target']]);
      expect(TestBed.inject(RolePermissionService).canHandle).toHaveBeenCalledWith('theirs');
    });

    it('reads the entries of every list an entry opens, and leaves out a list nothing is left in', () => {
      vi.spyOn(TestBed.inject(RolePermissionService), 'canMake').mockImplementation((making) => making !== 'thing');
      const copy = { name: 'copy', writes: 'theirs' };
      const make = { name: 'make', makes: 'thing' as const };
      const listed = (entries: ContextMenuAction[]) =>
        entries.map((entry) => [entry.name, ...(entry.subActions ?? []).map((inner) => inner.name)]);

      const shown = shownFrom(
        [
          { name: 'object', subActions: [copy, ContextMenuSeparator, { name: 'lock', writes: 'mine' }] },
          { name: 'copies', subActions: [copy, ContextMenuSeparator, make] },
          { name: 'detail' },
        ],
        [{ name: 'object', icon: 'settings', actions: [{ name: 'make out', subActions: [make] }, { name: 'target' }] }]
      );

      expect(listed(shown.actions)).toEqual([['object', 'lock'], ['detail']]);
      expect(shown.radialGroups.map((group) => listed(group.actions))).toEqual([[['target']]]);
    });

    it('leaves a menu it takes nothing out of as it was given', () => {
      const actions = [
        { name: 'detail' },
        ContextMenuSeparator,
        ContextMenuSeparator,
        { name: 'lock', writes: 'mine' },
        { name: 'object', subActions: [{ name: 'unlock', writes: 'mine' }] },
      ];
      const groups = [{ name: 'object', icon: 'settings', actions }];

      const shown = shownFrom(actions, groups);

      expect(shown.actions).toBe(actions);
      expect(shown.radialGroups[0]).toBe(groups[0]);
    });

    it('opens nothing where every entry writes to what the reader may not handle, rather than an empty menu', () => {
      const opened = vi.fn(() => ({
        injector: { get: () => ({ position: { x: 0, y: 0 } }) },
        onDestroy: () => undefined,
      }));
      const place = { length: 0, injector: {}, createComponent: opened };
      const open = (actions: ContextMenuAction[], radialGroups: ContextMenuRadialGroup[]) =>
        (
          TestBed.inject(ContextMenuService) as unknown as { openComponent: (...args: unknown[]) => void }
        ).openComponent(
          PlainMenuStub,
          { x: 1, y: 1 },
          actions,
          radialGroups,
          0,
          true,
          1,
          1,
          0,
          0,
          undefined,
          undefined,
          place as unknown as ViewContainerRef
        );
      const copy = { name: 'copy', writes: 'theirs' };

      open(
        [copy, ContextMenuSeparator, { name: 'delete', writes: 'theirs' }],
        [{ name: 'object', icon: 'settings', actions: [copy] }]
      );
      expect(opened).not.toHaveBeenCalled();

      open([copy], [{ name: 'object', icon: 'settings', actions: [{ name: 'target' }] }]);
      expect(opened).toHaveBeenCalledTimes(1);
    });
  });
});
