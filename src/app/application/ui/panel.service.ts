import { DOCUMENT } from '@angular/common';
import {
  ComponentRef,
  computed,
  inject,
  Injectable,
  Injector,
  reflectComponentType,
  Signal,
  signal,
  TemplateRef,
  Type,
  untracked,
  ViewContainerRef,
} from '@angular/core';
import { mayOpenWindowAbout, withdrawWhenOutOfSight } from '@axe/application/ui/out-of-sight-windows';
import { LOAD_FAILURE_NOTICE, PANEL_FRAME_COMPONENT } from '@axe/application/ui/overlay-components';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { isTabbablePanel } from '@axe/application/ui/panel-drag-helpers';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { injectorHoldingDialogs } from '@axe/application/ui/window-dialogs';
import { EventChannel } from '@axe/core/event/event-channel';
import { Logger } from '@axe/core/logging/logger';
import { GameObject } from '@axe/core/sync/game-object';
import { clamp } from '@axe/core/util/clamp';
import { CardStack } from '@axe/domain/card/card-stack';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import type { DockPlace, DockSide, PanelDocking } from '@axe/domain/ui/panel-dock';

export type PanelRotationDegrees = 0 | 90 | 180 | 270;

function panelKindOf(childComponent: Type<unknown>): string {
  const selector = reflectComponentType(childComponent)?.selector;
  return selector && selector.length > 0 ? selector : '';
}

/**
 * A button the panel's content asks to stand in the title bar.
 *
 * A panel of any kind wears the same frame, so what a particular one offers - following the
 * newest line, taking the box off - has nowhere of its own to sit. The content hands these
 * over and the frame draws them beside its own.
 */
export interface PanelHeaderControl {
  /** The material icon drawn on it. */
  icon: string;
  label: string;
  active: boolean;
  /** How many of what it opens there are, counted on it, as the marks on lines; none drawn where left out or 0. */
  count?: number;
  /** Does what it is for, handed the button pressed, from whose foot what it opens may hang. */
  press: (button?: HTMLElement) => void;
}

/**
 * A button in the titlebar belonging to whoever opened the panel.
 *
 * It is handed the panel when it is pressed, because it is built before the panel exists and
 * has no other way to reach it — sending the panel somewhere else is the whole point of one.
 */
export interface PanelFrameControl {
  icon: string;
  label: string;
  press: (panel: PanelService) => void;
  /**
   * Whether it is drawn just now on the panel its frame is showing, which it is handed; always, where
   * this is left out. Read as a signal, so it can come and go.
   */
  shown?: (panel: PanelService) => boolean;
}

/** A panel's size in pixels. */
export interface PanelSize {
  readonly width: number;
  readonly height: number;
}

export interface PanelOption {
  title?: string;
  left?: number;
  top?: number;
  width?: number;
  height?: number;
  minWidth?: number;
  minHeight?: number;
  rotationDegrees?: PanelRotationDegrees;

  isCutIn?: boolean;
  cutInIdentifier?: string;
  invisible?: boolean;
  minimizeToContent?: boolean;
  frameless?: boolean;
  /**
   * Whether the panel rises from the bottom of a phone's screen as high as what it shows, with the
   * table left in sight above it, rather than filling the screen as every panel does there.
   */
  risesOnPhone?: boolean;
  /**
   * The least size the panel's content needs as it stands, which the frame keeps the panel at and
   * inside the window and which keeps it from being folded; null while it needs none. Asked again
   * every half second, since what the content shows may change.
   */
  leastSize?: () => PanelSize | null;

  /**
   * Whether this panel is being drawn in a window of its own rather than on the table.
   *
   * What a panel offers can turn on it. A menu opened where the pointer is has nowhere to
   * appear in a window the pointer was never followed across, so a panel that leans on one
   * needs something else to offer there.
   */
  windowed?: boolean;

  /** Buttons for the titlebar that belong to whoever opened the panel. */
  controls?: readonly PanelFrameControl[];

  /**
   * Where this panel sits, for one opened by something that lives above where panels go.
   *
   * Left out, the panel takes its turn among the others as the reader brings them forward.
   */
  layer?: number;

  /**
   * A name that only one panel at a time may hold.
   *
   * A button that opens a panel under this name can close it again with `closeSingle`, so
   * pressing it twice puts the panel away rather than burying the screen in copies of it.
   */
  single?: string;

  /**
   * The thing in the room the panel is about, as a piece's sheet is about the piece. A panel fetched
   * with `openLazy` opens only while the thing is still in the room and this seat may know of it, and
   * a panel about something is withdrawn once this seat may no longer know of it (see
   * `PanelService.about`).
   */
  about?: GameObject;

  /**
   * The name the panel can be opened again by, for whatever keeps which panels stand where. Left
   * out by a panel that cannot be opened by a name alone, as one about a single piece.
   */
  reopenAs?: string;

