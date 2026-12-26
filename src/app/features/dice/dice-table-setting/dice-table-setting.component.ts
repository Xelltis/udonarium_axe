import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DiceBotCatalogService } from '@axe/application/dice/dice-bot-catalog.service';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { SaveProgress } from '@axe/application/file/save-progress';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DiceTablePalette } from '@axe/domain/chat/chat-palette';
import { DiceBot } from '@axe/domain/dice/dice-bot';
import { matchesDiceBotSearch } from '@axe/domain/dice/dice-bot-search';
import { DiceTable } from '@axe/domain/dice/dice-table';
import { UiEmptyActionComponent } from '@axe/ui/components/empty-state/empty-action.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { UiListDetailComponent } from '@axe/ui/components/list-detail/list-detail.component';
import { KeyPressDirective } from '@axe/ui/directives/key-press.directive';
import { NgSelectWindowDirective } from '@axe/ui/directives/ng-select-window.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';
import { NgSelectComponent } from '@ng-select/ng-select';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'dice-table-setting',
  templateUrl: './dice-table-setting.component.html',
  host: { class: 'block h-full' },
  imports: [
    KeyPressDirective,
    UiListDetailComponent,
    TextTooltipDirective,
    FormsModule,
    NgSelectComponent,
    NgSelectWindowDirective,
    UiEmptyStateComponent,
    UiEmptyActionComponent,
    TranslocoModule,
  ],
})
export class DiceTableSettingComponent {
  private readonly modalService = inject(ModalService);
  private readonly saveDataService = inject(SaveDataService);
  private readonly panelService = inject(PanelService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly confirm = inject(ConfirmService);

  readonly tableName = computed<string>(() => this.readSyncVar((t) => t.name));
  readonly tableDice = computed<string>(() => this.readSyncVar((t) => t.dice));
  readonly tableCommand = computed<string>(() => this.readSyncVar((t) => t.command));
  readonly gameType = computed<string>(() =>
    this.readSyncVar((t) => {
      const palette = this.findDiceTablePalette(t);
      if (palette) this.objectChange.versionOf(palette.identifier)();
      return palette?.dicebot ?? '';
    })
  );

  private readSyncVar<T>(read: (table: DiceTable) => T): T | '' {
    const table = this.selectedTable;
    if (!this.isEditable || !table) return '';
    this.objectChange.fieldsVersionOf(table.identifier)();
    return read(table);
  }

  /** Renames the selected dice table; ignored for a seat that may not change tables. */
  setTableName(value: string): void {
    const table = this.selectedTable;
    if (this.isWritable && table) table.name = value;
  }

  /**
   * Sets the dice the selected table rolls to pick its entry; ignored for a seat that may not
   * change tables.
   */
  setTableDice(value: string): void {
    const table = this.selectedTable;
    if (this.isWritable && table) table.dice = value;
  }

  /**
   * Sets the chat command that rolls on the selected table; ignored for a seat that may not change
   * tables.
   */
  setTableCommand(value: string): void {
    const table = this.selectedTable;
    if (this.isWritable && table) table.command = value;
  }

  /**
   * Sets the game system whose dice bot reads the selected table's entries, and starts fetching that
   * dice bot so rolling on the table does not wait on the download; ignored for a seat that may not
   * change tables.
   */
  setGameType(value: string): void {
    const table = this.selectedTable;
    if (!this.isWritable || !table) return;
    const palette = this.findDiceTablePalette(table);
    if (palette) palette.dicebot = value;
    void DiceBot.getHelpMessage(value);
  }

  /**
   * The selected table's raw text, or empty when no live table is selected; writes are ignored for
   * a seat that may not change tables.
   */
  get tableText(): string {
    const table = this.selectedTable;
    return this.isEditable && table ? table.text : '';
  }
  set tableText(tableText: string) {
    const table = this.selectedTable;
    if (this.isWritable && table) table.text = tableText + '';
  }

  readonly palettes = computed<readonly string[]>(() => {
    const table = this.selectedTable;
    if (!this.isEditable || !table) return [];
    this.objectChange.trackFieldsAndMembers(table.identifier);
    const palette = this.findDiceTablePalette(table);
    if (!palette) return [];
    this.objectChange.versionOf(palette.identifier)();
    return palette.getPalette();
  });

  private findDiceTablePalette(table: DiceTable | null): DiceTablePalette | null {
    if (!table) return null;
    for (const child of table.children) {
      if (child instanceof DiceTablePalette) return child;
    }
    return null;
  }

  private readonly diceBotCatalog = inject(DiceBotCatalogService);

  /** The game systems offered in the dice bot selector. */
  get diceBotInfos() {
    return this.diceBotCatalog.infos();
  }

  /** How the dice bot selector finds a game system from what is typed into it. */
  readonly searchDiceBot = matchesDiceBotSearch;

  isEdit = signal(false);
  private readonly _selectedTable = signal<DiceTable | null>(null);
  /** The dice table shown for editing, or null when none is picked. */
  get selectedTable(): DiceTable | null {
    return this._selectedTable();
  }
  set selectedTable(value: DiceTable | null) {
    this._selectedTable.set(value);
  }
  readonly editPalette = signal('');

  /** Whether a dice table is picked. */
  get isSelected(): boolean {
    return this.selectedTable !== null;
  }

  /** Whether the picked table is gone from the room, which also holds when nothing is picked. */
  get isDeleted(): boolean {
    if (!this.selectedTable) return true;
    return this.objectStore.get<DiceTable>(this.selectedTable.identifier) == null;
  }

  /** Whether a table that still exists is picked, so its fields have something to show. */
  get isEditable(): boolean {
    return this.isSelected && !this.isDeleted;
  }

  /**
   * Whether the tables are this reader's to change.
   *
   * A dice table is kept with the room and answers for everybody who rolls on it, so making
   * one, rewriting one or throwing one away is a change to what the table has. A seat that is
   * only watching reads them and changes none.
   */
  get canEditTables(): boolean {
    return this.rolePermission.canEditTabletop();
  }

  /**
   * Whether the picked table can be changed from this seat: it still exists and the seat may change
   * tables.
   */
  get isWritable(): boolean {
    return this.isEditable && this.canEditTables;
  }

  private readonly saveProgress = new SaveProgress();
  readonly isSaving = this.saveProgress.isSaving;
  readonly progressPercent = this.saveProgress.percent;

  constructor() {
    queueMicrotask(
      () => (this.modalService.title = this.panelService.title = this.t('feature.dice.tableSetting.title'))
    );
  }

  /** Picks the dice table with the identifier for editing. */
  selectDiceTable(identifier: string) {
    this._selectedTable.set(this.objectStore.get<DiceTable>(identifier));
  }

  /**
   * Picks a dice table clicked in the list, and says whether it did: not while the palette is being
   * edited, which keeps the table it edits. The list turns to the detail only where it did.
   */
  chooseDiceTable(identifier: string): boolean {
    if (this.isEdit()) return false;
    this.selectDiceTable(identifier);
    return true;
  }

  /** Every dice table in the room, followed as tables are made and thrown away at any seat. */
  readonly tables = computed<DiceTable[]>(() => {
    this.objectChange.collectionOf(DiceTable.aliasName)();
    return this.objectStore.getObjects(DiceTable);
  });

  /**
   * Adds a new dice table to the room and picks it; does nothing for a seat that may not change
   * tables. Says whether it made one, as the list turns to the detail only where it did.
   */
  createDiceTable(): boolean {
    if (!this.canEditTables) return false;
    const diceTable = DiceTable.create();
    this.selectDiceTable(diceTable.identifier);
    return true;
  }

  /**
   * Downloads the picked table as a save file, showing progress until shortly after it finishes.
   */
  async save() {
    const table = this.selectedTable;
    if (!table) return;
    await this.saveProgress.run((onProgress) =>
      this.saveDataService.saveGameObjectAsync(table, 'dice_table_' + table.name, onProgress)
    );
  }

  /**
   * Removes the picked table from the room for every peer, once the seat has said they mean it;
   * does nothing for a seat that may not change tables.
   *
   * Nothing is removed when another table was picked while the question was open.
   */
  async delete(): Promise<void> {
    if (!this.canEditTables) return;
    const table = this.selectedTable;
    if (!table) return;
    const sure = await this.confirm.ask({
      message: this.t('feature.dice.tableSetting.deleteConfirm', { name: table.name }),
      okLabel: this.t('common.button.delete'),
      danger: true,
    });
    if (!sure) return;
    if (this.selectedTable !== table || !this.canEditTables) return;
    table.destroy();
  }

  /**
   * Switches the palette between reading and editing.
   *
   * Going into editing copies the table's palette text into the editor; coming out writes the
   * edited text back to the palette. Does nothing for a seat that may not change tables.
   */
  toggleEditMode() {
    if (!this.canEditTables) return;
    this.isEdit.update((v) => !v);
    const table = this.selectedTable;
    if (!table) return;

    const palette = this.findDiceTablePalette(table);
    if (!palette) return;

    if (this.isEdit()) {
      this.editPalette.set(palette.value + '');
    } else {
      palette.setPalette(this.editPalette());
    }
  }

  /** Picks the dice table whose identifier is the value of the control that fired the event. */
  onSelectDiceTable(event: Event): void {
    this.selectDiceTable((event.target as HTMLInputElement).value);
  }
}
