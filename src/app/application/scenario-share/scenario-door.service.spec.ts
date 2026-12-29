import { TestBed } from '@angular/core/testing';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { ScenarioAskService } from '@axe/application/scenario-share/scenario-ask.service';
import { ScenarioDoorService } from '@axe/application/scenario-share/scenario-door.service';
import { scenarioPackDropped$ } from '@axe/core/event/domain-events';
import { FileArchiver, type LoadResult } from '@axe/core/storage/file-archiver';
import { calcSHA256Async } from '@axe/core/storage/file-reader-util';
import { createZipBlobOnMainThread } from '@axe/core/storage/zip-archive';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BLANK_ABOUT, writeScenarioAbout } from '@axe/domain/scenario-share/scenario-about';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const LINK = { url: 'https://someone.github.io/mill.zip', size: 100 };
const LOADED: LoadResult = { dataRead: true, images: [], audios: [], models: [] };

function scenarioZip(): Promise<Blob> {
  return createZipBlobOnMainThread([
    new File(['<?xml version="1.0"?><room></room>'], 'data.xml', { type: 'text/plain' }),
    new File([writeScenarioAbout({ ...BLANK_ABOUT, title: '水車小屋の灯り' })], 'scenario.json'),
  ]);
}

describe('ScenarioDoorService', () => {
  let door: ScenarioDoorService;
  let asking: ScenarioAskService;
  const fetched = vi.fn<typeof fetch>();
  const load = vi.fn<FileArchiver['load']>();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetched.mockReset());
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    vi.spyOn(TestBed.inject(FileArchiver), 'load').mockImplementation(load.mockReset().mockResolvedValue(LOADED));
    vi.spyOn(TestBed.inject(SaveDataService), 'createWholeRoomArchiveAsync').mockResolvedValue(new Blob(['before']));
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    door = TestBed.inject(ScenarioDoorService);
    asking = TestBed.inject(ScenarioAskService);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function showCover(): Promise<void> {
    fetched.mockResolvedValue(new Response(await scenarioZip()));
    asking.ask(LINK);
    await door.look();
  }

  it('fetches nothing until the reader asks to look inside, then shows the cover', async () => {
    fetched.mockResolvedValue(new Response(await scenarioZip()));
    asking.ask(LINK);
    expect(door.state()).toEqual({ at: 'asked', link: LINK });
    expect(fetched).not.toHaveBeenCalled();

    await door.look();
    expect(door.state()).toMatchObject({ at: 'cover', scenario: { about: { title: '水車小屋の灯り' } } });
    expect(load).not.toHaveBeenCalled();
  });

  it('sets the room out with the reader as its game master, and puts back what was there and who they were', async () => {
    await showCover();
    await door.start();

    expect(PeerCursor.myRole).toBe(PeerRole.GameMaster);
    expect(door.state()).toBeNull();
    expect(door.started()?.about.title).toBe('水車小屋の灯り');
    expect(asking.standing()).toBe(true);
    expect(load.mock.calls[0][2]).toMatchObject({ check: 'agreed' });

    await door.putBack();
    expect(await load.mock.calls[1][0][0].text()).toBe('before');
    expect(PeerCursor.myRole).toBe(PeerRole.Player);
    expect(door.started()).toBeNull();
    expect(asking.standing()).toBe(false);
  });

  it('leaves the reader in the role they had where the room would not go in', async () => {
    await showCover();
    load.mockResolvedValue({ ...LOADED, dataRead: false });
    await door.start();

    expect(door.state()).toEqual({ at: 'failed', problem: 'unread' });
    expect(PeerCursor.myRole).toBe(PeerRole.Player);
    expect(door.started()).toBeNull();
  });

  it('says of a file of a GitHub release that it cannot be read, without asking for it', async () => {
    asking.ask({ url: 'https://github.com/a/b/releases/download/v1/mill.zip', size: null });
    await door.look();

    expect(door.state()).toEqual({ at: 'failed', problem: 'release' });
    expect(fetched).not.toHaveBeenCalled();
  });

  it('says so where the file holds no scenario, and where it is gone', async () => {
    fetched.mockResolvedValueOnce(new Response('<!doctype html>'));
    asking.ask(LINK);
    await door.look();
    expect(door.state()).toEqual({ at: 'failed', problem: 'noScenario' });

    door.leave();
    fetched.mockResolvedValueOnce(new Response('', { status: 404 }));
    asking.ask(LINK);
    await door.look();
    expect(door.state()).toEqual({ at: 'failed', problem: 'gone' });
  });

  it('says so where a scenario picked from a list is no longer the file that was put on it', async () => {
    const zip = await scenarioZip();
    fetched.mockImplementation(async () => new Response(zip));
    asking.ask({ ...LINK, sha256: await calcSHA256Async(zip) });
    await door.look();
    expect(door.state()).toMatchObject({ at: 'cover', changed: false });

    door.leave();
    asking.ask({ ...LINK, sha256: 'ab'.repeat(32) });
    await door.look();
    expect(door.state()).toMatchObject({ at: 'cover', changed: true });
  });

  it('calls off the fetching as it is turned down, and says nothing more of it', async () => {
    let signal: AbortSignal | null | undefined;
    fetched.mockImplementation((_url, init) => {
      signal = init?.signal;
      return new Promise((_resolve, reject) =>
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      );
    });
    asking.ask(LINK);
    const looking = door.look();
    door.leave();
    await looking;

    expect(signal?.aborted).toBe(true);
    expect(door.state()).toBeNull();
    expect(asking.standing()).toBe(false);
  });

  it('hands it to the panel that adds parts of one, leaving the room as it stands', async () => {
    const dropped = vi.fn();
    const off = scenarioPackDropped$.subscribe(dropped);
    await showCover();
    await door.addToRoom();
    off();

    expect(dropped).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'mill.zip' }));
    expect(load).not.toHaveBeenCalled();
    expect(door.state()).toBeNull();
  });
});