  /**
   * Whether the panel goes back to the edge of the screen its kind was last docked at in this
   * browser, as the panels the room opens with do, so that a reload brings back the docks that stood.
   * Left out, as by a panel opened anew from a button, the panel opens afloat on the table.
   */
  returnsToDock?: boolean;

  /**
   * Whether `left` and `top` are only where the panel would rather open, and it opens at the clear
   * place nearest there on the table instead: out of the way of the panels and the tools standing
   * there as it opens, or over as little of them as may be (see `ScreenPlacesService.openingPlace`).
   * Left out, it opens just where it is asked to. A panel drawn in a window of its own, turned
   * sideways, or filling a phone's screen opens where it is asked to all the same.
   */
  seeksRoom?: boolean;
}

/** Where a frame stands and how large, in pixels. */
export interface PanelBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/**
 * How a frame stands floating on the table, which the panels it holds take with them where they are
 * moved out to another window: the box it floats at, whether it is folded to its bar, and its
 * quarter-turn. Panels coming back stand in a frame posed as the one they left (see `PanelFrame.pose`).
 */
export interface PanelPose {
  readonly box: PanelBox;
  readonly folded: boolean;
  readonly rotation: PanelRotationDegrees;
}

/** A panel on its way from one frame to another. What it holds belongs to the frame. */
export interface PanelHandoff {
  panel: PanelService;
}

/**
 * What the frame a panel is drawn in offers it.
 *
 * Named rather than imported, since the frame lives a layer above this one. A frame may come
 * to hold more than one panel, so a panel asks it to be taken away rather than tearing the
 * frame down itself.
 */
export interface PanelFrame {
  /** Tells one frame from another. */
  readonly frameKey: string;
  /** Builds a panel into a place of its own in this frame, and answers with what it built. */
  openTab: <T>(childComponent: Type<T>, panel: PanelService) => ComponentRef<T>;
  setInitialRotation: (degrees: PanelRotationDegrees) => void;
  /** A component cannot take itself away, so it is handed the means to. */
  claimSelf: (self: { destroy: () => void }) => void;
  /** Puts one panel away. The frame goes with the last of them. */
  closeTab: (panel: PanelService) => void;
  /** Takes a panel in from another frame, the ground it stands on and all. */
  takeIn: (handoff: PanelHandoff) => void;
  /** Hands every panel it holds out, ready to be taken in elsewhere. */
  handOverAll: () => PanelHandoff[];
  panelCount: () => number;
  /** How big the frame is standing right now, which a panel's own remembered size is not. */
  frameSize: () => { width: number; height: number };
  /** The document the frame is drawn in, which is another window's once it has been taken out. */
  frameDocument: () => Document;
  /** The frame goes, whatever it is holding. */
  dismissFrame: () => void;
  /**
   * Has a panel it holds seen: its tab brought to the front of the frame, the frame unfolded where
   * it was folded to its bar, and the frame brought in front of the other panels.
   */
  bringForward: (panel: PanelService) => void;
  /** The panels it holds, in the order their tabs stand. */
  heldPanels: () => readonly PanelService[];
  /** The panel whose tab is in front, or null for a frame holding none. */
  frontPanel: () => PanelService | null;
  /** Hands one panel it holds out, ready to be taken in elsewhere; null for a panel it does not hold. */
  handOver: (panel: PanelService) => PanelHandoff | null;
  /**
   * Puts the tabs it holds in the order given, those not named after them, and one of them in
   * front; the panel it showed stays in front where none is named or the one named is not held.
   */
  arrangeTabs: (order: readonly PanelService[], front: PanelService | null) => void;
  /**
   * Whether the frame stands as it was placed and sized, or folded from that: not filling the
   * window, shrunk to its content or grown to fit it, which are ways its panel shows itself.
   */
  isAtRest: () => boolean;
  /** Where the frame stands and how large it is at rest, whatever way it shows its panel just now. */
  restingBox: () => PanelBox;
  /**
   * How the frame stands floating, whatever way it shows its panels just now: at the box it stood at
   * before it was docked, while it is docked, and at the box it comes back to, while it fills the
   * screen or is shrunk to its content; folded or not, and turned as it keeps.
   */
  pose: () => PanelPose;
  /** Whether it is folded to its bar, read as a signal. */
  isFolded: () => boolean;
  /** Whether it is shrunk to its content, read as a signal. */
  isShrunk: () => boolean;
  /**
   * Stands a frame at rest at a box, folded to its bar or not, in front of the other panels: kept
   * inside the window and no smaller than any panel it holds allows, with no word to its panels of
   * a resize by the reader. A frame not at rest is left as it is.
   * Whatever its panels show is left as it is.
   */
  standAt: (box: PanelBox, folded: boolean) => void;
  /** Where it stands among the panels, the higher the nearer the front. */
  stackOrder: () => number;
  /** Brings the frame in front of the other panels as it is, neither unfolding it nor changing its tab. */
  raise: () => void;
  /**
   * Where the frame is docked at a side of the screen, and the box it stood at before, floating;
   * null while it floats. Read as a signal. A frame comes away from its side by itself once it holds
   * a panel that may not be docked, as one turned see-through.
   */
  docking: () => PanelDocking | null;
  /**
   * Docks the frame at a place of a column at a side of the screen, or under the panel docked at a
   * side where only the side is given, behind every panel that floats: unfolded, or folded to its
   * bar where `folded` asks and the panel beside it is not. `before` is the box it stands at once it
   * comes away again: its box at rest, where that is left out. Answers whether it docked: not where
   * it may not be docked just now, the docking code is not at hand, or the column holds as many
   * panels as it may.
   */
  dockAt: (at: DockSide | DockPlace, before?: PanelBox, folded?: boolean) => boolean;
  /** Takes the frame off the side it is docked at, back to the box it stood at before, in front of the other panels. */
  undock: () => void;
}

