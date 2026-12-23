import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { lookOf } from '@axe/application/adventure/creature-look';
import { OwnHeroesService } from '@axe/application/adventure/own-heroes.service';
import {
  anySeed,
  heroCountOf,
  MOST_HEROES,
  readRunDraft,
  type RunDraft,
  wishOf,
  withHeroes,
  withOwn,
} from '@axe/application/adventure/run-draft';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { MAP_SEED_LIMIT } from '@axe/application/tabletop/map-generation/map-settings';
import { PanelService } from '@axe/application/ui/panel.service';
import { Logger } from '@axe/core/logging/logger';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ADVENTURE_ZONE_IDS, type AdventureZoneId, adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import { RUN_ALTITUDES, RUN_CLIMATES } from '@axe/domain/adventure/run-clime';
import {
  FOE_LOOKS,
  MOST_RUN_TRAPS,
  readRunOptions,
  RUN_PACES,
  RUN_ROOMS,
  RUN_TREASURES,
  type RunOptions,
} from '@axe/domain/adventure/run-records';
import { ADVENTURER_ROLES, type AdventurerRole, MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { ENCOUNTER_GRADES } from '@axe/domain/rules5e/encounter-grades';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { OwnHeroesComponent } from '@axe/features/dungeon-run/own-heroes/own-heroes.component';
import { RunChoiceComponent, type RunChoiceOption } from '@axe/features/dungeon-run/run-choice/run-choice.component';
import { RunPicksComponent } from '@axe/features/dungeon-run/run-picks/run-picks.component';
import { RunSwitchesComponent } from '@axe/features/dungeon-run/run-switches/run-switches.component';
import { UiNumberStepperComponent } from '@axe/ui/components/number-stepper/number-stepper.component';
import { UiRangeNumberFieldComponent } from '@axe/ui/components/range-number-field/range-number-field.component';
import { TranslocoModule } from '@jsverse/transloco';

/** What each version of the rules asks to have said wherever it is made use of. */
const RULES_NOTICES: Readonly<Record<string, string>> = {
  '5.2.1':
    'This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.',
  '5.1':
    'This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.',
};

/**
 * What an adventure is begun from: where it goes down, how hard it is and who goes, each as it was last
 * chosen in this browser, so that the one button is enough; the rest of it folded away.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'dungeon-run-setup',
  templateUrl: './dungeon-run-setup.component.html',
  imports: [
    FormsModule,
    OwnHeroesComponent,
    TranslocoModule,
    RunChoiceComponent,
    RunPicksComponent,
    RunSwitchesComponent,
    UiNumberStepperComponent,
    UiRangeNumberFieldComponent,
  ],
  host: { class: 'block h-full' },
})
export class DungeonRunSetupComponent {
  private readonly begins = inject(AdventureBeginService);
  private readonly panel = inject(PanelService);
  private readonly ownHeroes = inject(OwnHeroesService);
  protected readonly permission = inject(RolePermissionService);
  protected readonly adventure = inject(AdventureRunService);

  protected readonly zones = ADVENTURE_ZONE_IDS.map((id) => ({ id, floors: adventureZoneOf(id).floors }));
  protected readonly roles = ADVENTURER_ROLES.map((id) => ({ id, picture: lookOf({ id }).url }));
  protected readonly rooms = RUN_ROOMS;
  protected readonly mostTraps = MOST_RUN_TRAPS;
  protected readonly mostHeroes = MOST_HEROES;
  protected readonly seedLimit = MAP_SEED_LIMIT;

  protected readonly grades = named(ENCOUNTER_GRADES, 'grade');
  protected readonly treasures = named(RUN_TREASURES, 'treasure');
  protected readonly paces = named(RUN_PACES, 'pace');
  protected readonly foeLooks = named(FOE_LOOKS, 'foeLook');
  protected readonly climates = named(RUN_CLIMATES, 'climate');
  protected readonly altitudes = named(RUN_ALTITUDES, 'altitude');
  protected readonly editions = RULES_EDITIONS.map((value) => ({ value, label: value }));
  protected readonly mostLevel = MOST_LEVEL;

  private readonly chosen = signal(readRunDraft(readLocal(STORAGE_KEYS.dungeonRun), (one) => this.isHere(one)));
  /** What was chosen, without those of somebody's own who have left the room since. */
  protected readonly draft = computed((): RunDraft => {
    const chosen = this.chosen();
    const own = chosen.own.filter((one) => this.isHere(one));
    return own.length === chosen.own.length ? chosen : { ...chosen, own };
  });
  protected readonly seed = signal(anySeed());
  protected readonly busy = signal(false);
  protected readonly progress = signal(0);
  protected readonly hasFailed = signal(false);

  protected readonly floors = computed(() => counted(...adventureZoneOf(this.draft().zone).floors));
  protected readonly heroCount = computed(() => heroCountOf(this.draft()));
  /** Whether those chosen can go: somebody does, and nobody goes who has no hit points to lose. */
  protected readonly isPartyReady = computed(
    () =>
      this.heroCount() > 0 &&
      this.draft().own.every((one) => {
        const piece = this.ownHeroes.find(one);
        return piece !== null && this.ownHeroes.standing(piece).isReady;
      })
  );
  protected readonly notice = computed(() => RULES_NOTICES[this.draft().edition]);

  protected choose(change: Partial<RunDraft>): void {
    this.chosen.set({ ...this.draft(), ...change });
    writeLocal(STORAGE_KEYS.dungeonRun, JSON.stringify(this.draft()));
  }

  protected chooseZone(zone: AdventureZoneId): void {
    if (zone !== this.draft().zone) this.choose({ zone, floor: adventureZoneOf(zone).floors[0] });
  }

  protected change(options: Partial<RunOptions>): void {
    this.choose({ options: readRunOptions(JSON.stringify({ ...this.draft().options, ...options })) });
  }

  protected heroes(role: AdventurerRole, change: 1 | -1): void {
    this.choose(withHeroes(this.draft(), role, change));
  }

  protected bring({ identifier, comes }: { identifier: string; comes: boolean }): void {
    this.choose(withOwn(this.draft(), identifier, comes));
  }

  protected setSeed(value: number | null): void {
    this.seed.set(Math.min(MAP_SEED_LIMIT - 1, Math.max(0, Math.round(Number(value) || 0))));
  }

  protected drawSeed(): void {
    this.seed.set(anySeed());
  }

  /**
   * Begins the adventure, and gets the panel out of the way of it, but for one docked at a side of the
   * screen, which is in nobody's way and goes on to tell of it.
   */
  protected async enter(): Promise<void> {
    if (this.busy() || this.adventure.barred() || !this.isPartyReady()) return;
    this.busy.set(true);
    this.hasFailed.set(false);
    this.progress.set(0);
    try {
      await this.begins.begin(wishOf(this.draft(), this.seed()), (done) => this.progress.set(Math.round(done * 100)));
      if (!this.panel.dockedAt()) this.panel.close();
    } catch (error) {
      Logger.warn('[Adventure] it could not be begun', error);
      this.hasFailed.set(true);
    } finally {
      this.busy.set(false);
    }
  }

  private isHere(identifier: string): boolean {
    return this.ownHeroes.find(identifier) !== null;
  }
}

function named<T extends string>(values: readonly T[], of: string): RunChoiceOption<T>[] {
  return values.map((value) => ({ value, labelKey: `feature.dungeonRun.${of}.${value}` }));
}

function counted(least: number, most: number): RunChoiceOption<number>[] {
  return Array.from({ length: most - least + 1 }, (_, index) => ({ value: least + index, label: `${least + index}` }));
}
