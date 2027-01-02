import { DOCUMENT } from '@angular/common';
import { inject, Injectable, Injector, Type, ViewContainerRef } from '@angular/core';
import { AiLinkViewService } from '@axe/application/agent/ai-link-view.service';
import { EFFECT_LIBRARY_MIN_SIZE, readEffectLibrarySize } from '@axe/application/effect/effect-library-size';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { MenuStateService } from '@axe/application/ui/menu-state.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { Logger } from '@axe/core/logging/logger';
import { browserLocalStorage } from '@axe/core/storage/local-preference';
import type { MenuSurface } from '@axe/domain/ui/menu-command';
import { type PanelCopyStand, type PanelPress, panelPress } from '@axe/domain/ui/panel-press';
import {
  type AskedRoomPanel,
  panelLabelKey,
  RoomPanelName,
  roomPanelNamed,
  type RoomPanelPart,
  StandingRoomPanelName,
  STATUS_AILMENT_PANEL,
} from '@axe/domain/ui/room-panel';
import { PanelWindowService } from '@axe/features/panels/panel-window.service';

/**
 * How far down the first panel without a place of its own opens: clear of the toolbars along the
 * top of the screen, which stand over panels and would hide the buttons at the right of a title bar.
 */
export const FIRST_PANEL_TOP = 64;

/** How far in from the left of the screen the chat window the room opens with stands, clear of the menu down that side. */
export const START_PANEL_LEFT = 80;

/**
 * How far in from the left the chat window the room opens with stands while the menu stands out as
 * the sheet that names its entries, down the left under its button: clear of the sheet's right edge.
 */
export const START_PANEL_BESIDE_MENU = 320;

/** The least left free to the right of the chat window the room opens with. */
const START_PANEL_RIGHT_GAP = 16;

/** The gap between the panels the room opens with, side by side and one above another. */
const START_PANEL_GAP = 8;

/**
 * How much room the widgets that start down the right of the screen take from its right edge beside
 * the chat window the room opens with: the game clock, the widest of them that low, and a gap at
 * either side of it.
 */
export const START_RIGHT_TOOLS_PX = 256;

/** The highest the chat window the room opens with may stand, from the top of the screen. */
export const START_PANEL_TOP = 10;

/** How large the chat window opens, on a screen wide enough to open it with the room. */
export const START_CHAT_SIZE = { width: 660, height: 460 } as const;

/** The least the chat window the room opens with is made wide to keep clear of the widgets down the right. */
export const START_CHAT_LEAST_WIDTH = 560;

/** How much is left free below the chat window the room opens with, on a screen tall enough to leave it. */
export const START_CHAT_BOTTOM_GAP = 20;

/** How much the dock of things to place takes at the right of the screen, with a little room beside it, in pixels. */
const PLACE_DOCK_ROOM_PX = 160;

/** How wide the connection panel opens, unless as the welcome (see `welcomePlace`). */
export const PEER_MENU_WIDTH = 420;

/** How high the connection panel opens, unless as the welcome (see `welcomePlace`). */
export const PEER_MENU_HEIGHT = 300;

/** The least the connection panel the room opens with is made high to keep clear of the chat window below it. */
export const START_PEER_MENU_LEAST_HEIGHT = 160;

/** How large the guide to the features opens, on a screen with room for it. */
export const FEATURE_GUIDE_SIZE = { width: 560, height: 640 } as const;

/** The least the guide to the features can be made, which still shows one entry whole. */
export const FEATURE_GUIDE_LEAST_SIZE = { width: 300, height: 320 } as const;

/** How large the connection panel opens as the welcome, on a screen with room for it (see `welcomePlace`). */
export const WELCOME_SIZE = { width: 460, height: 500 } as const;

/** How much is left free around the welcome, at the least, on a screen too small for it. */
const WELCOME_GAP = 16;

/**
 * Where the connection panel opens as the welcome to a browser opening the app for the first time:
 * in the middle of the screen, as large as `WELCOME_SIZE`, or as large as the screen leaves room for
 * within `WELCOME_GAP` of its edges.
 */
export function welcomePlace(view: { readonly width: number; readonly height: number }): PanelOption {
  const width = Math.min(WELCOME_SIZE.width, Math.max(0, view.width - 2 * WELCOME_GAP));
  const height = Math.min(WELCOME_SIZE.height, Math.max(0, view.height - 2 * WELCOME_GAP));
  return { width, height, left: Math.round((view.width - width) / 2), top: Math.round((view.height - height) / 2) };
}

/** How large the shelf of what is set down on the table opens, on a screen with room for it. */
const TABLE_SHELF_SIZE = { width: 290, height: 600 } as const;

/**
 * Where that shelf opens: beside the dock of things to place it is brought out from, for as much of the table as may be
 * to be seen.
 */
export function tableShelfPlace(view: { readonly innerWidth: number; readonly innerHeight: number }): StartPlace {
  const { width } = TABLE_SHELF_SIZE;
  const top = FIRST_PANEL_TOP;
  const height = Math.max(320, Math.min(TABLE_SHELF_SIZE.height, view.innerHeight - top - START_CHAT_BOTTOM_GAP));
  return { left: Math.max(0, view.innerWidth - PLACE_DOCK_ROOM_PX - width), top, width, height };
}

/** Where a panel stands and how large, as the room opens with it. */
export type StartPlace = Required<Pick<PanelOption, 'left' | 'top' | 'width' | 'height'>>;

