import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { spotKeyOf, SpotlitPlace } from '@axe/domain/ui/place-spotlight';
import {
  sameBox,
  ScreenBox,
  SPOTLIGHT_RING_GAP_PX,
  SpotlightSide,
  spotlightWordsPlace,
} from '@axe/ui/components/place-spotlight/place-spotlight';
import { Z_PLACE_SPOTLIGHT } from '@axe/ui/z-layers';
import { TranslocoModule } from '@jsverse/transloco';

interface LitElement {
  readonly box: ScreenBox;
  readonly side: SpotlightSide;
}

/** The size the words are taken to have before they have been drawn once and measured. */
const WORDS_BEFORE_MEASURED = { width: 96, height: 24 };

/**
 * The light drawn over the one place on the screen that is being shown to somebody: a ring round
 * it, and a word beside it.
 *
 * The part of the screen that holds the place marks its element with `data-spot`; this finds the
 * element by that mark, among those that are seen, and follows it for as long as the light is on,
 * since a menu that is opening moves under it. An element found in a list that scrolls is brought
 * into the part of the list that shows, once, as it is found; scrolled on by hand after that, the
 * ring goes with it. Neither the ring nor the word takes a press, so what is lit is pressed through
 * them, and a press anywhere puts the light out.
 */
@Component({
  selector: 'ui-place-spotlight',
  templateUrl: './place-spotlight.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslocoModule],
  host: { '(document:pointerdown)': 'spotlight.clear()' },
})
export class UiPlaceSpotlightComponent {
  protected readonly spotlight = inject(PlaceSpotlightService);
  protected readonly zIndex = Z_PLACE_SPOTLIGHT;

  private readonly wordsRef = viewChild<ElementRef<HTMLElement>>('words');
  private readonly lit = signal<LitElement | null>(null, {
    equal: (one, other) => sameBox(one?.box ?? null, other?.box ?? null) && one?.side === other?.side,
  });

  /** The ring, standing a little off what it is drawn round. */
  protected readonly ring = computed<ScreenBox | null>(() => {
    const lit = this.lit();
    if (!lit) return null;
    return {
      left: lit.box.left - SPOTLIGHT_RING_GAP_PX,
      top: lit.box.top - SPOTLIGHT_RING_GAP_PX,
      width: lit.box.width + SPOTLIGHT_RING_GAP_PX * 2,
      height: lit.box.height + SPOTLIGHT_RING_GAP_PX * 2,
    };
  });

  /** Where the word is written, once it has been drawn and its size is known. */
  protected readonly wordsPlace = computed(() => {
    const lit = this.lit();
    if (!lit) return null;
    const drawn = this.wordsRef()?.nativeElement;
    const words = drawn ? { width: drawn.offsetWidth, height: drawn.offsetHeight } : WORDS_BEFORE_MEASURED;
    return spotlightWordsPlace(lit.box, words, lit.side, { width: window.innerWidth, height: window.innerHeight });
  });

  constructor() {
    effect((onCleanup) => {
      const place = this.spotlight.shown();
      if (!place) {
        this.lit.set(null);
        return;
      }
      let frame = 0;
      let brought: HTMLElement | null = null;
      const follow = () => {
        const element = markedElementOf(place);
        if (element && element !== brought) {
          bringIntoList(element);
          brought = element;
        }
        this.lit.set(element ? litElementOf(element) : null);
        frame = requestAnimationFrame(follow);
      };
      follow();
      onCleanup(() => cancelAnimationFrame(frame));
    });
  }
}

/**
 * The element a place is marked on, or the part of the screen that holds it where it is not drawn
 * itself. An element that is marked but not seen is passed over: one with no size, inside a menu
 * still shut, and one kept in its place but hidden, as the column of the menu is while the wide
 * menu stands over it with a row of its own under the same mark.
 */
function markedElementOf(place: SpotlitPlace): HTMLElement | null {
  const marks = [spotKeyOf(place.surface, place.item), spotKeyOf(place.surface)];
  for (const mark of marks) {
    for (const element of document.querySelectorAll<HTMLElement>(`[data-spot="${CSS.escape(mark)}"]`)) {
      if (isSeen(element)) return element;
    }
  }
  return null;
}

/**
 * Whether an element takes room on the page and is not hidden in it. Hiding is inherited, so what
 * the element itself comes out as says whether anything above it hides it.
 */
function isSeen(element: HTMLElement): boolean {
  const box = element.getBoundingClientRect();
  if (box.width < 1 || box.height < 1) return false;
  const visibility = getComputedStyle(element).visibility;
  return visibility !== 'hidden' && visibility !== 'collapse';
}

/**
 * Scrolls the list an element is in, where it is in one, by as little as shows the element whole
 * inside the list's own edge. Only a box that does scroll up and down is moved: the nearest one
 * above the element that is cut to scroll that way and holds more than it shows. A box that merely
 * cuts off what runs past it has no way to be scrolled back, and is left as it is.
 */
function bringIntoList(element: HTMLElement): void {
  for (let list = element.parentElement; list; list = list.parentElement) {
    const flow = getComputedStyle(list).overflowY;
    if ((flow !== 'auto' && flow !== 'scroll') || list.scrollHeight <= list.clientHeight) continue;
    const top = list.getBoundingClientRect().top + list.clientTop;
    const bottom = top + list.clientHeight;
    const box = element.getBoundingClientRect();
    if (box.top < top) list.scrollTop -= Math.ceil(top - box.top);
    else if (box.bottom > bottom) list.scrollTop += Math.ceil(box.bottom - bottom);
    return;
  }
}

/** Where a marked element stands on the screen, and which side of it the word is written on. */
function litElementOf(element: HTMLElement): LitElement {
  const box = element.getBoundingClientRect();
  return {
    box: { left: box.left, top: box.top, width: box.width, height: box.height },
    side: element.dataset['spotSide'] === 'beside' ? 'beside' : 'below',
  };
}
