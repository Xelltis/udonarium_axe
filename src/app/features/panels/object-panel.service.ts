import { inject, Injectable, Injector, ViewContainerRef, WritableSignal } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import type { ChatPaletteState } from '@axe/application/chat/chat-palette-registry.service';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { panelOptionAt, PointerPanelBox, sheetPanelBox, sheetPanelTitle } from '@axe/application/ui/sheet-panel';
import { VisualNovelModeService } from '@axe/application/ui/visual-novel-mode.service';
import { GameObject } from '@axe/core/sync/game-object';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CharacterSheetTarget } from '@axe/domain/tabletop/character-sheet-target';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { PanelWindowService } from '@axe/features/panels/panel-window.service';
import { Z_VISUAL_NOVEL_PANEL_ABOVE } from '@axe/ui/z-layers';

export interface ObjectPanelSize {
  width: number;
  height: number;
}

export interface ObjectPanelPlace {
  at?: { x: number; y: number };
  offset?: { x: number; y: number };
  single?: string;
}

const CHARACTER_SHEET_SIZE: ObjectPanelSize = { width: 800, height: 600 };
const CHARACTER_SHEET_OFFSET = { x: 800, y: 300 };
const CHAT_PALETTE_SIZE: ObjectPanelSize = { width: 360, height: 560 };
const REMOTE_CONTROLLER_SIZE: ObjectPanelSize = { width: 700, height: 600 };
const REMOTE_CONTROLLER_OFFSET = { x: 250, y: 175 };
/** The sheet of a picture laid on the floor, opened by the pointer. */
const FLOOR_PICTURE_SHEET: PointerPanelBox = { width: 360, height: 520, reachLeft: 180, reachUp: 120 };
const PORTRAIT_ARRANGER_SIZE: ObjectPanelSize = { width: 780, height: 620 };
const SETTLING_SIZE: ObjectPanelSize = { width: 300, height: 420 };

/** What is asked of a window of palettes as it opens, told apart from the component, which is fetched as one is opened. */
interface ChatPaletteWindow {
  open(piece: GameCharacter): void;
  takeOver(state: ChatPaletteState): void;
  /** Has what the window holds told as it goes, for the window that takes its place to go on with. */
  keep(told: (state: ChatPaletteState) => void): void;
}

/** What one of these panels needs said about it to be able to leave for a window of its own. */
interface DetachRequest {
  key: string;
  open: (host: ViewContainerRef) => void;
  restore: () => void;
  /** Whether this one is already in a window, in which case it is not offered again. */
  taken: boolean;
}