/**
 * Where the chat window the room opens with stands: toward the bottom of the screen, as high as
 * `START_CHAT_SIZE` and no higher than `START_PANEL_TOP`; to the right of the menu's sheet where that
 * stands out (`sheetOut`), as far as the screen leaves room, and clear of the menu down the left
 * otherwise; and as wide as `START_CHAT_SIZE`, or as the room left before the widgets down the right
 * (see `START_RIGHT_TOOLS_PX`), but no narrower than `START_CHAT_LEAST_WIDTH`.
 */
export function startChatPlace(
  view: { readonly width: number; readonly height: number },
  sheetOut: boolean
): StartPlace {
  const { height } = START_CHAT_SIZE;
  const top = Math.max(START_PANEL_TOP, view.height - height - START_CHAT_BOTTOM_GAP);
  const from = sheetOut ? START_PANEL_BESIDE_MENU : START_PANEL_LEFT;
  const width = Math.min(
    START_CHAT_SIZE.width,
    Math.max(START_CHAT_LEAST_WIDTH, view.width - from - START_RIGHT_TOOLS_PX)
  );
  const beside = Math.min(START_PANEL_BESIDE_MENU, view.width - width - START_PANEL_RIGHT_GAP);
  const left = sheetOut ? Math.max(START_PANEL_LEFT, beside) : START_PANEL_LEFT;
  return { left, top, width, height };
}

/**
 * Where the connection panel the room opens with stands: above the chat window, at its left (see
 * `startChatPlace`), clear of the toolbars along the top of the screen, as high as `PEER_MENU_HEIGHT`
 * or as the room above the chat window leaves, but no lower than `START_PEER_MENU_LEAST_HEIGHT`.
 */
export function peerMenuStartPlace(
  view: { readonly width: number; readonly height: number },
  sheetOut: boolean
): StartPlace {
  const chat = startChatPlace(view, sheetOut);
  const room = chat.top - START_PANEL_GAP - FIRST_PANEL_TOP;
  const height = Math.max(START_PEER_MENU_LEAST_HEIGHT, Math.min(PEER_MENU_HEIGHT, room));
  return { left: chat.left, top: FIRST_PANEL_TOP, width: PEER_MENU_WIDTH, height };
}

/**
 * Where the guide to the features opens after the welcome: to the right of the chat window the room
 * opens with (see `startChatPlace`), at the height of the connection panel, as large as
 * `FEATURE_GUIDE_SIZE` or as the room the chat window leaves before the right of the screen leaves
 * (see `START_RIGHT_TOOLS_PX`). Where that leaves it narrower than `FEATURE_GUIDE_LEAST_SIZE`, it
 * stands over the chat window instead, as wide as that room leaves from its left and as high as the
 * room below its top, the connection panel above it left in sight for the first of the first steps.
 */
export function featureGuideStartPlace(
  view: { readonly width: number; readonly height: number },
  sheetOut: boolean
): StartPlace {
  const chat = startChatPlace(view, sheetOut);
  const top = FIRST_PANEL_TOP;
  const height = Math.max(
    FEATURE_GUIDE_LEAST_SIZE.height,
    Math.min(FEATURE_GUIDE_SIZE.height, view.height - top - START_CHAT_BOTTOM_GAP)
  );
  const right = view.width - START_RIGHT_TOOLS_PX;
  const besideChat = chat.left + chat.width + START_PANEL_GAP;
  const width = Math.min(FEATURE_GUIDE_SIZE.width, right - besideChat);
  if (width >= FEATURE_GUIDE_LEAST_SIZE.width) return { left: besideChat, top, width, height };
  return {
    left: chat.left,
    top: chat.top,
    width: Math.max(FEATURE_GUIDE_LEAST_SIZE.width, Math.min(FEATURE_GUIDE_SIZE.width, right - chat.left)),
    height: Math.max(
      FEATURE_GUIDE_LEAST_SIZE.height,
      Math.min(FEATURE_GUIDE_SIZE.height, view.height - chat.top - START_CHAT_BOTTOM_GAP)
    ),
  };
}

/**
 * The panels the room opens with, in the order they are to stand, each later one over those before:
 * on a screen with room for panels beside the table, the connection panel and the chat window below
 * it (see `peerMenuStartPlace`, `startChatPlace`); and, to a browser opening the app for the first
 * time (`welcoming`), the chat window with the connection panel as the welcome over it in place of
 * the connection panel, in the middle of the screen (see `welcomePlace`). On a phone's screen
 * (`compact`) the room opens with nothing, but the welcome rising from its bottom over the table.
 * The two panels go back to the edge their kinds were last docked at in this browser, as a reload
 * finds them; the welcome stands in the middle, as every panel opened anew floats.
 */
export function startPanels(
  view: { readonly width: number; readonly height: number },
  compact: boolean,
  welcoming: boolean,
  sheetOut = false
): [RoomPanelName, PanelOption][] {
  if (compact) return welcoming ? [['peerMenu', { risesOnPhone: true }]] : [];
  const chat: [RoomPanelName, PanelOption] = ['chatWindow', { ...startChatPlace(view, sheetOut), returnsToDock: true }];
  if (welcoming) return [chat, ['peerMenu', welcomePlace(view)]];
  return [['peerMenu', { ...peerMenuStartPlace(view, sheetOut), returnsToDock: true }], chat];
}

