import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DiceBotCatalogService } from '@axe/application/dice/dice-bot-catalog.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { HAND_REVEALS, type HandReveal } from '@axe/domain/card/hand-reveal';
import {
  ControllerResourcePick,
  controllerShowsResource,
  pickControllerResource,
} from '@axe/domain/character/controller-resource-pick';
import { GameCharacter } from '@axe/domain/character/game-character';
import { type ResourceCatalogEntry, resourceCatalogOf } from '@axe/domain/character/resource-catalog';
import { DataSummarySetting } from '@axe/domain/data/data-summary-setting';
import { DICE_STAGES, DiceStage } from '@axe/domain/dice/dice-3d/dice-stage';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { matchesDiceBotSearch } from '@axe/domain/dice/dice-bot-search';
import { MINIGAME_LOOKS, type MinigameLook } from '@axe/domain/minigame/minigame-look';
import { RoomSettingsAccessService } from '@axe/features/room-settings/room-settings-access.service';
import { NgSelectWindowDirective } from '@axe/ui/directives/ng-select-window.directive';
import { TranslocoModule } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';

/**
 * The general part of the room settings: the dice the room rolls with and where they tumble, the
 * bubbles over the pieces, how the cards held in hands are shown, and the items the remotes show.
 * Only the master changes any of them.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-general-settings',
  templateUrl: './room-general-settings.component.html',
  host: { class: 'contents' },
  imports: [FormsModule, NgSelectComponent, NgSelectWindowDirective, TranslocoModule],
})
export class RoomGeneralSettingsComponent {
  private readonly access = inject(RoomSettingsAccessService);
  private readonly objectStore = inject(ObjectStore);
  private readonly vision = inject(VisionService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly diceBotCatalog = inject(DiceBotCatalogService);

  readonly isSharedReadOnly = this.access.isSharedReadOnly;

  /** The dice bots there are to choose the room's default from. */
  get diceBotInfos() {
    return this.diceBotCatalog.infos();
  }

  /** How the dice bot selector finds a game system from what is typed into it. */
  readonly searchDiceBot = matchesDiceBotSearch;

  /** The dice bot everyone joining the room starts on. */
  readonly defaultDiceBot = this.access.setting('defaultDiceBot');

  /**
   * Loads a dice bot as soon as it is picked, by fetching its help text in the background; the text
   * itself is not used here.
   */
  loadDiceBot(gameType: string): void {
    void DiceBot.getHelpMessage(gameType);
  }

  /** Where the room can have its rolls' dice tumble. */
  readonly diceStages: readonly DiceStage[] = DICE_STAGES;

  /** Where the room has its rolls' dice tumble. */
  readonly diceStage = this.access.setting('diceStage');

  /** The dressings the table of the room's games of chance can wear. */
  readonly minigameLooks: readonly MinigameLook[] = MINIGAME_LOOKS;

  /** The dressing the table of the room's games of chance wears for everyone who has not chosen their own. */
  readonly minigameLook = this.access.setting('minigameLook');

  /** Whether a bet at any of the room's games of chance may be staked out of a number on a character's sheet. */
  readonly minigameItemStakes = this.access.setting('minigameItemStakes');

  /** Whether what a character says shows in a bubble over its piece. */
  readonly speechBubbles = this.access.setting('speechBubblesEnabled');
  readonly balloonShapes = this.access.setting('balloonsFollowWords');

  /** The ways the room can show the cards held in hands. */
  readonly handReveals: readonly HandReveal[] = HAND_REVEALS;

  /** How the room shows the cards held in hands; taking another way turns every card held to match. */
  readonly handReveal = this.access.setting('handReveal');

  /**
   * Every value and resource the pieces in the room carry, by name, which is what a remote could
   * offer to show.
   *
   * It is the list a remote builds its buttons from, taken over every piece this reader may be
   * shown in a list rather than the ones being worked on, so an item only an enemy in the graveyard
   * carries can be picked too, and one only a piece kept from their sight carries is not given away.
   */
  readonly controllerResourceChoices = computed<ResourceCatalogEntry[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    this.objectChange.versionOf(DataSummarySetting.instance.identifier)();
    const all = this.objectStore.getObjects<GameCharacter>(GameCharacter);
    for (const character of all) this.objectChange.versionOf(character.identifier)();
    const characters = all.filter((character) => this.vision.mayBeListed(character));
    return resourceCatalogOf(characters, { listFirst: DataSummarySetting.instance.dataTags });
  });

  /** The items the room lets its remotes show, or null while it shows every one, as the room keeps them. */
  private readonly controllerResources = this.access.setting('controllerResources');

  /** The items the room lets its remotes show, or null while it shows every one. */
  readonly controllerResourcePick = computed<ControllerResourcePick>(() => this.controllerResources.value);

  /** Whether the remotes show the item with this name. */
  showsControllerResource(name: string): boolean {
    return controllerShowsResource(this.controllerResourcePick(), name);
  }

  /** Shows or hides one item on every remote in the room; only those its setting lets write it can. */
  setControllerResourceShown(name: string, shown: boolean): void {
    const offered = this.controllerResourceChoices().map((choice) => choice.name);
    this.controllerResources.value = pickControllerResource(this.controllerResourcePick(), name, shown, offered);
  }

  /** Lets the remotes show every item again, one written onto a sheet later included. */
  showEveryControllerResource(): void {
    this.controllerResources.value = null;
  }

  /** Takes every item off the remotes until some are picked again. */
  hideEveryControllerResource(): void {
    this.controllerResources.value = [];
  }
}
