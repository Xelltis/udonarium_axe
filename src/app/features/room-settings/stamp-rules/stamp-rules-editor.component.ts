import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { StampPackService } from '@axe/application/chat/stamp-pack.service';
import { StampRulesService } from '@axe/application/chat/stamp-rules.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { ProtocolMarksService } from '@axe/application/sync/protocol-marks.service';
import { joinList } from '@axe/core/util/join-list';
import { isArtStampFamily, STAMP_FAMILIES, stampsOfFamily } from '@axe/domain/chat/stamp-catalog';
import { STAMP_USES, StampUse } from '@axe/domain/chat/stamp-rules';
import { RoomSettingsAccessService } from '@axe/features/room-settings/room-settings-access.service';
import { StampComponent } from '@axe/ui/components/stamp/stamp.component';
import { TranslocoModule } from '@jsverse/transloco';

/** A family of stamps, or one of the room's sets, as the rules list them. */
interface StampGroup {
  readonly key: string;
  /** A family's name to translate, or null for a set, which has a name of its own. */
  readonly familyKey: string | null;
  readonly name: string;
  readonly stampIds: readonly string[];
  /** Whether its stamps are pictures, drawn larger. */
  readonly pictures: boolean;
}

/**
 * The room's rules for its stamps, one card to a use: sent as a line, and put on a line as a
 * reaction.
 *
 * Each use can be turned off as a whole, and each stamp allowed or denied it, a family or a set at a
 * time or one by one. Reactions may be let to guests too. Only the game master may change them;
 * everyone else sees them as they stand.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-stamp-rules',
  templateUrl: './stamp-rules-editor.component.html',
  host: { class: 'contents' },
  imports: [StampComponent, TranslocoModule],
})
export class StampRulesEditorComponent {
  private readonly rules = inject(StampRulesService);
  private readonly packs = inject(StampPackService);
  private readonly access = inject(RoomSettingsAccessService);
  private readonly serverFeatures = inject(ServerFeaturesService);
  private readonly protocolMarks = inject(ProtocolMarksService);
  private readonly language = inject(LanguageService);

  protected readonly uses = STAMP_USES;
  protected readonly canChange = this.rules.canChange;

  /** Whether guests may put stamps on lines too, as the room keeps it. */
  protected readonly guestReactions = this.access.setting('guestReactions');

  /**
   * Whether what holds the room keeps the stamps a guest puts on: always among peers, and on a room
   * server once it lets the seat in at a version that does. Until then letting guests react is not
   * offered, and why is said.
   */
  protected readonly guestReactionsTaken = computed(() => this.serverFeatures.supports('guestReactions'));

  /** Whether this reader may let guests react or stop them: the game master, where the room takes it. */
  protected readonly canChangeGuestReactions = computed(
    () => this.access.mayChange('guestReactions') && this.guestReactionsTaken()
  );

  /**
   * The names of the others linked now whose version keeps to none of the limits a room puts on its
   * players and guests, as one phrase; empty where there are none. A guest there is offered no stamp to
   * put on a line whatever the room says.
   */
  protected readonly olderSeats = computed(() =>
    joinList(
      this.protocolMarks.seatsWithout('playLimitsProtocol').map((cursor) => cursor.name || cursor.userId.slice(0, 6)),
      this.language.currentLang()
    )
  );

  /** Lets guests put stamps on lines, or stops them, where this reader may. */
  protected setGuestReactions(on: boolean): void {
    if (this.canChangeGuestReactions()) this.guestReactions.value = on;
  }

  protected readonly groups = computed<readonly StampGroup[]>(() => [
    ...STAMP_FAMILIES.map((family) => ({
      key: family,
      familyKey: `ui.stamp.families.${family}`,
      name: '',
      stampIds: stampsOfFamily(family).map((stamp) => stamp.id),
      pictures: isArtStampFamily(family),
    })),
    ...this.packs
      .packs()
      .filter((pack) => pack.stamps.length > 0)
      .map((pack) => ({
        key: `pack:${pack.identifier}`,
        familyKey: null,
        name: pack.name,
        stampIds: pack.stamps.map((stamp) => stamp.stampId),
        pictures: true,
      })),
  ]);

  /** Whether a use is on at all. */
  protected isOn(use: StampUse): boolean {
    return this.rules.isOn(use);
  }

  /** Whether a stamp is allowed a use, as the rules stand whether or not the use is on. */
  protected allowed(use: StampUse, stampId: string): boolean {
    return !this.rules.rules()[use].denied.includes(stampId);
  }

  /** How many of a group's stamps are allowed a use. */
  protected allowedCount(use: StampUse, group: StampGroup): number {
    const denied = this.rules.rules()[use].denied;
    return group.stampIds.filter((id) => !denied.includes(id)).length;
  }

  protected setOn(use: StampUse, on: boolean): void {
    this.rules.setOn(use, on);
  }

  protected toggle(use: StampUse, stampId: string): void {
    this.rules.setAllowed(use, [stampId], !this.allowed(use, stampId));
  }

  protected setGroup(use: StampUse, group: StampGroup, allowed: boolean): void {
    this.rules.setAllowed(use, group.stampIds, allowed);
  }
}