type PanelServiceAssignableKey =
  | 'layer'
  | 'title'
  | 'top'
  | 'left'
  | 'width'
  | 'height'
  | 'minWidth'
  | 'minHeight'
  | 'isCutIn'
  | 'cutInIdentifier'
  | 'invisible'
  | 'minimizeToContent'
  | 'frameless'
  | 'risesOnPhone'
  | 'leastSize';

/** The least a panel may be made high where it is opened saying nothing of it. */
export const PANEL_LEAST_HEIGHT_PX = 100;

@Injectable()
export class PanelService {
  private readonly overlays = inject(OverlayLayers);
  private readonly document = inject(DOCUMENT);
  /** Told when the code of a panel opened by `openLazy` cannot be fetched. */
  private readonly loadFailureNotice = inject(LOAD_FAILURE_NOTICE);
  private readonly injector = inject(Injector);
  /** The frame this panel stands in, followed as it moves from one frame to another; null once it is closed. */
  private readonly heldIn = signal<PanelFrame | null>(null);

  /**
   * The side of the screen the frame this panel stands in is docked at; null while it floats or
   * stands in no frame. Read as a signal.
   */
  readonly dockedAt = computed<DockSide | null>(() => this.heldIn()?.docking()?.spot.side ?? null);

  /** Whether the frame this panel stands in is folded to its bar, its content out of sight. Read as a signal. */
  readonly folded = computed(() => this.heldIn()?.isFolded() ?? false);
  private get frame(): PanelFrame | null {
    return this.heldIn();
  }
  private set frame(frame: PanelFrame | null) {
    this.heldIn.set(frame);
  }
  private actionRotationDegrees: PanelRotationDegrees = 0;
  private static readonly singles = new Map<string, PanelService>();
  /** The single names asked for and not arrived yet, each with the latest request for it. */
  private static readonly opening = new Map<string, object>();
  /**
   * Bumped whenever a name is spoken for or let go of, so that `hasSingle` can be followed.
   *
   * A button that opens a panel has to know when that panel goes, and it goes by ways the
   * button never hears about: its own close box, another panel taking the name, the reader
   * pressing escape. Answering from a flag the button sets itself leaves it lit over a panel
   * that is no longer there, and the next press opens what it meant to close.
   */
  private static readonly singlesVersion = signal(0);
  /** Every panel standing with its content built, in the order they were opened. */
  private static readonly standing = new Set<PanelService>();
  /** Bumped whenever a panel comes to stand or goes, so that `standingPanels` can be followed. */
  private static readonly standingVersion = signal(0);
  /** The frames put up in each layer, in the order they were put up, each until it goes (see `framesIn`). */
  private static readonly framesByLayer = new Map<ViewContainerRef, Set<PanelFrame>>();
  /** The name this panel can be opened again by, empty for one that has none (see `PanelOption.reopenAs`). */
  reopenName = '';
  /** Whether this panel goes back to where its kind was last docked (see `PanelOption.returnsToDock`). */
  returnsToDock = false;
  /**
   * The thing in the room this panel is about, or null for one about nothing in particular: set from
   * `PanelOption.about` as it opens, and by content that comes to show something else, as a palette
   * switched to another piece does.
   *
   * The panel is withdrawn once this seat may no longer know of the thing: the master puts it out of
   * sight, or puts away what holds it, while this seat is neither the master nor the one who owns it;
   * the seat stops being the master; or the thing passes to another owner while it is away. A master
   * looking at the table as a player would keeps theirs. It does not open again once the thing comes
   * back into sight.
   */
  readonly about = signal<GameObject | null>(null);
  private withdrawnOutOfSight = false;
  /**
   * Whether the panel was withdrawn because this seat may no longer know of what it is about (see
   * `about`). What the content left half typed is then let go of as it goes, rather than written as it
   * is when the reader closes the panel.
   */
  get isWithdrawn(): boolean {
    return this.withdrawnOutOfSight;
  }
  private readonly _title = signal('');
  /** The title shown in the panel's title bar. */
  get title(): string {
    return this._title();
  }
  set title(value: string) {
    this._title.set(value);
  }

