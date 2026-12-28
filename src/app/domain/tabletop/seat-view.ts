import {
  DEFAULT_TABLETOP_DISPLAY_SETTINGS,
  normalizeTabletopDisplayOwn,
  resolveTabletopDisplay,
  TABLETOP_MODE_KEYS,
  TABLETOP_MODE_SETTINGS,
  TabletopDisplayKey,
  TabletopDisplayOwn,
  TabletopDisplaySettings,
} from '@axe/domain/tabletop/tabletop-display';
import {
  PLAIN_TOP_DOWN_LOOK,
  sameTopDownLook,
  topDownAdviceOf,
  TopDownAdvising,
  TopDownLook,
  topDownLookOfWords,
  wordsOfTopDownLook,
} from '@axe/domain/tabletop/top-down-look';

/**
 * The ways a seat may look at the table, one of which it is always looking by: along it, straight down
 * on it as on a map, or straight down on a screen laid on a table with readers on all four sides.
 */
export const SEAT_VIEWS = ['perspective', 'flat', 'tabletop'] as const;

export type SeatView = (typeof SEAT_VIEWS)[number];

/** The ways a table may recommend. A screen laid on a table is known only to the people around it. */
export const RECOMMENDED_VIEWS = ['perspective', 'flat'] as const;

export type RecommendedView = (typeof RECOMMENDED_VIEWS)[number];

/** What a seat that has chosen nothing is shown a table by, and what the table says to those who look down on it. */
export interface ViewRecommendation {
  readonly view: RecommendedView;
  /** Whether the table is looked along corner on and without perspective. */
  readonly isometric: boolean;
  /** How it is shown from straight above to a seat that looks so as recommended, plain where none is. */
  readonly look: TopDownLook;
  /**
   * How the table says it is best shown from straight above, whichever way it recommends, or null where it
   * says nothing of it: for the seats that look down on it by their own choice and go by this.
   */
  readonly advised: TopDownLook | null;
}

/** What a seat set for one of the ways of looking, kept apart from what it set for the others. */
export interface SeatViewFine {
  /** Whether the table is looked along corner on and without perspective, for looking along it alone. */
  readonly isometric: boolean;
  /** How the table is shown from straight above, for the two ways that look down on it. */
  readonly look: TopDownLook;
  /** Whether what a table says of that is gone by instead, on the tables that say anything. */
  readonly followsLook: boolean;
  /** What the screen was told of how a flat table is drawn and reached, over what the way comes with. */
  readonly display: TabletopDisplayOwn;
}

/** The ways of looking that look straight down on the table. */
export type ViewFromAbove = Exclude<SeatView, 'perspective'>;

/** What a seat has said of how it looks at the table. */
export interface SeatViewChoice {
  /** The way the seat chose for every table, or null while it goes by the view each table recommends. */
  readonly chosen: SeatView | null;
  /**
   * The way a seat that goes by the view each table recommends looks at those that recommend looking
   * straight down, in place of just what they recommend: its own map, or a screen laid on a table. Null
   * where it goes by the whole of the recommendation. It is kept while the seat has a way chosen for every
   * table, for it to go by the recommendation as it did once it comes back to it.
   */
  readonly whereFlat: ViewFromAbove | null;
  readonly fine: Readonly<Record<SeatView, SeatViewFine>>;
}

/** How a seat is looking at the table now. */
export interface SeenView {
  readonly view: SeatView;
  readonly isometric: boolean;
  readonly look: TopDownLook;
  /** Whether that is what the table recommends rather than what the seat chose. */
  readonly follows: boolean;
  /** Whether the look is what the table says of it, on a seat that looks down on it by its own choice. */
  readonly lookFollows: boolean;
}

const PLAIN_FINE: SeatViewFine = { isometric: false, look: PLAIN_TOP_DOWN_LOOK, followsLook: false, display: {} };

/** A seat that has said nothing, which goes by what each table recommends. */
export const UNCHOSEN_SEAT_VIEW: SeatViewChoice = {
  chosen: null,
  whereFlat: null,
  fine: { perspective: PLAIN_FINE, flat: PLAIN_FINE, tabletop: PLAIN_FINE },
};

