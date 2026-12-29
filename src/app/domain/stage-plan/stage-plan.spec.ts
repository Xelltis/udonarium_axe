import { STAGE_MODEL_STEPS, STAGE_MODELS } from '@axe/domain/stage-plan/stage-models';
import { StagePlan } from '@axe/domain/stage-plan/stage-plan';
import { newStageStep, readSteps, stepAfter, withStepMoved, writeSteps } from '@axe/domain/stage-plan/stage-step';

const STEPS = ['read', 'search', 'vote'].map((id, at) => newStageStep(id, id, at * 5));
const MINUTE = 60_000;

describe('the steps of a plan', () => {
  it('come back as they were written, with all that happens as each begins', () => {
    const rich = newStageStep('s', '投票', 5, {
      talks: true,
      rings: false,
      scene: { identifier: 'x', name: '広間' },
      press: { identifier: 'y', name: '扉', face: 'top' },
      vote: { title: '犯人は', choices: ['執事', '医師'], isSecret: true },
    });

    expect(readSteps(writeSteps([rich]))).toEqual([rich]);
  });

  it('leave out what is no step, and keep a time within what a clock can tell', () => {
    const written = JSON.stringify([
      3,
      { name: 'no id' },
      { id: 'a', name: 5, minutes: 'x' },
      { id: 'a', name: 'again' },
      { id: 'b', minutes: 1e9 },
    ]);

    expect(readSteps(written).map(({ id, name, minutes }) => [id, name, minutes])).toEqual([
      ['a', '', 0],
      ['b', '', 600],
    ]);
    expect(readSteps('nonsense')).toEqual([]);
  });

  it('follow one another, and change places one at a time', () => {
    expect(stepAfter(STEPS, '')?.id).toBe('read');
    expect(stepAfter(STEPS, 'read')?.id).toBe('search');
    expect(stepAfter(STEPS, 'vote')).toBeNull();
    expect(withStepMoved(STEPS, 'search', -1).map(({ id }) => id)).toEqual(['search', 'read', 'vote']);
    expect(withStepMoved(STEPS, 'read', -1)).toEqual(STEPS);
  });

  it('are laid out by every model with something to begin with', () => {
    for (const model of STAGE_MODELS) expect(STAGE_MODEL_STEPS[model].length).toBeGreaterThan(3);
  });
});

describe('StagePlan', () => {
  it('counts down the step at hand, stands still while stopped, and has no end where the step has none', () => {
    const plan = new StagePlan();
    plan.steps = writeSteps(STEPS);
    plan.begin(plan.list[1], 1000, 'gm');

    expect([plan.current?.id, plan.next?.id, plan.leftAt(1000 + MINUTE)]).toEqual(['search', 'vote', 4 * MINUTE]);
    plan.pausedLeft = 3 * MINUTE;
    expect(plan.leftAt(1e12)).toBe(3 * MINUTE);

    plan.begin(plan.list[0], 1000, 'gm');
    expect([plan.isPaused, plan.leftAt(5000)]).toEqual([false, null]);
    plan.end();
    expect(plan.current).toBeNull();
  });
});
