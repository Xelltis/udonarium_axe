import { inject, Injectable } from '@angular/core';
import { ScenarioTextService } from '@axe/application/chat/scenario-text.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { StagePlanService } from '@axe/application/stage-plan/stage-plan.service';
import { BoardSceneLoader } from '@axe/application/tabletop/board-scene-loader';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { VoteService } from '@axe/application/vote/vote.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { ScenarioText } from '@axe/domain/scenario-text/scenario-text';
import { BoardScene } from '@axe/domain/scene/board-scene';
import type { StageStep } from '@axe/domain/stage-plan/stage-step';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { switchNamedBy } from '@axe/domain/tabletop/board-switch/switch-chain';
import type { SwitchTargetRef } from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';

/** What a step names and the room no longer has. */
type Missing = 'scene' | 'text' | 'press';

/**
 * Begins a step of the plan with all that is to happen as it does, on the game master's seat that begins it: its scene
 * put on, its text said, its vote opened and its switch pressed, in that order. What it names and the room no longer
 * has is passed over, and the game master is told so.
 */
@Injectable({ providedIn: 'root' })
export class StageRunnerService {
  private readonly stages = inject(StagePlanService);
  private readonly objectStore = inject(ObjectStore);
  private readonly scenes = inject(BoardSceneLoader);
  private readonly texts = inject(ScenarioTextService);
  private readonly votes = inject(VoteService);
  private readonly presses = inject(SwitchPressService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  async begin(step: StageStep): Promise<void> {
    if (!this.stages.begin(step)) return;
    const missing = [await this.putOnScene(step), this.sayText(step), await this.press(step)].filter(
      (one): one is Missing => one !== null
    );
    const told: string[] = [];
    if (step.vote && !this.beginVote(step.vote)) told.push(this.t('feature.stagePlan.noVoters'));
    const names = missing.map((one) => this.t(`feature.stagePlan.does.${one}`)).join(this.t('feature.stagePlan.join'));
    if (missing.length > 0) told.push(this.t('feature.stagePlan.missing', { names }));
    if (told.length > 0) this.snackbar.show(told.join('\n'), { ms: 12_000 });
  }

  private async putOnScene({ scene }: StageStep): Promise<Missing | null> {
    if (!isNamed(scene)) return null;
    const found = this.found(scene, BoardScene.all());
    if (!found) return 'scene';
    (await this.scenes.load())?.apply(found);
    return null;
  }

  private sayText({ text }: StageStep): Missing | null {
    if (!isNamed(text)) return null;
    const found = ScenarioText.all().find(({ identifier }) => identifier === text.identifier);
    const named = found ?? ScenarioText.all().find(({ title }) => title === text.name);
    if (!named) return 'text';
    this.texts.send(named);
    return null;
  }

  private async press({ press }: StageStep): Promise<Missing | null> {
    if (!isNamed(press)) return null;
    const target = switchNamedBy(this.objectStore.getObjects<BoardSwitch>(BoardSwitch), press);
    if (!target) return 'press';
    await this.presses.press(target);
    return null;
  }

  /** Opens a vote for everybody who plays. Answers whether it was opened. */
  private beginVote({ title, choices, isSecret }: NonNullable<StageStep['vote']>): boolean {
    const asked = PeerCursor.linkedCursors()
      .filter(({ isPlayer }) => isPlayer)
      .map(({ peerId }) => peerId);
    return this.votes.start({ title, choices, rollCall: false, secret: isSecret, asked, tabIdentifier: '' }) === null;
  }

  private found<T extends { identifier: string; name: string }>(ref: SwitchTargetRef, all: readonly T[]): T | null {
    return (
      all.find(({ identifier }) => identifier === ref.identifier) ?? all.find(({ name }) => name === ref.name) ?? null
    );
  }
}

function isNamed({ identifier, name }: SwitchTargetRef): boolean {
  return identifier !== '' || name !== '';
}
