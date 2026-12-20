import { effect, inject, Injectable, Injector, untracked } from '@angular/core';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import {
  PIECE_QUICK_ACTIONS,
  PieceQuickAction,
  PieceQuickActionsPort,
  PieceQuickActionsService,
} from '@axe/application/tabletop/piece-quick-actions.service';
import type { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { StartupLoadingService } from '@axe/application/ui/startup-loading.service';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { type BuffViewMode } from '@axe/domain/character/buff-view-mode';
import { GameCharacter } from '@axe/domain/character/game-character';
import { benchIdOf } from '@axe/domain/tabletop/table-surface';
import type { GameCharacterMenuService } from '@axe/features/character/game-character/game-character-menu.service';

/** What a character's menu reads of the piece as it is drawn on the table. */
export interface GameCharacterMenuHost {
  /** How the buffs over the piece are drawn, which its menu switches. */
  buffViewMode(): BuffViewMode;
  setBuffViewMode(mode: BuffViewMode): void;
  /** The piece's box on screen, or undefined where it is not drawn. */
  bounds(): DOMRect | undefined;
  /** How far from the piece's middle, on screen, a radial menu keeps clear of what is drawn round it. */
  clearanceRadius(bounds: DOMRect): number;
}

/** The middle of a box on screen, or the fallback where there is no box. */
export function screenCentreOf(
  bounds: DOMRect | undefined,
  fallback: { x: number; y: number }
): { x: number; y: number } {
  return bounds
    ? { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }
    : { x: fallback.x, y: fallback.y };
}

/**
 * What a piece's detail offers of the menu of a piece the reader may view but not handle, as that menu
 * offers (`buildReadOnlyCharacterContextMenu`): its detail, aiming at it, and the menu itself.
 */
const READ_ONLY_QUICK_ACTIONS: readonly PieceQuickAction[] = ['detail', 'target', 'menu'];

/**
 * The way into a character's menu, and into what a piece's detail offers of it.
 *
 * The menu itself, and the panels it opens, are fetched apart from the code the page starts with:
 * ahead, once the loading screen has gone and a piece is drawn, or with the first press that wants
 * them, whichever comes first. A press made before they have come is kept, and each one kept is done
 * in turn once they have, as it would have been done at once; where they cannot be fetched, the page
 * is said to want reloading, and the next press asks again.
 */
@Injectable({ providedIn: 'root' })
export class GameCharacterMenuOpenerService implements PieceQuickActionsPort {
  private readonly injector = inject(Injector);
  private readonly loadFailureNotice = inject(LOAD_FAILURE_NOTICE);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly disclosureService = inject(DisclosureService);

  /** What draws each piece on the table just now, by the piece, which its menu is opened round. */
  private readonly hosts = new Map<string, GameCharacterMenuHost>();
  private menu: GameCharacterMenuService | null = null;
  private loading: Promise<GameCharacterMenuService | null> | null = null;
  private readonly waiting: ((menu: GameCharacterMenuService) => void)[] = [];

  constructor() {
    inject(PieceQuickActionsService).provide(this);
    const startup = inject(StartupLoadingService);
    effect(() => {
      if (startup.finished()) untracked(() => void this.load());
    });
  }

  /** The menu, once fetched. Null where it could not be, which is asked again next time. */
  load(): Promise<GameCharacterMenuService | null> {
    this.loading ??= trackLazyLoad(
      import('@axe/features/character/game-character/game-character-menu.service').then(
        (m) => (this.menu = this.injector.get(m.GameCharacterMenuService)),
        () => {
          this.loading = null;
          return null;
        }
      )
    );
    return this.loading;
  }

  /**
   * Says what draws a piece, so that the piece's menu can be opened from its detail as well as from
   * a right-click on it. The function returned takes it back, once the piece is drawn no more.
   */
  attach(identifier: string, host: GameCharacterMenuHost): () => void {
    this.hosts.set(identifier, host);
    return () => {
      if (this.hosts.get(identifier) === host) this.hosts.delete(identifier);
    };
  }

  /** What draws a piece on the table just now, or undefined where nothing does. */
  hostOf(identifier: string): GameCharacterMenuHost | undefined {
    return this.hosts.get(identifier);
  }

  /**
   * What a piece's detail may offer of its menu: nothing to a seat the menu does not open for, only
   * the aiming for a piece the reader may not view, only what reads it for one they may not handle
   * (`RolePermissionService.canHandle`), and otherwise the first things the menu lists, with the menu
   * itself where the piece is drawn for it to open round. One waiting on a bench is aimed at by nobody,
   * nor one kept from every aim (see `GameCharacter.isUntargetable`).
   */
  offered(char: GameCharacter): readonly PieceQuickAction[] {
    if (!this.rolePermission.canEditTabletop()) return [];
    const takesNoAim = benchIdOf(char) !== '' || char.isUntargetable;
    if (!this.disclosureService.canView(char)) return takesNoAim ? [] : ['target'];
    const handled = this.rolePermission.canHandle(char);
    return PIECE_QUICK_ACTIONS.filter(
      (action) =>
        (action !== 'menu' || this.hosts.has(char.identifier)) &&
        (action !== 'target' || !takesNoAim) &&
        (handled || READ_ONLY_QUICK_ACTIONS.includes(action))
    );
  }

  /** Does one of them, through what the entry of the menu itself calls. */
  run(char: GameCharacter, action: PieceQuickAction, at: PointerCoordinate): void {
    if (!this.offered(char).includes(action)) return;
    this.withMenu((menu) => menu.run(char, action, at));
  }

  /**
   * Hands `take` what a character's face off the table offers of its menu for this seat, once the menu
   * has come (see {@link GameCharacterMenuService.faceEntriesFor}).
   */
  withFaceEntries(char: GameCharacter, take: (entries: readonly ContextMenuAction[]) => void): void {
    this.withMenu((menu) => take(menu.faceEntriesFor(char)));
  }

  /** Opens a character's menu at a position, as {@link GameCharacterMenuService.open} does. */
  open(...asked: Parameters<GameCharacterMenuService['open']>): void {
    this.withMenu((menu) => menu.open(...asked));
  }

  private withMenu(act: (menu: GameCharacterMenuService) => void): void {
    if (this.menu) {
      act(this.menu);
      return;
    }
    this.waiting.push(act);
    if (this.waiting.length > 1) return;
    void this.load().then((menu) => {
      const acts = this.waiting.splice(0);
      if (!menu) {
        this.loadFailureNotice();
        return;
      }
      for (const done of acts) done(menu);
    });
  }
}
