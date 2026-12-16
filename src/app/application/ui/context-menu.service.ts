import { ComponentRef, inject, Injectable, ViewContainerRef } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { CONTEXT_MENU_LOADER, FOUR_WAY_RADIAL_MENU_LOADER } from '@axe/application/ui/overlay-components';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { PanelRotationDegrees } from '@axe/application/ui/panel.service';
import type { Making } from '@axe/domain/peer/play-limits';
import { DEFAULT_RADIAL_MENU_ROTATION_SPEED } from '@axe/domain/tabletop/radial-menu';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

export interface ContextMenuPoint {
  x: number;
  y: number;
}

export enum ContextMenuType {
  ACTION = 'action',
  SEPARATOR = 'separator',
}

export const ContextMenuSeparator: ContextMenuAction = {
  name: '',
  enabled: true,
  type: ContextMenuType.SEPARATOR,
};

export interface ContextMenuAction {
  name: string;
  action?: () => void;
  enabled?: boolean;
  /** The line a row of an index names, shown before its name; the row's action goes to it. */
  line?: number;
  altitudeHandle?: TabletopObject;
  type?: ContextMenuType;
  subActions?: ContextMenuAction[];
  /**
   * What the entry changes, copies or takes away, where a part shared by every kind's menu builds it:
   * the menu offers it only to a reader who may handle that (`RolePermissionService.canHandle`). Read on
   * the entries a menu opens with, those of its rotating groups, and those of every list they open.
   */
  writes?: unknown;
  /**
   * What the entry makes on the table, as a copy or the menu of things to make does: the menu offers it
   * only to a reader who may make that (`RolePermissionService.canMake`). Read where `writes` is.
   */
  makes?: Making;
}

export interface ContextMenuRadialGroup {
  name: string;
  icon: string;
  actions: ContextMenuAction[];
}

export interface ContextMenuOpenOptions {
  layer?: number;
  parentViewContainerRef?: ViewContainerRef;
  /**
   * Whether a guest may open the menu too. Only for a menu that checks the reader's role for each of
   * its own items, as what can be done with a chat line does; a guest sees what they may do there.
   */
  forGuests?: boolean;
}

type ContextMenuComponentClass = { new (...args: unknown[]): unknown };

/** How a menu asked for is drawn, once its component is at hand. */
interface ContextMenuShown {
  readonly actions: ContextMenuAction[];
  readonly radialGroups: ContextMenuRadialGroup[];
  readonly rotationDegrees: PanelRotationDegrees;
  readonly radialMenuEnabled: boolean;
  readonly radialMenuRotationSpeed: number;
  readonly fontScale: number;
  readonly radialMenuClearanceRadius: number;
  readonly radialMenuOcclusionHalfExtent: number;
  readonly position: ContextMenuPoint;
  readonly radialAnchorPosition: ContextMenuPoint | undefined;
  readonly title: string | undefined;
  readonly layer: number;
}

@Injectable({ providedIn: 'root' })
export class ContextMenuService {
  private readonly overlays = inject(OverlayLayers);
  /** The four-way menu is only ever wanted on a table seen from above, so it is fetched the first time. */
  private readonly loadFourWayMenu = inject(FOUR_WAY_RADIAL_MENU_LOADER);
  private fourWayMenu: ContextMenuComponentClass | null = null;
  /**
   * The plain menu is fetched the first time a menu opens, or ahead of it through
   * {@link fetchPlainMenuAhead}, as the table has it fetched once the app has started.
   */
  private readonly loadPlainMenu = inject(CONTEXT_MENU_LOADER);
  private plainMenu: ContextMenuComponentClass | null = null;
  /**
   * Counts the menus asked for and the closings, so that a plain menu still being fetched opens only
   * where nothing was asked for or closed since it was.
   */
  private asked = 0;
  private readonly rolePermission = inject(RolePermissionService);
  private panelComponentRef: ComponentRef<unknown> | null = null;

