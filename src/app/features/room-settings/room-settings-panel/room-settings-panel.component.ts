import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PanelService } from '@axe/application/ui/panel.service';
import { RoomSettingsViewService } from '@axe/application/ui/room-settings-view.service';
import { ROOM_SETTINGS_TABS, ROOM_SETTINGS_UI_TABS, RoomSettingsUiTab } from '@axe/domain/ui/room-settings-tab';
import { RoomArchiveSettingsComponent } from '@axe/features/room-settings/room-archive-settings/room-archive-settings.component';
import { RoomBarredSettingsComponent } from '@axe/features/room-settings/room-barred-settings/room-barred-settings.component';
import { RoomElementAliasSettingsComponent } from '@axe/features/room-settings/room-element-alias-settings/room-element-alias-settings.component';
import { RoomGeneralSettingsComponent } from '@axe/features/room-settings/room-general-settings/room-general-settings.component';
import { RoomMoveRangeSettingsComponent } from '@axe/features/room-settings/room-move-range-settings/room-move-range-settings.component';
import { RoomNoticeSettingsComponent } from '@axe/features/room-settings/room-notice-settings/room-notice-settings.component';
import { RoomPlayerLimitsSettingsComponent } from '@axe/features/room-settings/room-player-limits-settings/room-player-limits-settings.component';
import { RoomRoundSettingsComponent } from '@axe/features/room-settings/room-round-settings/room-round-settings.component';
import { RoomScreenSettingsComponent } from '@axe/features/room-settings/room-screen-settings/room-screen-settings.component';
import { RoomSettingsAccessService } from '@axe/features/room-settings/room-settings-access.service';
import { RoomSharedViewSettingsComponent } from '@axe/features/room-settings/room-shared-view-settings/room-shared-view-settings.component';
import { RoomUtilitySettingsComponent } from '@axe/features/room-settings/room-utility-settings/room-utility-settings.component';
import { RoomZocSettingsComponent } from '@axe/features/room-settings/room-zoc-settings/room-zoc-settings.component';
import { RoomZoneRideSettingsComponent } from '@axe/features/room-settings/room-zone-ride-settings/room-zone-ride-settings.component';
import { StampRulesEditorComponent } from '@axe/features/room-settings/stamp-rules/stamp-rules-editor.component';
import { SkinPickerComponent } from '@axe/features/skin/skin-picker/skin-picker.component';
import { BalancedGridDirective } from '@axe/ui/directives/balanced-grid.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The room settings: the room's own settings and rules of play, and what this screen shows, in
 * parts chosen from a strip of tabs. Each part is a component of its own, reading and writing the
 * room through {@link RoomSettingsAccessService}.
 *
 * The tabs stand in a list down the left of the parts where the panel is 520px wide or more, and in a
 * grid of equal cells over them where it is narrower (see {@link BalancedGridDirective}), so that every
 * tab is in sight and none is left alone in a row drawn as wide as the panel.
 *
 * A reader who may not edit is free to look through every part; what they may not change is held
 * still where it stands.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-settings-panel',
  templateUrl: './room-settings-panel.component.html',
  host: { class: 'block @container' },
  imports: [
    BalancedGridDirective,
    RoomArchiveSettingsComponent,
    RoomElementAliasSettingsComponent,
    RoomGeneralSettingsComponent,
    RoomMoveRangeSettingsComponent,
    RoomNoticeSettingsComponent,
    RoomBarredSettingsComponent,
    RoomPlayerLimitsSettingsComponent,
    RoomRoundSettingsComponent,
    RoomScreenSettingsComponent,
    RoomSharedViewSettingsComponent,
    RoomUtilitySettingsComponent,
    RoomZocSettingsComponent,
    RoomZoneRideSettingsComponent,
    SkinPickerComponent,
    StampRulesEditorComponent,
    TranslocoModule,
  ],
})
export class RoomSettingsPanelComponent {
  private readonly access = inject(RoomSettingsAccessService);
  private readonly panelService = inject(PanelService);
  private readonly t = inject(TRANSLATE_FN);

  readonly tabs = ROOM_SETTINGS_TABS;
  readonly uiTabs = ROOM_SETTINGS_UI_TABS;
  private readonly view = inject(RoomSettingsViewService);
  /** The part shown, which whatever opens the panel may turn it to (see {@link RoomSettingsViewService}). */
  readonly tab = this.view.tab;
  readonly uiTab = signal<RoomSettingsUiTab>('shared');

  readonly isReadOnly = this.access.isReadOnly;

  constructor() {
    queueMicrotask(() => (this.panelService.title = this.t('feature.roomSettings.title')));
    inject(DestroyRef).onDestroy(() => this.view.forget());
  }
}
