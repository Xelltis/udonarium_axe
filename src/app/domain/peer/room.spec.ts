import { TestBed } from '@angular/core/testing';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { networkMessage$ } from '@axe/core/network/network-messaging';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { bindToWhatIsStoodOn, GameCharacter } from '@axe/domain/character/game-character';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatReaction } from '@axe/domain/chat/chat-reaction';
import { StampPack } from '@axe/domain/chat/stamp-pack';
import { createDefaultEffectPresets, DEFAULT_EFFECT_PRESET_SEEDS } from '@axe/domain/effect/builtin-effect-presets';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { createDefaultCutIns, DEFAULT_CUT_IN_SEEDS } from '@axe/domain/media/builtin-cut-ins';
import { CutIn } from '@axe/domain/media/cut-in';
import { Party, PARTY_COLORS } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ReloadCheck } from '@axe/domain/peer/reload-check';
import { Room } from '@axe/domain/peer/room';
import { isTableWithheld } from '@axe/domain/peer/withheld-table';
import { ProgressClock } from '@axe/domain/progress-clock/progress-clock';
import { ScenarioText } from '@axe/domain/scenario-text/scenario-text';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import { SwitchFlag } from '@axe/domain/tabletop/board-switch/switch-flag';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { RangeArea } from '@axe/domain/tabletop/range';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

