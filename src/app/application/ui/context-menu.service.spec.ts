import { ViewContainerRef } from '@angular/core';
import { inject, TestBed } from '@angular/core/testing';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import {
  ContextMenuAction,
  ContextMenuRadialGroup,
  ContextMenuSeparator,
  ContextMenuService,
} from '@axe/application/ui/context-menu.service';
import { FOUR_WAY_RADIAL_MENU_LOADER } from '@axe/application/ui/overlay-components';

describe('ContextMenuService', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ContextMenuService],
    });
  });

  it('should ...', inject([ContextMenuService], (service: ContextMenuService) => {
    expect(service).toBeTruthy();
  }));

  describe('a guest', () => {
    /** A place to put a menu that only records that one was asked for. */
    function placeForMenus(): { createComponent: ReturnType<typeof vi.fn> } {
      return {
        createComponent: vi.fn(() => {
          throw new Error('menu asked for');
        }),
        injector: { get: () => class PlainMenuStub {} },
      } as { createComponent: ReturnType<typeof vi.fn> };
    }

    beforeEach(() => {
      vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(false);
    });

    afterEach(() => vi.restoreAllMocks());

    it('is opened no ordinary menu', () => {
      const place = placeForMenus();

      TestBed.inject(ContextMenuService).open({ x: 1, y: 1 }, [{ name: 'a' }], undefined, {
        parentViewContainerRef: place as unknown as ViewContainerRef,
      });

      expect(place.createComponent).not.toHaveBeenCalled();
    });

    it('is opened a menu that says it is fit for a guest', () => {
      const place = placeForMenus();

      expect(() =>
        TestBed.inject(ContextMenuService).open({ x: 1, y: 1 }, [{ name: 'a' }], undefined, {
          parentViewContainerRef: place as unknown as ViewContainerRef,
          forGuests: true,
        })
      ).toThrow('menu asked for');
      expect(place.createComponent).toHaveBeenCalledOnce();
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
    class FourWayMenuStub {}

    /** What a menu opened with these entries and groups shows, as the menu it opens reads them. */
    function shownFrom(
      actions: ContextMenuAction[],
      radialGroups: ContextMenuRadialGroup[] = []
    ): { actions: ContextMenuAction[]; radialGroups: ContextMenuRadialGroup[] } {
      const shown = { position: { x: 0, y: 0 }, actions: [] as ContextMenuAction[], radialGroups: [] };
      const place = {
        length: 0,
        injector: { get: () => FourWayMenuStub },
        createComponent: () => ({ injector: { get: () => shown }, onDestroy: () => undefined }),
      };
      (TestBed.inject(ContextMenuService) as unknown as { openComponent: (...args: unknown[]) => void }).openComponent(
        null,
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
      const place = { length: 0, injector: { get: () => FourWayMenuStub }, createComponent: opened };
      const open = (actions: ContextMenuAction[], radialGroups: ContextMenuRadialGroup[]) =>
        (
          TestBed.inject(ContextMenuService) as unknown as { openComponent: (...args: unknown[]) => void }
        ).openComponent(
          null,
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