/** What is recommended while something best seen corner on goes on, whatever the table says. */
export const ISOMETRIC_RECOMMENDATION: ViewRecommendation = {
  view: 'perspective',
  isometric: true,
  look: PLAIN_TOP_DOWN_LOOK,
  advised: null,
};

/** What a table recommends. */
export function viewRecommendationOf(
  table: Pick<TopDownAdvising, 'getAttribute'> & { readonly mode2d: boolean }
): ViewRecommendation {
  const advised = topDownAdviceOf(table);
  return table.mode2d
    ? { view: 'flat', isometric: false, look: advised ?? PLAIN_TOP_DOWN_LOOK, advised }
    : { view: 'perspective', isometric: false, look: PLAIN_TOP_DOWN_LOOK, advised };
}

/** Whether two recommendations come to the same. */
export function sameRecommendation(a: ViewRecommendation, b: ViewRecommendation): boolean {
  const saysAlike =
    a.advised === null || b.advised === null ? a.advised === b.advised : sameTopDownLook(a.advised, b.advised);
  return saysAlike && a.view === b.view && a.isometric === b.isometric && sameTopDownLook(a.look, b.look);
}

/** How a seat looks at a table: by its own choice, or where it has made none, as recommended. */
export function seenViewOf(choice: SeatViewChoice, recommendation: ViewRecommendation): SeenView {
  const view = choice.chosen ?? (recommendation.view === 'flat' ? choice.whereFlat : null);
  if (view === null) {
    const { isometric, look } = recommendation;
    return { view: recommendation.view, isometric, look, follows: true, lookFollows: false };
  }
  const fine = choice.fine[view];
  if (view === 'perspective') {
    return { view, isometric: fine.isometric, look: PLAIN_TOP_DOWN_LOOK, follows: false, lookFollows: false };
  }
  const advised = fine.followsLook ? recommendation.advised : null;
  return { view, isometric: false, look: advised ?? fine.look, follows: false, lookFollows: advised !== null };
}

/** Whether two ways of looking come to the same, and by the same say. */
export function sameSeenView(a: SeenView, b: SeenView): boolean {
  return a.follows === b.follows && a.lookFollows === b.lookFollows && showsAlike(a, b);
}

/** Whether two ways of looking show a table alike, whoever chose them. */
export function showsAlike(a: SeenView, b: SeenView): boolean {
  return a.view === b.view && a.isometric === b.isometric && sameTopDownLook(a.look, b.look);
}

/** Whether a way of looking looks straight down on the table. */
export function looksDown(view: SeatView): view is ViewFromAbove {
  return view !== 'perspective';
}

/**
 * How a flat table is drawn and reached on a seat's screen: what a table still carries of its own, under
 * what the way of looking comes with, under what the seat set for that way.
 *
 * How wide a square measures belongs to the screen rather than to a way of looking, and is set with the
 * rest of a screen laid on a table.
 */
export function seatViewDisplay(
  choice: SeatViewChoice,
  view: SeatView,
  table: Partial<TabletopDisplaySettings> | null | undefined
): TabletopDisplaySettings {
  const { cellMm } = choice.fine.tabletop.display;
  return resolveTabletopDisplay(table, {
    ...(view === 'tabletop' ? TABLETOP_MODE_SETTINGS : {}),
    ...choice.fine[view].display,
    ...(cellMm === undefined ? {} : { cellMm }),
  });
}

function withFine(choice: SeatViewChoice, view: SeatView, fine: Partial<SeatViewFine>): SeatViewChoice {
  return { ...choice, fine: { ...choice.fine, [view]: { ...choice.fine[view], ...fine } } };
}

/**
 * A seat's choice once it keeps a way of looking it was shown as its own, for every table: what it had set
 * for that way gives place to what it was shown.
 */
export function keepingSeenView(choice: SeatViewChoice, seen: SeenView): SeatViewChoice {
  const shown = seen.view === 'perspective' ? { isometric: seen.isometric } : { look: seen.look, followsLook: false };
  return { ...withFine(choice, seen.view, shown), chosen: seen.view };
}

/**
 * A seat's choice once it picks a way of looking for every table. Picking the one it is shown by a table's
 * recommendation keeps the table as it is seen; picking another comes back to it as the seat left it.
 */