/**
 * What a panel may be asked for and still be opened again by its name alone: where it stands and how
 * large, whether it rises from the bottom of a phone's screen, and whether it goes back to the edge
 * its kind was last docked at.
 */
const PLACE_OPTIONS: ReadonlySet<string> = new Set(['left', 'top', 'width', 'height', 'risesOnPhone', 'returnsToDock']);

/**
 * Whether the options a panel is opened with ask only for where it stands and how large, so that
 * opening it again by its name alone gives the same panel.
 */
function asksOnlyForPlace(extra: PanelOption): boolean {
  return Object.keys(extra).every((key) => PLACE_OPTIONS.has(key));
}

/** The options a panel was opened with, but for going back to the edge its kind was docked at: it opens afloat. */
function afloat(extra: PanelOption): PanelOption {
  const { returnsToDock: _back, ...rest } = extra;
  return rest;
}

interface RoomPanel {
  load: () => Promise<Type<unknown>>;
  option: PanelOption;
  /**
   * Whether each copy of the panel shows something of its own, a tab or a mode picked in it, as
   * several are kept open side by side; its button then opens one more at every press, rather than
   * bringing forward or closing one standing.
   */
  eachItsOwn?: true;
}

/** How a press on the button of one of the room's panels asks for it (see `RoomPanelService.press`). */
export interface PanelPressWay {
  /** Whether one more is asked for beside those standing, as with Shift held. */
  readonly another?: boolean;
}

