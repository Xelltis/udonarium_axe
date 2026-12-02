import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import {
  type BuiltinStamp,
  isArtStampFamily,
  STAMP_FAMILIES,
  StampFamily,
  stampKeywordsKey,
  stampLabelKey,
  stampNameKey,
  stampOf,
  stampsOfFamily,
  writesWords,
} from '@axe/domain/chat/stamp-catalog';
import { searchStamps } from '@axe/domain/chat/stamp-search';
import { StampComponent } from '@axe/ui/components/stamp/stamp.component';
import { TranslocoModule } from '@jsverse/transloco';

const RECENT_LIMIT = 16;

type StampTab = 'recent' | StampFamily | `pack:${string}`;

/** A room's own set of stamps, as the picker offers it, each stamp under the name the set gives it. */
export interface StampPickerPack {
  readonly identifier: string;
  readonly name: string;
  readonly stamps: readonly { readonly stampId: string; readonly name: string }[];
}

/** Whether a tab holds pictures: one of the character's families, or one of the room's sets. */
function isPictureTab(tab: StampTab): boolean {
  return isArtStampFamily(tab) || tab.startsWith('pack:');
}

function readRecent(): string[] {
  try {
    const kept = JSON.parse(readLocal(STORAGE_KEYS.recentStamps) ?? '[]');
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string' && stampOf(id) !== null) : [];
  } catch {
    return [];
  }
}

function writeRecent(ids: readonly string[]): void {
  writeLocal(STORAGE_KEYS.recentStamps, JSON.stringify(ids));
}

