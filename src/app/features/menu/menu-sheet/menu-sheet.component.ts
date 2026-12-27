import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FEATURE_SECTIONS, FeatureSection, featureSectionKey } from '@axe/domain/ui/feature-catalog';
import { menuLabelWithoutAside } from '@axe/domain/ui/menu-command';
import { spotKeyOf } from '@axe/domain/ui/place-spotlight';
import { isMenuGroupView, MenuEntryView, MenuNodeView } from '@axe/features/menu/menu-command.service';
import { CommandMarkComponent } from '@axe/ui/components/command-mark/command-mark.component';
import { TranslocoModule } from '@jsverse/transloco';

/** An entry right-clicked in the sheet, with the click, for whoever offers something to do with it. */
export interface MenuSheetEntryMenu {
  readonly event: MouseEvent;
  readonly entry: MenuEntryView;
}

/** An entry of the sheet pressed, with the press, for the keys held as it was. */
export interface MenuSheetEntryPress {
  readonly event: MouseEvent;
  readonly entry: MenuEntryView;
}

/**
 * The menu as a sheet that names everything on it: the way to the search for a feature, what was
 * used last, the menu this seat has arranged, and every feature by the scene it is used in.
 *
 * It draws what the drawer hands it and says what was pressed; the drawer goes on being the one
 * that runs an entry, keeps a small menu open and offers the entry to the hotbar, so the sheet and
 * the narrow column of marks answer alike.
 */
@Component({
  selector: 'menu-sheet',
  templateUrl: './menu-sheet.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NgTemplateOutlet, TranslocoModule, CommandMarkComponent],
  host: { class: 'block' },
})
export class MenuSheetComponent {
  /** The menu as this seat has it arranged, entries and small menus in order. */
  readonly nodes = input.required<readonly MenuNodeView[]>();
  /** What was used last, the latest first. */
  readonly recent = input.required<readonly MenuEntryView[]>();
  /** The small menu opened out in place, by its id, or null. */
  readonly openGroup = input<string | null>(null);
  /** Whether the sheet stays out after an entry is pressed. */
  readonly pinned = input(false);
  /** How tall the sheet may be where it hangs, in px, past which it scrolls; null before that is known. */
  readonly room = input<number | null>(null);
  /** What an entry or a small menu is called just now. */
  readonly labelOf = input.required<(node: MenuNodeView) => string>();

  readonly press = output<MenuSheetEntryPress>();
  readonly groupToggle = output<string>();
  readonly entryMenu = output<MenuSheetEntryMenu>();
  readonly searchRequest = output<void>();
  readonly narrow = output<void>();
  readonly pinToggle = output<void>();
  readonly edit = output<void>();
  readonly section = output<FeatureSection>();

  protected readonly isGroup = isMenuGroupView;
  protected readonly sections = FEATURE_SECTIONS;
  protected readonly sectionKey = featureSectionKey;

  /**
   * What a row writes an entry as, on as many lines as it takes: the whole of its name, but for a switch, which
   * leaves what pressing it would do to its tooltip and to the tag that says which way it stands.
   */
  protected writtenOf(entry: MenuEntryView): string {
    const label = this.labelOf()(entry);
    return entry.mark === 'switch' ? menuLabelWithoutAside(label) : label;
  }

  /** What the light on a place finds an entry by, the same mark the narrow column gives it. */
  protected spotOf(entry: MenuEntryView): string {
    return spotKeyOf('fab', entry.command.key);
  }
}
