import { readScenarioFile, scenarioFileNameOf } from '@axe/application/scenario-share/scenario-file';
import { createZipBlobOnMainThread } from '@axe/core/storage/zip-archive';
import { BLANK_ABOUT, writeScenarioAbout } from '@axe/domain/scenario-share/scenario-about';

function zipOf(files: Readonly<Record<string, string>>): Promise<Blob> {
  return createZipBlobOnMainThread(
    Object.entries(files).map(([name, text]) => new File([text], name, { type: 'text/plain' }))
  );
}

const ROOM = '<?xml version="1.0"?><room><game-table name="mill"></game-table></room>';
const ABOUT = writeScenarioAbout({ ...BLANK_ABOUT, title: '水車小屋の灯り', cover: 'abc123' });

describe('readScenarioFile', () => {
  it('reads what is said of the scenario and the picture on its cover', async () => {
    const zip = await zipOf({
      'data.xml': ROOM,
      'scenario.json': ABOUT,
      'abc123.webp': 'picture',
      'zzz.webp': 'other',
    });
    const scenario = await readScenarioFile(zip, 'mill.zip');

    expect(scenario?.about.title).toBe('水車小屋の灯り');
    expect(await scenario?.cover?.text()).toBe('picture');
    expect(scenario?.file.name).toBe('mill.zip');
  });

  it('takes a room nobody said anything of, by the name of its file', async () => {
    const scenario = await readScenarioFile(await zipOf({ 'data.xml': ROOM }), '金曜の卓.zip');

    expect(scenario?.about).toEqual({ ...BLANK_ABOUT, title: '金曜の卓' });
    expect(scenario?.cover).toBeNull();
  });

  it('takes no script for the picture on a cover', async () => {
    const zip = await zipOf({ 'data.xml': ROOM, 'scenario.json': ABOUT, 'abc123.html': '<script></script>' });

    expect((await readScenarioFile(zip, 'a.zip'))?.cover).toBeNull();
  });

  it('is nothing for a zip without a room, and for no zip', async () => {
    expect(await readScenarioFile(await zipOf({ 'data.xml': '<character></character>' }), 'a.zip')).toBeNull();
    expect(await readScenarioFile(await zipOf({ 'readme.txt': 'hello' }), 'a.zip')).toBeNull();
    expect(await readScenarioFile(new Blob(['<!doctype html><p>Not found</p>']), 'a.zip')).toBeNull();
  });
});

describe('scenarioFileNameOf', () => {
  it.each([
    ['https://a.example/x/%E6%B0%B4%E8%BB%8A.zip?v=1', '水車.zip'],
    ['https://a.example/x/100%.zip', '100%.zip'],
    ['https://a.example/', 'scenario.zip'],
  ])('names the file of %s', (url, name) => {
    expect(scenarioFileNameOf(url)).toBe(name);
  });
});
