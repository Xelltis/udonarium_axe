import {
  asksForScenario,
  buildScenarioLink,
  isReleaseFile,
  parseScenarioLink,
  scenarioUrlOf,
  siteOf,
} from '@axe/domain/scenario-share/scenario-link';

const ZIP = 'https://someone.github.io/scenarios/水車小屋.zip?v=2&x=1';

describe('a link that starts a scenario', () => {
  it('comes back as it was written, whatever stands in the address', () => {
    const link = buildScenarioLink('https://axe.example.com/#join?r=1', { url: ZIP, size: 8_598_323 });

    expect(link.startsWith('https://axe.example.com/#play?')).toBe(true);
    expect(parseScenarioLink(new URL(link).hash)).toEqual({ url: new URL(ZIP).href, size: 8_598_323 });
  });

  it('may leave out how large the scenario is', () => {
    const link = buildScenarioLink('https://axe.example.com/', { url: ZIP, size: null });

    expect(parseScenarioLink(new URL(link).hash)?.size).toBeNull();
    expect(parseScenarioLink('#play?u=https%3A%2F%2Fa.example%2Fb.zip&s=-5')?.size).toBeNull();
    expect(parseScenarioLink('#play?u=https%3A%2F%2Fa.example%2Fb.zip&s=lots')?.size).toBeNull();
  });

  it('is told from an invitation and from any other address', () => {
    expect(parseScenarioLink('#join?r=1&n=room')).toBeNull();
    expect(parseScenarioLink('')).toBeNull();
    expect(asksForScenario('#play?u=nonsense')).toBe(true);
    expect(asksForScenario('#join?r=1')).toBe(false);
  });
});

describe('scenarioUrlOf', () => {
  it.each([
    'http://example.com/a.zip',
    'javascript:alert(1)',
    'data:application/zip;base64,AAAA',
    'file:///C:/a.zip',
    'https://name:secret@example.com/a.zip',
    'a.zip',
    '',
  ])('fetches nothing from %s', (written) => {
    expect(scenarioUrlOf(written)).toBeNull();
  });

  it('fetches from this machine, for trying one out', () => {
    expect(scenarioUrlOf('http://localhost:8080/a.zip')).toBe('http://localhost:8080/a.zip');
  });

  it('reads the file itself for the page GitHub shows it on', () => {
    const file = 'https://raw.githubusercontent.com/someone/scenarios/main/mill/a.zip';

    expect(scenarioUrlOf('https://github.com/someone/scenarios/blob/main/mill/a.zip')).toBe(file);
    expect(scenarioUrlOf('https://github.com/someone/scenarios/raw/main/mill/a.zip')).toBe(file);
  });
});

describe('where a scenario lies', () => {
  it('knows the files of a GitHub release, which no page of another site may read', () => {
    expect(isReleaseFile('https://github.com/someone/scenarios/releases/download/v1/a.zip')).toBe(true);
    expect(isReleaseFile('https://github.com/someone/scenarios/releases/latest/download/a.zip')).toBe(true);
    expect(isReleaseFile('https://someone.github.io/releases/download/a.zip')).toBe(false);
  });

  it('names the site with its port', () => {
    expect(siteOf(ZIP)).toBe('someone.github.io');
    expect(siteOf('http://localhost:8080/a.zip')).toBe('localhost:8080');
  });
});
