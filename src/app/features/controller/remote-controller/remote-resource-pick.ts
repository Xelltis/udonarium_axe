import { computed, signal } from '@angular/core';
import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ControllerResourcePick, controllerShowsResource } from '@axe/domain/character/controller-resource-pick';
import { GameCharacter } from '@axe/domain/character/game-character';
import { type ResourceCatalogEntry, resourceCatalogOf } from '@axe/domain/character/resource-catalog';
import { DataSummarySetting } from '@axe/domain/data/data-summary-setting';
import { RESOURCE_SLOTS, type ResourceSlot } from '@axe/domain/data/resource-slot';
import { Config } from '@axe/domain/peer/config';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { RemoteControllerSelect } from '@axe/features/controller/remote-controller/remote-controller-buff';

const SLOT_LABEL_KEYS: Record<ResourceSlot, string> = {
  now: 'feature.controller.remote.slotNow',
  max: 'feature.controller.remote.slotMax',
  maxBase: 'feature.controller.remote.slotMaxBase',
  maxCorrection: 'feature.controller.remote.slotMaxCorrection',
  minBase: 'feature.controller.remote.slotMinBase',
  minCorrection: 'feature.controller.remote.slotMinCorrection',
};

/** What the remote's change buttons are pointed from: the pieces in its tab and the room's settings. */
export interface RemoteResourcePickSources {
  readonly objectChange: ObjectChangeService;
  readonly t: TranslateFn;
  /** The characters in the selected tab: the ticked ones, or every one this reader may view. */
  readonly targets: (checkedOnly: boolean) => GameCharacter[];
  /** Whether this reader may see what a piece in the target list holds. */
  readonly canView: (object: TabletopObject) => boolean;
  /** The room's inventory display items, which are listed first. */
  readonly listFirst: () => string[];
}

/**
 * The item the remote's change buttons point at, and which part of it they move, among the items
 * the pieces being operated on carry and the room lets its remotes show.
 */
export class RemoteResourcePick {
  constructor(private readonly from: RemoteResourcePickSources) {}

  /** The item the buttons point at, the part of it they move and the name the chat line calls it by. */
  readonly chosen = signal<RemoteControllerSelect>({ name: '', nowOrMax: 'now', dispName: '' });

  /**
   * The items the room lets its remotes show, or null for every one, as picked in the room
   * settings.
   */
  readonly controllerResources = computed<ControllerResourcePick>(() => {
    this.from.objectChange.versionOf('Config')();
    return Config.instance.controllerResources;
  });

  /**
   * What the pieces being operated on carry between them.
   *
   * The buttons follow those pieces rather than the one the panel belongs to: an item is
   * operated on by name, so one the reader's own piece happens not to have is still theirs to
   * move on somebody else's, and one added to a sheet mid-session is there as soon as it is.
   * With nothing picked out yet, the whole tab stands in, so the buttons are there before the
   * first target is.
   */
  readonly counterChoices = computed<ResourceCatalogEntry[]>(() => {
    const characters = this.resourceTargets();
    for (const character of characters) this.from.objectChange.versionOf(character.identifier)();
    this.from.objectChange.versionOf(DataSummarySetting.instance.identifier)();
    const pick = this.controllerResources();
    return resourceCatalogOf(characters, { listFirst: this.from.listFirst() }).filter((choice) =>
      controllerShowsResource(pick, choice.name)
    );
  });

  /** The item the buttons point at, as it stands among what the pieces carry. */
  readonly chosenChoice = computed<ResourceCatalogEntry | null>(() => {
    const name = this.chosen().name;
    if (name === '') return null;
    return this.counterChoices().find((choice) => choice.name === name) ?? null;
  });

  /**
   * The parts of the chosen item that can be moved.
   *
   * A resource answers to every one of them; anything else has its value alone, and is left
   * without a row of slots to read past.
   */
  readonly chosenSlots = computed<readonly ResourceSlot[]>(() =>
    this.chosenChoice()?.isResource ? RESOURCE_SLOTS : []
  );

  /**
   * Points the change buttons at a data item and the part of it they move, with the name the chat
   * line calls it by.
   */
  select(name: string, nowOrMax: ResourceSlot, dispName: string): void {
    this.chosen.set({ name, nowOrMax, dispName });
  }

  /** Whether this is the item the buttons are pointing at. */
  isChosenName(name: string): boolean {
    return this.chosen().name === name;
  }

  /** Whether this is the part of it they would move. */
  isChosenSlot(slot: ResourceSlot): boolean {
    return this.chosen().nowOrMax === slot;
  }

  /**
   * Points the buttons at an item.
   *
   * The slot stays where it stood, so a table working through a row of pieces keeps moving
   * the same part of each; an item that has only its value to write to takes that.
   */
  chooseResource(choice: ResourceCatalogEntry): void {
    const slot = choice.isResource ? this.chosen().nowOrMax : 'now';
    this.select(choice.name, slot, this.displayNameOf(choice, slot));
  }

  /**
   * Switches which part of the chosen item the change buttons move; does nothing before an item is
   * chosen.
   */
  chooseSlot(slot: ResourceSlot): void {
    const choice = this.chosenChoice();
    if (!choice) return;
    this.select(choice.name, slot, this.displayNameOf(choice, slot));
  }

  /** Lets go of a chosen item the pieces no longer carry, so the buttons and the act agree. */
  dropChosenIfGone(): void {
    const chosen = this.chosen();
    if (chosen.name === '') return;
    if (!this.counterChoices().some((choice) => choice.name === chosen.name)) this.select('', 'now', '');
  }

  /**
   * The translated name of a part of a resource, such as its current or maximum value, for the slot
   * buttons.
   */
  slotLabel(slot: ResourceSlot): string {
    return this.from.t(SLOT_LABEL_KEYS[slot]);
  }

  /** How the operation reads in the chat line: the item, and which part of it was moved. */
  private displayNameOf(choice: ResourceCatalogEntry, slot: ResourceSlot): string {
    if (!choice.isResource) return choice.name;
    return this.from.t('feature.controller.remote.slotName', { name: choice.name, slot: this.slotLabel(slot) });
  }

  /**
   * The pieces whose items name the buttons: the ticked ones this user may view, or with none of
   * those, every one in the tab they may view. A piece whose contents are kept from them is still
   * operated on, but by the names the others carry, so its own never reach the buttons.
   */
  private resourceTargets(): GameCharacter[] {
    const targeted = this.from.targets(true).filter((character) => this.from.canView(character));
    return targeted.length > 0 ? targeted : this.from.targets(false);
  }
}
