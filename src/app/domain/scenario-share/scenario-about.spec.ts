import {
  BLANK_ABOUT,
  MAX_SUMMARY_LENGTH,
  readScenarioAbout,
  type ScenarioAbout,
  writeScenarioAbout,
} from '@axe/domain/scenario-share/scenario-about';

const MILL: ScenarioAbout = {
  ...BLANK_ABOUT,
  title: '水車小屋の灯り',
  author: 'Axe',
  summary: '止まったはずの水車に、\n毎晩だれかが灯りをともしている。',
  players: { min: 2, max: 4 },
  minutes: { min: 60, max: 90 },
  system: '2D6',
  language: 'ja',
  firstScene: 'scene-1',
};

describe('what is said of a scenario', () => {
  it('reads back as it was written', () => {
    expect(readScenarioAbout(writeScenarioAbout(MILL))).toEqual(MILL);
  });

  it('is nothing where the entry is another kind of file', () => {
    expect(readScenarioAbout('{"name":"package","version":"1.0.0"}')).toBeNull();
    expect(readScenarioAbout('not json')).toBeNull();
    expect(readScenarioAbout('null')).toBeNull();
    expect(readScenarioAbout('[]')).toBeNull();
  });

  it('leaves blank whatever is not of its kind, and passes over what it does not know', () => {
    const said = readScenarioAbout(
      JSON.stringify({
        format: 'axe-scenario',
        version: 9,
        title: { toString: 'x' },
        author: 5,
        players: { min: 0, max: 4 },
        minutes: 'long',
        later: true,
      })
    );

    expect(said).toEqual(BLANK_ABOUT);
  });

  it('cuts off what runs on, and keeps a line to one line', () => {
    const said = readScenarioAbout(
      JSON.stringify({ format: 'axe-scenario', title: 'a\n\nb', summary: 'あ'.repeat(MAX_SUMMARY_LENGTH + 50) })
    );

    expect(said?.title).toBe('a b');
    expect(said?.summary).toHaveLength(MAX_SUMMARY_LENGTH);
  });

  it('puts a span written the wrong way round right', () => {
    const said = readScenarioAbout(JSON.stringify({ format: 'axe-scenario', players: { min: 4, max: 2 } }));

    expect(said?.players).toEqual({ min: 2, max: 4 });
  });
});
