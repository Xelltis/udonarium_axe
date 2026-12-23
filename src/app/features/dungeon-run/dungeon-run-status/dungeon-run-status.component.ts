import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AtHandService } from '@axe/application/adventure/at-hand.service';
import { isOwnHero } from '@axe/application/adventure/own-heroes.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import type { PartyDoing } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { zoneOfFloor } from '@axe/domain/adventure/adventure-zone';
import { readBrought } from '@axe/domain/adventure/brought';
import { readOwnSheet } from '@axe/domain/adventure/own-hero';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import {
  FOE_LOOKS,
  readFightersKept,
  readMarks,
  readRunFight,
  readRunGrade,
  readRunOptions,
  RUN_PACES,
  type RunOptions,
} from '@axe/domain/adventure/run-records';
import { stairsOf } from '@axe/domain/adventure/run-things';
import { dayOf, HOUR_S, readRunTime } from '@axe/domain/adventure/run-time';
import { GameCharacter } from '@axe/domain/character/game-character';
import { levelOf, nextLevelXp, xpAtLevel } from '@axe/domain/rules5e/adventurers';
import { hitDiceAt } from '@axe/domain/rules5e/resting';
import { asRulesEdition } from '@axe/domain/rules5e/rules-data';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { OwnHeroFormComponent } from '@axe/features/dungeon-run/own-hero-form/own-hero-form.component';
import { RunAgainComponent } from '@axe/features/dungeon-run/run-again/run-again.component';
import { RunChoiceComponent } from '@axe/features/dungeon-run/run-choice/run-choice.component';
import { RunGoodsComponent } from '@axe/features/dungeon-run/run-goods/run-goods.component';
import { RunPouchComponent } from '@axe/features/dungeon-run/run-pouch/run-pouch.component';
import { RunSwitchesComponent } from '@axe/features/dungeon-run/run-switches/run-switches.component';
import { TranslocoModule } from '@jsverse/transloco';

/** One of the party, as far as the panel tells of them. */
interface HeroStanding {
  readonly mark: string;
  readonly name: string;
  readonly picture: string;
  readonly hp: number;
  readonly most: number;
  /** Whether they grow as the party comes to a new level, which one of somebody's own does not. */
  readonly grows: boolean;
  /** The hit dice they have left to spend at a rest, of how many; null for one who goes by no level. */
  readonly dice: { readonly left: number; readonly most: number } | null;
  /** Whether they go quietly; null where this seat has no say in it. */
  readonly sneaks: boolean | null;
  /** What their going unseen came to, while they do. */
  readonly unseen: number | null;
  /** The piece of one somebody brought of their own, where this seat may say what they are played by. */
  readonly own: GameCharacter | null;
  /** In how many hours they come round, while they lie fallen and the time of it is known. */
  readonly wakesIn: number | null;
}

/** What a rest button says under its name, to be translated. */
interface RestNote {
  readonly key: string;
  readonly params: Record<string, unknown>;
}

