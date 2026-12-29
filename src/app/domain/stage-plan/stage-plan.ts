import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { GameObject } from '@axe/core/sync/game-object';
import { readSteps, type StageStep, stepAfter } from '@axe/domain/stage-plan/stage-step';

const MINUTE_MS = 60_000;

/**
 * The steps a session is run through by the clock, and where it stands among them.
 *
 * Everybody is told the steps and how long each takes. When the step at hand ends is written by the clock of the game
 * master's seat that began it, which other seats' clocks need not agree with: that seat says now and then how much is
 * left (see `StagePlanService`), and what is written here only stands in until it does.
 */
@SyncObject('stage-plan')
export class StagePlan extends GameObject {
  /** The steps, as `writeSteps` writes them. */
  @SyncVar() steps: string = '[]';
  /** The id of the step at hand; empty where the plan is not running. */
  @SyncVar() now: string = '';
  /** When the step at hand ends, in milliseconds since the epoch, while its time runs; 0 for one with no end. */
  @SyncVar() endsAt: number = 0;
  /** How much was left as it was stopped, in milliseconds; -1 while its time runs. */
  @SyncVar() pausedLeft: number = -1;
  /** The seat that began the step, by peer id, which says how much is left and does what is asked of it. */
  @SyncVar() runner: string = '';
  /** Whether everybody is told who draws apart with whom. */
  @SyncVar() tellsTalks: boolean = true;
  /** The tabs opened for those who drew apart in the step at hand, by identifier. */
  @SyncVar() talkTabs: string = '';

  get list(): StageStep[] {
    return readSteps(`${this.steps ?? ''}`);
  }

  get current(): StageStep | null {
    return this.list.find(({ id }) => id === this.now) ?? null;
  }

  get next(): StageStep | null {
    return stepAfter(this.list, this.now);
  }

  get isPaused(): boolean {
    return Number(this.pausedLeft) >= 0;
  }

  get talkTabIdentifiers(): string[] {
    return `${this.talkTabs ?? ''}`.split(' ').filter(Boolean);
  }

  /** How much is left of the step at hand by a clock, in milliseconds; null for one with no end, and below nought past it. */
  leftAt(now: number): number | null {
    if (this.isPaused) return Number(this.pausedLeft);
    return Number(this.endsAt) > 0 ? Number(this.endsAt) - now : null;
  }

  /** Begins a step at a moment by the clock of the seat that does. */
  begin(step: StageStep, now: number, runner: string): void {
    this.now = step.id;
    this.endsAt = step.minutes > 0 ? now + step.minutes * MINUTE_MS : 0;
    this.pausedLeft = -1;
    this.runner = runner;
    this.talkTabs = '';
  }

  end(): void {
    this.now = '';
    this.endsAt = 0;
    this.pausedLeft = -1;
    this.runner = '';
    this.talkTabs = '';
  }
}
