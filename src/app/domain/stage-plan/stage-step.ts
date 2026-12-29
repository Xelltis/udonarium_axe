import type { SwitchTargetRef } from '@axe/domain/tabletop/board-switch/switch-definition';

/** A switch a step presses, by what it hangs on and the face of that. */
export interface StageSwitchRef extends SwitchTargetRef {
  readonly face: string;
}

/** A vote a step begins. */
export interface StageVote {
  readonly title: string;
  readonly choices: readonly string[];
  readonly isSecret: boolean;
}

/** One stretch of a session run by the clock: what it is called, how long it takes, and what happens as it begins. */
export interface StageStep {
  readonly id: string;
  readonly name: string;
  /** How long it takes, in minutes; 0 for as long as the game master lets it. */
  readonly minutes: number;
  /** Whether a sound tells everybody that its time is up. */
  readonly rings: boolean;
  /** Whether those who play may draw apart to talk while it lasts. */
  readonly talks: boolean;
  readonly scene: SwitchTargetRef;
  readonly text: SwitchTargetRef;
  readonly press: StageSwitchRef;
  readonly vote: StageVote | null;
}

export const MAX_STAGE_STEPS = 40;
export const MAX_STAGE_NAME = 40;
export const MAX_STAGE_MINUTES = 600;
const MAX_CHOICES = 20;
const MAX_WORDS = 100;

const NOTHING: SwitchTargetRef = { identifier: '', name: '' };

export function newStageStep(id: string, name: string, minutes = 10, extra: Partial<StageStep> = {}): StageStep {
  return {
    id,
    name,
    minutes,
    rings: true,
    talks: false,
    scene: NOTHING,
    text: NOTHING,
    press: { ...NOTHING, face: '' },
    vote: null,
    ...extra,
  };
}

export function writeSteps(steps: readonly StageStep[]): string {
  return JSON.stringify(steps.slice(0, MAX_STAGE_STEPS));
}

/** Reads the steps as they are synced, whatever wrote them, leaving out what is none. */
export function readSteps(written: string): StageStep[] {
  let read: unknown;
  try {
    read = JSON.parse(written);
  } catch {
    return [];
  }
  const seen = new Set<string>();
  return (Array.isArray(read) ? read : []).slice(0, MAX_STAGE_STEPS).flatMap((one) => {
    const step = readStep(one);
    if (!step || seen.has(step.id)) return [];
    seen.add(step.id);
    return [step];
  });
}

/** The step after one of a plan, the first for none, and null after the last. */
export function stepAfter(steps: readonly StageStep[], id: string): StageStep | null {
  return steps[steps.findIndex((step) => step.id === id) + 1] ?? null;
}

/** A step with its place among the others changed by one, up or down. */
export function withStepMoved(steps: readonly StageStep[], id: string, by: 1 | -1): StageStep[] {
  const from = steps.findIndex((step) => step.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= steps.length) return [...steps];
  const moved = [...steps];
  [moved[from], moved[to]] = [moved[to], moved[from]];
  return moved;
}

function readStep(value: unknown): StageStep | null {
  const step = recordOf(value);
  const id = wordsOf(step['id'], 64);
  if (!id) return null;
  const press = recordOf(step['press']);
  return {
    id,
    name: wordsOf(step['name'], MAX_STAGE_NAME),
    minutes: minutesOf(step['minutes']),
    rings: step['rings'] !== false,
    talks: step['talks'] === true,
    scene: refOf(step['scene']),
    text: refOf(step['text']),
    press: { ...refOf(press), face: wordsOf(press['face'], 64) },
    vote: voteOf(step['vote']),
  };
}

function voteOf(value: unknown): StageVote | null {
  if (typeof value !== 'object' || value === null) return null;
  const vote = recordOf(value);
  const choices = Array.isArray(vote['choices']) ? vote['choices'] : [];
  return {
    title: wordsOf(vote['title'], MAX_WORDS),
    choices: choices.slice(0, MAX_CHOICES).flatMap((choice) => wordsOf(choice, MAX_WORDS) || []),
    isSecret: vote['isSecret'] === true,
  };
}

function refOf(value: unknown): SwitchTargetRef {
  const ref = recordOf(value);
  return { identifier: wordsOf(ref['identifier'], 64), name: wordsOf(ref['name'], MAX_WORDS) };
}

function minutesOf(value: unknown): number {
  const minutes = Number(value);
  return Number.isFinite(minutes) ? Math.min(MAX_STAGE_MINUTES, Math.max(0, Math.round(minutes))) : 0;
}

function wordsOf(value: unknown, most: number): string {
  return typeof value === 'string' ? value.slice(0, most) : '';
}

function recordOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}
