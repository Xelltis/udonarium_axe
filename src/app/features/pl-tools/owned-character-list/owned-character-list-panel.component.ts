import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActiveCharacterService } from '@axe/application/character/active-character.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ChatPaletteRegistryService } from '@axe/application/chat/chat-palette-registry.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PartyService } from '@axe/application/party/party.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { matchesSearchText, normalizeSearchText, splitSearchTerms } from '@axe/core/util/text-search';
import { type ElementValueField, writeElementField } from '@axe/domain/character/alias-mate-follow';
import { GameCharacter } from '@axe/domain/character/game-character';
import { isOnTable, selectClaimableCharacters, selectOwnedCharacters } from '@axe/domain/character/owned-characters';
import { DataElement } from '@axe/domain/data/data-element';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ChatPaletteShowService } from '@axe/features/panels/chat-palette-show.service';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { resourceElementsOf, resourceMax } from '@axe/features/pl-tools/owned-character-list/character-resources';
import { UiEmptyActionComponent } from '@axe/ui/components/empty-state/empty-action.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'owned-character-list-panel',
  templateUrl: './owned-character-list-panel.component.html',
  host: { class: 'block h-full' },
  imports: [
    TextTooltipDirective,
    FormsModule,
    SafePipe,
    TranslocoModule,
    UiEmptyStateComponent,
    UiEmptyActionComponent,
  ],
})
export class OwnedCharacterListPanelComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly names = inject(PieceNameService);
  private readonly selectionSignalService = inject(SelectionSignalService);
  private readonly tableFocus = inject(TableFocusService);
  private readonly paletteShow = inject(ChatPaletteShowService);
  private readonly objectPanels = inject(ObjectPanelService);
  private readonly registry = inject(ChatPaletteRegistryService);
  private readonly partyService = inject(PartyService);
  private readonly vision = inject(VisionService);
  protected readonly activeCharacter = inject(ActiveCharacterService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly disclosure = inject(DisclosureService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly roomPanels = inject(RoomPanelService);

  /** Opens the panel a first piece is made in, or brought in from a character sheet. */
  protected openFirstPiece(panel: 'characterGenerator' | 'characterImport'): void {
    this.roomPanels.open(panel);
  }

  constructor() {
    // Made a guest meanwhile, the seat may no longer write what this panel writes.
    closeWhenOffTheTable();
  }

  readonly characters = computed<GameCharacter[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    this.objectChange.trackMyCursor();
    const userId = PeerCursor.myCursor?.userId ?? '';
    const all = this.objectStore.getObjects<GameCharacter>(GameCharacter);
    for (const character of all) this.objectChange.versionOf(character.identifier)();
    return selectOwnedCharacters(all, userId);
  });

  /**
   * The characters on the table nobody has claimed and this user may claim for themselves
   * (`DisclosureService.canSetOwnerTo`), offered when the list is empty so a player who joined before
   * being given a piece can take one up from here.
   */
  readonly claimable = computed<GameCharacter[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    this.objectChange.trackMyCursor();
    const all = this.objectStore.getObjects<GameCharacter>(GameCharacter);
    for (const character of all) this.objectChange.versionOf(character.identifier)();
    const userId = PeerCursor.myCursor?.userId ?? '';
    return selectClaimableCharacters(all).filter(
      (character) => this.disclosure.canSetOwnerTo(character, userId) && !this.names.isKept(character)
    );
  });

  readonly search = signal('');

  readonly filteredCharacters = computed<GameCharacter[]>(() => {
    const terms = splitSearchTerms(this.search());
    if (terms.length < 1) return this.characters();
    return this.characters().filter((character) =>
      matchesSearchText(normalizeSearchText(this.displayName(character)), terms)
    );
  });

  protected imageUrl(character: GameCharacter): string {
    return character.imageFile?.url ?? '';
  }

  protected canFocus(character: GameCharacter): boolean {
    return isOnTable(character);
  }

  protected resources(character: GameCharacter): DataElement[] {
    this.objectChange.versionOf(character.identifier)();
    return resourceElementsOf(character);
  }

  protected resourceMax(element: DataElement): number {
    return resourceMax(element);
  }

  /**
   * Writes a value typed into a field of a piece, and carries it to the items sharing an alias with it,
   * where this reader may handle the piece (`RolePermissionService.canHandle`): their own piece made a
   * part of another's body answers as the body.
   */
  protected writeField(element: DataElement, field: ElementValueField, value: number | string): void {
    if (this.rolePermission.canHandle(element)) writeElementField(element, field, value);
  }

  protected onResourceChanged(character: GameCharacter): void {
    this.objectChange.notifyChanged(character.identifier);
  }

  protected displayName(character: GameCharacter): string {
    const name = this.names.shown(character);
    return name.length ? name : this.t('feature.plTools.ownedCharacters.unnamed');
  }

  protected party(character: GameCharacter): Party | null {
    return this.partyService.partyOf(character);
  }

  protected partyName(party: Party): string {
    return party.name.length ? party.name : this.t('common.party.unnamed');
  }

  protected partyTooltip(character: GameCharacter): string {
    const party = this.party(character);
    if (!party) return '';
    const companions = this.partyService
      .companionsOf(character)
      .filter((member) => this.vision.mayBeNamed(member))
      .map((member) => this.displayName(member));
    const params = { party: this.partyName(party), names: companions.join(', ') };
    return companions.length
      ? this.t('feature.plTools.ownedCharacters.partyWith', params)
      : this.t('feature.plTools.ownedCharacters.partyAlone', params);
  }

  protected setActive(character: GameCharacter): void {
    this.activeCharacter.toggle(character.identifier);
    if (!this.activeCharacter.isActive(character.identifier)) return;
    this.registry.active()?.openPalette(character.identifier);
  }

  protected openChatPalette(character: GameCharacter): void {
    this.paletteShow.show(character);
  }

  protected openSheet(character: GameCharacter): void {
    this.objectPanels.openCharacterSheet(character);
  }

  protected openRemoteController(character: GameCharacter): void {
    this.objectPanels.openRemoteController(character);
  }

  /** Takes up a character nobody has claimed, making it this user's own where they may (`canSetOwnerTo`). */
  protected claim(character: GameCharacter): void {
    const userId = PeerCursor.myCursor?.userId ?? '';
    if (!userId || !this.disclosure.canSetOwnerTo(character, userId)) return;
    character.owner = userId;
    character.update();
  }

  protected focusToKoma(character: GameCharacter): void {
    if (!this.canFocus(character)) return;
    this.selectionSignalService.selectObject(character.identifier, character.aliasName);
    this.tableFocus.focusOn(character);
  }
}
