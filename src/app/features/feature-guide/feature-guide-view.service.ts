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
import { KEYBOARD_SHORTCUTS, shortcutKeysText } from '@axe/domain/ui/keyboard-shortcuts';
import { isAudienceOffered, MenuAudience, MenuCommand, MenuSurface } from '@axe/domain/ui/menu-command';
import { menuPlaceOf } from '@axe/domain/ui/menu-layout';
import { SpotlitPlace } from '@axe/domain/ui/place-spotlight';
import { MenuCommandService, MenuRunResult } from '@axe/features/menu/menu-command.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';

/** One thing an entry of the guide offers to do there and then, as the menus would do it. */
export interface FeatureActionView {
  readonly command: MenuCommand;
  readonly icon: string;
  /** Written in place of the mark, as the language is. */
  readonly text: string | null;
  /** What the menus call it just now, which for a switch says which way it stands. */
  readonly label: string;
  readonly lit: boolean | null;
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
};

const SURFACE_KEYS: Readonly<Record<MenuSurface, string>> = {
  fab: 'feature.menuEditor.surface.fab',
  gmToolbar: 'feature.menuEditor.surface.gmToolbar',
  plToolbar: 'feature.menuEditor.surface.plToolbar',
  chatTools: 'feature.menuEditor.surface.chatTools',
};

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
    const role = this.menuCommands.role();
    return this.texts().map(({ entry, text, folded, sectionName }) => {
      const actions = this.actionsOf(entry);
      const places = [...this.placesOf(entry, role), ...this.dockPlaceOf(entry, role)];
      return {
        entry,
        name: text.name,
        summary: text.summary,
        way: text.way,
        sectionName,
        folded,
        offered: isAudienceOffered(entry.audience, role),
        audienceKey: AUDIENCE_KEYS[entry.audience],
        actions,
        places,
        unplaced: actions.length > 0 && places.length < 1 && !this.mobile.isActive(),
        keys: this.keysOf(entry),
        manualUrl: manualUrlOf(entry),
      };
    });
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
        label: this.menuCommands.labelOf(view.command),
        lit: view.lit,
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
        const menu = this.t(SURFACE_KEYS[surface]);
        const group = place.group;
        const inside = group ? (group.label ?? (group.labelKey ? this.t(group.labelKey) : '')) : '';
        const text = inside ? this.t('feature.featureGuide.placeInside', { menu, group: inside }) : menu;
        if (!places.has(text)) places.set(text, { text, spot: { surface, item: command, group: group?.id ?? null } });
      }
    }
    return [...places.values()];
  }

  /**
   * The tile of the dock of things to place that makes an entry, as a place of its own, for a seat
   * that may place things. The small-screen layout keeps the tiles in a sheet, so nothing is said.
   */
  private dockPlaceOf(entry: FeatureEntry, role: PeerRole): FeaturePlaceView[] {
    if (!entry.dock || this.mobile.isActive() || !isAudienceOffered('playing', role)) return [];
    return [{ text: this.t('feature.placeDock.toggle'), spot: { surface: 'dock', item: entry.dock, group: null } }];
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