  title: string = '';
  actions: ContextMenuAction[] = [];
  radialGroups: ContextMenuRadialGroup[] = [];
  radialMenuEnabled: boolean = false;
  radialMenuRotationSpeed: number = DEFAULT_RADIAL_MENU_ROTATION_SPEED;
  radialMenuClearanceRadius: number = 0;
  radialMenuOcclusionHalfExtent: number = 0;
  rotationDegrees: PanelRotationDegrees = 0;
  /** Multiplies the menu text size. One keeps the sizes a menu outside the 2D table uses. */
  fontScale: number = 1;
  position: ContextMenuPoint = { x: 0, y: 0 };
  radialAnchorPosition: ContextMenuPoint | null = null;
  /** Where the menu sits, for a caller that lives above where menus usually go. Zero is the usual place. */
  layer: number = 0;

  /**
   * Whether a context menu opened through this service is still on screen.
   *
   * The service is provided once for the whole app and the menu components inject that same
   * instance, so this answers for whichever caller opened the menu.
   */
  get isShow(): boolean {
    return this.panelComponentRef !== null;
  }

  /**
   * Fetches the plain menu before any menu is asked for and keeps it, so that the first menu opens
   * as it is asked for, as every later one does, rather than once the fetch has come back. Settles
   * once the menu is at hand, or as soon as it cannot be fetched, which leaves it to be fetched again
   * by the first menu asked for.
   */
  fetchPlainMenuAhead(): Promise<void> {
    if (this.plainMenu || !this.loadPlainMenu) return Promise.resolve();
    return this.loadPlainMenu().then(
      (loaded) => {
        this.plainMenu ??= loaded;
      },
      () => undefined
    );
  }

  /**
   * Opens the plain context menu at a screen point, closing any menu this service already has open.
   *
   * Nothing opens for a peer who may not edit the table, unless the menu says it is fit for a guest.
   * Without a parent container the menu goes into the layer of the detached window that has the
   * focus, or the app's default layer. Until the menu has been fetched it opens once it arrives, unless
   * it was closed or another menu was asked for meanwhile; a fetch that fails opens nothing.
   */
  open(position: ContextMenuPoint, actions: ContextMenuAction[], title?: string, options?: ContextMenuOpenOptions) {
    this.openComponent(
      null,
      position,
      actions,
      [],
      0,
      true,
      DEFAULT_RADIAL_MENU_ROTATION_SPEED,
      1,
      0,
      0,
      undefined,
      title,
      options?.parentViewContainerRef,
      options?.layer ?? 0,
      options?.forGuests ?? false
    );
  }

  /**
   * Opens the plain menu turned to face one side of a table seen from above.
   *
   * The four-way radial menu hands on to this when an entry opens a list, so the list faces the
   * same edge of the table and keeps this service's text scale.
   */
  openDirectional(
    position: ContextMenuPoint,
    actions: ContextMenuAction[],
    rotationDegrees: PanelRotationDegrees,
    title?: string,
    parentViewContainerRef?: ViewContainerRef,
    layer = 0
  ) {
    this.openComponent(
      null,
      position,
      actions,
      [],
      rotationDegrees,
      true,
      DEFAULT_RADIAL_MENU_ROTATION_SPEED,
      this.fontScale,
      0,
      0,
      undefined,
      title,
      parentViewContainerRef,
      layer
    );
  }