@Injectable({ providedIn: 'root' })
export class ObjectPanelService {
  private readonly panelService = inject(PanelService);
  private readonly names = inject(PieceNameService);
  private readonly speakers = inject(ChatSpeakerService);
  private readonly selectionSignalService = inject(SelectionSignalService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly visualNovel = inject(VisualNovelModeService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly injector = inject(Injector);

  /**
   * Opens the sheet panel for a piece and selects that piece on the table.
   *
   * The panel is placed by `place`, around the pointer when no point is given, and carries a button
   * to move it into a window of its own. `host` is the layer of such a window, which the panel is
   * drawn into instead of the table when given.
   */
  openSheet(
    object: CharacterSheetTarget,
    title: string,
    size: ObjectPanelSize,
    place: ObjectPanelPlace = {},
    host?: ViewContainerRef
  ): void {
    this.openSheetOn('sheet', object, title, size, place, host);
  }

  /** Opens a piece's sheet on its settings, as a menu does to have something there typed in. */
  openSheetSettings(object: GameCharacter, title: string, size: ObjectPanelSize): void {
    this.openSheetOn('settings', object, title, size, {});
  }

  private openSheetOn(
    tab: 'sheet' | 'settings',
    object: CharacterSheetTarget,
    title: string,
    size: ObjectPanelSize,
    place: ObjectPanelPlace,
    host?: ViewContainerRef
  ): void {
    this.selectionSignalService.selectObject(object.identifier, object.aliasName);
    const load = () =>
      import('@axe/features/character/game-character-sheet/game-character-sheet.component').then(
        (m) => m.GameCharacterSheetComponent
      );
    const option = this.option(object, title, size, place, {
      key: `sheet:${object.identifier}`,
      open: (layer) => this.openSheet(object, title, size, place, layer),
      restore: () => this.openSheet(object, title, size, place),
      taken: host !== undefined,
    });
    const setup = (component: {
      tabletopObject: CharacterSheetTarget | null;
      activeTab: WritableSignal<'sheet' | 'settings'>;
    }) => {
      component.tabletopObject = object;
      if (tab === 'settings') component.activeTab.set('settings');
    };
    if (host) this.panelService.openLazy(load, option, setup, host);
    else this.panelService.openLazy(load, option, setup);
  }

  /** Opens a character's sheet at the usual size, titled with the character's name when it has one. */
  openCharacterSheet(character: GameCharacter, place: ObjectPanelPlace = {}, host?: ViewContainerRef): void {
    const title = character.name.length
      ? this.t('feature.character.panel.sheetWithName', { name: character.name })
      : this.t('feature.character.panel.sheet');
    this.openSheet(character, title, CHARACTER_SHEET_SIZE, { offset: CHARACTER_SHEET_OFFSET, ...place }, host);
  }

  /**
   * Opens a window of palettes with that of a character out in it, centred on the pointer unless `place`
   * says otherwise. The palette is spoken from as its character, so none is opened for one the room does
   * not let this seat speak as (`ChatSpeakerService.maySpeakAs`).
   *
   * Like the sheet, it can be moved into a window of the browser's own, and `host` draws it into one.
   * `state` is what it goes on with, as the palettes let out of a chat window.
   */
  openChatPalette(
    character: GameCharacter,
    place: ObjectPanelPlace = {},
    host?: ViewContainerRef,
    state?: ChatPaletteState
  ): void {
    if (!this.speakers.maySpeakAs(character.identifier)) return;
    const load = () =>
      import('@axe/features/chat/chat-palette/chat-palette.component').then((m) => m.ChatPaletteComponent);
    let left = state;
    const option = this.option(
      character,
      this.t('feature.character.panel.chatPaletteWithName', { name: this.names.shown(character) }),
      CHAT_PALETTE_SIZE,
      place,
      {
        key: `palette:${character.identifier}`,
        open: (layer) => this.openChatPalette(character, place, layer, left),
        restore: () => this.openChatPalette(character, place, undefined, left),
        taken: host !== undefined,
      }
    );
    const setup = (component: ChatPaletteWindow) => {
      if (state) component.takeOver(state);
      else component.open(character);
      component.keep((now) => (left = now));
    };
    if (host) this.panelService.openLazy(load, option, setup, host);
    else this.panelService.openLazy(load, option, setup);
  }

  /**
   * Opens the remote controller for a character, near the pointer unless `place` says otherwise. The
   * controller works for its character and speaks as it, so none is opened for one the room does not
   * let this seat speak as (`ChatSpeakerService.maySpeakAs`).
   *
   * Like the sheet, it can be moved into a window of its own, and `host` draws it into one.
   */
  openRemoteController(character: GameCharacter, place: ObjectPanelPlace = {}, host?: ViewContainerRef): void {
    if (!this.speakers.maySpeakAs(character.identifier)) return;
    const load = () =>
      import('@axe/features/controller/remote-controller/remote-controller.component').then(
        (m) => m.RemoteControllerComponent
      );
    const option = this.option(
      character,
      this.t('feature.character.panel.remoteControllerWithName', { name: this.names.shown(character) }),
      REMOTE_CONTROLLER_SIZE,
      { offset: REMOTE_CONTROLLER_OFFSET, ...place },
      {
        key: `controller:${character.identifier}`,
        open: (layer) => this.openRemoteController(character, place, layer),
        restore: () => this.openRemoteController(character, place),
        taken: host !== undefined,
      }
    );
    if (host) this.panelService.openLazy(load, option, (component) => component.character.set(character), host);
    else this.panelService.openLazy(load, option, (component) => component.character.set(character));
  }

  /**
   * Opens the window a character's portraits are put in order and in folders in, one for each character:
   * from its sheet, and from wherever one of them is chosen to speak with, novel mode among them, which
   * it stands over.
   */
  openPortraitArranger(character: GameCharacter, place: ObjectPanelPlace = {}, host?: ViewContainerRef): void {
    const load = () =>
      import('@axe/features/character/portrait-arranger/portrait-arranger.component').then(
        (m) => m.PortraitArrangerComponent
      );
    const option = this.option(
      character,
      this.t('feature.character.panel.portraitsWithName', { name: this.names.shown(character) }),
      PORTRAIT_ARRANGER_SIZE,
      { single: `portraits:${character.identifier}`, ...place },
      {
        key: `portraits:${character.identifier}`,
        open: (layer) => this.openPortraitArranger(character, place, layer),
        restore: () => this.openPortraitArranger(character, place),
        taken: host !== undefined,
      }
    );
    if (this.visualNovel.active()) option.layer = Z_VISUAL_NOVEL_PANEL_ABOVE;
    if (host) this.panelService.openLazy(load, option, (component) => component.character.set(character), host);
    else this.panelService.openLazy(load, option, (component) => component.character.set(character));
  }

  /**
   * Opens the sheet of a picture laid on the floor around the pointer, about the picture: from the
   * picture's own menu, from the table's menu over a locked one, and from the master's list of objects.
   */
  openFloorPictureSheet(picture: FloorPicture): void {
    const load = () =>
      import('@axe/features/tabletop/floor-picture/floor-picture-sheet.component').then(
        (m) => m.FloorPictureSheetComponent
      );
    const option: PanelOption = {
      title: sheetPanelTitle(this.t('feature.floorPicture.sheet.title'), picture.name),
      ...panelOptionAt(this.pointerDeviceService.pointers[0], FLOOR_PICTURE_SHEET),
      about: picture,
    };
    this.panelService.openLazy(load, option, (component) => (component.picture = picture));
  }

  /**
   * Opens what its book leaves the game master to settle of a foe of an adventure, beside the pointer: from the menu of
   * the piece.
   */
  openSettling(foe: GameCharacter): void {
    const { width, height } = SETTLING_SIZE;
    const option: PanelOption = {
      title: this.t('feature.dungeonRun.settling.title', { name: this.names.shown(foe) }),
      ...sheetPanelBox(this.pointerDeviceService.pointers[0], width, height),
      about: foe,
    };
    this.panelService.openLazy(
      () => import('@axe/features/dungeon-run/foe-settling/foe-settling.component').then((m) => m.FoeSettlingComponent),
      option,
      (component) => component.pieceIdentifier.set(foe.identifier)
    );
  }

  /**
   * The panel's options, for one about what it shows: it opens nothing should that be gone, or kept
   * from this seat, by the time it arrives, and is withdrawn once this seat may no longer know of it.
   * It opens where `place` puts it.
   */
  private option(
    shown: GameObject,
    title: string,
    size: ObjectPanelSize,
    place: ObjectPanelPlace,
    detach: DetachRequest
  ): PanelOption {
    const at = place.at ?? this.pointerDeviceService.pointers[0];
    const offset = place.offset ?? { x: size.width / 2, y: size.height / 2 };
    const option: PanelOption = {
      title,
      width: size.width,
      height: size.height,
      left: at.x - offset.x,
      top: at.y - offset.y,
      windowed: detach.taken,
      controls: this.popOutControl(size, detach),
      about: shown,
    };
    if (place.single) option.single = place.single;
    return option;
  }

  /**
   * The button that sends this panel to a window of its own, and the one that puts it into a window
   * already out as a tab (`PanelWindowService.joinControl`).
   *
   * Offered only on a panel standing on the table: one already in a window has the operating
   * system's frame to close, and closing that brings the panel back here.
   */
  private popOutControl(size: ObjectPanelSize, detach: DetachRequest): PanelOption['controls'] {
    if (detach.taken) return [];
    const windows = this.injector.get(PanelWindowService);
    return [
      {
        icon: 'open_in_new',
        label: this.t('common.panel.popOut'),
        shown: () => windows.isSupported,
        press: (owner) => {
          if (owner.windowed()) return;
          const frame = owner.standingFrame;
          if (frame && frame.panelCount() > 1) {
            windows.popOutGroup(frame, this.panelService);
            return;
          }
          const went = windows.popOut({
            key: detach.key,
            width: size.width,
            height: size.height,
            open: detach.open,
            restore: detach.restore,
            pose: frame?.pose(),
          });
          if (went) owner.close();
        },
      },
      windows.joinControl(),
    ];
  }
}