  private readonly _titleTooltip = signal('');
  /** Tooltip text shown over the panel's title. Empty for none. */
  get titleTooltip(): string {
    return this._titleTooltip();
  }
  set titleTooltip(value: string) {
    this._titleTooltip.set(value);
  }
  left: number = 0;
  top: number = 0;
  width: number = 100;
  height: number = 100;
  minWidth: number = 100;
  minHeight: number = PANEL_LEAST_HEIGHT_PX;
  isCutIn: boolean = false;
  cutInIdentifier: string = '';
  /** Zero for a panel that takes its turn among the others, which is nearly all of them. */
  layer: number = 0;
  /** The single name this panel is found by, as it was opened or as it has taken since; none without one. */
  private heldSingle: string | null = null;
  invisible: boolean = false;
  /**
   * Whether the title bar's minimise button shrinks this panel to its content rather than folding
   * it to its bar, for a panel whose content is all there is to it.
   */
  minimizeToContent: boolean = false;
  frameless: boolean = false;
  /** Whether the panel rises from the bottom of a phone's screen as high as what it shows, as {@link PanelOption.risesOnPhone} asks. */
  risesOnPhone: boolean = false;
  /** The least size the panel's content needs, as {@link PanelOption.leastSize} gives it; null for none. */
  leastSize: (() => PanelSize | null) | null = null;
  /**
   * Whether the panel is folded to its title bar: whether the frame it stands in is, read from that
   * frame as it folds and unfolds, by whatever way, and as the panel moves from one frame to another.
   * False while it stands in none.
   */
  readonly isMinimized: Signal<boolean> = computed(() => this.heldIn()?.isFolded() ?? false);
  /**
   * Whether the panel is shrunk to its content, which the content asks for with `shrinkRequest$`:
   * whether the frame it stands in is, read from that frame as it shrinks and is let out, and as the
   * panel moves from one frame to another. False while it stands in none.
   */
  readonly isShrunk: Signal<boolean> = computed(() => this.heldIn()?.isShrunk() ?? false);
  /**
   * Whether the panel, shrunk to its content, stands as wide as the content is, as the turn order
   * laid across does, rather than as the narrow bar every shrunk panel is. The content says so.
   */
  readonly shrunkToContentWidth = computed(() => this.contentWidthAsked()?.() ?? false);
  private readonly contentWidthAsked = signal<Signal<boolean> | null>(null);

  /**
   * Has the panel, shrunk to its content, stand as wide as the content while the given signal is
   * true. The content calls it once and calls what comes back as it goes, which takes the ask back
   * unless other content has asked since.
   */
  shrinkToContentWidthWhen(asks: Signal<boolean>): () => void {
    this.contentWidthAsked.set(asks);
    return () => {
      if (untracked(this.contentWidthAsked) === asks) this.contentWidthAsked.set(null);
    };
  }
  /** Buttons the content put in the title bar, beside the ones every panel wears. */
  readonly headerControls = signal<readonly PanelHeaderControl[]>([]);

  /**
   * How many things the content holds that the local user has not seen yet, as lines arrived in a
   * chat: counted on the head the frame is drawn with while it is docked, folded or not. None by default.
   */
  readonly unseen = signal(0);

  /**
   * What the content draws in the head the frame is drawn with while it is docked, between its name
   * and its buttons, as the tabs of a chat: none by default, and none while the frame is folded.
   */
  readonly headContent = signal<TemplateRef<unknown> | null>(null);

  /**
   * Whether the content runs to the edges of the frame while it is docked, without the padding a
   * body is given otherwise: for a content that draws itself flat on the island there, as a chat
   * does. False by default, which keeps a docked panel laid out as it floats.
   */
  readonly flushWhenDocked = signal(false);

  /**
   * Controls put there by whatever opened the panel, rather than by what it is showing.
   *
   * Kept apart from `headerControls` because the content owns that one and replaces it
   * wholesale; anything the opener added would go with it.
   */
  readonly panelControls = signal<readonly PanelFrameControl[]>([]);
  /**
   * Standing with its box taken off: no ground, no frame, no title, only what it holds.
   *
   * The buttons are drawn to stand out instead, since they are all that is left to work it by.
   */
  readonly isGhost = signal(false);
  /** What kind of panel this is, taken from the selector of what it was opened with. */
  readonly panelKind = signal('');