describe('Room', () => {
  let store: ObjectStore;

  function loadRoom(inner: string): void {
    const reloadCheck = new ReloadCheck('ReloadCheck');
    reloadCheck.initialize();
    reloadCheck.reloadCheckStart(false);
    ObjectSerializer.instance.parseXml(`<room>${inner}</room>`);
  }

  /** Every deletion the others would be told about, out of the ones named. */
  function deletionsAmong(identifiers: Set<string>, load: () => void): string[] {
    const deleted: string[] = [];
    const off = networkMessage$.subscribe((message) => {
      if (message.eventName !== 'DELETE_GAME_OBJECT') return;
      const identifier = String((message.data as { identifier?: string }).identifier ?? '');
      if (identifiers.has(identifier)) deleted.push(identifier);
    });

    try {
      setNetworkIsolated(true);
      load();
    } finally {
      setNetworkIsolated(false);
      off();
    }
    return deleted;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({});
    store = ObjectStore.instance;
  });

  describe('creating one', () => {
    it('can be created', () => {
      const room = new Room();
      room.initialize();
      expect(room).toBeTruthy();
    });
  });

  describe('onStoreAdded', () => {
    it('takes itself out of the store', () => {
      const room = new Room();
      room.initialize();
      expect(store.get(room.identifier)).toBeFalsy();
    });
  });

  describe('innerXml()', () => {
    it('writes nothing while it is empty', () => {
      const room = new Room();
      room.initialize();
      expect(room.innerXml()).toBe('');
    });
  });

  describe('saving what stands on a table', () => {
    it('writes a light once, where the table it stands on has already written it', () => {
      const table = new GameTable();
      table.initialize();
      const light = LightSource.create('燭台');
      table.appendChild(light);

      const xml = new Room().innerXml();

      // The table writes everything standing on it, so a light written again beside the table
      // is a second light on the way back in.
      expect(xml.split('<light-source').length - 1).toBe(1);
    });

    it('writes the rulers left lying on the table', () => {
      TableRuler.create('物差し', { from: { x: 0, y: 0, z: 0 }, to: { x: 100, y: 0, z: 0 } });

      const xml = new Room().innerXml();

      expect(xml.split('<table-ruler').length - 1).toBe(1);
    });

    it('writes the flags the switches keep, and reads them back in place of those in play', () => {
      const kept = new SwitchFlag();
      kept.name = 'レバー';
      kept.value = 3;
      kept.initialize();
      const xml = new Room().innerXml();
      expect(xml.split('<switch-flag').length - 1).toBe(1);
      kept.value = 9;

      loadRoom(xml);

      const flags = store.getObjects(SwitchFlag);
      expect(flags.map((flag) => [flag.name, flag.amount])).toEqual([['レバー', 3]]);
    });

    it('writes a light nobody put on a table, which would otherwise be lost', () => {
      LightSource.create('浮いた光');

      const xml = new Room().innerXml();

      expect(xml.split('<light-source').length - 1).toBe(1);
    });

    it('reads a saved table back with the one light it was saved with', () => {
      loadRoom('<game-table><light-source name="燭台"></light-source></game-table>');

      expect(store.getObjects(LightSource)).toHaveLength(1);
    });

    it('reads a saved table back with the pictures laid on its floor', () => {
      loadRoom('<game-table name="卓"><floor-picture rotate="45" zindex="2"></floor-picture></game-table>');

      const [table] = store.getObjects(GameTable);
      expect(table.floorPictures.map((picture) => [picture.rotate, picture.zindex])).toEqual([[45, 2]]);
    });

    it('takes away a picture laid on the floor of no table before reading a room in', () => {
      const astray = FloorPicture.create('迷子', 'picture', 2, 2);

      loadRoom('<game-table name="卓"></game-table>');

      expect(store.get(astray.identifier)).toBeNull();
      expect(store.getObjects(FloorPicture)).toEqual([]);
    });
  });

  describe('saving what the master put out of sight', () => {
    const wasMe = PeerCursor.myCursor;

    afterEach(() => {
      PeerCursor.myCursor = wasMe;
    });

    /** A room with a piece and a block the master put out of sight, and a piece of the player's put away with them. */
    function roomWithThingsOutOfSight(): void {
      const table = new GameTable();
      table.initialize();
      const stash = new BoardStash();
      stash.initialize();
      table.appendChild(stash);
      stash.appendChild(Terrain.create('隠し扉', 1, 1, 2, '', ''));
      GameCharacter.create('伏兵', 1, '').setLocation(CONCEALED_LOCATION);
      const mine = GameCharacter.create('花子', 1, '');
      mine.owner = 'pl';
      mine.setLocation(CONCEALED_LOCATION);
    }

    it("writes the clocks of progress, one kept to the game master in the game master's save alone", () => {
      const clock = (name: string, masterOnly: boolean): void => {
        const made = new ProgressClock();
        made.name = name;
        made.segments = 8;
        made.filled = 3;
        made.masterOnly = masterOnly;
        made.initialize();
      };
      clock('警備', false);
      clock('黒幕', true);
      PeerCursor.myCursor = { userId: 'pl', role: PeerRole.Player, isGameMaster: false } as PeerCursor;
      expect(new Room().innerXml()).not.toContain('黒幕');
      PeerCursor.myCursor = { userId: 'gm', role: PeerRole.GameMaster, isGameMaster: true } as PeerCursor;
      const xml = new Room().innerXml();
      clock('前の部屋の時計', false);

      loadRoom(xml);

      const read = store
        .getObjects(ProgressClock)
        .map((made) => [made.name, made.size, made.progress, made.masterOnly]);
      expect(read.sort()).toEqual(
        [
          ['警備', 8, 3, false],
          ['黒幕', 8, 3, true],
        ].sort()
      );
    });

    it('leaves out at a player’s seat what the player was never shown, keeping what the player owns', () => {
      roomWithThingsOutOfSight();
      PeerCursor.myCursor = { userId: 'pl', isGameMaster: false } as PeerCursor;

      const xml = new Room().innerXml();

      expect(xml).not.toContain('伏兵');
      expect(xml).not.toContain('隠し扉');
      expect(xml).toContain('花子');
      expect(xml).toContain('<board-stash');
    });

    it('writes all of it at the master’s seat', () => {
      roomWithThingsOutOfSight();
      PeerCursor.myCursor = { userId: 'gm', isGameMaster: true } as PeerCursor;

      const xml = new Room().innerXml();

      for (const name of ['伏兵', '花子', '隠し扉']) expect(xml).toContain(name);
    });

    it('reads back a light, a white board and a ruler the master put out of sight where they were kept', () => {
      const table = new GameTable();
      table.initialize();
      const stash = new BoardStash();
      stash.initialize();
      table.appendChild(stash);
      stash.appendChild(LightSource.create('隠し灯'));
      stash.appendChild(WhiteBoard.create('隠し板', 6, 4, 1));
      TableRuler.create('隠し物差し', { from: { x: 0, y: 0, z: 0 }, to: { x: 100, y: 0, z: 0 } }).setLocation(
        CONCEALED_LOCATION
      );
      PeerCursor.myCursor = { userId: 'gm', isGameMaster: true } as PeerCursor;

      loadRoom(new Room().innerXml());

      const lights = store.getObjects(LightSource);
      const boards = store.getObjects(WhiteBoard);
      expect(lights.map((light) => light.parent?.aliasName)).toEqual(['board-stash']);
      expect(boards.map((board) => board.parent?.aliasName)).toEqual(['board-stash']);
      expect(store.getObjects(TableRuler).map((ruler) => ruler.location.name)).toEqual([CONCEALED_LOCATION]);
    });

    it('writes a light the master put into the stash once, inside the stash, at the master’s seat', () => {
      const table = new GameTable();
      table.initialize();
      const stash = new BoardStash();
      stash.initialize();
      table.appendChild(stash);
      stash.appendChild(LightSource.create('隠し灯'));
      PeerCursor.myCursor = { userId: 'gm', isGameMaster: true } as PeerCursor;

      const xml = new Room().innerXml();

      expect(xml.split('<light-source').length - 1).toBe(1);
      expect(xml.indexOf('<light-source')).toBeGreaterThan(xml.indexOf('<board-stash'));
    });
  });

  describe('a room saved with what was withheld from whoever saved it', () => {
    afterEach(() => {
      vi.restoreAllMocks();
      for (const table of store.getObjects(GameTable)) table.destroy();
    });

    function loadWithheld(answer: boolean): void {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);
      window.confirm = vi.fn().mockReturnValue(answer);
      ObjectSerializer.instance.parseXml('<room withheld="true"><game-table name="新しい卓"></game-table></room>');
    }

    it('leaves the room in play as it is when the load is declined', () => {
      const table = new GameTable('kept-table');
      table.initialize();

      loadWithheld(false);

      expect(store.getObjects(GameTable).map((each) => each.identifier)).toEqual(['kept-table']);
    });

    it('loads it once agreed to', () => {
      loadWithheld(true);

      expect(store.getObjects(GameTable).map((each) => each.name)).toEqual(['新しい卓']);
    });

    it('holds the table as withheld once such a save is loaded, and whole again after a whole one', () => {
      loadWithheld(true);
      expect(isTableWithheld()).toBe(true);

      loadRoom('<game-table name="まっさらな卓"></game-table>');
      expect(isTableWithheld()).toBe(false);
    });

    it('leaves what the table is marked as alone when loaded onto a recording’s board shown in its place', () => {
      setNetworkIsolated(true);
      try {
        loadWithheld(true);
        expect(isTableWithheld()).toBe(false);
      } finally {
        setNetworkIsolated(false);
      }
    });

    it('marks it so when written', () => {
      const room = new Room();
      room.withheld = 'true';

      expect(room.toXml()).toContain('withheld="true"');
    });
  });

  describe('saving the scenes', () => {
    it('writes each scene with the identifier a switch or a hotbar slot names it by', () => {
      const scene = new BoardScene('scene-night');
      scene.name = '夜の村';
      scene.floorImageIdentifier = 'night-village';
      scene.initialize();

      const xml = new Room().innerXml();

      expect(xml).toContain('<board-scene');
      expect(xml).toContain('identifier="scene-night"');
      expect(xml).toContain('floorImageIdentifier="night-village"');
    });

    it('reads them back under their identifiers, in place of the scenes the room had', () => {
      const old = new BoardScene('scene-old');
      old.initialize();

      loadRoom('<board-scene identifier="scene-day" name="昼の村" order="1" darkness="off"></board-scene>');

      expect(store.get('scene-old')).toBeNull();
      const back = store.get<BoardScene>('scene-day');
      expect(back?.name).toBe('昼の村');
      expect(back?.order).toBe(1);
      expect(back?.darkness).toBe('off');
    });

    it('leaves the room with no scenes after a room saved before there were any', () => {
      const old = new BoardScene('scene-old');
      old.initialize();

      loadRoom('<game-table name="卓"></game-table>');

      expect(BoardScene.all()).toEqual([]);
    });

    it('carries the scenario texts too, in place of the room’s own on a load', () => {
      const old = new ScenarioText('text-old');
      old.initialize();
      expect(new Room().innerXml()).toContain('<scenario-text');

      loadRoom('<scenario-text identifier="text-intro" title="導入" text="雨が降っている"></scenario-text>');

      expect(store.get('text-old')).toBeNull();
      expect(store.get<ScenarioText>('text-intro')?.text).toBe('雨が降っている');
    });

    it('reads the rest of a room whose data names a kind of object this version does not know', () => {
      loadRoom(
        '<board-scene-from-the-future name="?"></board-scene-from-the-future><game-table name="卓"></game-table>'
      );

      expect(store.getObjects(GameTable).map((table) => table.name)).toEqual(['卓']);
    });
  });

  describe('saving who travels together', () => {
    function makeParty(identifier?: string): Party {
      const party = new Party(identifier);
      party.name = '本隊';
      party.color = '#fcd34d';
      party.initialize();
      return party;
    }

    it('writes the parties out with who belongs to each', () => {
      const party = makeParty();
      const character = GameCharacter.create('斥候', 1, '');
      character.partyIdentifier = party.identifier;

      const xml = new Room().innerXml();

      expect(xml).toContain(
        `<party name="本隊" color="#fcd34d" allies="" battleSide="" players="" identifier="${party.identifier}">`
      );
      expect(xml).toContain(`partyIdentifier="${party.identifier}"`);
    });

    // A character written by the room carries dotted attributes, which the test DOM refuses to
    // parse, so what is read back here is written by hand in the same shape.
    it('reads them back with each member still in its party', () => {
      loadRoom(
        '<party name="本隊" color="#fcd34d" identifier="party-1"></party>' +
          '<character partyIdentifier="party-1"></character>'
      );

      const parties = store.getObjects(Party);
      expect(parties).toHaveLength(1);
      expect(parties[0].identifier).toBe('party-1');
      expect(parties[0].name).toBe('本隊');
      expect(parties[0].color).toBe('#fcd34d');
      expect(store.getObjects(GameCharacter)[0].partyIdentifier).toBe('party-1');
    });

    it('reads back who each party stands with', () => {
      loadRoom(
        '<party name="本隊" color="#fcd34d" allies="party-2" identifier="party-1"></party>' +
          '<party name="義勇軍" color="#bef264" identifier="party-2"></party>'
      );

      const parties = store.getObjects(Party);
      expect(parties.find((party) => party.identifier === 'party-1')!.alliedWith).toEqual(['party-2']);
      expect(parties.find((party) => party.identifier === 'party-2')!.alliedWith).toEqual([]);
    });

    it('brings a party back over the one it replaces in the room it was saved from', () => {
      makeParty('party-1');

      loadRoom(
        '<party name="本隊" color="#fcd34d" identifier="party-1"></party>' +
          '<character partyIdentifier="party-1"></character>'
      );

      expect(store.getObjects(Party).map((party) => party.identifier)).toEqual(['party-1']);
    });

    it('still reads a party saved before its identifier was written, in no one’s company', () => {
      loadRoom('<party name="本隊" color="#fcd34d"></party><character partyIdentifier="party-1"></character>');

      const parties = store.getObjects(Party);
      expect(parties).toHaveLength(1);
      expect(parties[0].name).toBe('本隊');
      expect(parties[0].identifier).not.toBe('party-1');
    });

    it('reads a party written with nothing at all as an unnamed one in the first colour', () => {
      loadRoom('<party></party>');

      const parties = store.getObjects(Party);
      expect(parties).toHaveLength(1);
      expect(parties[0].name).toBe('');
      expect(parties[0].color).toBe(PARTY_COLORS[0]);
    });
  });

  describe('what is bound to a piece by its identifier', () => {
    afterEach(() => {
      for (const kind of [GameCharacter, RangeArea, LightSource]) {
        for (const object of store.getObjects(kind as typeof GameCharacter)) object.destroy();
      }
      store.clearDeleteHistory();
    });

    /** Makes a creature of two parts, a rider on a horse, and one held on to, with a range and a light following. */
    function boundRoom(): string {
      const [body, head, arm, horse, rider, held] = ['竜', '頭', '腕', '馬', '騎士', '盗賊'].map((name) => {
        const piece = GameCharacter.create(name, 1, '');
        return piece;
      });
      for (const part of [head, arm]) [part.ridingOn, part.rideSeat] = [body.identifier, 'part'];
      body.partTurns = 'own';
      horse.mountable = '1';
      rider.ridingOn = horse.identifier;
      held.grabbedBy = body.identifier;
      const range = new RangeArea();
      range.initialize();
      range.followingCharacterIdentifier = rider.identifier;
      const light = new LightSource();
      light.initialize();
      light.followingCharacterIdentifier = rider.identifier;
      // The page the specs run in reads no attribute with a dot in its name, where a piece stands among them.
      return new Room().innerXml().replace(/ [\w-]+\.[\w.]+="[^"]*"/g, '');
    }

    const named = (name: string): GameCharacter => {
      const found = store.getObjects<GameCharacter>(GameCharacter).filter((piece) => piece.name === name);
      expect(found, name).toHaveLength(1);
      return found[0];
    };

    function expectBound(): void {
      expect(named('竜').partsAlong()).toEqual([named('頭'), named('腕')]);
      expect(named('騎士').ridingOn).toBe(named('馬').identifier);
      expect(named('盗賊').grabbedBy).toBe(named('竜').identifier);
      expect(store.getObjects(RangeArea)[0].followingCharacterIdentifier).toBe(named('騎士').identifier);
      expect(store.getObjects(LightSource)[0].followingCharacterIdentifier).toBe(named('騎士').identifier);
    }

    it('is bound to it still in the room read back, over the one it was saved from and read in twice alike', () => {
      const saved = boundRoom();

      loadRoom(saved);
      expectBound();

      loadRoom(saved);
      expectBound();
    });

    it('is bound to it still in the room read back where there was none of it, as in a browser opened anew', () => {
      const saved = boundRoom();
      for (const object of store.getObjects()) store.remove(object);

      loadRoom(saved);

      expectBound();
    });

    it('says the pieces are coming back in one word for all of them, as a seat that saw them go refuses them', () => {
      const saved = boundRoom();
      const pieces = store.getObjects<GameCharacter>(GameCharacter).map((piece) => piece.identifier);
      const said: string[][] = [];
      const off = networkMessage$.subscribe((message) => {
        if (message.eventName !== 'FORGET_DELETED_OBJECTS') return;
        said.push((message.data as { identifiers: string[] }).identifiers.filter((one) => pieces.includes(one)));
      });
      try {
        setNetworkIsolated(true);
        loadRoom(saved);
      } finally {
        setNetworkIsolated(false);
        off();
      }

      expect(said.filter((identifiers) => identifiers.length > 0)).toHaveLength(1);
      expect(new Set(said.flat())).toEqual(new Set(pieces));
    });

    it('binds the parts and the riders of a room saved before pieces kept their identifiers to what they stand on', () => {
      const saved = boundRoom().replace(/(<character [^>]*?) identifier="[^"]*"/g, '$1');

      loadRoom(saved);

      expect(named('竜').partsAlong()).toEqual([named('頭'), named('腕')]);
      expect(named('騎士').ridingOn).toBe(named('馬').identifier);
    });

    it('leaves one it finds nothing under as it was, every piece standing apart', () => {
      boundRoom();
      store.getObjects<GameCharacter>(GameCharacter).forEach((piece, at) => (piece.location.x = at * 100));
      for (const piece of [...named('竜').partsAlong(), named('騎士')]) piece.ridingOn = 'gone';

      bindToWhatIsStoodOn();

      expect(['頭', '腕', '騎士'].map((name) => named(name).ridingOn)).toEqual(['gone', 'gone', 'gone']);
    });
  });

  describe('what happens to the effect library as it reads', () => {
    it('sends no deletions to the others for room data that carries no effects', () => {
      // Deleted and put back under the same identifiers they return here, but the others refuse
      // them as the return of what was deleted, and only whoever loaded the room still has them.
      const before = createDefaultEffectPresets();
      const identifiers = new Set(before.map((preset) => preset.identifier));

      const deleted = deletionsAmong(identifiers, () => loadRoom('<card></card>'));

      expect(deleted).toEqual([]);
      expect(store.getObjects<EffectPreset>(EffectPreset)).toHaveLength(before.length);
    });

    it('replaces them with what the room data brings, where it brings any', () => {
      createDefaultEffectPresets();

      loadRoom('<effect-preset name="持ち込みの一撃" kind="bash"></effect-preset>');

      const after = store.getObjects<EffectPreset>(EffectPreset);
      expect(after).toHaveLength(1);
      expect(after[0].name).toBe('持ち込みの一撃');
    });

    it('makes the usual set when there are none anywhere', () => {
      loadRoom('<card></card>');

      expect(store.getObjects<EffectPreset>(EffectPreset).length).toBeGreaterThan(0);
    });

    it('says the usual set is coming back before making it, as a room server keeps what was deleted', () => {
      const announce = vi.spyOn(store, 'announceComingBack');

      loadRoom('<card></card>');

      expect(announce).toHaveBeenCalledWith(DEFAULT_EFFECT_PRESET_SEEDS.map((seed) => seed.identifier));
      expect(announce).toHaveBeenCalledWith(
        DEFAULT_CUT_IN_SEEDS.flatMap((seed) => [
          seed.identifier,
          seed.sceneIdentifier,
          ...seed.layers.map((layer) => layer.identifier),
        ])
      );
      announce.mockRestore();
    });
  });

  describe('what happens to the sample cut-ins as it reads', () => {
    afterEach(() => {
      ImageStorage.instance.images.forEach((image) => ImageStorage.instance.delete(image.identifier));
    });

    it('sends no deletions to the others for room data saved before there were any', () => {
      const before = createDefaultCutIns(ImageStorage.instance);
      const identifiers = new Set(before.map((cutIn) => cutIn.identifier));

      const deleted = deletionsAmong(identifiers, () => loadRoom('<card></card>'));

      expect(deleted).toEqual([]);
      expect(store.getObjects(CutIn)).toHaveLength(before.length);
    });

    it('replaces them with what the room data brings, where it brings any', () => {
      createDefaultCutIns(ImageStorage.instance);

      loadRoom('<cut-in name="持ち込みの一枚"></cut-in>');

      const after = store.getObjects(CutIn);
      expect(after).toHaveLength(1);
      expect(after[0].name).toBe('持ち込みの一枚');
    });
  });

  describe('letting go of ownership as it reads', () => {
    it('clears the owner of everything it restores', () => {
      const reloadCheck = new ReloadCheck('ReloadCheck');
      reloadCheck.initialize();
      reloadCheck.reloadCheckStart(false);

      ObjectSerializer.instance.parseXml('<room><card owner="past-session-user"></card></room>');

      const cards = store.getObjects(Card);
      expect(cards).toHaveLength(1);
      expect(cards[0].owner).toBe('');
    });
  });

  describe('saving the stamps put on lines of chat', () => {
    it('writes the stamps on a line still in the chat, and not those on a line gone with its tab', () => {
      const message = new ChatMessage();
      message.initialize();
      ChatReaction.create(message.identifier, 'noa', 'ノア').stamps = 'sfx:creepy seal:ok';
      ChatReaction.create('gone-line', 'noa', 'ノア').stamps = 'seal:ok';

      const xml = new Room().innerXml();

      expect(xml).toContain(`<chat-reaction messageIdentifier="${message.identifier}" userId="noa"`);
      expect(xml).toContain('stamps="sfx:creepy seal:ok"');
      expect(xml).not.toContain('gone-line');
    });

    it('reads them back in place of the ones there were', () => {
      ChatReaction.create('line-before', 'old', 'まえ').stamps = 'seal:ok';

      loadRoom(
        '<chat-reaction messageIdentifier="line-1" userId="noa" userName="ノア" stamps="seal:god"></chat-reaction>'
      );

      expect(store.getObjects(ChatReaction).map((each) => [each.messageIdentifier, each.userId, each.stamps])).toEqual([
        ['line-1', 'noa', 'seal:god'],
      ]);
    });

    it('leaves the ones there are where the room data brings none, as tables dropped in on their own', () => {
      ChatReaction.create('line-before', 'old', 'まえ').stamps = 'seal:ok';

      loadRoom('<card></card>');

      expect(store.getObjects(ChatReaction).map((each) => [each.messageIdentifier, each.stamps])).toEqual([
        ['line-before', 'seal:ok'],
      ]);
      expect(store.getObjects(Card)).toHaveLength(1);
    });

    it('passes over a kind it does not know and reads the rest, as an older version does these', () => {
      loadRoom('<a-kind-from-a-newer-version stamps="x"></a-kind-from-a-newer-version><card></card>');

      expect(store.getObjects(Card)).toHaveLength(1);
    });
  });

  describe("saving the room's own sets of stamps", () => {
    it('writes each set with its stamps as pictures', () => {
      const pack = StampPack.create('ねこ');
      pack.addStamp('picture-a', 'にゃー');

      const xml = new Room().innerXml();

      expect(xml).toMatch(
        /<stamp-pack name="ねこ"[^>]*>.*<data [^>]*type="image"[^>]*>picture-a<\/data>.*<\/stamp-pack>/s
      );
    });

    it('reads them back in place of the ones there were', () => {
      StampPack.create('まえ');

      loadRoom('<stamp-pack name="ねこ"><data name="にゃー" type="image">picture-a</data></stamp-pack>');

      const packs = store.getObjects<StampPack>(StampPack);
      expect(packs.map((pack) => pack.name)).toEqual(['ねこ']);
      expect(packs[0].stamps.map((stamp) => [stamp.stampId, stamp.name])).toEqual([['image:picture-a', 'にゃー']]);
    });
  });
});
