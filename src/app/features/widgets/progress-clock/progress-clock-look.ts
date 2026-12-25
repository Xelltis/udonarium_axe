import type { DockSide } from '@axe/domain/ui/panel-dock';

/** The classes the parts of the widget of clocks are drawn with. */
export interface ProgressClockLook {
  readonly box: string;
  readonly title: string;
  readonly close: string;
  readonly body: string;
  readonly faces: string;
  /** How the faces are laid out across, where no class of the page says it; null where one does. */
  readonly columns: string | null;
  /** A clock being set up, and the box a new one is made in. */
  readonly card: string;
}

const FLOATING: ProgressClockLook = {
  box: 'w-60 flex-col',
  title: '',
  close: 'inline-flex',
  body: 'max-h-[50vh] flex-col overflow-y-auto pt-2',
  faces: 'grid-cols-3',
  columns: null,
  card: '',
};

/** In a column its head names it and puts it away, and the faces go as many across as there is room for. */
const IN_COLUMN: ProgressClockLook = {
  ...FLOATING,
  title: 'invisible',
  close: 'hidden',
  body: 'flex-col overflow-y-auto',
  faces: '',
  columns: 'repeat(auto-fill, minmax(4.25rem, 1fr))',
};

/** In a band everything stands in one row, which scrolls across. */
const IN_BAND: ProgressClockLook = {
  box: 'w-auto max-w-[min(48rem,var(--axe-table-width))] flex-row-reverse items-center',
  title: 'hidden',
  close: 'hidden',
  body: 'min-w-0 flex-1 flex-row overflow-x-auto pt-2',
  faces: 'grid-flow-col',
  columns: 'none',
  card: 'w-52 shrink-0',
};

/**
 * How the widget of clocks is drawn docked at an edge of the screen, or floating where it is at none. Chosen
 * here rather than by the variants the styles have for a docked tool, each of which every page would carry.
 */
export function progressClockLookOf(side: DockSide | null): ProgressClockLook {
  if (side === null) return FLOATING;
  return side === 'left' || side === 'right' ? IN_COLUMN : IN_BAND;
}
