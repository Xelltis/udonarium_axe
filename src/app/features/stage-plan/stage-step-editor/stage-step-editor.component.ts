import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StagePlanService } from '@axe/application/stage-plan/stage-plan.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ScenarioText } from '@axe/domain/scenario-text/scenario-text';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { MAX_STAGE_MINUTES, MAX_STAGE_NAME, type StageStep } from '@axe/domain/stage-plan/stage-step';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { switchNamedBy } from '@axe/domain/tabletop/board-switch/switch-chain';
import { switchHostNameOf } from '@axe/domain/tabletop/board-switch/switch-host';
import { StageRunnerService } from '@axe/features/stage-plan/stage-runner.service';
import { STAGE_FIELD, STAGE_PLAIN, STAGE_SOLID } from '@axe/features/stage-plan/stage-styles';
import { BlockFaceService } from '@axe/features/tabletop/board-switch/block-face.service';
import { TranslocoModule } from '@jsverse/transloco';

/** Something a step may be tied to, as it is listed. */
interface Choice {
  readonly value: string;
  readonly name: string;
}

/** One step of the plan as the game master writes it, with what happens as it begins. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'stage-step-editor',
  templateUrl: './stage-step-editor.component.html',
  imports: [FormsModule, TranslocoModule],
})
export class StageStepEditorComponent {
  readonly step = input.required<StageStep>();
  readonly number = input.required<number>();
  readonly startsOpen = input(false);
  readonly isFirst = input(false);
  readonly isLast = input(false);

  protected readonly stages = inject(StagePlanService);
  private readonly runner = inject(StageRunnerService);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly faces = inject(BlockFaceService);

  protected readonly solid = STAGE_SOLID;
  protected readonly plain = STAGE_PLAIN;
  protected readonly field = STAGE_FIELD;
  /** What a step is tied to by a name of its own, as against a switch, which goes by what it hangs on. */
  protected readonly listed = ['scene', 'text'] as const;
  protected readonly longestName = MAX_STAGE_NAME;
  protected readonly mostMinutes = MAX_STAGE_MINUTES;
  private readonly turned = signal<boolean | null>(null);
  protected readonly isOpen = computed(() => this.turned() ?? this.startsOpen());
  protected readonly isNow = computed(() => this.stages.current()?.id === this.step().id);

  private readonly switches = computed(() => {
    this.objectChange.collectionOf(BoardSwitch.aliasName)();
    return this.objectStore.getObjects<BoardSwitch>(BoardSwitch).filter((held) => {
      this.objectChange.versionOf(held.identifier)();
      return held.parent !== null;
    });
  });
  protected readonly choices = computed<Readonly<Record<'scene' | 'text' | 'press', readonly Choice[]>>>(() => {
    this.objectChange.collectionOf(BoardScene.aliasName)();
    this.objectChange.collectionOf(ScenarioText.aliasName)();
    return {
      scene: BoardScene.all().map(({ identifier, name }) => ({ value: identifier, name })),
      text: ScenarioText.all().map(({ identifier, title }) => ({ value: identifier, name: title })),
      press: this.switches().map((held) => ({ value: held.identifier, name: this.faces.listedSwitch(held) })),
    };
  });
  /** What each part is tied to, by the value it is listed under; empty for nothing, and for what is no longer there. */
  protected readonly picked = computed(() => {
    const { scene, text, press } = this.step();
    const held = (kind: 'scene' | 'text', identifier: string, name: string) =>
      this.choices()[kind].find((one) => one.value === identifier || (name !== '' && one.name === name))?.value ?? '';
    return {
      scene: held('scene', scene.identifier, scene.name),
      text: held('text', text.identifier, text.name),
      press: press.identifier || press.name ? (switchNamedBy(this.switches(), press)?.identifier ?? '') : '',
    };
  });
  protected readonly gone = computed(() => {
    const { scene, text, press } = this.step();
    const picked = this.picked();
    return {
      scene: picked.scene ? '' : scene.name,
      text: picked.text ? '' : text.name,
      press: picked.press ? '' : press.name,
    };
  });

  protected toggle(): void {
    this.turned.set(!this.isOpen());
  }

  protected change(to: Partial<Omit<StageStep, 'id'>>): void {
    this.stages.change(this.step().id, to);
  }

  protected pick(kind: 'scene' | 'text', value: string): void {
    const name = this.choices()[kind].find((one) => one.value === value)?.name ?? '';
    this.change({ [kind]: { identifier: value, name } });
  }

  protected pickSwitch(value: string): void {
    const chosen = this.switches().find(({ identifier }) => identifier === value);
    const host = chosen?.parent;
    this.change({
      press: host
        ? { identifier: host.identifier, name: switchHostNameOf(host), face: chosen.faceName }
        : { identifier: '', name: '', face: '' },
    });
  }

  protected setVote(isOn: boolean): void {
    this.change({ vote: isOn ? { title: '', choices: [], isSecret: true } : null });
  }

  protected changeVote(to: Partial<NonNullable<StageStep['vote']>>): void {
    const { vote } = this.step();
    if (vote) this.change({ vote: { ...vote, ...to } });
  }

  protected choicesOf(written: string): string[] {
    return written
      .split('\n')
      .map((choice) => choice.trim())
      .filter(Boolean);
  }

  protected begin(): void {
    void this.runner.begin(this.step());
  }
}