@Injectable({ providedIn: 'root' })
export class RoomPanelService {
  private readonly panelService = inject(PanelService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly injector = inject(Injector);
  private readonly aiLinkView = inject(AiLinkViewService);
  private readonly minigameView = inject(MinigameViewService);
  private readonly loadFailureNotice = inject(LOAD_FAILURE_NOTICE);
  private readonly dock = inject(PanelDockService);
  private readonly places = inject(ScreenPlacesService);
  private readonly document = inject(DOCUMENT);
  private readonly viewport = inject(ViewportService);
  private readonly menuState = inject(MenuStateService);

  private opened = 0;

  /**
   * Opens one of the room's named panels, loading its component on first use.
   *
   * Each panel opened steps a little down and right of the last, and `extra` overrides that place
   * and the panel's default size. A panel that was asked for nothing but a place and a size is known by
   * its name from then on (see `PanelOption.reopenAs`), on the table or in a window of its own, so
   * an arrangement of panels can be kept and brought back and tell which panels stand beyond its
   * reach; one opened with a `setup`, or with options of its own, is not, as its name alone would
   * not open it as it stands. `setup` is handed the component once it exists. `host` is the layer
   * of a window of its own to draw into; without it the panel stands on the table with a button to
   * move it into one.
   */
  open<T = unknown>(
    name: RoomPanelName,
    extra: PanelOption = {},
    setup?: (instance: T) => void,
    host?: ViewContainerRef
  ): void {
    const panel = this.turnedTo(name);
    this.openFrom(panel, this.panelOf(panel).load, extra, setup, host);
  }

  /** Opens the arrangement of the menus on one menu, as a toolbar asks for the lineup it draws now. */
  openMenuEditorOn(surface: MenuSurface): void {
    this.open<{ surface: { set(surface: MenuSurface): void } }>('menuEditor', {}, (panel) =>
      panel.surface.set(surface)
    );
  }

  /**
   * The panel a name asks for, turned to the part of it the name means where it means one. From there
   * on the panel goes by its own name: moved into a window of its own and brought back, it is opened
   * again by that, and keeps the part it was showing.
   */
  private turnedTo(name: RoomPanelName): StandingRoomPanelName {
    const asked = roomPanelNamed(name);
    this.turnTo(asked);
    return asked.panel;
  }

  /**
   * Turns a panel with parts to the part a name asks for, before it is drawn or brought forward: the
   * half of the AI link panel, or the game among the minigames, which asked for by its own name opens
   * on the game that waits for a bet (see `MinigameViewService.showFitting`). Every panel with parts is
   * turned here, so each is turned the same whichever way it is asked for.
   */
  private turnTo(asked: AskedRoomPanel): void {
    switch (asked.panel) {
      case 'aiLink':
        if (asked.part) this.aiLinkView.show(asked.part);
        return;
      case 'minigames':
        if (asked.part) this.minigameView.show(asked.part);
        else this.minigameView.showFitting();
        return;
    }
  }

  /** Whether a panel with parts shows the part a name asks for, as {@link turnTo} turns it. */
  private showsPart(asked: RoomPanelPart): boolean {
    switch (asked.panel) {
      case 'aiLink':
        return this.aiLinkView.tab() === asked.part;
      case 'minigames':
        return this.minigameView.game() === asked.part;
    }
  }

  /**
   * Presses the button of one of the room's panels, as a toolbar, the menu, a hotbar slot or a key
   * does (see `panelPress`): opens it where none stands by its name, brings forward one standing out
   * of sight or behind other panels, and closes the one in front. One standing only in a window of
   * its own has that window brought forward instead. A name that means a part of a panel shows that
   * part where the panel stands in front showing another.
   *
   * Asked for `another`, a panel that may stand several at a time opens one more beside those
   * standing; one that stands one at a time is pressed as ever, a second of it being none. A panel
   * whose copies each show something of their own opens one more at every press (see
   * {@link opensAnotherAtPress}).
   */
  press(name: RoomPanelName, way: PanelPressWay = {}): void {
    const asked = roomPanelNamed(name);
    if ((way.another && this.mayOpenAnother(name)) || this.opensAnotherAtPress(name)) {
      this.open(name);
      return;
    }
    const copies = this.copiesOf(asked.panel);
    const pressed = this.pressOn(copies);
    if (pressed.kind === 'close' && asked.part && !this.showsPart(asked)) {
      this.turnTo(asked);
      return;
    }
    this.carryOut(name, copies, pressed);
  }

  /**
   * Has one of the room's panels seen: brings forward one standing by its name, out of sight or
   * not, or the window of its own it stands in, and opens it where none stands. For what sends the
   * reader to a panel, which is never to close it.
   */
  show(name: RoomPanelName): void {
    const copies = this.copiesOf(roomPanelNamed(name).panel);
    const pressed = this.pressOn(copies);
    this.carryOut(name, copies, pressed.kind === 'close' ? { kind: 'forward', copy: pressed.copy } : pressed);
  }

  /**
   * Opens what follows the welcome as it is put away (see `WelcomeService`): on a phone's screen, the
   * guide to the features where its first steps are asked for (`firstSteps`), as panels open there;
   * on a wider one, the connection panel where the room opens with it, and the guide to the features
   * to its right (see `featureGuideStartPlace`). Where the guide would stand over the chat window, it
   * opens only as its first steps are asked for: a reader who starts at once is given the chat.
   */
  afterWelcome(firstSteps: boolean): void {
    if (this.viewport.isCompact()) {
      if (firstSteps) this.show('featureGuide');
      return;
    }
    const window = this.document.defaultView;
    const view = { width: window?.innerWidth ?? 0, height: window?.innerHeight ?? 0 };
    const sheetOut = this.isMenuSheetOut;
    const guide = featureGuideStartPlace(view, sheetOut);
    const coversChat = guide.left <= startChatPlace(view, sheetOut).left;
    this.openInTurn([
      ['peerMenu', { ...peerMenuStartPlace(view, sheetOut), returnsToDock: true }],
      ...(firstSteps || !coversChat ? ([['featureGuide', guide]] as const) : []),
    ]);
  }

  /** Whether the menu stands out as the sheet that names its entries, over the left of the table. */
  private get isMenuSheetOut(): boolean {
    return this.menuState.open() && !this.menuState.narrow();
  }

  /**
   * Whether one of the room's panels stands by its name, on the table or in a window of its own.
   * Read as a signal, it follows panels as they come and go.
   */
  isStanding(name: RoomPanelName): boolean {
    return this.copiesOf(roomPanelNamed(name).panel).length > 0;
  }

  /** What a press does to the copies of a panel standing, as each stands now (see `panelPress`). */
  private pressOn(copies: readonly PanelService[]): PanelPress {
    return panelPress(
      copies.map((copy) => this.standOf(copy)),
      this.frontOrder()
    );
  }

  private carryOut(name: RoomPanelName, copies: readonly PanelService[], pressed: PanelPress): void {
    switch (pressed.kind) {
      case 'open':
        this.open(name);
        return;
      case 'focusAway':
        copies[pressed.copy].standingFrame?.frameDocument().defaultView?.focus();
        return;
      case 'forward':
        this.turnedTo(name);
        copies[pressed.copy].bringForward();
        return;
      case 'close':
        copies[pressed.copy].close();
        return;
    }
  }

  /** Whether one of the room's panels may stand several at a time, so that one more can be opened beside those standing. */
  mayOpenAnother(name: RoomPanelName): boolean {
    return this.panelOf(roomPanelNamed(name).panel).option.single === undefined;
  }

  /**
   * Whether a press on the button of one of the room's panels opens one more of it whatever stands:
   * a chat window, an inventory, the file list or the object list, each copy of which shows a tab, a
   * mode or a filter of its own.
   */
  opensAnotherAtPress(name: RoomPanelName): boolean {
    return this.panelOf(roomPanelNamed(name).panel).eachItsOwn === true;
  }

  /**
   * The panels standing that were opened by a name, in the order they were opened; a panel opened
   * with something of its own to set up is known by no name, and is none of them.
   */
  private copiesOf(name: StandingRoomPanelName): readonly PanelService[] {
    return this.panelService.standingPanels().filter((panel) => panel.reopenName === name);
  }

  /** How a panel stands, as pressing its button reads it. */
  private standOf(panel: PanelService): PanelCopyStand {
    const frame = panel.standingFrame;
    const docking = frame?.docking() ?? null;
    return {
      away: frame !== null && frame.frameDocument() !== this.document,
      frontTab: frame?.frontPanel() === panel,
      folded: frame?.isFolded() ?? false,
      docked: docking !== null,
      stowed: docking !== null && this.dock.isStowed(docking.spot.side),
      order: frame?.stackOrder() ?? 0,
    };
  }

  /**
   * Where the floating panel in front of all the others on the table stands among them. A panel
   * kept on a layer of its own, as a cut-in, or drawn with no frame or not at all, takes no turn
   * among them and is left out.
   */
  private frontOrder(): number {
    const frames = new Set(
      this.panelService
        .standingPanels()
        .filter((panel) => !panel.layer && !panel.isCutIn && !panel.invisible && !panel.frameless && !panel.isGhost())
        .map((panel) => panel.standingFrame)
    );
    let front = Number.NEGATIVE_INFINITY;
    for (const frame of frames) {
      if (!frame || frame.docking() || frame.frameDocument() !== this.document) continue;
      front = Math.max(front, frame.stackOrder());
    }
    return front;
  }

  /**
   * Whether one of the room's panels that stands one at a time is standing now, or on its way to. One
   * that may stand several at a time is never told of.
   */
  isOpen(name: RoomPanelName): boolean {
    const single = this.panelOf(roomPanelNamed(name).panel).option.single;
    return single !== undefined && this.panelService.hasSingle(single);
  }

  /**
   * Closes the panel of the room that stands one at a time by this name, standing or on its way, and
   * says whether there was one; one that may stand several at a time is never closed by it.
   */
  close(name: RoomPanelName): boolean {
    const single = this.panelOf(roomPanelNamed(name).panel).option.single;
    return single !== undefined && this.panelService.closeSingle(single);
  }

  /**
   * Opens several of the room's panels together, each standing over those before it in the list.
   *
   * A panel stands over every panel opened before it, and the code of each arrives when it will.
   * All of it is fetched at once, but no panel opens before those ahead of it have opened or failed
   * to arrive.
   */
  openInTurn(requests: readonly (readonly [RoomPanelName, PanelOption?])[]): void {
    let ahead: Promise<unknown> = Promise.resolve();
    for (const [asked, extra] of requests) {
      const name = this.turnedTo(asked);
      const fetched = this.panelOf(name).load();
      fetched.catch(() => undefined);
      const inTurn = ahead.then(() => fetched);
      this.openFrom(name, () => inTurn, extra);
      // Settles after `openLazy` has opened this one, as it took hold of `inTurn` first.
      ahead = inTurn.then(
        () => undefined,
        () => undefined
      );
    }
  }

  /**
   * Fetches the code of one of the room's panels ahead of opening it, so that it can then be opened
   * at once with `openFetched`. Answers null where the code cannot be fetched, which is logged and
   * told to the reader as a panel that fails to open is.
   */
  async fetch(name: RoomPanelName): Promise<Type<unknown> | null> {
    try {
      return await this.panelOf(roomPanelNamed(name).panel).load();
    } catch (reason) {
      Logger.error('[RoomPanelService] パネルを読み込めませんでした', reason);
      this.loadFailureNotice();
      return null;
    }
  }

  /**
   * Opens one of the room's panels whose code was fetched with `fetch`, at once rather than when
   * its code arrives, standing on the table as `open` has it stand.
   */
  openFetched(name: RoomPanelName, component: Type<unknown>, extra: PanelOption = {}): void {
    this.panelService.open(component, this.optionFor(this.turnedTo(name), extra));
  }

  private openFrom<T>(
    name: StandingRoomPanelName,
    load: () => Promise<Type<unknown>>,
    extra: PanelOption = {},
    setup?: (instance: T) => void,
    host?: ViewContainerRef
  ): void {
    const option = this.optionFor(name, extra, setup, host);
    // Passed on exactly as far as there is something to pass: a trailing `undefined` is a
    // different call to anything watching, and nothing here needs to make one.
    if (host) this.panelService.openLazy(load, option, setup as (instance: unknown) => void, host);
    else if (setup) this.panelService.openLazy(load, option, setup as (instance: unknown) => void);
    else this.panelService.openLazy(load, option);
  }

  /**
   * What one of the room's panels is opened with, however its code comes: its title, its place, and
   * what its bar offers.
   *
   * A panel asked for nothing, opened by its name alone with no copy of it standing, opens where it
   * was left in this browser, at the size it was left at (see `ScreenPlacesService.recall`).
   * One never left, a second copy beside one standing, and one opened with something to set up open
   * a step down and across from the last (see `openingCorner`), over whatever stands there. A panel
   * asked for a place, as an arrangement of the windows and the panels the room opens with ask,
   * opens just there.
   */
  private optionFor<T>(
    name: StandingRoomPanelName,
    extra: PanelOption,
    setup?: (instance: T) => void,
    host?: ViewContainerRef
  ): PanelOption {
    const panel = this.panelOf(name);
    const byName = setup === undefined && asksOnlyForPlace(extra);
    const unplaced = extra.left === undefined && extra.top === undefined && host === undefined;
    const asksNothing = unplaced && setup === undefined && Object.keys(extra).length === 0;
    const kept = asksNothing && this.copiesOf(name).length === 0 ? this.places.recall(name) : null;
    const { left, top } = this.openingCorner(panel.option.width ?? 0);
    const option: PanelOption = {
      title: this.t(panelLabelKey(name)),
      windowed: host !== undefined,
      controls: host ? [] : this.popOutControl(name, extra, setup),
      ...panel.option,
      left,
      top,
      ...extra,
      ...kept,
      ...(byName ? { reopenAs: name } : {}),
    };
    this.opened += 1;
    return option;
  }

  /**
   * Where a panel this wide given no place opens: a step down and across from the last, counted from the
   * top left of the table's part of the screen, and to the right of the menu's sheet where that stands
   * out, as far as the screen leaves room, since the sheet would lie over it. Its bar is kept within the
   * table's part of the screen.
   */
  private openingCorner(width: number): { readonly left: number; readonly top: number } {
    const range = this.dock.tableRange();
    const across = ((this.opened % 20) + 1) * 5;
    const corner = Math.max(range.left, Math.min(range.left + 100 + across, range.right - FIRST_PANEL_TOP));
    const beside = Math.min(START_PANEL_BESIDE_MENU + across, range.right - width - START_PANEL_RIGHT_GAP);
    const left = this.isMenuSheetOut ? Math.max(corner, beside) : corner;
    const step = (this.opened % 10) * 20;
    const top = Math.max(range.top, Math.min(range.top + FIRST_PANEL_TOP + step, range.bottom - FIRST_PANEL_TOP));
    return { top, left };
  }

  /**
   * The button that sends a panel to a window of its own, and the one that puts it into a window
   * already out as a tab (`PanelWindowService.joinControl`).
   *
   * They are offered only on a panel standing on the table: one already in a window has the
   * operating system's own frame to close, and closing it brings the panel back here, afloat as a
   * panel opened anew, whatever edge its kind was docked at.
   */
  private popOutControl<T>(
    name: RoomPanelName,
    extra: PanelOption,
    setup?: (instance: T) => void
  ): PanelOption['controls'] {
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
            key: `room:${name}`,
            // As large as it stood, as a group of panels goes out: its content was laid out for that room.
            width: frame?.pose().box.width,
            height: frame?.pose().box.height,
            // Opened again the way it was opened here, so a panel asked for at a size, with a
            // title of its own or something to set up keeps all of it on the way out and back.
            open: (host) => this.open(name, { ...afloat(extra), left: 0, top: 0 }, setup, host),
            restore: () => this.open(name, afloat(extra), setup),
            pose: frame?.pose(),
          });
          // Closed only once the window is really there: one the browser refuses would
          // otherwise take the panel with it.
          if (went) owner.close();
        },
      },
      windows.joinControl(),
    ];
  }

  private panelOf(name: StandingRoomPanelName): RoomPanel {
    switch (name) {
      case 'chatWindow':
        return {
          load: () => import('@axe/features/chat/chat-window/chat-window.component').then((m) => m.ChatWindowComponent),
          option: { width: 700, height: 500, minWidth: 300, minHeight: 460 },
          eachItsOwn: true,
        };
      case 'peerMenu':
        return {
          load: () => import('@axe/features/lobby/peer-menu/peer-menu.component').then((m) => m.PeerMenuComponent),
          option: { width: PEER_MENU_WIDTH, height: PEER_MENU_HEIGHT },
        };
      case 'tableSetting':
        return {
          load: () =>
            import('@axe/features/tabletop/game-table-setting/game-table-setting.component').then(
              (m) => m.GameTableSettingComponent
            ),
          option: { width: 630, height: 500 },
        };
      case 'roomSettings':
        return {
          load: () =>
            import('@axe/features/room-settings/room-settings-panel/room-settings-panel.component').then(
              (m) => m.RoomSettingsPanelComponent
            ),
          option: { width: 560, height: 620 },
        };
      case 'inventory':
        return {
          load: () =>
            import('@axe/features/inventory/game-object-inventory/game-object-inventory.component').then(
              (m) => m.GameObjectInventoryComponent
            ),
          option: { width: 450, height: 600 },
          eachItsOwn: true,
        };
      case 'menuEditor':
        return {
          load: () =>
            import('@axe/features/menu/menu-editor-panel/menu-editor-panel.component').then(
              (m) => m.MenuEditorPanelComponent
            ),
          option: { width: 620, height: 560 },
        };
      case 'panelLayouts':
        return {
          load: () =>
            import('@axe/features/panels/panel-layout-panel/panel-layout-panel.component').then(
              (m) => m.PanelLayoutPanelComponent
            ),
          option: { width: 340, height: 420, minWidth: 280, minHeight: 220, single: 'panel-layouts' },
        };
      case 'bugReport':
        return {
          load: () =>
            import('@axe/features/bug-report/bug-report-panel.component').then((m) => m.BugReportPanelComponent),
          option: { width: 520, height: 640, minWidth: 320, minHeight: 360, single: 'bug-report' },
        };
      case 'featureGuide':
        return {
          load: () =>
            import('@axe/features/feature-guide/feature-guide-panel/feature-guide-panel.component').then(
              (m) => m.FeatureGuidePanelComponent
            ),
          option: {
            ...FEATURE_GUIDE_SIZE,
            minWidth: FEATURE_GUIDE_LEAST_SIZE.width,
            minHeight: FEATURE_GUIDE_LEAST_SIZE.height,
            single: 'feature-guide',
          },
        };
      case 'objectList':
        return {
          load: () =>
            import('@axe/features/gm-object-list/game-object-list-panel.component').then(
              (m) => m.GameObjectListPanelComponent
            ),
          option: { width: 460, height: 620, left: 100, top: 40 },
          eachItsOwn: true,
        };
      case 'fileStorage':
        return {
          load: () =>
            import('@axe/features/file/file-storage/file-storage.component').then((m) => m.FileStorageComponent),
          option: { width: 450, height: 600 },
          eachItsOwn: true,
        };
      case 'modelLibrary':
        return {
          load: () =>
            import('@axe/features/media/model-library/model-library.component').then((m) => m.ModelLibraryComponent),
          option: { width: 450, height: 640 },
        };
      case 'jukebox':
        return {
          load: () => import('@axe/features/media/jukebox/jukebox.component').then((m) => m.JukeboxComponent),
          option: { width: 450, height: 600 },
        };
      case 'cutInList':
        return {
          load: () => import('@axe/features/media/cut-in-list/cut-in-list.component').then((m) => m.CutInListComponent),
          option: { width: 980, height: 760 },
        };
      case 'characterGenerator':
        return {
          load: () =>
            import('@axe/features/character/game-character-generator/game-character-generator.component').then(
              (m) => m.GameCharacterGeneratorComponent
            ),
          option: { width: 500, height: 300 },
        };
      case 'characterImport':
        return {
          load: () =>
            import('@axe/features/character/import-character/import-character.component').then(
              (m) => m.ImportCharacterComponent
            ),
          option: { width: 480, height: 460 },
        };
      case 'ownedCharacters':
        return {
          load: () =>
            import('@axe/features/pl-tools/owned-character-list/owned-character-list-panel.component').then(
              (m) => m.OwnedCharacterListPanelComponent
            ),
          option: { width: 420, height: 560, left: 100, top: 40 },
        };
      case 'targetList':
        return {
          load: () =>
            import('@axe/features/tabletop/target-list/target-list-panel.component').then(
              (m) => m.TargetListPanelComponent
            ),
          option: { width: 320, height: 480, single: 'target-list' },
        };
      case 'characterRoster':
        return {
          load: () =>
            import('@axe/features/tabletop/character-roster/character-roster-panel.component').then(
              (m) => m.CharacterRosterPanelComponent
            ),
          option: { width: 360, height: 480, minWidth: 200, minHeight: 160, single: 'character-roster' },
        };
      case 'handOverview':
        return {
          load: () =>
            import('@axe/features/card/hand-overview/hand-overview-panel.component').then(
              (m) => m.HandOverviewPanelComponent
            ),
          option: { width: 480, height: 520, minWidth: 260, minHeight: 200, single: 'hand-overview' },
        };
      case 'partyList':
        return {
          load: () =>
            import('@axe/features/gm-tools/party-list/party-list-panel.component').then(
              (m) => m.PartyListPanelComponent
            ),
          option: { width: 460, height: 620, left: 120, top: 60 },
        };
      case 'buffManager':
        return {
          load: () =>
            import('@axe/features/buff/buff-manager-panel/buff-manager-panel.component').then(
              (m) => m.BuffManagerPanelComponent
            ),
          option: { width: 560, height: 420 },
        };
      case 'statusAilment':
        return {
          load: () =>
            import('@axe/features/status-ailment/status-ailment-panel/status-ailment-panel.component').then(
              (m) => m.StatusAilmentPanelComponent
            ),
          option: { width: 380, height: 460, single: STATUS_AILMENT_PANEL },
        };
      case 'effectLibrary':
        return {
          load: () =>
            import('@axe/features/effect/effect-library-panel/effect-library-panel.component').then(
              (m) => m.EffectLibraryPanelComponent
            ),
          option: {
            ...readEffectLibrarySize(browserLocalStorage()),
            minWidth: EFFECT_LIBRARY_MIN_SIZE.width,
            minHeight: EFFECT_LIBRARY_MIN_SIZE.height,
          },
        };
      case 'boardScene':
        return {
          load: () =>
            import('@axe/features/scene/scene-panel/scene-panel.component').then((m) => m.ScenePanelComponent),
          option: { width: 680, height: 600, minWidth: 320, minHeight: 320, single: 'board-scene' },
        };
      case 'scenarioText':
        return {
          load: () =>
            import('@axe/features/scenario-text/scenario-text-panel/scenario-text-panel.component').then(
              (m) => m.ScenarioTextPanelComponent
            ),
          option: { width: 640, height: 560, minWidth: 320, minHeight: 320, single: 'scenario-text' },
        };
      case 'battleCutIn':
        return {
          load: () =>
            import('@axe/features/battle-cut-in/battle-cut-in-panel/battle-cut-in-panel.component').then(
              (m) => m.BattleCutInPanelComponent
            ),
          option: { width: 480, height: 620, minWidth: 340, minHeight: 360, single: 'battle-cut-in' },
        };
      case 'mapEditor':
        return {
          load: () =>
            import('@axe/features/map-editor/editor/map-editor-panel.component').then((m) => m.MapEditorPanelComponent),
          option: { width: 1100, height: 740 },
        };
      case 'tableShelf':
        return {
          load: () =>
            import('@axe/features/map-editor/table-shelf/table-shelf.component').then((m) => m.TableShelfComponent),
          option: { ...tableShelfPlace(window), minWidth: 240, minHeight: 320, single: 'table-shelf' },
        };
      case 'dungeonGenerator':
        return {
          load: () =>
            import('@axe/features/dungeon-generator/dungeon-generator.component').then(
              (m) => m.DungeonGeneratorComponent
            ),
          option: { width: 460, height: 660, minWidth: 400, minHeight: 520 },
        };
      case 'dungeonRun':
        return {
          load: () =>
            import('@axe/features/dungeon-run/dungeon-run-panel/dungeon-run-panel.component').then(
              (m) => m.DungeonRunPanelComponent
            ),
          option: { width: 460, height: 780, minWidth: 340, minHeight: 420, single: 'dungeon-run' },
        };
      case 'roomSnapshot':
        return {
          load: () =>
            import('@axe/features/room-archive/room-snapshot-panel/room-snapshot-panel.component').then(
              (m) => m.RoomSnapshotPanelComponent
            ),
          option: { width: 460, height: 460 },
        };
      case 'scenarioPack':
        return {
          load: () =>
            import('@axe/features/scenario-pack/scenario-pack-panel/scenario-pack-panel.component').then(
              (m) => m.ScenarioPackPanelComponent
            ),
          option: { width: 480, height: 640, minWidth: 320, minHeight: 360, single: 'scenario-pack' },
        };
      case 'handout':
        return {
          load: () =>
            import('@axe/features/handout/handout-panel/handout-panel.component').then((m) => m.HandoutPanelComponent),
          option: { width: 520, height: 620, minWidth: 320, minHeight: 320, single: 'handout' },
        };
      case 'stagePlan':
        return {
          load: () =>
            import('@axe/features/stage-plan/stage-plan-panel/stage-plan-panel.component').then(
              (m) => m.StagePlanPanelComponent
            ),
          option: { width: 560, height: 620, minWidth: 320, minHeight: 320, single: 'stage-plan' },
        };
      case 'schedule':
        return {
          load: () =>
            import('@axe/features/schedule/schedule-panel/schedule-panel.component').then(
              (m) => m.SchedulePanelComponent
            ),
          option: { width: 600, height: 560, minWidth: 320, minHeight: 320, single: 'schedule' },
        };
      case 'campaign':
        return {
          load: () =>
            import('@axe/features/campaign/campaign-panel/campaign-panel.component').then(
              (m) => m.CampaignPanelComponent
            ),
          option: { width: 520, height: 640, minWidth: 320, minHeight: 320, single: 'campaign' },
        };
      case 'safety':
        return {
          load: () =>
            import('@axe/features/safety/safety-panel/safety-panel.component').then((m) => m.SafetyPanelComponent),
          option: { width: 440, height: 660, minWidth: 300, minHeight: 320, single: 'safety' },
        };
      case 'scenarioList':
        return {
          load: () =>
            import('@axe/features/scenario-share/scenario-list-panel/scenario-list-panel.component').then(
              (m) => m.ScenarioListPanelComponent
            ),
          option: { width: 640, height: 640, minWidth: 320, minHeight: 360, single: 'scenario-list' },
        };
      case 'shelf':
        return {
          load: () => import('@axe/features/shelf/shelf-panel.component').then((m) => m.ShelfPanelComponent),
          option: { width: 460, height: 620, minWidth: 300, minHeight: 360, single: 'shelf' },
        };
      case 'documents':
        return {
          load: () =>
            import('@axe/features/documents/documents-panel.component').then((m) => m.DocumentsPanelComponent),
          option: { width: 640, height: 760, minWidth: 320, minHeight: 360, single: 'documents' },
        };
      case 'replay':
        return {
          load: () =>
            import('@axe/features/replay/replay-workspace/replay-workspace.component').then(
              (m) => m.ReplayWorkspaceComponent
            ),
          option: { width: 1180, height: 760, minWidth: 720, minHeight: 480 },
        };
      case 'myDice':
        return {
          load: () =>
            import('@axe/features/dice/my-dice-setting/my-dice-setting.component').then(
              (m) => m.MyDiceSettingComponent
            ),
          option: { width: 440, height: 560, single: 'my-dice' },
        };
      case 'minigames':
        return {
          load: () =>
            import('@axe/features/minigame/minigame-panel/minigame-panel.component').then(
              (m) => m.MinigamePanelComponent
            ),
          option: { width: 600, height: 820, minWidth: 340, minHeight: 520, single: 'minigames' },
        };
      case 'diceTableSetting':
        return {
          load: () =>
            import('@axe/features/dice/dice-table-setting/dice-table-setting.component').then(
              (m) => m.DiceTableSettingComponent
            ),
          option: { width: 650, height: 400 },
        };
      case 'tabletopDisplay':
        return {
          load: () =>
            import('@axe/features/tabletop/seat-view/seat-view-panel.component').then((m) => m.SeatViewPanelComponent),
          option: { width: 480, height: 460, minWidth: 340, minHeight: 320 },
        };
      case 'skin':
        return {
          load: () => import('@axe/features/skin/skin-panel/skin-panel.component').then((m) => m.SkinPanelComponent),
          option: { width: 720, height: 860, minWidth: 460, minHeight: 520 },
        };
      case 'soundSettings':
        return {
          load: () =>
            import('@axe/features/sound-settings/sound-settings-panel/sound-settings-panel.component').then(
              (m) => m.SoundSettingsPanelComponent
            ),
          option: { width: 440, height: 680, minWidth: 340, minHeight: 360 },
        };
      case 'voiceCall':
        return {
          load: () => {
            if (AXE_EXPERIMENTAL_VOICE) {
              return import('@axe/features/voice/voice-panel/voice-panel.component').then((m) => m.VoicePanelComponent);
            }
            return Promise.reject(new Error('voice call not built in'));
          },
          option: { width: 360, height: 520, minWidth: 300, minHeight: 280, single: 'voice-call' },
        };
      case 'aiLink':
        return {
          load: () =>
            import('@axe/features/ai-link/ai-link-panel/ai-link-panel.component').then((m) => m.AiLinkPanelComponent),
          option: { width: 500, height: 720, minWidth: 360, minHeight: 400, single: 'ai-link' },
        };
    }
  }
}