export function choosingSeatView(choice: SeatViewChoice, view: SeatView, seen: SeenView): SeatViewChoice {
  if (seen.follows && seen.view === view) return keepingSeenView(choice, seen);
  return { ...choice, chosen: view };
}

/**
 * A seat's choice once it goes by the view each table recommends again, as it did before it chose one: with
 * a map or a display of its own on the tables that recommend looking straight down, where it had one.
 */
export function followingView(choice: SeatViewChoice): SeatViewChoice {
  return { ...choice, chosen: null };
}

/** A seat's choice once it goes by the whole of what each table recommends, what it set for each way kept. */
export function followingRecommendation(choice: SeatViewChoice): SeatViewChoice {
  return { ...choice, chosen: null, whereFlat: null };
}

/**
 * The way a seat looks straight down on a table by, now or, while it looks along one, the next time it does:
 * what is set of the look from straight above while looking along a table is set for this one.
 */
export function viewFromAboveOf(choice: SeatViewChoice, seen: SeenView): ViewFromAbove {
  return looksDown(seen.view) ? seen.view : ((choice.chosen === null ? choice.whereFlat : null) ?? 'flat');
}

/** The look a seat is shown a table by from straight above, now or the next time it looks so by its own look. */
export function lookFromAboveOf(choice: SeatViewChoice, seen: SeenView): TopDownLook {
  return looksDown(seen.view) ? seen.look : choice.fine[viewFromAboveOf(choice, seen)].look;
}

/**
 * A seat's choice once it sets how a table is shown from straight above. The look is then its own on every
 * table it looks down on, whatever the table says of it; a seat that goes by the view each table recommends
 * goes on doing so.
 */
export function settingSeenLook(choice: SeatViewChoice, seen: SeenView, look: TopDownLook): SeatViewChoice {
  const view = viewFromAboveOf(choice, seen);
  const own = withFine(choice, view, { look, followsLook: false });
  return choice.chosen === null ? { ...own, whereFlat: view } : own;
}

/**
 * A seat's choice once the way it looks straight down holds only on the tables that recommend looking so,
 * the others being looked at as they recommend, or holds for every table again.
 */
export function choosingWhereFlat(choice: SeatViewChoice, view: ViewFromAbove, onlyThere: boolean): SeatViewChoice {
  return onlyThere ? { ...choice, chosen: null, whereFlat: view } : { ...choice, chosen: view, whereFlat: null };
}

/** A seat's choice once it sets something of one of the ways of looking, whichever it is looking by. */
export function settingFine(
  choice: SeatViewChoice,
  view: SeatView,
  fine: Partial<Omit<SeatViewFine, 'display'>>,
  display: TabletopDisplayOwn = {}
): SeatViewChoice {
  return withFine(choice, view, { ...fine, display: { ...choice.fine[view].display, ...display } });
}

/**
 * A seat's choice once what it set for a way of looking is back to what that way comes with. A map of its own
 * on the tables that recommend one is nothing but what was set of it, and gives way to what they recommend.
 */
export function forgettingFine(choice: SeatViewChoice, view: SeatView): SeatViewChoice {
  const plain = withFine(choice, view, PLAIN_FINE);
  return view === 'flat' && choice.whereFlat === 'flat' ? { ...plain, whereFlat: null } : plain;
}

/** Whether a seat has set anything of a way of looking. */
export function hasFine(choice: SeatViewChoice, view: SeatView): boolean {
  const { isometric, look, followsLook, display } = choice.fine[view];
  return isometric || followsLook || !sameTopDownLook(look, PLAIN_TOP_DOWN_LOOK) || Object.keys(display).length > 0;
}

function asSeatView(value: unknown): SeatView | null {
  return (SEAT_VIEWS as readonly unknown[]).includes(value) ? (value as SeatView) : null;
}

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

function readFine(value: unknown): SeatViewFine {
  const source = recordOf(value);
  return {
    isometric: source['isometric'] === true,
    look: topDownLookOfWords(typeof source['look'] === 'string' ? source['look'] : ''),
    followsLook: source['followsLook'] === true,
    display: normalizeTabletopDisplayOwn(source['display']),
  };
}