  /** Whether the panel stands in a window of its own, for content that has to work differently there. */
  readonly windowed = signal(false);
  /**
   * Fires when this panel is brought to the front of its frame, or lands in one of its own.
   *
   * A panel drawn behind another has no size, so everything it measured of itself while it
   * was back there reads zero. This is where it measures again.
   */
  readonly activated$ = new EventChannel<void>();
  private readonly _chatTab = signal<ChatTab | null>(null);
  /** The chat tab a chat window panel is showing, or null for a panel that shows none. */
  get chatTab(): ChatTab | null {
    return this._chatTab();
  }
  set chatTab(value: ChatTab | null) {
    this._chatTab.set(value);
  }
  cardStack: CardStack | null = null;
  scrollablePanel: HTMLDivElement | null = null;
  private isScrollablePanelClaimed = false;
  readonly scrollToBottom$ = new EventChannel<void>();
  /**
   * Asks the frame to grow to a size, or to give back the one it had.
   *
   * The frame owns the size - it is written on the panel's own element and remembered across a
   * shrink - so the content asks rather than writing it, the way it asks to be shrunk.
   */
  readonly resizeRequest$ = new EventChannel<{ width: number; height: number } | null>();
  /**
   * Asks the frame to stand at least so wide, keeping its height, for content that needs the room; or,
   * with null, to give back the size it had before. A frame already as wide is left as it is, and so
   * is the size the reader resized it to in between (see {@link resizeRequest$}).
   */
  readonly widenRequest$ = new EventChannel<number | null>();
  /**
   * Fires with the frame's new size when the reader has resized it by its edge with this panel in
   * front, for a panel that keeps the size it was left at. A size the frame was given from code, as
   * by full screen or a narrow screen, does not fire it.
   */
  readonly resized$ = new EventChannel<PanelSize>();
  /**
   * Asks the frame to shrink the panel to its content, or to let it out again.
   *
   * Shrunk to its content is a way of showing the panel that the content chooses, as the inventory
   * does for the turn order alone. It is apart from minimising, which folds any panel to its bar
   * from the title bar. Shrinking is the frame's own doing - it puts the panel's size aside to give
   * back - so the content asks rather than writing `isShrunk` itself.
   */
  readonly shrinkRequest$ = new EventChannel<boolean>();
  /** Whether this panel still stands in a frame, which stops being true once it is closed. */
  get isShow(): boolean {
    return this.frame !== null;
  }

  /**
   * Offers the element that scrolls for this panel, unless the content has already claimed one of
   * its own.
   */
  setDefaultScrollablePanel(panel: HTMLDivElement): void {
    if (this.isScrollablePanelClaimed) return;
    this.scrollablePanel = panel;
  }

  /**
   * Makes an element the panel's scrolling area for good, so the frame's default can no longer
   * replace it.
   */
  claimScrollablePanel(panel: HTMLDivElement): void {
    this.isScrollablePanelClaimed = true;
    this.scrollablePanel = panel;
  }

  /**
   * Closes the panel holding this name, and says whether there was one to close.
   *
   * A panel still on its way counts as one: a name asked for and not yet arrived is taken
   * back, and the panel is dropped when it lands rather than opening after the reader has
   * asked it to go away.
   */
  closeSingle(name: string): boolean {
    if (PanelService.opening.delete(name)) {
      PanelService.noteSingles();
      return true;
    }

    const open = PanelService.singles.get(name);
    if (!open) return false;
    open.close();
    return true;
  }

  private static noteSingles(): void {
    PanelService.singlesVersion.update((version) => version + 1);
  }

  /**
   * Has this panel found by another single name from now on, letting go of the one it held, as a
   * panel that comes to show something else is then found by that. A panel already holding the name
   * closes, as one does when another is opened under it.
   */
  holdAsSingle(name: string): void {
    const held = this.heldSingle;
    if (held === name) return;
    const other = PanelService.singles.get(name);
    if (other && other !== this) other.close();
    if (held && PanelService.singles.get(held) === this) PanelService.singles.delete(held);
    PanelService.singles.set(name, this);
    this.heldSingle = name;
    PanelService.noteSingles();
  }

  /**
   * Whether a panel is standing under this name.
   *
   * `closeSingle` answers the same question but shuts the panel to do it, which is no use to
   * anything that only wants to know. One still being opened counts as open, for the same
   * reason it does there.
   */
  hasSingle(name: string): boolean {
    PanelService.singlesVersion();
    return PanelService.opening.has(name) || PanelService.singles.has(name);
  }

  /**
   * Every panel standing now, in the order they were opened; a frame standing empty is none. Read
   * as a signal, it is followed as panels come and go and as one moves from a frame to another.
   */
  standingPanels(): readonly PanelService[] {
    PanelService.standingVersion();
    return [...PanelService.standing];
  }

  /**
   * The layer of the window this panel stands in, for what it opens, or nothing on the table.
   *
   * A panel opened from a panel in a window of its own belongs over there with it. Put on the
   * table instead, it opens in a window the reader is not looking at and has to be fetched back
   * across to be put away.
   */
  private windowLayer(): ViewContainerRef | null {
    return this.overlays.layerFor(this.frame?.frameDocument());
  }

  /** The frame a panel stands in, as the layer it is put in names it. */
  private panelFrame(layer: ViewContainerRef): Type<PanelFrame> {
    const frame = layer.injector.get(PANEL_FRAME_COMPONENT);
    if (!frame) throw new Error('[PanelService] no panel frame has been handed in');
    return frame;
  }

