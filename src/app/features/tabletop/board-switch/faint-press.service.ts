import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { FaintConcealedService } from '@axe/application/tabletop/faint-concealed.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { switchPressedOn } from '@axe/domain/tabletop/board-switch/board-switch';
import { WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { switchHostNameOf } from '@axe/domain/tabletop/board-switch/switch-host';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { BlockFaceService } from '@axe/features/tabletop/board-switch/block-face.service';
import { BoardSwitchMenuService } from '@axe/features/tabletop/board-switch/board-switch-menu.service';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';

/** What the table hands a click and a right click on a thing drawn faint to; see {@link FaintPressService.entryOf}. */
export interface FaintPressEntry {
  /** None: a thing drawn faint has no element of its own, and is never taken hold of. */
  readonly element: null;
  /** Opens its menu at the pointer. */
  readonly openMenu: () => void;
  /** Takes a click on it. */
  readonly press: (event: MouseEvent) => void;
}

/**
 * What a click and a right click do on a thing the master put out of sight, where this seat draws it
 * faint where it stood (`FaintConcealedService`). A click presses the switch on the face of a block it
 * lands on, else the switch on the whole thing, as a click on a locked block presses its switch, and
 * says beside the pointer why where the press is turned away. A right click opens the thing's menu: for
 * the master, bringing it back and the entries for its switches (`BoardSwitchMenuService.entriesFor`);
 * for an owner who is not, pressing them alone. Neither takes hold of the thing, so it never moves.
 */
@Injectable({ providedIn: 'root' })
export class FaintPressService {
  private readonly faint = inject(FaintConcealedService);
  private readonly objectStore = inject(ObjectStore);
  private readonly concealment = inject(ConcealmentService);
  private readonly switches = inject(BoardSwitchService);
  private readonly switchMenus = inject(BoardSwitchMenuService);
  private readonly presses = inject(SwitchPressService);
  private readonly notices = inject(SwitchNoticeService);
  private readonly blockFaces = inject(BlockFaceService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly pointers = inject(PointerDeviceService);
  private readonly t = inject(TRANSLATE_FN);

  /** How the table hands on presses on a thing drawn faint, or nothing for one it does not draw faint. */
  entryOf(identifier: string): FaintPressEntry | undefined {
    if (!this.faint.isFaint(identifier)) return undefined;
    const thing = this.objectStore.get(identifier);
    if (!(thing instanceof TabletopObject)) return undefined;
    return {
      element: null,
      openMenu: () => this.openMenu(thing),
      press: (event) => void this.press(thing, event),
    };
  }

  /** Presses the switch a click on a thing drawn faint lands on, where it carries one. */
  async press(thing: TabletopObject, event: MouseEvent): Promise<void> {
    const face = thing instanceof Terrain ? this.blockFaces.faceAt(thing, event.pageX, event.pageY) : WHOLE_SWITCH_FACE;
    const held = switchPressedOn(thing, face);
    if (!held) return;
    const outcome = await this.presses.press(held);
    if (outcome === 'pressed' || outcome === 'busy') return;
    this.notices.show(this.presses.refusalWords(outcome, held), event.clientX, event.clientY);
  }

  /** The entries of the menu of a thing drawn faint; see {@link FaintPressService}. */
  entriesOf(thing: TabletopObject): ContextMenuAction[] {
    const reveal: ContextMenuAction[] = this.switches.canEdit()
      ? [{ name: this.t('feature.boardSwitch.menu.reveal'), action: () => this.concealment.revealByHand(thing) }]
      : [];
    const block = thing instanceof Terrain ? thing : null;
    const switchEntries = this.switchMenus.entriesFor(thing, {
      isDoor: block?.isDoor ?? false,
      ...(block ? { face: this.blockFaces.faceAtPointer(block) } : {}),
    });
    return [...reveal, ...switchEntries];
  }

  private openMenu(thing: TabletopObject): void {
    if (!this.pointers.isAllowedToOpenContextMenu) return;
    const entries = this.entriesOf(thing);
    if (entries.length < 1) return;
    this.contextMenu.open(this.pointers.pointers[0], entries, switchHostNameOf(thing));
  }
}