/** A seat's choice read from what its browser kept, passing over whatever does not make sense. */
export function readSeatViewChoice(value: unknown): SeatViewChoice {
  const source = recordOf(value);
  const fine = recordOf(source['fine']);
  const whereFlat = asSeatView(source['whereFlat']);
  return {
    chosen: asSeatView(source['chosen']),
    whereFlat: whereFlat === 'perspective' ? null : whereFlat,
    fine: {
      perspective: readFine(fine['perspective']),
      flat: readFine(fine['flat']),
      tabletop: readFine(fine['tabletop']),
    },
  };
}

/** A seat's choice as its browser keeps it. */
export function writtenSeatViewChoice(choice: SeatViewChoice): unknown {
  const written = (view: SeatView) => {
    const { isometric, look, followsLook, display } = choice.fine[view];
    return { isometric, look: wordsOfTopDownLook(look), followsLook, display };
  };
  return {
    chosen: choice.chosen,
    whereFlat: choice.whereFlat,
    fine: { perspective: written('perspective'), flat: written('flat'), tabletop: written('tabletop') },
  };
}

/** What a browser kept while a seat's way of looking was spread over settings of their own, as it was written. */
export interface ScatteredSeatView {
  /** The view: `auto`, `perspective`, `isometric` or `flat`. */
  readonly view: string | null;
  /** The settings of a screen laid flat, by key. */
  readonly display: unknown;
  /** The words of the look from straight above. */
  readonly look: string | null;
  /** How the seat took a table's advice on that look: `ask`, `always` or `never`. */
  readonly advice: string | null;
}

/** The settings that speak to readers on the other sides of a screen, which a map read alone has no use for. */
const AROUND_KEYS: readonly TabletopDisplayKey[] = [
  'multiAngleEnabled',
  'multiAngleTickerEnabled',
  'cutInMultiDirectionMode',
  'tabletopMenuStyle',
  'hoverDetailPlacement',
];

function picked(own: TabletopDisplayOwn, keys: readonly TabletopDisplayKey[]): TabletopDisplayOwn {
  return normalizeTabletopDisplayOwn(
    Object.fromEntries(keys.filter((key) => own[key] !== undefined).map((key) => [key, own[key]]))
  );
}

/**
 * A seat's choice made of the settings it was once spread over, so that the table goes on being shown as
 * it was: a screen that had anything for the readers around it was laid on a table, whatever it was called.
 */
export function gatheredSeatView(scattered: ScatteredSeatView): SeatViewChoice {
  const own = normalizeTabletopDisplayOwn(scattered.display);
  const around = AROUND_KEYS.some(
    (key) => own[key] !== undefined && own[key] !== DEFAULT_TABLETOP_DISPLAY_SETTINGS[key]
  );
  const laid = around ? 'tabletop' : 'flat';
  const look = topDownLookOfWords(scattered.look ?? '');
  const chosen =
    scattered.view === 'flat'
      ? laid
      : scattered.view === 'perspective' || scattered.view === 'isometric'
        ? 'perspective'
        : null;
  const keptOwnLook = scattered.advice === 'never' || !sameTopDownLook(look, PLAIN_TOP_DOWN_LOOK);
  const followsLook = scattered.advice === 'always';
  const modeDefaults = picked(DEFAULT_TABLETOP_DISPLAY_SETTINGS, TABLETOP_MODE_KEYS);
  const beyondMode = (Object.keys(own) as TabletopDisplayKey[]).filter((key) => !TABLETOP_MODE_KEYS.includes(key));
  return {
    chosen,
    whereFlat: chosen !== null ? null : around ? 'tabletop' : keptOwnLook ? 'flat' : null,
    fine: {
      perspective: {
        isometric: scattered.view === 'isometric',
        look: PLAIN_TOP_DOWN_LOOK,
        followsLook: false,
        display: chosen === 'tabletop' ? {} : picked(own, ['panelRotationEnabled']),
      },
      flat: {
        isometric: false,
        look,
        followsLook,
        display: around ? {} : picked(own, ['orthographicProjection', 'panelRotationEnabled', ...AROUND_KEYS]),
      },
      tabletop: {
        isometric: false,
        look,
        followsLook,
        display: around ? { ...modeDefaults, ...own } : picked(own, beyondMode),
      },
    },
  };
}
