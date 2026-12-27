import { computed, inject, Injectable } from '@angular/core';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  FEATURE_CATALOG,
  FEATURE_SECTIONS,
  FeatureEntry,
  FeatureSection,
  featureSectionKey,
  featureTextKey,
  manualUrlOf,
} from '@axe/domain/ui/feature-catalog';
import { FoldedFeatureText, foldFeatureText, searchFeatures } from '@axe/domain/ui/feature-search';
import {
  FIRST_STEPS,
  FirstStep,
  firstStepKey,
  FirstStepSeat,
  firstStepSeatOf,
  firstStepTextKey,
} from '@axe/domain/ui/first-steps';
import { KEYBOARD_SHORTCUTS, shortcutKeysText } from '@axe/domain/ui/keyboard-shortcuts';
import {
  isAudienceOffered,
  MenuAudience,
  MenuCommand,
  MenuMark,
  MenuSeat,
  MenuSurface,
} from '@axe/domain/ui/menu-command';
import { menuPlaceOf } from '@axe/domain/ui/menu-layout';
import { SpotlitPlace } from '@axe/domain/ui/place-spotlight';
import { MenuCommandService, MenuRunResult } from '@axe/features/menu/menu-command.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { CreateObjectMenuService } from '@axe/features/tabletop/create-menu/create-object-menu.service';

/** One thing an entry of the guide offers to do there and then, as the menus would do it. */
export interface FeatureActionView {
  readonly command: MenuCommand;
  readonly icon: string;
  /** Written in place of the mark, as the language is. */
  readonly text: string | null;
  /** What the menus call it just now, which for a switch says which way it stands. */
  readonly label: string;
  readonly lit: boolean | null;
  /** What its button draws over itself to show what pressing it leaves standing, as the menus draw it. */
  readonly mark: MenuMark;
  readonly markOn: boolean;
  readonly disabled: boolean;
}

/** One place this screen keeps an entry: how the way to it is written, and what is lit to show it. */
export interface FeaturePlaceView {
  readonly text: string;
  readonly spot: SpotlitPlace;
}

/** An entry of the guide as it is to be drawn just now, for this seat and in this language. */
export interface FeatureEntryView {
  readonly entry: FeatureEntry;
  readonly name: string;
  readonly summary: string;
  /** The way to it that no menu shows; empty where it has none. */
  readonly way: string;
  readonly sectionName: string;
  readonly folded: FoldedFeatureText;
  /** Whether this seat may use it. One it may not is still listed, marked as somebody else's. */
  readonly offered: boolean;
  /** The translation key of who it is for, or null for what is everyone's. */
  readonly audienceKey: string | null;
  readonly actions: readonly FeatureActionView[];
  /** The menus of this screen it sits on, each written out as the way to it. */
  readonly places: readonly FeaturePlaceView[];
  /** Whether it can be opened from here though this screen has it on none of its menus. */
  readonly unplaced: boolean;
  /** The key that brings it out, as the list of keys writes it; empty where it has none. */
  readonly keys: string;
  readonly manualUrl: string | null;
}

/** One of this seat's first steps, as it is to be drawn just now. */
export interface FirstStepView {
  readonly id: string;
  /** What it is noted as done under, which tells the same id of two seats apart. */
  readonly key: string;
  readonly title: string;
  readonly body: string;
  /** The place on this screen it is done from, to be lit; null for a step done on the table itself. */
  readonly spot: SpotlitPlace | null;
}

/** One section of the guide, with what a search left of it. */
export interface FeatureSectionView {
  readonly section: FeatureSection;
  readonly name: string;
  readonly entries: readonly FeatureEntryView[];
}

const AUDIENCE_KEYS: Readonly<Record<MenuAudience, string | null>> = {
  anyone: null,
  playing: 'feature.featureGuide.audience.playing',
  player: 'feature.featureGuide.audience.player',
  gameMaster: 'feature.featureGuide.audience.gameMaster',
  boardEditor: 'feature.featureGuide.audience.playing',
  maker: 'feature.featureGuide.audience.playing',
  caller: null,
};

/** The translation key of what a menu is called, which is what the editor of the menus calls it. */
function surfaceKeyOf(surface: MenuSurface): string {
  return `feature.menuEditor.surface.${surface}`;
}

