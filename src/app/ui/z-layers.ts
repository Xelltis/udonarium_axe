/**
 * Where things sit, one above another, on top of the table.
 *
 * The table itself is sealed in its own stacking context, so anything here floats over it.
 * The rest of the ladder, for reference: the islands docked panels stand on -1, panels docked at a side 0, the portraits of a
 * docked chat at the foot of the table 0, the edges of their columns 1,
 * panels, cut-in windows, the toolbars, the widgets and the mini player numbered from 1 as they are
 * pressed or opened (from 201 up while a panel fills the screen), the band showing where a panel would dock 99,
 * hand rail 140, cheat sheet 145, a docked toolbar or widget come forward 150, mobile shell 160, the bands that
 * speak for a move 170, menu FAB 200, the search for a feature 300, the card of what went on meanwhile 305, the light on a place 310, bottom sheets 1000, their notices 1010, context menu 9900,
 * drag ghosts 10000, modal 1899999, the button of the safety signal and the word of one given 1900030, dropdowns and text tooltips 2000000.
 *
 * Panels, and the tools stacked with them, are numbered as they are brought forward rather than
 * given a shelf of their own, so anything that must sit above a particular panel says which shelf it
 * wants.
 */
export const Z_HOTBAR = 150;
export const Z_HOTBAR_MOBILE = 155;

/**
 * The layer a tool stacked with the panels (see `WINDOW_STACK_ATTRIBUTE`) comes forward at while it
 * stands docked at an edge and holds the focus, has a list out of its box, or the guide to the
 * buttons is out, and a toolbar or the hotbar floating while the guide is out: over every panel that
 * floats, numbered from one under it, and over the cheat sheet whose names it is read beside; under
 * the bands that speak for a move and the menu. The page's style sheet draws it there.
 */
export const Z_DOCKED_TOOL_FORWARD = 150;

/**
 * A panel docked at a side of the screen: under every panel that floats, which are numbered from
 * one as they are brought forward, and under everything else drawn over the table. It is left out
 * of that numbering, so bringing it forward never carries it over a floating one. While it fills
 * the screen it is counted among them, as one that floats is (see `Z_FILLED_PANEL`).
 */
export const Z_DOCKED_PANEL = 0;

/**
 * The portraits of a chat docked at an edge of the screen, standing at the foot of the table: over the
 * table, and under every panel that floats, the widgets, the hand, the toolbars and the hotbar, which
 * stay in sight and to hand over them. They stand clear of the docked panels, which are on the same
 * layer.
 */
export const Z_PORTRAIT_STAGE = 0;

/**
 * The island each edge's docked panels and tools stand on: under them, and over nothing but the
 * page's ground, as the table is drawn inside the islands and never under one.
 */
export const Z_DOCK_ISLAND = -1;

/**
 * The least number a panel filling the screen stands at, as one does on a narrow screen or once the
 * reader asks for it: over the toolbars, the bands and the menu. Docked or not, it is counted among
 * the panels that float as they are brought forward, so a panel brought forward or opened after it is
 * numbered on from it, over it. Once it no longer fills the screen it goes back to where it stood
 * among them, or to the layer of docked panels, and they are numbered from one again, so none of them
 * is left over the toolbars. A panel on a layer of its own stands at this number while it fills the
 * screen, out of their numbering still, or on its own layer where that is higher, as one opened over
 * a modal is.
 */
export const Z_FILLED_PANEL = 201;

/**
 * The edge of a column of docked panels, taken hold of to make the column wider or narrower: over
 * the panels docked in it, and under every floating panel, which is drawn after it at the least of
 * their numbers.
 */
export const Z_DOCK_EDGE = 1;

/**
 * The band showing where a panel carried about would be docked if let go of: over every panel, the
 * one carried among them, and the tools stacked with them, and under the menu.
 */
export const Z_DOCK_BAND = 99;

/**
 * What the band showing where a panel would be docked says: over the widgets, the toolbars and the
 * hotbar, as a band narrower than it, as one for the menu button, lets it run out over the table
 * where they stand; under the screen the visual novel lays over everything.
 */
export const Z_DOCK_LABEL = 158;

/**
 * The bands at the foot of the screen that speak for a move: the one saying how it is worked out,
 * and the one asking whether to step into it. Over every panel and toolbar, as the chat window that
 * opens with the room sits over the foot of the screen, and a move waits on what is said there.
 */