  /**
   * Opens a component in a new panel frame and returns the component instance.
   *
   * Without a parent container, a panel opened from a panel in a detached window opens in that
   * window, and anywhere else on the table. A `single` name closes the panel already holding it
   * first. A rotation set by `runWithInitialRotation` applies when the option names none, and the
   * position is kept inside the viewport. The panel is among `standingPanels` until its content goes.
   * One opened `about` a thing this seat may not know of is withdrawn at once (see `about`). A
   * `single` panel opened again while the one it replaces stands docked at a side takes that one's
   * place in its frame, and is brought forward there, docked still.
   */
  open<T>(childComponent: Type<T>, option?: PanelOption, parentViewContainerRef?: ViewContainerRef): T {
    const windowLayer = parentViewContainerRef ? null : this.windowLayer();
    if (windowLayer) option = { ...option, windowed: true };
    else if (option?.seeksRoom && !parentViewContainerRef) option = this.seated(option);
    if (!parentViewContainerRef) {
      parentViewContainerRef = windowLayer ?? this.overlays.mainLayer();
    }
    const ended = new AbortController();
    const injector = injectorHoldingDialogs(parentViewContainerRef.injector, ended.signal);

    const replaced = option?.single ? PanelService.singles.get(option.single) : undefined;
    const dockedHome = replaced?.frame?.docking() ? replaced.frame : null;
    if (!dockedHome) replaced?.close();

    const panelComponentRef = parentViewContainerRef.createComponent(this.panelFrame(parentViewContainerRef), {
      index: parentViewContainerRef.length,
      injector,
    });
    panelComponentRef.instance.claimSelf(panelComponentRef);
    PanelService.holdInLayer(parentViewContainerRef, panelComponentRef);

    const childPanelService: PanelService = panelComponentRef.injector.get(PanelService);
    childPanelService.frame = panelComponentRef.instance;
    const bodyComponentRef: ComponentRef<T> = panelComponentRef.instance.openTab(childComponent, childPanelService);

    childPanelService.panelKind.set(panelKindOf(childComponent));
    const inheritedOption = this.withInheritedRotation(option, this.actionRotationDegrees);
    if (inheritedOption) this.applyPanelOption(panelComponentRef, childPanelService, inheritedOption);
    if (option?.windowed) childPanelService.windowed.set(true);
    if (option?.controls) childPanelService.panelControls.set(option.controls);
    const single = option?.single;
    if (single) {
      PanelService.singles.set(single, childPanelService);
      childPanelService.heldSingle = single;
      PanelService.noteSingles();
    }
    childPanelService.reopenName = option?.reopenAs ?? '';
    childPanelService.returnsToDock = option?.returnsToDock === true;
    childPanelService.about.set(option?.about ?? null);
    const stopWatchingSight = withdrawWhenOutOfSight(
      childPanelService.injector,
      () => {
        const about = childPanelService.about();
        return about ? [about] : [];
      },
      () => childPanelService.withdraw()
    );
    PanelService.standing.add(childPanelService);
    PanelService.standingVersion.update((version) => version + 1);
    // Hung on the body rather than on the frame, since a panel may outlive the frame it was
    // opened in without ever having gone away.
    bodyComponentRef.onDestroy(() => {
      stopWatchingSight();
      ended.abort();
      childPanelService.frame = null;
      if (PanelService.standing.delete(childPanelService)) {
        PanelService.standingVersion.update((version) => version + 1);
      }
      const held = childPanelService.heldSingle;
      if (held && PanelService.singles.get(held) === childPanelService) {
        PanelService.singles.delete(held);
        PanelService.noteSingles();
      }
    });
    if (replaced && dockedHome) PanelService.replaceDocked(replaced, dockedHome, childPanelService);

    return bodyComponentRef.instance as T;
  }

  /** The option of a panel that seeks room, placed at the clear place nearest where it asked to open (see `PanelOption.seeksRoom`). */
  private seated(option: PanelOption): PanelOption {
    const { left, top, width, height } = option;
    if (left === undefined || top === undefined || width === undefined || height === undefined) return option;
    const turned = option.rotationDegrees ?? this.actionRotationDegrees;
    if (turned === 90 || turned === 270 || this.injector.get(ViewportService).isCompact()) return option;
    return { ...option, ...this.injector.get(ScreenPlacesService).openingPlace({ width, height }, { left, top }) };
  }

  /**
   * Puts a panel just opened in the place of the one it replaces in a docked frame, and brings it
   * forward there, then closes the one replaced. A panel that may not stand there, as one opened in
   * a window of its own, is left in its own frame, and the one replaced is closed all the same.
   */
  private static replaceDocked(replaced: PanelService, home: PanelFrame, panel: PanelService): void {
    const own = panel.frame;
    if (own && panel.isTabbable && own.frameDocument() === home.frameDocument()) {
      for (const handoff of own.handOverAll()) home.takeIn(handoff);
      own.dismissFrame();
      const order = home
        .heldPanels()
        .filter((held) => held !== panel)
        .map((held) => (held === replaced ? panel : held));
      home.arrangeTabs(order, panel);
      home.bringForward(panel);
    }
    replaced.close();
  }

