import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { CutInService } from '@axe/application/media/cut-in.service';
import { TableBgmService } from '@axe/application/media/table-bgm.service';
import { BoardSceneService } from '@axe/application/tabletop/board-scene.service';
import { SceneAskService } from '@axe/application/tabletop/scene-ask.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { emitSelectGameTable, sceneFade$, selectGameTable$ } from '@axe/core/event/domain-events';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { BackgroundSound } from '@axe/domain/media/background-sound';
import { CutIn } from '@axe/domain/media/cut-in';
import { Jukebox } from '@axe/domain/media/jukebox';
import { Playlist } from '@axe/domain/media/playlist';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { SCENE_FADE } from '@axe/domain/scene/board-scene-parts';
import { sceneCastOf } from '@axe/domain/scene/scene-cast';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { newSwitchAction, type SwitchScene } from '@axe/domain/tabletop/board-switch/switch-definition';
import { newSwitchWord } from '@axe/domain/tabletop/board-switch/switch-heard';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import type { MockInstance } from 'vitest';

describe('BoardSceneService', () => {
  let service: BoardSceneService;
  let jukebox: Jukebox;
  let village: GameTable;
  let cave: GameTable;

  function scene(fields: Partial<BoardScene> = {}): BoardScene {
    const made = Object.assign(new BoardScene(), fields);
    made.initialize();
    return made;
  }

  function makeTable(name: string): GameTable {
    const table = new GameTable();
    table.name = name;
    table.initialize();
    return table;
  }

  beforeEach(() => {
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(BoardSceneService);
    jukebox = new Jukebox('Jukebox');
    jukebox.initialize();
    village = makeTable('村');
    cave = makeTable('洞窟');
    expect(TableSelecter.instance).toBeTruthy();
    emitSelectGameTable({ identifier: village.identifier });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Config.instance.boardScene = '';
    Config.instance.voiceRoomSpace = 'none';
  });

  describe('putting one on', () => {
    it('writes the look onto the table shown, leaving what the scene leaves alone', () => {
      village.imageIdentifier = 'day';
      village.backgroundImageIdentifier = 'sky';

      service.apply(scene({ floorImageIdentifier: 'night', darkness: 'on' }));

      expect(village.imageIdentifier).toBe('night');
      expect(village.darknessEnabled).toBe(true);
      expect(village.backgroundImageIdentifier).toBe('sky');
    });

    it('shows the table it names in its new look, with none of the table’s own cut-ins or music', () => {
      const ownCutIn = vi.spyOn(TestBed.inject(CutInService), 'launchForTable');
      const ownMusic = vi.spyOn(TestBed.inject(TableBgmService), 'playFor');
      const shown: string[] = [];
      const off = selectGameTable$.subscribe((event) => shown.push(event.identifier));

      service.apply(scene({ tableIdentifier: cave.identifier, floorImageIdentifier: 'dark-cave' }));
      off();

      expect(TableSelecter.instance.viewTableIdentifier).toBe(cave.identifier);
      expect(shown).toEqual([cave.identifier]);
      expect(cave.imageIdentifier).toBe('dark-cave');
      expect(village.imageIdentifier).not.toBe('dark-cave');
      expect(ownCutIn).not.toHaveBeenCalled();
      expect(ownMusic).not.toHaveBeenCalled();
    });

    it('finds the table by name where its identifier means nothing here, as after a save is read back, and names it by its identifier from then on', () => {
      const back = scene({ tableIdentifier: 'gone', tableName: '洞窟' });

      service.apply(back);

      expect(TableSelecter.instance.viewTableIdentifier).toBe(cave.identifier);
      expect(back.tableIdentifier).toBe(cave.identifier);
    });

    it('takes up the name its table goes by now, renamed since', () => {
      const deep = scene({ tableIdentifier: cave.identifier, tableName: '洞窟' });
      cave.name = '地底湖';

      service.apply(deep);

      expect(deep.tableName).toBe('地底湖');
    });

    it('writes its look nowhere when the table it names is gone, rather than over the table shown', () => {
      village.imageIdentifier = 'day';

      service.apply(scene({ tableIdentifier: 'gone', tableName: '消えた塔', floorImageIdentifier: 'tower' }));

      expect(TableSelecter.instance.viewTableIdentifier).toBe(village.identifier);
      expect(village.imageIdentifier).toBe('day');
    });

    it('sends the look and the table shown in one go', () => {
      const batch = vi.spyOn(GameObject, 'batch');

      service.apply(scene({ tableIdentifier: cave.identifier, floorImageIdentifier: 'dark-cave' }));

      expect(batch).toHaveBeenCalledOnce();
    });

    it('remembers it as the scene the room is in', () => {
      const night = scene();

      service.apply(night);

      expect(Config.instance.boardScene).toBe(night.identifier);
    });

    it('is not put on by a player, nor by a guest', () => {
      for (const role of [PeerRole.Player, PeerRole.Guest]) {
        PeerCursor.myCursor.role = role;

        expect(service.apply(scene({ floorImageIdentifier: 'night' }))).toBe(false);
      }
      expect(village.imageIdentifier).not.toBe('night');
    });

    it('is put on for a player pressing a switch the game master set up, and remembered as the scene the room is in', () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      const night = scene({ floorImageIdentifier: 'night' });

      expect(service.apply(night, { trusted: true })).toBe(true);
      expect(village.imageIdentifier).toBe('night');
      expect(Config.instance.boardScene).toBe(night.identifier);
    });
  });

  describe('the music', () => {
    it('puts the scene’s track on, and lets it go on where it is already playing', () => {
      const play = vi.spyOn(jukebox, 'play').mockImplementation(() => undefined);

      service.apply(scene({ bgm: 'track', bgmIdentifier: 'night-theme' }));
      expect(play).toHaveBeenCalledWith('night-theme');

      play.mockClear();
      jukebox.audioIdentifier = 'night-theme';
      jukebox.isPlaying = true;
      service.apply(scene({ bgm: 'track', bgmIdentifier: 'night-theme' }));
      expect(play).not.toHaveBeenCalled();
    });

    it('plays a playlist from its first track, and lets it go on where the room plays through it already', () => {
      const battle = Playlist.create('戦闘', ['battle-a', 'battle-b']);
      const playPlaylist = vi.spyOn(jukebox, 'playPlaylist').mockImplementation(() => undefined);

      service.apply(scene({ bgm: 'playlist', bgmPlaylistIdentifier: battle.identifier }));
      expect(playPlaylist).toHaveBeenCalledWith(battle);

      playPlaylist.mockClear();
      jukebox.playlistIdentifier = battle.identifier;
      jukebox.audioIdentifier = 'battle-b';
      jukebox.isPlaying = true;
      service.apply(scene({ bgm: 'playlist', bgmPlaylistName: '戦闘' }));
      expect(playPlaylist).not.toHaveBeenCalled();
    });

    it('takes a track held under a jingle that gives it back as playing, keeping it and letting the jingle sound out', () => {
      const playPlaylist = vi.spyOn(jukebox, 'playPlaylist').mockImplementation(() => undefined);
      const resume = vi.spyOn(jukebox, 'resume').mockImplementation(() => undefined);
      const battle = Playlist.create('戦闘', ['battle-a', 'battle-b']);
      jukebox.playlistIdentifier = battle.identifier;
      jukebox.audioIdentifier = 'battle-b';
      jukebox.isPlaying = false;
      jukebox.jingleAudioIdentifier = 'fanfare';
      jukebox.jingleCount = 1;
      jukebox.jingleOver = 'battle-b';
      jukebox.jingleResumes = true;

      try {
        expect(service.capture()).toMatchObject({ bgm: 'playlist', bgmPlaylistIdentifier: battle.identifier });
        service.apply(scene({ bgm: 'playlist', bgmPlaylistIdentifier: battle.identifier }));
        service.apply(scene({ bgm: 'track', bgmIdentifier: 'battle-b' }));
      } finally {
        jukebox.jingleAudioIdentifier = '';
      }

      expect(playPlaylist).not.toHaveBeenCalled();
      expect(resume).not.toHaveBeenCalled();
    });

    it('stops the music for a scene of silence', () => {
      const stop = vi.spyOn(jukebox, 'stop').mockImplementation(() => undefined);
      jukebox.audioIdentifier = 'theme';
      jukebox.isPlaying = true;

      service.apply(scene({ bgm: 'stop' }));

      expect(stop).toHaveBeenCalled();
    });

    it('stops a jingle sounding over no music for a scene of silence', () => {
      const stop = vi.spyOn(jukebox, 'stop').mockImplementation(() => undefined);
      jukebox.audioIdentifier = '';
      jukebox.isPlaying = false;
      jukebox.jingleAudioIdentifier = 'fanfare';
      jukebox.jingleCount = 1;
      jukebox.jingleOver = '';

      try {
        service.apply(scene({ bgm: 'stop' }));
      } finally {
        jukebox.jingleAudioIdentifier = '';
      }

      expect(stop).toHaveBeenCalled();
    });

    it('leaves the music alone where asked to, still changing the look', () => {
      const play = vi.spyOn(jukebox, 'play').mockImplementation(() => undefined);

      service.apply(scene({ bgm: 'track', bgmIdentifier: 'night-theme', floorImageIdentifier: 'night' }), {
        bgm: false,
      });

      expect(play).not.toHaveBeenCalled();
      expect(village.imageIdentifier).toBe('night');
    });

    it('leaves just the background sounds the scene names playing', () => {
      const rain = { audioIdentifier: 'rain', stop: vi.fn() } as unknown as BackgroundSound;
      const crowd = { audioIdentifier: 'crowd', stop: vi.fn() } as unknown as BackgroundSound;
      vi.spyOn(BackgroundSound, 'playing').mockReturnValue([rain, crowd]);
      vi.spyOn(BackgroundSound, 'of').mockImplementation((id) =>
        id === 'rain' ? ({ isOn: true } as BackgroundSound) : null
      );
      const start = vi.spyOn(BackgroundSound, 'start').mockReturnValue(null);

      service.apply(scene({ bgs: 'replace', bgsIdentifiers: 'rain,fire' }));

      expect(rain.stop).not.toHaveBeenCalled();
      expect(crowd.stop).toHaveBeenCalled();
      expect(start.mock.calls).toEqual([['fire']]);
    });

    it('stops every background sound playing for a scene that stops them, starting none', () => {
      const rain = { audioIdentifier: 'rain', stop: vi.fn() } as unknown as BackgroundSound;
      vi.spyOn(BackgroundSound, 'playing').mockReturnValue([rain]);
      const start = vi.spyOn(BackgroundSound, 'start').mockReturnValue(null);

      service.apply(scene({ bgs: 'stop', bgsIdentifiers: 'rain,fire' }));

      expect(rain.stop).toHaveBeenCalled();
      expect(start).not.toHaveBeenCalled();
    });

    it('has the voices of the call ring in the space the scene names, none among them, and leaves it where it names none', () => {
      service.apply(scene({ voiceSpace: 'cave' }));
      expect(Config.instance.voiceRoomSpace).toBe('cave');

      service.apply(scene({ floorImageIdentifier: 'day' }));
      expect(Config.instance.voiceRoomSpace).toBe('cave');

      service.apply(scene({ voiceSpace: 'none' }));
      expect(Config.instance.voiceRoomSpace).toBe('none');
    });
  });

  describe('a scene that fades', () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout'] }));
    afterEach(() => vi.useRealTimers());

    it('darkens every screen first, and is put on once they are dark', () => {
      let fades = 0;
      const off = sceneFade$.subscribe(() => fades++);

      setNetworkIsolated(true);
      try {
        service.apply(scene({ fade: 'true', floorImageIdentifier: 'night' }));
      } finally {
        setNetworkIsolated(false);
      }
      expect(fades).toBe(1);
      expect(village.imageIdentifier).not.toBe('night');

      vi.advanceTimersByTime(SCENE_FADE.inMs);
      off();
      expect(village.imageIdentifier).toBe('night');
    });

    it('is not put on once it is deleted while the screens darken', () => {
      const night = scene({ fade: 'true', floorImageIdentifier: 'night' });

      service.apply(night);
      night.destroy();
      vi.advanceTimersByTime(SCENE_FADE.inMs);

      expect(village.imageIdentifier).not.toBe('night');
    });
  });

  describe('what else it does', () => {
    it('plays one of its cut-ins', () => {
      const cutIn = new CutIn();
      cutIn.initialize();
      const launch = vi.spyOn(TestBed.inject(CutInService), 'launch').mockReturnValue(true);

      service.apply(scene({ cutInIdentifiers: `gone,${cutIn.identifier}` }));

      expect(launch).toHaveBeenCalledWith(cutIn);
    });

    it('says its words in the first tab after the look, or not where asked', () => {
      const tab = new ChatTab();
      tab.initialize();
      ChatTabList.instance.addChatTab(tab);
      const order: string[] = [];
      vi.spyOn(GameObject, 'batch').mockImplementation((work) => {
        order.push('look');
        return work();
      });
      const say = vi
        .spyOn(TestBed.inject(ChatMessageService), 'sendVerbatim')
        .mockImplementation(() => (order.push('words'), null));

      service.apply(scene({ text: '夜が来た' }));
      service.apply(scene({ text: '夜が来た' }), { text: false });

      expect(say.mock.calls.map(([to, words, as]) => [to, words, as])).toEqual([
        [ChatTabList.instance.chatTabs[0], '夜が来た', { kind: 'system' }],
      ]);
      expect(order).toEqual(['look', 'words', 'look']);
    });
  });

  describe('making one from the table as it stands', () => {
    it('catches the table shown, its whole look, and the music the room plays', () => {
      village.imageIdentifier = 'day';
      jukebox.audioIdentifier = 'theme';
      jukebox.isPlaying = true;

      const made = service.create('昼の村')!;

      expect(made.name).toBe('昼の村');
      expect([made.tableIdentifier, made.tableName]).toEqual([village.identifier, '村']);
      expect(made.floorImageIdentifier).toBe('day');
      expect(made.foregroundImageIdentifier).toBe('none');
      expect([made.bgm, made.bgmIdentifier]).toEqual(['track', 'theme']);
      expect(made.bgs).toBe('');
      expect(made.voiceSpace).toBe('');
      expect(BoardScene.all()).toContain(made);
    });

    it('catches the space the voices of the call ring in, where they ring in one', () => {
      Config.instance.voiceRoomSpace = 'hall';

      expect(service.create('広間')!.voiceSpace).toBe('hall');
    });

    it('writes the space the voices ring in now over a scene that names one, none among them', () => {
      const made = scene({ name: '洞窟', voiceSpace: 'cave' });
      const other = scene({ name: '村', floorImageIdentifier: 'day' });

      Config.instance.voiceRoomSpace = 'chapel';
      service.overwrite(made);
      service.overwrite(other);
      expect(made.voiceSpace).toBe('chapel');
      expect(other.voiceSpace).toBe('');

      Config.instance.voiceRoomSpace = 'none';
      service.overwrite(made);
      expect(made.voiceSpace).toBe('none');
    });

    it('writes over only the parts the scene changes, keeping its words', () => {
      const made = scene({ name: '夜', floorImageIdentifier: 'night', text: '夜が来た' });
      village.imageIdentifier = 'dusk';
      village.darknessEnabled = true;

      service.overwrite(made);

      expect(made.floorImageIdentifier).toBe('dusk');
      expect(made.darkness).toBe('');
      expect(made.text).toBe('夜が来た');
    });

    it('copies one under another name, after the last', () => {
      const night = scene({ name: '夜', order: 5, floorImageIdentifier: 'night', text: '夜が来た' });

      const copy = service.duplicate(night, '夜のコピー')!;

      expect(copy.identifier).not.toBe(night.identifier);
      expect([copy.name, copy.floorImageIdentifier, copy.text]).toEqual(['夜のコピー', 'night', '夜が来た']);
      expect(copy.order).toBeGreaterThan(5);
    });

    it('makes none for a player', () => {
      PeerCursor.myCursor.role = PeerRole.Player;

      expect(service.create('昼')).toBeNull();
      expect(ObjectStore.instance.getObjects(BoardScene)).toEqual([]);
    });
  });

  describe('the characters', () => {
    const CELL = 50;
    const made: GameCharacter[] = [];

    beforeEach(() => {
      for (const table of [village, cave]) table.gridSize = CELL;
    });
    afterEach(() => {
      for (const piece of made.splice(0)) piece.destroy();
    });

    function piece(name: string, col: number, row: number): GameCharacter {
      const character = GameCharacter.create(name, 1, '');
      character.location = { name: 'table', x: col * CELL, y: row * CELL };
      made.push(character);
      return character;
    }
    const cellOf = ({ location }: GameCharacter) => [location.name, location.x / CELL, location.y / CELL];

    it('takes down who stands on the table as one is made, and says nothing of pieces where nobody does', () => {
      expect(service.create('誰もいない村')!.castMembers).toBe('');
      const hero = piece('hero', 3, 4);

      expect(sceneCastOf(service.create('村')!.castMembers)).toMatchObject([
        { key: hero.sceneKey, place: { x: 3, y: 4 } },
      ]);
    });

    it('leaves every piece where it stands for a scene that says nothing of them, as one saved before did', () => {
      const hero = piece('hero', 3, 4);

      service.apply(scene({ tableIdentifier: cave.identifier, floorImageIdentifier: 'dark-cave' }));

      expect(cellOf(hero)).toEqual(['table', 3, 4]);
      expect(TestBed.inject(SnackbarService).current()).toBeNull();
    });

    it('puts them where they were with the look, all in one go, and offers to put them back', () => {
      const [hero, elder] = [piece('hero', 3, 4), piece('elder', 5, 4)];
      const day = service.create('昼')!;
      hero.location = { name: 'table', x: 9 * CELL, y: 9 * CELL };
      elder.setLocation('common');
      piece('stranger', 7, 7);

      service.apply(day);

      expect([hero, elder, made[2]].map(cellOf)).toEqual([
        ['table', 3, 4],
        ['table', 5, 4],
        ['common', 7, 7],
      ]);
      const notice = TestBed.inject(SnackbarService).current();
      expect(notice?.message).toBe('「昼」を反映しました（登場2・インベントリ1）');

      TestBed.inject(SnackbarService).runAction();
      expect([hero, elder, made[2]].map(cellOf)).toEqual([
        ['table', 9, 9],
        ['common', 5, 4],
        ['table', 7, 7],
      ]);
    });

    it('moves nobody where asked not to', () => {
      const hero = piece('hero', 3, 4);
      const day = service.create('昼')!;
      hero.location = { name: 'table', x: 9 * CELL, y: 9 * CELL };

      service.apply(day, { cast: false });

      expect(cellOf(hero)).toEqual(['table', 9, 9]);
    });

    it('has a scene that keeps them take them down again as another is put on, and one that does not start as it was', () => {
      const hero = piece('hero', 3, 4);
      const [kept, plain] = [service.create('覚える')!, service.create('覚えない')!];
      kept.castKeeps = 'true';

      for (const left of [kept, plain]) {
        service.apply(left);
        hero.location = { name: 'table', x: 9 * CELL, y: 9 * CELL };
        service.apply(scene());
        hero.location = { name: 'table', x: 1 * CELL, y: 1 * CELL };
      }
      service.apply(kept);
      expect(cellOf(hero)).toEqual(['table', 9, 9]);
      service.apply(plain);
      expect(cellOf(hero)).toEqual(['table', 3, 4]);
    });

    it('takes nothing down for a scene of a table no longer in view', () => {
      const hero = piece('hero', 3, 4);
      const kept = service.create('村')!;
      kept.castKeeps = 'true';
      service.apply(kept);
      const held = kept.castMembers;

      emitSelectGameTable({ identifier: cave.identifier });
      hero.location = { name: 'table', x: 9 * CELL, y: 9 * CELL };
      service.apply(scene());

      expect(kept.castMembers).toBe(held);
    });

    it('writes them over only a scene that has them, nobody among them', () => {
      const hero = piece('hero', 3, 4);
      const [withCast, without] = [service.create('村')!, scene({ floorImageIdentifier: 'day' })];
      hero.setLocation('common');

      service.overwrite(withCast);
      service.overwrite(without);

      expect([withCast.castMembers, without.castMembers]).toEqual(['[]', '']);
    });

    it('copies them with the scene', () => {
      piece('hero', 3, 4);
      const village = Object.assign(service.create('村')!, { castKeeps: 'true' });

      const copy = service.duplicate(village, '村のコピー')!;

      expect([copy.castMembers, copy.castKeeps]).toEqual([village.castMembers, 'true']);
    });

    describe('by a switch', () => {
      let asks: MockInstance<SceneAskService['ask']>;
      beforeEach(() => (asks = vi.spyOn(TestBed.inject(SceneAskService), 'ask').mockResolvedValue(true)));

      it('is left to a master’s seat for a player, and put on here where none answers', async () => {
        const hero = piece('hero', 3, 4);
        const day = service.create('昼')!;
        hero.location = { name: 'table', x: 9 * CELL, y: 9 * CELL };
        PeerCursor.myCursor.role = PeerRole.Player;

        await service.applyForSwitch(day, { bgm: false });
        expect(asks).toHaveBeenCalledWith(day, true);
        expect(cellOf(hero)).toEqual(['table', 9, 9]);

        asks.mockResolvedValue(false);
        await service.applyForSwitch(day);
        expect(cellOf(hero)).toEqual(['table', 3, 4]);
        expect(TestBed.inject(SnackbarService).current()).toBeNull();
      });

      it('is put on at once by the master, and by anybody where it moves nobody', async () => {
        piece('hero', 3, 4);
        const day = service.create('昼')!;

        await service.applyForSwitch(day);
        PeerCursor.myCursor.role = PeerRole.Player;
        await service.applyForSwitch(day, { cast: false });
        await service.applyForSwitch(scene({ floorImageIdentifier: 'night' }));

        expect(asks).not.toHaveBeenCalled();
        expect(village.imageIdentifier).toBe('night');
      });

      it('is put on for a seat that asks only where a switch in the room puts it on', async () => {
        const [on, off] = [scene({ floorImageIdentifier: 'on' }), scene({ floorImageIdentifier: 'off' })];
        const action = { ...(newSwitchAction('scene') as SwitchScene), scene: { identifier: on.identifier, name: '' } };
        const host = new BoardSwitch();
        host.initialize();
        host.write({ ...host.def, actions: [action] });

        await service.applyAsked({ scene: off.identifier, keepBgm: false });
        expect(village.imageIdentifier).not.toBe('off');
        await service.applyAsked({ scene: on.identifier, keepBgm: false });
        expect(village.imageIdentifier).toBe('on');

        PeerCursor.myCursor.role = PeerRole.Player;
        village.imageIdentifier = 'day';
        await service.applyAsked({ scene: on.identifier, keepBgm: false });
        expect(village.imageIdentifier).toBe('day');
        host.destroy();
      });

      it('is put on for a seat that asks where a switch puts it on for a word it listens for alone', async () => {
        const night = scene({ floorImageIdentifier: 'night' });
        const named = { identifier: night.identifier, name: '' };
        const action = { ...(newSwitchAction('scene') as SwitchScene), scene: named };
        const host = new BoardSwitch();
        host.initialize();
        const { def } = host;
        const word = { ...newSwitchWord('夜'), actions: [action] };
        host.write({ ...def, when: ['heard'], heard: { ...def.heard, words: [word] } });

        await service.applyAsked({ scene: night.identifier, keepBgm: false });

        expect(village.imageIdentifier).toBe('night');
        host.destroy();
      });
    });
  });

  describe('filing and ordering', () => {
    it('files a scene and moves it among those of its folder, the game master alone', () => {
      const first = scene({ name: '一', folderName: '第1話', order: 1 });
      const loose = scene({ name: '外', order: 2 });
      const second = scene({ name: '二', order: 3 });

      expect(service.fileInto(second, ' 第1話 ')).toBe(true);
      service.moveInFolder(second, 0);
      expect([second.order, loose.order, first.order]).toEqual([1, 2, 3]);

      PeerCursor.myCursor.role = PeerRole.Player;
      expect(service.fileInto(first, '')).toBe(false);
      service.moveInFolder(first, 0);
      expect([first.folderName, first.order]).toEqual(['第1話', 3]);
    });
  });
});