/**
 * The stamps to choose from, a family to a tab, then a tab for each of the room's own sets, with
 * the ones this viewer picked last on a tab of their own.
 *
 * The tabs stand in two rows: the families the app draws, then the pictures, the character's
 * families and the room's sets, whose stamps are offered larger. Only the round seals are laid out
 * in narrow cells, so the words of a sound effect keep clear of the next. A tab opens at the top of
 * its stamps. A stamp the caller does not allow is left out, and a tab with none left goes with it.
 * Picking one only says which; the caller decides whether it answers a line or is sent as one. It
 * is drawn as a popover of a fixed height, which whoever opens it places, so moving between tabs
 * does not move it. For a reader who may change the sets, a button at the end of the first row asks
 * for them to be managed.
 *
 * A search over the tabs finds stamps by name from every tab at once, the names the reader's
 * language gives the ones that come with the app, with the words written on them and the other
 * words they are known by, and the names the room's sets give theirs, and shows them in one list,
 * laid out as the recent ones are, in place of the open tab's. Pressing a tab ends the search and
 * opens it; emptying the search shows the tab that was open again.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'ui-stamp-picker',
  templateUrl: './stamp-picker.component.html',
  host: {
    popover: 'manual',
    class:
      'rounded-ui-lg border-ui-border-menu bg-ui-menu text-ui-text shadow-ui-lg fixed inset-auto m-0 flex h-80 flex-col overflow-hidden border border-solid p-0 [backdrop-filter:blur(12px)]',
    'data-testid': 'stamp-picker',
  },
  imports: [FormsModule, StampComponent, TranslocoModule],
})
export class StampPickerComponent {
  private readonly t = inject(TRANSLATE_FN);
  private readonly language = inject(LanguageService);

  /** The room's own sets of stamps. */
  readonly packs = input<readonly StampPickerPack[]>([]);
  /** Whether the reader may change the room's sets, which puts the button to manage them at the end. */
  readonly canManage = input(false);
  /** Whether a stamp may be offered; one that may not is left out, and a tab left empty with it. */
  readonly allows = input<(stampId: string) => boolean>(() => true);

  /** The stamp that was picked, by its identifier. */
  readonly picked = output<string>();
  /** Asked for the room's sets to be managed. */
  readonly manage = output<void>();

  private readonly recent = signal<readonly string[]>(readRecent());

  protected readonly tabRows = computed<readonly (readonly StampTab[])[]>(() => {
    const tabs = (
      ['recent', ...STAMP_FAMILIES, ...this.packs().map((pack) => `pack:${pack.identifier}` as const)] as StampTab[]
    ).filter((tab) => this.offeredIn(tab).length > 0);
    return [tabs.filter((tab) => !isPictureTab(tab)), tabs.filter(isPictureTab)].filter((row) => row.length > 0);
  });

  private readonly chosenTab = signal<StampTab>('recent');

  /** The open tab: the one chosen, or the first offered where that one has nothing to offer. */
  protected readonly tab = computed<StampTab>(() => {
    const offered = this.tabRows().flat();
    const chosen = this.chosenTab();
    return offered.includes(chosen) ? chosen : (offered[0] ?? chosen);
  });

  /** What is typed into the search, as it was typed. */
  protected readonly query = signal('');

  /**
   * The stamps the search finds, those that may not be offered left out, or null while nothing is
   * searched for and the open tab's stamps are shown.
   */
  protected readonly found = computed<readonly string[] | null>(() => {
    this.language.currentLang();
    const found = searchStamps(
      this.query(),
      (stamp) => this.searchedWordsOf(stamp),
      this.packs().flatMap((pack) => pack.stamps)
    );
    if (found === null) return null;
    const allows = this.allows();
    return found.filter((id) => allows(id));
  });

  /**
   * What a search reads of a stamp that comes with the app: its name, the words written on it where
   * it is drawn with any, as a reader looks for a stamp by what they see on it, and the words it is
   * also searched by in the reader's language, how it reads and what else it might be called, where
   * it has any.
   */
  private searchedWordsOf(stamp: BuiltinStamp): string {
    const name = this.t(stampNameKey(stamp));
    const written = writesWords(stamp) ? ` ${this.t(stampLabelKey(stamp))}` : '';
    return `${name}${written} ${this.textOrNone(stampKeywordsKey(stamp))}`;
  }

  /** What a key is translated as, or nothing where the dictionary holds no text for it, rather than the key itself. */
  private textOrNone(key: string): string {
    const text = this.t(key);
    return text === key ? '' : text;
  }

  /** The tab whose stamps are shown: the open one, or none while what a search finds is shown instead. */
  protected readonly shownTab = computed<StampTab | null>(() => (this.found() === null ? this.tab() : null));

  /** The stamps shown: the open tab's, or what the search finds. */
  protected readonly stamps = computed<readonly string[]>(() => this.found() ?? this.offeredIn(this.tab()));

  /** Whether the stamps shown are a tab of pictures, which are offered larger. */
  protected readonly large = computed(() => {
    const tab = this.shownTab();
    return tab !== null && isPictureTab(tab);
  });

  /** Whether the stamps shown are laid out in narrow cells, which only the round seals fit. */
  protected readonly narrow = computed(() => this.shownTab() === 'seal');

  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  /** Opens a tab at the top of its stamps, ending any search. */
  protected openTab(tab: StampTab): void {
    this.query.set('');
    this.chosenTab.set(tab);
    this.showFromTop();
  }

  /** Searches the stamps for what was typed, showing what it finds from the top. */
  protected search(words: string): void {
    this.query.set(words);
    this.showFromTop();
  }

  private showFromTop(): void {
    const list = this.list()?.nativeElement;
    if (list) list.scrollTop = 0;
  }

  /** The stamps a tab offers, those that may not be offered left out. */
  private offeredIn(tab: StampTab): readonly string[] {
    const allows = this.allows();
    return this.stampsIn(tab).filter((id) => allows(id));
  }

  private stampsIn(tab: StampTab): readonly string[] {
    if (tab === 'recent') {
      const inRoom = new Set(this.packs().flatMap((pack) => pack.stamps.map((stamp) => stamp.stampId)));
      return this.recent().filter((id) => stampOf(id)?.kind !== 'image' || inRoom.has(id));
    }
    if (tab.startsWith('pack:')) {
      const pack = this.packs().find((each) => `pack:${each.identifier}` === tab);
      return pack ? pack.stamps.map((stamp) => stamp.stampId) : [];
    }
    return stampsOfFamily(tab as StampFamily).map((each) => each.id);
  }

  /** The name of a tab: a family's, or a set's own. */
  protected tabName(tab: StampTab): string | null {
    if (!tab.startsWith('pack:')) return null;
    return this.packs().find((each) => `pack:${each.identifier}` === tab)?.name ?? '';
  }

  /** Picks a stamp, putting it first among the recent ones. */
  protected pick(id: string): void {
    const recent = [id, ...this.recent().filter((each) => each !== id)].slice(0, RECENT_LIMIT);
    this.recent.set(recent);
    writeRecent(recent);
    this.picked.emit(id);
  }
}