  /**
   * Puts up a frame with nothing in it, for a panel pulled out of a group to stand in.
   *
   * Everything else opens a frame and a panel together; a panel torn off already exists and
   * only wants somewhere to be.
   */
  openFrame(option?: PanelOption, parentViewContainerRef?: ViewContainerRef): PanelFrame {
    const parent = parentViewContainerRef ?? this.overlays.mainLayer();
    const panelComponentRef = parent.createComponent(this.panelFrame(parent), {
      index: parent.length,
      injector: parent.injector,
    });
    panelComponentRef.instance.claimSelf(panelComponentRef);
    PanelService.holdInLayer(parent, panelComponentRef);
    if (option) {
      this.applyPanelOption(panelComponentRef, panelComponentRef.injector.get(PanelService), option);
    }
    return panelComponentRef.instance;
  }

  /**
   * The frames standing in a layer, in the order they were put up there; none for a layer that holds
   * none. A window of its own draws its panels in the one frame of a layer of its own, which is how
   * that frame is found to take more panels in.
   */
  framesIn(layer: ViewContainerRef): readonly PanelFrame[] {
    return [...(PanelService.framesByLayer.get(layer) ?? [])];
  }

  /** Counts a frame among those standing in the layer it was put up in, until it goes. */
  private static holdInLayer(layer: ViewContainerRef, ref: ComponentRef<PanelFrame>): void {
    const held = PanelService.framesByLayer.get(layer) ?? new Set<PanelFrame>();
    held.add(ref.instance);
    PanelService.framesByLayer.set(layer, held);
    ref.onDestroy(() => {
      held.delete(ref.instance);
      if (held.size === 0 && PanelService.framesByLayer.get(layer) === held) PanelService.framesByLayer.delete(layer);
    });
  }

  /**
   * Fetches a panel component and opens it once it arrives, running `setup` on the instance.
   *
   * A `single` name counts as open while the code is on its way, so `closeSingle` in the meantime
   * stops it opening at all, and asking for it again meanwhile has the latest request open in place
   * of the earlier. A panel `about` a thing gone from the room, or kept from this seat, by the time it
   * arrives opens nothing. A failed fetch is logged, opens nothing and goes to `loadFailureNotice`; a
   * panel that arrives but fails to open is only logged.
   */
  openLazy<T>(
    factory: () => Promise<Type<T>>,
    option?: PanelOption,
    setup?: (instance: T) => void,
    parentViewContainerRef?: ViewContainerRef
  ): void {
    const inheritedOption = this.withInheritedRotation(option, this.actionRotationDegrees);
    // A panel that fails to arrive says nothing for itself: the promise rejects into nowhere
    // and the reader is left looking at a menu item that appears to do nothing.
    const single = option?.single;
    const request = {};
    if (single) {
      PanelService.opening.set(single, request);
      PanelService.noteSingles();
    }
    const isLatest = () => !!single && PanelService.opening.get(single) === request;

    factory()
      .then(
        (childComponent) => {
          // Asked to close while it was being fetched, or asked for again since, this request never
          // opens at all.
          if (single) {
            if (!isLatest()) return;
            PanelService.opening.delete(single);
          }
          if (option?.about && !mayOpenWindowAbout(option.about, this.injector)) return;

          const instance = this.open(childComponent, inheritedOption, parentViewContainerRef);
          setup?.(instance);
        },
        (reason) => {
          // The name is let go of as well, or nothing under it could ever be opened again.
          if (single && isLatest()) PanelService.opening.delete(single);
          Logger.error('[PanelService] パネルを読み込めませんでした', reason);
          this.loadFailureNotice();
        }
      )
      .catch((reason) => {
        Logger.error('[PanelService] パネルを開けませんでした', reason);
      })
      .finally(() => {
        if (single) PanelService.noteSingles();
      });
  }

  /**
   * Runs an action so that panels it opens face the given side of the table, unless their option
   * names a rotation.
   *
   * Menus on a table seen from above wrap their actions in this. The previous rotation is put back
   * afterwards.
   */
  runWithInitialRotation<T>(rotationDegrees: PanelRotationDegrees, action: () => T): T {
    const previous = this.actionRotationDegrees;
    this.actionRotationDegrees = rotationDegrees;
    try {
      return action();
    } finally {
      this.actionRotationDegrees = previous;
    }
  }