  /**
   * Opens the four-way radial menu around the anchor point.
   *
   * With `radialMenuEnabled` the groups sit on a ring that rotates on its own, and a right-click
   * turns it a step further. Without it the menu shows a close button and one launcher for each
   * side of the table; choosing a side replaces it with the plain menu turned to face that side.
   *
   * The radial component is fetched the first time it is wanted and the menu appears once it
   * arrives. If the fetch fails the plain menu opens with the same actions instead; with no loader
   * registered, nothing opens. Nothing opens either for a peer who may not edit the table.
   */
  openRadial(
    position: ContextMenuPoint,
    actions: ContextMenuAction[],
    radialGroups: ContextMenuRadialGroup[],
    title?: string,
    radialMenuEnabled = false,
    radialMenuRotationSpeed = DEFAULT_RADIAL_MENU_ROTATION_SPEED,
    fontScale = 1,
    radialMenuClearanceRadius = 0,
    radialMenuOcclusionHalfExtent = 0,
    radialAnchorPosition?: ContextMenuPoint,
    parentViewContainerRef?: ViewContainerRef,
    layer = 0
  ) {
    const open = (componentClass: ContextMenuComponentClass | null) =>
      this.openComponent(
        componentClass,
        position,
        actions,
        radialGroups,
        0,
        radialMenuEnabled,
        radialMenuRotationSpeed,
        fontScale,
        radialMenuClearanceRadius,
        radialMenuOcclusionHalfExtent,
        radialAnchorPosition,
        title,
        parentViewContainerRef,
        layer
      );
    const loaded = this.fourWayMenu;
    if (loaded) {
      open(loaded);
      return;
    }
    // A menu that fails to arrive falls back to the one that is already here. Left to reject,
    // a single missing chunk takes every right-click on the table with it for the whole session.
    void this.loadFourWayMenu?.()
      .then((componentClass) => {
        this.fourWayMenu = componentClass;
        open(componentClass);
      })
      .catch(() => open(null));
  }

  private openComponent(
    componentClass: ContextMenuComponentClass | null,
    position: ContextMenuPoint,
    actions: ContextMenuAction[],
    radialGroups: ContextMenuRadialGroup[],
    rotationDegrees: PanelRotationDegrees,
    radialMenuEnabled: boolean,
    radialMenuRotationSpeed: number,
    fontScale: number,
    radialMenuClearanceRadius: number,
    radialMenuOcclusionHalfExtent: number,
    radialAnchorPosition?: ContextMenuPoint,
    title?: string,
    parentViewContainerRef?: ViewContainerRef,
    layer = 0,
    forGuests = false
  ) {
    this.close();
    if (!forGuests && !this.rolePermission.canEditTabletop()) return;
    const offeredActions = actions ? this.offered(actions) : actions;
    const offeredGroups = (radialGroups ?? []).map((group) => {
      const kept = this.offered(group.actions);
      return kept === group.actions ? group : { ...group, actions: kept };
    });
    if (isEmptied(actions, offeredActions) && offeredGroups.every((group) => group.actions.length < 1)) return;

    // Where the menu opens is taken as it is asked for, not once its component has arrived.
    const parent = parentViewContainerRef ?? this.overlays.front();
    const shown: ContextMenuShown = {
      actions: offeredActions,
      radialGroups: offeredGroups,
      rotationDegrees,
      radialMenuEnabled,
      radialMenuRotationSpeed,
      fontScale,
      radialMenuClearanceRadius,
      radialMenuOcclusionHalfExtent,
      position,
      radialAnchorPosition,
      title,
      layer,
    };
    // Null asks for the plain menu.
    const menu = componentClass ?? this.plainMenu;
    if (menu) {
      this.showMenu(menu, parent, shown);
      return;
    }
    if (!this.loadPlainMenu) throw new Error('[ContextMenuService] no context menu has been handed in');
    const asked = this.asked;
    void this.loadPlainMenu().then(
      (loaded) => {
        this.plainMenu = loaded;
        if (asked === this.asked) this.showMenu(loaded, parent, shown);
      },
      () => undefined
    );
  }