export const Z_TABLE_BANDS = 170;

/**
 * The cheat sheet brought out with the names of the buttons. Over the panels and widgets it is read
 * beside, and under the toolbars, the hotbar and the menu, which stand over it while it is out (see
 * `Z_DOCKED_TOOL_FORWARD`): it keeps clear of their names where it can, and where it cannot, they
 * are drawn over it rather than hidden.
 */
export const Z_SHORTCUT_SHEET = 145;

/**
 * The search for a feature, brought out over whatever the reader has up: over the panels, a panel
 * filling the screen at 201 and the menu, since it is asked for from anywhere and typed into at
 * once. Under the battle stage and the bottom sheets, which it never opens over.
 */
export const Z_FEATURE_SEARCH = 300;

/**
 * The light that shows where something is kept. Over the menu and the toolbars it is drawn round,
 * and over the search for a feature, which asks for it as it closes.
 */
export const Z_PLACE_SPOTLIGHT = 310;

/**
 * Above the modal, and only when the reader pins it there.
 *
 * A modal's backdrop is a child of the modal, and only answers a press that lands on itself,
 * so nothing has to be done to it for a bar above to take its own presses. Kept below the
 * dropdowns and text tooltips at 2000000, which belong to whatever the reader opened last.
 */
export const Z_HOTBAR_PINNED = 1_900_000;

/**
 * The menu a pinned bar opens, which has to clear the bar it belongs to.
 *
 * A context menu sits at 9900, under everything a pinned bar is above, so a menu opened from
 * one would otherwise be hidden behind it. This is the one exception: the menu that belongs
 * to the pinned bar rides just above it, and everything else keeps its usual place.
 */
export const Z_CONTEXT_MENU_PINNED = Z_HOTBAR_PINNED + 10;

/**
 * A panel the bar opens itself, which has to clear the bar it was opened from.
 *
 * Panels are numbered from one as they are brought forward, so one opened from the bar would
 * otherwise be hidden behind it - the reader presses a slot and the editor appears under the
 * thing they pressed. This is the exception: a panel the bar opens rides just above it,
 * wherever the bar happens to be sitting, and every other panel keeps its usual place.
 */
export function hotbarPanelLayer(pinned: boolean): number {
  return (pinned ? Z_HOTBAR_PINNED : Z_HOTBAR) + 1;
}

/**
 * A panel opened while a modal is up, which has to clear it to be used at all: the image editor
 * an upload in the picture picker opens, for one. Above the modal and a bar pinned over it, and
 * below the dropdowns and text tooltips at 2000000.
 */
export const Z_PANEL_OVER_MODAL = Z_HOTBAR_PINNED + 20;

/**
 * The button of the safety signal, which is to be found and pressed whatever covers the screen, a modal among it.
 */
export const Z_SAFETY_BUTTON = Z_HOTBAR_PINNED + 30;

/** The word that a signal was given, over all but the dropdowns and text tooltips at 2000000. */
export const Z_SAFETY_CARD = Z_SAFETY_BUTTON + 1;

/**
 * Novel mode covers the screen, and the windows opened from it have to clear it.
 *
 * The overlay paints a backdrop over everything at 160, so a panel numbered from the ordinary
 * stack would open behind the picture rather than over it.
 *
 * Two shelves rather than one because bringing a window forward skips anything on a shelf of
 * its own, in both directions: two windows sharing a shelf can never be put in front of one
 * another. The picker is small and only open while something is being chosen, so it rides
 * above the log, which is the one being read.
 */
export const Z_VISUAL_NOVEL_OVERLAY = 160;
export const Z_VISUAL_NOVEL_PANEL = Z_VISUAL_NOVEL_OVERLAY + 10;
export const Z_VISUAL_NOVEL_PANEL_ABOVE = Z_VISUAL_NOVEL_PANEL + 1;

/**
 * The battle stage, which the room plays over whatever each screen has up: over the panels, the
 * toolbars, novel mode and the menu, for the few seconds it plays. Under the bottom sheets at 1000
 * and anything above them, which the reader opened and is in the middle of using.
 */
export const Z_BATTLE_CUT_IN = 900;

/**
 * A face of the turn order drawn out beside it, under the pointer or the keys, with its name and how
 * it stands. With the dropdowns and text tooltips at 2000000: it answers what the reader is pointing
 * at, over whatever panel or bar it lies against.
 */
export const Z_POINTER_PEEK = 2_000_000;