  private applyPanelOption(
    panelComponentRef: ComponentRef<PanelFrame>,
    childPanelService: PanelService,
    option: PanelOption
  ) {
    const adjusted = PanelService.clampPanelOptionToViewport(option, childPanelService);
    const withInput = ['title', 'top', 'left', 'width', 'height', 'minWidth', 'minHeight'] as const;
    for (const key of withInput) {
      const value = adjusted[key];
      if (value === undefined) continue;
      this.setPanelServiceValue(childPanelService, key, value);
      panelComponentRef.setInput(key, value);
    }

    const serviceOnly = [
      'isCutIn',
      'cutInIdentifier',
      'invisible',
      'minimizeToContent',
      'frameless',
      'risesOnPhone',
      'layer',
      'leastSize',
    ] as const;
    for (const key of serviceOnly) {
      const value = adjusted[key];
      if (value === undefined) continue;
      this.setPanelServiceValue(childPanelService, key, value);
    }
    if (adjusted.rotationDegrees !== undefined) {
      panelComponentRef.instance.setInitialRotation(adjusted.rotationDegrees);
    }
  }

  private withInheritedRotation(
    option: PanelOption | undefined,
    rotationDegrees: PanelRotationDegrees
  ): PanelOption | undefined {
    const layered = this.withInheritedLayer(option);
    if (layered?.rotationDegrees !== undefined || rotationDegrees === 0) return layered;
    return { ...layered, rotationDegrees };
  }

  /**
   * A panel opened from one standing on a raised layer, as over novel mode, stands on that layer too
   * where it names none, or it would open behind what raised the first.
   */
  private withInheritedLayer(option: PanelOption | undefined): PanelOption | undefined {
    if (option?.layer !== undefined || this.layer === 0) return option;
    return { ...option, layer: this.layer };
  }

  /**
   * Moves a panel's requested position so the panel stays on screen.
   *
   * The size falls back to the given panel's where the option leaves it out. A panel turned
   * sideways is kept on screen by its turned footprint, and centred where that does not fit.
   * Outside a browser the option comes back as it is.
   */
  static clampPanelOptionToViewport(option: PanelOption, fallback: PanelService): PanelOption {
    const view = fallback.document.defaultView;
    if (!view) return option;
    const width = option.width ?? fallback.width;
    const height = option.height ?? fallback.height;
    const viewportW = view.innerWidth;
    const viewportH = view.innerHeight;
    const adjusted: PanelOption = { ...option };
    const sideways = option.rotationDegrees === 90 || option.rotationDegrees === 270;
    if (sideways && option.left !== undefined && option.top !== undefined) {
      const visualWidth = height;
      const visualHeight = width;
      const centerX = option.left + width / 2;
      const centerY = option.top + height / 2;
      const clampedCenterX =
        visualWidth >= viewportW ? viewportW / 2 : clamp(centerX, visualWidth / 2, viewportW - visualWidth / 2);
      const clampedCenterY =
        visualHeight >= viewportH ? viewportH / 2 : clamp(centerY, visualHeight / 2, viewportH - visualHeight / 2);
      adjusted.left = clampedCenterX - width / 2;
      adjusted.top = clampedCenterY - height / 2;
      return adjusted;
    }
    if (option.left !== undefined) {
      const maxLeft = Math.max(0, viewportW - width);
      adjusted.left = clamp(option.left, 0, maxLeft);
    }
    if (option.top !== undefined) {
      const maxTop = Math.max(0, viewportH - height);
      adjusted.top = clamp(option.top, 0, maxTop);
    }
    return adjusted;
  }

  private setPanelServiceValue<K extends PanelServiceAssignableKey>(
    panelService: PanelService,
    key: K,
    value: PanelService[K]
  ) {
    panelService[key] = value;
  }

  /** Whether this panel may share a frame with others. */
  get isTabbable(): boolean {
    return isTabbablePanel({
      isCutIn: this.isCutIn,
      cutInIdentifier: this.cutInIdentifier,
      layer: this.layer,
      frameless: this.frameless,
      invisible: this.invisible,
      ghost: this.isGhost(),
      windowed: this.windowed(),
    });
  }

  /** The frame this panel stands in, for whoever moves panels about as a whole. */
  get standingFrame(): PanelFrame | null {
    return this.frame;
  }

  /**
   * Has this panel seen, wherever it has been left: behind other panels, behind another tab of its
   * frame, or folded to its bar. For a panel asked to show something while it already stands.
   */
  bringForward(): void {
    this.frame?.bringForward(this);
  }

  /** Told when the panel changes frames, which is what folding it into another one does. */
  attachTo(frame: PanelFrame): void {
    this.frame = frame;
    // Which frame a panel stands in is part of what `standingPanels` is followed for.
    PanelService.standingVersion.update((version) => version + 1);
  }

  /** Puts this panel away unwritten, as one about something this seat may no longer know of (see `about`). */
  private withdraw(): void {
    this.withdrawnOutOfSight = true;
    this.close();
  }

  /**
   * Puts this panel away through its frame, and has the place it stood at remembered where it was
   * opened by its name (see `ScreenPlacesService.noteClosing`). Does nothing once it is already closed.
   */
  close() {
    const frame = this.frame;
    if (!frame) return;
    if (this.reopenName) this.injector.get(ScreenPlacesService).noteClosing(this);
    this.frame = null;
    frame.closeTab(this);
  }
}