/**
 * The adventure the room is on: how deep it is, how the party stands, and, for the one who leads it,
 * what may be changed as it goes and the way out of it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'dungeon-run-status',
  templateUrl: './dungeon-run-status.component.html',
  imports: [
    OwnHeroFormComponent,
    TranslocoModule,
    RunAgainComponent,
    RunChoiceComponent,
    RunGoodsComponent,
    RunPouchComponent,
    RunSwitchesComponent,
  ],
  providers: [AtHandService],
})
export class DungeonRunStatusComponent {
  private readonly adventure = inject(AdventureRunService);
  private readonly atHand = inject(AtHandService);
  private readonly begins = inject(AdventureBeginService);
  private readonly names = inject(PieceNameService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly confirm = inject(ConfirmService);
  private readonly permission = inject(RolePermissionService);
  private readonly t = inject(TRANSLATE_FN);

  /** The party goes to the shop. */
  readonly shops = output();

  protected readonly run = this.adventure.run;
  protected readonly leads = computed(() => this.adventure.barred() === null);
  protected readonly isMaster = computed(() => this.permission.isGameMaster());
  protected readonly paces = RUN_PACES.map((value) => ({ value, labelKey: `feature.dungeonRun.pace.${value}` }));
  protected readonly foeLooks = FOE_LOOKS.map((value) => ({ value, labelKey: `feature.dungeonRun.foeLook.${value}` }));

  protected readonly options = computed(() => readRunOptions(this.run()?.options));
  protected readonly grade = computed(() => readRunGrade(this.run()?.grade));
  protected readonly edition = computed(() => asRulesEdition(this.run()?.edition));
  protected readonly isPaused = computed(() => this.run()?.isPaused ?? false);
  protected readonly isFighting = computed(() => readRunFight(this.run()?.fight) !== null);
  protected readonly state = computed(() => {
    const ended = this.adventure.ended();
    if (ended && !this.isFighting()) return ended;
    if (this.isPaused()) return 'paused';
    return this.isFighting() ? 'fighting' : 'exploring';
  });

  /** How the adventure ended, or null while it goes on. */
  protected readonly ended = this.adventure.ended;
  /** The floor below, where there are stairs down to it. */
  protected readonly below = computed(() => {
    const run = this.run();
    if (!run || !stairsOf(run.things)) return null;
    return { floor: run.floor + 1, zone: zoneOfFloor(run.floor + 1).id };
  });

  /** The one whose numbers are open to be changed, by their mark. */
  protected readonly opened = signal<string | null>(null);

  /** What level the party have come to, and how far along it they are. */
  protected readonly growth = computed(() => {
    const total = this.run()?.experience ?? 0;
    const level = levelOf(total);
    const next = nextLevelXp(level);
    const begins = xpAtLevel(level);
    return {
      level,
      total,
      next,
      isShared: this.heroes().some(({ grows }) => grows),
      done: next === null ? 1 : (total - begins) / (next - begins),
    };
  });

  /** The time in the story of the adventure, and in how many hours a long rest may be had where it may not yet. */
  protected readonly clock = computed(() => {
    const run = this.run();
    if (!run) return null;
    const { day, time } = dayOf(readRunTime(run.storyTime).now);
    return { day, time, wait: Math.ceil((this.atHand.resting()?.wait ?? 0) / HOUR_S) };
  });

  /**
   * The rests the party may take, what each is called, and what is said under it: what it does, how long the
   * party would wait for a long one first or how much is left of one that was broken off, or why there is no resting now.
   */
  protected readonly rests = computed(() => {
    const resting = this.atHand.resting();
    const bar = this.isFighting() ? 'fight' : (resting?.bar ?? null);
    const hours = Math.ceil((resting?.wait ?? 0) / HOUR_S);
    const noteOf = (doing: 'shortRest' | 'longRest'): RestNote => {
      if (bar !== null) return { key: bar === 'fight' ? 'noRest' : 'noRestFoes', params: {} };
      if (doing === 'longRest' && hours > 0) return { key: 'waitNote', params: { hours } };
      if (doing === 'longRest' && resting?.goesOn)
        return { key: 'goesOnNote', params: { hours: Math.ceil(resting.left / HOUR_S) } };
      const isEarlier = doing === 'longRest' && this.edition() === '5.1';
      return { key: isEarlier ? 'longRestNoteEarlier' : `${doing}Note`, params: {} };
    };
    return (
      [
        { doing: 'shortRest', icon: 'local_cafe' },
        { doing: 'longRest', icon: 'hotel' },
      ] as const
    ).map((rest) => ({ ...rest, isBarred: bar !== null, note: noteOf(rest.doing) }));
  });

  protected readonly heroes = computed((): HeroStanding[] => {
    const run = this.run();
    if (!run) return [];
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const kept = readFightersKept(run.fighters);
    const time = readRunTime(run.storyTime);
    const named = piecesByKey(this.store.getObjects<GameCharacter>(GameCharacter));
    return readMarks(run.heroes).flatMap((mark) => {
      const piece = named.get(mark);
      if (!piece) return [];
      this.objectChange.versionOf(piece.identifier)();
      const hp = rulesFieldOf(piece, 'hp');
      const key = readRulesKey(piece.rulesKey);
      const isOwn = isOwnHero(piece);
      const shown = Math.max(0, Number(hp?.currentValue) || 0);
      const wakesAt = time.wakes[mark];
      const level = isOwn ? readOwnSheet(piece).numbers.level : key && 'role' in key ? key.level : 0;
      return [
        {
          mark,
          name: this.names.shown(piece),
          picture: piece.imageFile?.url ?? '',
          hp: shown,
          most: Math.max(1, Number(hp?.value) || 1),
          dice: level > 0 ? { left: hitDiceAt(level, kept[mark]?.used), most: level } : null,
          grows: key !== null && 'role' in key,
          sneaks: this.adventure.sneaks(piece),
          unseen: kept[mark]?.hidden ?? null,
          own: isOwn && this.permission.canHandle(piece) ? piece : null,
          wakesIn: shown < 1 && wakesAt !== undefined ? Math.max(1, Math.ceil((wakesAt - time.now) / HOUR_S)) : null,
        },
      ];
    });
  });

  protected change(options: Partial<RunOptions>): void {
    const run = this.run();
    if (run) this.adventure.change(run, options);
  }

  protected rest(doing: PartyDoing): void {
    this.adventure.ask(doing);
  }

  protected sneak({ mark, sneaks }: HeroStanding): void {
    this.adventure.ask(sneaks ? 'walkOpenly' : 'sneak', mark);
  }

  protected openNumbers(mark: string): void {
    this.opened.update((now) => (now === mark ? null : mark));
  }

  protected pause(): void {
    const run = this.run();
    if (run) this.adventure.pause(run, !run.isPaused);
  }

  /** Has the party go down to the next floor, once whoever leads is sure of leaving this one. */
  protected async descend(): Promise<void> {
    const run = this.run();
    const below = this.below();
    if (!run || !below || !this.leads()) return;
    const zone = this.t(`feature.dungeonRun.zone.${below.zone}`);
    const place = this.t('feature.dungeonRun.floorName', { zone, floor: below.floor });
    const isSure = await this.confirm.ask({
      title: this.t('feature.dungeonRun.status.descend'),
      message: this.t(`feature.dungeonRun.status.${this.options().keepsFloors ? 'descendAskKept' : 'descendAsk'}`, {
        place,
      }),
      okLabel: this.t('feature.dungeonRun.status.descend'),
    });
    if (isSure) this.adventure.ask('descend');
  }

  protected async end(): Promise<void> {
    const run = this.run();
    if (!run || !this.leads()) return;
    const asked = [this.options().keepsFloors ? 'endAskKept' : 'endAsk'];
    if (readBrought(run.brought).length > 0) asked.push('endAskOwn');
    const isSure = await this.confirm.ask({
      title: this.t('feature.dungeonRun.status.end'),
      message: asked.map((key) => this.t(`feature.dungeonRun.status.${key}`)).join('\n'),
      okLabel: this.t('feature.dungeonRun.status.end'),
      danger: true,
    });
    if (isSure && this.leads() && this.run() === run) this.begins.end(run);
  }
}
