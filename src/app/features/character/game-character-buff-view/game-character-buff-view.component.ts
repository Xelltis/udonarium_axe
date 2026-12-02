import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { GameDataElementBuffComponent } from '@axe/features/character/game-data-element-buff/game-data-element-buff.component';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TranslocoModule } from '@jsverse/transloco';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'game-character-buff-view',
  templateUrl: './game-character-buff-view.component.html',
  host: { class: 'block h-full' },
  imports: [GameDataElementBuffComponent, UiEmptyStateComponent, TranslocoModule],
})
export class GameCharacterBuffViewComponent {
  private readonly panelService = inject(PanelService);
  private readonly modalService = inject(ModalService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly rolePermission = inject(RolePermissionService);

  constructor() {
    closeWhenOffTheTable();
  }

  readonly character = signal<GameCharacter | null>(null);
  readonly isEdit = signal(false);

  /**
   * Whether this reader may add buffs to the character: one they may handle
   * (`RolePermissionService.canHandle`). Its buffs are read all the same, each row holding back what it
   * may not change.
   */
  protected readonly mayChange = computed(() => this.rolePermission.canHandle(this.character()));

  /** Follows the children of the buff element. */
  protected readonly buffChildren = computed<DataElement[]>(() => {
    const char = this.character();
    const buffEl = char?.buffDataElement;
    if (!buffEl) return [];
    this.objectChange.versionOf(buffEl.identifier)();
    return buffEl.children.slice() as DataElement[];
  });

  /**
   * Adds a new buff row to the character, from the panel's add button.
   *
   * The buff starts with the default name and one round, among the buffs the round counts down,
   * and the character is given a buff list first when it has none. Does nothing before a character
   * is set, nor for one this reader may not change ({@link mayChange}).
   */
  addBuff() {
    const char = this.character();
    if (!char || !this.mayChange()) return;
    char.addBuffDataElement();
    char.buffs.append(this.t('feature.character.buff.defaultName'), 1, '0');
  }
}
