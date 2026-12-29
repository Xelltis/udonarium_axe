import { TestBed } from '@angular/core/testing';
import { ScenarioTextService } from '@axe/application/chat/scenario-text.service';
import { StagePlanService } from '@axe/application/stage-plan/stage-plan.service';
import { BoardSceneLoader } from '@axe/application/tabletop/board-scene-loader';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { VoteService } from '@axe/application/vote/vote.service';
import { ScenarioText } from '@axe/domain/scenario-text/scenario-text';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { newStageStep } from '@axe/domain/stage-plan/stage-step';
import { StageRunnerService } from '@axe/features/stage-plan/stage-runner.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('StageRunnerService', () => {
  let runner: StageRunnerService;
  let begun: ReturnType<typeof vi.spyOn>;
  let told: ReturnType<typeof vi.spyOn>;
  let vote: ReturnType<typeof vi.spyOn>;
  const apply = vi.fn();

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    begun = vi.spyOn(TestBed.inject(StagePlanService), 'begin').mockReturnValue(true);
    told = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => {});
    vote = vi.spyOn(TestBed.inject(VoteService), 'start').mockReturnValue(null);
    apply.mockReset();
    vi.spyOn(TestBed.inject(BoardSceneLoader), 'load').mockResolvedValue({ apply } as never);
    runner = TestBed.inject(StageRunnerService);
  });

  afterEach(() => {
    for (const thing of [...ScenarioText.all(), ...BoardScene.all()]) thing.destroy();
    vi.restoreAllMocks();
  });

  it('puts on the scene, says the text and opens the vote of a step as it begins', async () => {
    const scene = new BoardScene();
    scene.name = '広間';
    scene.initialize();
    const text = new ScenarioText();
    text.title = '解決編';
    text.initialize();
    const said = vi.spyOn(TestBed.inject(ScenarioTextService), 'send').mockReturnValue(null);

    await runner.begin(
      newStageStep('s', '投票', 5, {
        scene: { identifier: scene.identifier, name: '' },
        text: { identifier: 'gone', name: '解決編' },
        vote: { title: '犯人は', choices: ['執事'], isSecret: true },
      })
    );

    expect(apply).toHaveBeenCalledWith(scene);
    expect(said).toHaveBeenCalledWith(text);
    expect(vote).toHaveBeenCalledWith(expect.objectContaining({ title: '犯人は', choices: ['執事'], secret: true }));
    expect(told).not.toHaveBeenCalled();
  });

  it('passes over what is no longer there and a vote nobody can answer, and says so', async () => {
    vote.mockReturnValue('noSeat');

    await runner.begin(
      newStageStep('s', '投票', 5, {
        scene: { identifier: 'gone', name: '広間' },
        press: { identifier: 'gone', name: '扉', face: '' },
        vote: { title: '', choices: [], isSecret: false },
      })
    );

    expect(apply).not.toHaveBeenCalled();
    expect(told).toHaveBeenCalledOnce();
    expect(told.mock.calls[0][0]).toMatch(/投票[\s\S]*シーン[\s\S]*スイッチ/);
  });

  it('does nothing where the step was not begun', async () => {
    begun.mockReturnValue(false);
    await runner.begin(newStageStep('s', '投票', 5, { vote: { title: '', choices: [], isSecret: false } }));

    expect(vote).not.toHaveBeenCalled();
  });
});