  /** Draws a menu in the container it was asked to open in, as it was asked for. */
  private showMenu(menu: ContextMenuComponentClass, parent: ViewContainerRef, shown: ContextMenuShown): void {
    const panelComponentRef = parent.createComponent(menu, {
      index: parent.length,
      injector: parent.injector,
    });

    const childPanelService: ContextMenuService = panelComponentRef.injector.get(ContextMenuService);

    childPanelService.panelComponentRef = panelComponentRef;
    if (shown.actions) {
      childPanelService.actions = shown.actions;
    }
    childPanelService.radialGroups = shown.radialGroups;
    childPanelService.radialMenuEnabled = shown.radialMenuEnabled;
    childPanelService.radialMenuRotationSpeed = shown.radialMenuRotationSpeed;
    childPanelService.radialMenuClearanceRadius = shown.radialMenuClearanceRadius;
    childPanelService.radialMenuOcclusionHalfExtent = shown.radialMenuOcclusionHalfExtent;
    childPanelService.rotationDegrees = shown.rotationDegrees;
    childPanelService.fontScale = Number.isFinite(shown.fontScale) && shown.fontScale > 0 ? shown.fontScale : 1;
    if (shown.position) {
      childPanelService.position.x = shown.position.x;
      childPanelService.position.y = shown.position.y;
    }
    childPanelService.radialAnchorPosition = shown.radialAnchorPosition
      ? { x: shown.radialAnchorPosition.x, y: shown.radialAnchorPosition.y }
      : null;

    childPanelService.title = shown.title != null ? shown.title : '';
    childPanelService.layer = shown.layer;

    panelComponentRef.onDestroy(() => {
      childPanelService.panelComponentRef = null;
    });
  }

  /**
   * The entries of a menu offered to this reader, however deep in its lists they sit: of those marked
   * with what they write, only the ones whose object the reader may handle
   * (`RolePermissionService.canHandle`), and of those marked with what they make, only the ones the
   * reader may make (`RolePermissionService.canMake`), with no separator left leading, trailing or
   * doubled where an entry was taken out. An entry that only opens a list goes where nothing is left in
   * the list. Entries nothing is taken out of are handed on as they were given.
   */
  private offered(entries: ContextMenuAction[]): ContextMenuAction[] {
    let changed = false;
    const kept: ContextMenuAction[] = [];
    for (const entry of entries) {
      if (!this.mayOffer(entry)) {
        changed = true;
        continue;
      }
      const list = entry.subActions;
      const offeredList = list ? this.offered(list) : list;
      if (offeredList === list) {
        kept.push(entry);
        continue;
      }
      changed = true;
      if (offeredList && offeredList.length > 0) kept.push({ ...entry, subActions: offeredList });
      else if (entry.action) kept.push({ ...entry, subActions: undefined });
    }
    return changed ? withoutStraySeparators(kept) : entries;
  }

  /** Whether an entry itself is offered to this reader, by what it is marked as writing or making. */
  private mayOffer(entry: ContextMenuAction): boolean {
    return (
      (entry.writes === undefined || this.rolePermission.canHandle(entry.writes)) &&
      (entry.makes === undefined || this.rolePermission.canMake(entry.makes))
    );
  }

  /** Closes the menu this service opened, if it is still up, and gives up one still being fetched. */
  close() {
    this.asked++;
    if (this.panelComponentRef) {
      this.panelComponentRef.destroy();
      this.panelComponentRef = null;
    }
  }
}

/**
 * Whether a menu had entries and none is left of them for this reader, as for a menu every entry of
 * which writes to what the reader may not handle: such a menu opens nothing rather than an empty box.
 */
function isEmptied(given: ContextMenuAction[] | undefined, offered: ContextMenuAction[] | undefined): boolean {
  return (given?.length ?? 0) > 0 && (offered?.length ?? 0) < 1;
}

/** The entries with no separator leading, trailing or following another. */
function withoutStraySeparators(entries: readonly ContextMenuAction[]): ContextMenuAction[] {
  const isSeparator = (entry: ContextMenuAction) => entry.type === ContextMenuType.SEPARATOR;
  const result: ContextMenuAction[] = [];
  for (const entry of entries) {
    if (isSeparator(entry) && (result.length < 1 || isSeparator(result[result.length - 1]))) continue;
    result.push(entry);
  }
  while (result.length > 0 && isSeparator(result[result.length - 1])) result.pop();
  return result;
}
