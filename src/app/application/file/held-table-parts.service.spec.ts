import { TestBed } from '@angular/core/testing';
import { HeldTableService } from '@axe/application/file/held-table.service';
import { HeldTablePartsService, OTHER_KINDS } from '@axe/application/file/held-table-parts.service';
import type { GameObject } from '@axe/core/sync/game-object';
import { ObjectFactory } from '@axe/core/sync/object-factory';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Playlist } from '@axe/domain/media/playlist';
import { ROOM_KINDS } from '@axe/domain/peer/room';
import { packKindOf } from '@axe/domain/scenario-pack/scenario-pack';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { LightSource } from '@axe/domain/tabletop/light-source';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** The kinds of the room's that are not offered to go along into another room, each with why. */
const STAY_BEHIND: Readonly<Record<string, readonly string[]>> = {
  'goes with the table it lies on': ['table-mask', 'table-scratch-mask', 'table-ambience', 'floor-picture'],
  'tells how the room it was played in went': [
    'dungeon-run',
    'handout-role',
    'safety-line',
    'schedule-poll',
    'stage-plan',
    'chat-reaction',
  ],
};

describe('HeldTablePartsService', () => {
  let held: GameObject[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    held = [];
    vi.spyOn(TestBed.inject(HeldTableService), 'things').mockImplementation(() => held);
  });

  afterEach(() => vi.restoreAllMocks());

  function make<T extends GameObject>(kind: { aliasName: string }, set: Partial<T> = {}, isHeld = true): T {
    const made = ObjectFactory.instance.create(kind.aliasName) as T;
    Object.assign(made, set);
    ObjectStore.instance.add(made);
    if (isHeld) held.push(made);
    return made;
  }

  const open = () => TestBed.inject(HeldTablePartsService).open();

  it('offers every kind of a room’s things, or has it told why it stays behind', () => {
    const told = [...Object.keys(OTHER_KINDS), ...Object.values(STAY_BEHIND).flat()];
    const unsaid = ROOM_KINDS.map((kind) => kind.aliasName).filter(
      (alias) => packKindOf(alias) === null && !told.includes(alias)
    );
    expect(unsaid).toEqual([]);
    expect(new Set(told).size).toBe(told.length);
    expect(told.filter((alias) => packKindOf(alias) !== null)).toEqual([]);
  });

  it('lists the parts of a scenario by name, and what else there is by its kind and how many there are', () => {
    make<GameTable>(GameTable, { name: '前回の卓' });
    const lights = [make(LightSource), make(LightSource)];
    make(Playlist);

    const parts = open();
    expect(parts.parts.map(({ kind, name, all }) => [kind, all?.count ?? name])).toEqual([
      ['table', '前回の卓'],
      ['other', 2],
      ['other', 1],
    ]);
    expect(parts.thingsOf(['light-source'])).toEqual(lights.map(({ identifier }) => identifier));
  });

  it('leaves out what the seat made since, which goes along anyway', () => {
    make<GameTable>(GameTable, { name: '自分の卓' }, false);
    expect(open().parts).toEqual([]);
  });

  it('has a scene bring its table, and a piece those that are parts of it', () => {
    const table = make<GameTable>(GameTable, { name: '前回の卓' });
    const scene = make<BoardScene>(BoardScene, { name: '入口', tableIdentifier: table.identifier });
    const body = make<GameCharacter>(GameCharacter);
    const arm = make<GameCharacter>(GameCharacter);
    vi.spyOn(body, 'partsAlong').mockReturnValue([arm]);

    const parts = open();
    expect(parts.usedIn(scene.identifier)).toEqual([table.identifier]);
    expect(parts.thingsOf([body.identifier])).toEqual([body.identifier, arm.identifier]);
  });
});