/**
 * The catalog of features as this seat is to read it: named in the language in use, each entry with
 * what it can open from here and where this screen keeps it.
 *
 * The guide and the search for a feature both draw from this, so the two never say different things
 * of the same entry.
 */
@Injectable({ providedIn: 'root' })
export class FeatureGuideViewService {
  private readonly t = inject(TRANSLATE_FN);
  private readonly language = inject(LanguageService);
  private readonly menuCommands = inject(MenuCommandService);
  private readonly menuLayouts = inject(MenuLayoutService);
  private readonly mobile = inject(MobileLayoutService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly guide = inject(FeatureGuideService);
  private readonly spotlight = inject(PlaceSpotlightService);
  private readonly createMenu = inject(CreateObjectMenuService);

  /** What each entry is found by, which changes with the language alone. */
  private readonly texts = computed(() => {
    this.language.currentLang();
    return FEATURE_CATALOG.map((entry) => {
      const text = {
        name: this.t(featureTextKey(entry.id, 'name')),
        summary: this.t(featureTextKey(entry.id, 'summary')),
        way: entry.hasWay ? this.t(featureTextKey(entry.id, 'way')) : '',
        keywords: this.t(featureTextKey(entry.id, 'keywords')),
      };
      return { entry, text, folded: foldFeatureText(text), sectionName: this.t(featureSectionKey(entry.section)) };
    });
  });

  /** Every entry of the catalog, in the order it lists them. */
  readonly entries = computed<FeatureEntryView[]>(() => {
    const seat = this.menuCommands.seat();
    return this.texts().map(({ entry, text, folded, sectionName }) => {
      const actions = this.actionsOf(entry);
      const places = [...this.placesOf(entry, seat.role), ...this.dockPlaceOf(entry, seat)];
      return {
        entry,
        name: text.name,
        summary: text.summary,
        way: text.way,
        sectionName,
        folded,
        offered: isAudienceOffered(entry.audience, seat),
        audienceKey: AUDIENCE_KEYS[entry.audience],
        actions,
        places,
        unplaced: actions.length > 0 && places.length < 1 && !this.mobile.isActive(),
        keys: this.keysOf(entry),
        manualUrl: manualUrlOf(entry),
      };
    });
  });

  /** Whether the guide is read on a phone, which it tells of the hand there is there. */
  readonly onPhone = computed(() => this.mobile.isActive());

  /** The seat whose first steps this seat is shown, which follows its role. */
  readonly firstStepSeat = computed<FirstStepSeat>(() => firstStepSeatOf(this.menuCommands.role()));

  /** The first steps of this seat, in the order they are taken, each with where it is done from. */
  readonly firstSteps = computed<FirstStepView[]>(() => {
    this.language.currentLang();
    const menuSeat = this.menuCommands.seat();
    const seat = this.firstStepSeat();
    return FIRST_STEPS[seat].map((step) => ({
      id: step.id,
      key: firstStepKey(seat, step.id),
      title: this.t(firstStepTextKey(seat, step.id, 'title')),
      body: this.t(firstStepTextKey(seat, step.id, 'body', this.onPhone())),
      spot: this.spotOfStep(step, menuSeat),
    }));
  });

  /** The entries a search finds, the nearest first; all of them for a blank search. */
  search(query: string): FeatureEntryView[] {
    return searchFeatures(this.entries(), (held) => held.folded, query);
  }

  /** The entries a search finds, gathered under their sections; a section left with none is left out. */
  sectionsOf(found: readonly FeatureEntryView[]): FeatureSectionView[] {
    return FEATURE_SECTIONS.map((section) => ({
      section,
      name: this.t(featureSectionKey(section)),
      entries: found.filter((held) => held.entry.section === section),
    })).filter((held) => held.entries.length > 0);
  }

  /** Does what an entry offers, as pressing it on a menu would. */
  run(action: FeatureActionView): MenuRunResult {
    return this.menuCommands.run(action.command);
  }

  /** Lights a place on this screen, the part of the screen that holds it opening itself to show it. */
  showPlace(place: FeaturePlaceView): void {
    this.spotlight.show(place.spot);
  }

  /** Brings the guide up, turned to an entry where one is named, opening it where it is not standing. */
  openGuide(entryId?: string): void {
    if (entryId) this.guide.show(entryId);
    if (!this.roomPanels.isOpen('featureGuide')) this.roomPanels.open('featureGuide');
  }

  /**
   * What an entry can do from here: the commands it stands for that this seat is offered and that
   * are pressed rather than drawn, read the way a menu reads them.
   */
  private actionsOf(entry: FeatureEntry): FeatureActionView[] {
    const nodes = entry.commands.map((command) => ({ id: command, command }));
    return this.menuCommands
      .entriesOf({ nodes })
      .filter((view) => view.custom === null)
      .map((view) => ({
        command: view.command,
        icon: view.icon,
        text: view.text,
        label: this.menuCommands.entryLabel(view),
        lit: view.lit,
        mark: view.mark,
        markOn: view.markOn,
        disabled: view.disabled,
      }));
  }

  /**
   * Where this screen keeps an entry: each menu this seat has that holds one of its commands, with
   * the small menu it is inside. The small-screen layout has none of these menus, so nothing is said.
   */
  private placesOf(entry: FeatureEntry, role: PeerRole): FeaturePlaceView[] {
    if (this.mobile.isActive()) return [];
    const places = new Map<string, FeaturePlaceView>();
    for (const surface of this.surfacesOf(role)) {
      const layout = this.menuLayouts.layoutOf(surface)();
      for (const command of entry.commands) {
        const place = menuPlaceOf(layout, command);
        if (!place) continue;
        const menu = this.t(surfaceKeyOf(surface));
        const group = place.group;
        const inside = group ? (group.label ?? (group.labelKey ? this.t(group.labelKey) : '')) : '';
        const text = inside ? this.t('feature.featureGuide.placeInside', { menu, group: inside }) : menu;
        if (!places.has(text)) places.set(text, { text, spot: { surface, item: command, group: group?.id ?? null } });
      }
    }
    return [...places.values()];
  }

  /**
   * The tile of the dock of things to place that makes an entry, as a place of its own, where the dock
   * draws that tile for this seat (`CreateObjectMenuService.offers`), and the seat is offered the
   * entry. The small-screen layout keeps the tiles in a sheet, so nothing is said.
   */
  private dockPlaceOf(entry: FeatureEntry, seat: MenuSeat): FeaturePlaceView[] {
    if (!entry.dock || this.mobile.isActive() || !this.createMenu.offers(entry.dock)) return [];
    if (!isAudienceOffered(entry.audience, seat)) return [];
    return [{ text: this.t('feature.placeDock.toggle'), spot: { surface: 'dock', item: entry.dock, group: null } }];
  }

  /**
   * Where on this screen a first step is done from: its tile of the dock of things to place where the
   * dock draws that tile for this seat, and otherwise the first of the seat's menus that holds its command, as
   * the seat has them arranged. A step done on the table itself, one whose command the seat has
   * taken off its menus, and any step on the small-screen layout have nowhere to light.
   */
  private spotOfStep(step: FirstStep, seat: MenuSeat): SpotlitPlace | null {
    if (this.mobile.isActive()) return null;
    if (step.dock && this.createMenu.offers(step.dock)) return { surface: 'dock', item: step.dock, group: null };
    if (!step.command) return null;
    for (const surface of this.surfacesOf(seat.role)) {
      const place = menuPlaceOf(this.menuLayouts.layoutOf(surface)(), step.command);
      if (place) return { surface, item: step.command, group: place.group?.id ?? null };
    }
    return null;
  }

  /** The menus a seat has: the drawer for everyone, and the toolbar of its own role. */
  private surfacesOf(role: PeerRole): MenuSurface[] {
    if (role === PeerRole.GameMaster) return ['fab', 'gmToolbar'];
    if (role === PeerRole.Player) return ['fab', 'plToolbar'];
    return ['fab'];
  }

  private keysOf(entry: FeatureEntry): string {
    const named = entry.shortcut;
    if (!named) return '';
    const line = KEYBOARD_SHORTCUTS.find((held) => held.scope === named.scope && held.id === named.id);
    return line ? shortcutKeysText(line) : '';
  }
}
