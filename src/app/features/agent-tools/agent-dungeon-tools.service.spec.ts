import { TestBed } from '@angular/core/testing';
import { AdventureBeginService, type RunWish } from '@axe/application/adventure/adventure-begin.service';
import { DEFAULT_RUN_DRAFT, MOST_HEROES, wishOf as wishOfDraft } from '@axe/application/adventure/run-draft';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import type { AgentArraySchema, AgentObjectSchema } from '@axe/core/agent/agent-schema';
import { agentToolOf } from '@axe/core/agent/agent-tools';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ADVENTURE_ZONE_IDS, LAST_FLOOR } from '@axe/domain/adventure/adventure-zone';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import {
  DEFAULT_RUN_OPTIONS,
  FOE_LOOKS,
  MARKETS,
  MOST_RUN_TRAPS,
  RUN_ALTITUDES,
  RUN_CLIMATES,
  RUN_PACES,
  RUN_ROOMS,
  RUN_TREASURES,
  type RunOptions,
} from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ADVENTURER_ROLES } from '@axe/domain/rules5e/adventurer-features';
import { MOST_LEVEL } from '@axe/domain/rules5e/adventurers';
import { ENCOUNTER_GRADES } from '@axe/domain/rules5e/encounter-grades';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import {
  AGENT_PARTY_ARGS,
  AGENT_RUN_FLAGS,
  AgentDungeonTools,
} from '@axe/features/agent-tools/agent-dungeon-tools.service';
import { ADVENTURE_PROVIDERS, guestOf } from '@axe/testing/adventure-room';

/** The choices of an adventure that are not a yes or a no, with the argument each is given by. */
const CHOSEN: readonly (readonly [keyof RunOptions, string])[] = [
  ['rooms', 'rooms'],
  ['traps', 'traps'],
  ['treasure', 'treasure'],
  ['pace', 'pace'],
  ['climate', 'climate'],
  ['altitude', 'altitude'],
  ['foeLook', 'foe_look'],
  ['market', 'market'],
];

const signal = new AbortController().signal;

describe('AgentDungeonTools', () => {
  let tools: AgentDungeonTools;
  let store: ObjectStore;

  function call(args: Record<string, unknown>): Promise<unknown> {
    return Promise.resolve(tools.handlers['begin_dungeon'](args, { signal }));
  }

  function sitAs(role: PeerRole, ...others: PeerRole[]): void {
    PeerCursor.myCursor.role = role;
    const seated = others.map((other, index) => {
      const cursor = new PeerCursor(`other-${index}`);
      cursor.role = other;
      cursor.initialize();
      return cursor;
    });
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, ...seated]);
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
  }

  function asked(): ReturnType<typeof vi.spyOn> {
    return vi.spyOn(TestBed.inject(AdventureBeginService), 'begin').mockImplementation(async () => new DungeonRun());
  }

  function wishOf(begin: ReturnType<typeof vi.spyOn>): RunWish {
    return begin.mock.calls[0][0] as RunWish;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    const home = new GameTable();
    home.name = '酒場';
    home.initialize();
    TableSelecter.instance.viewTableIdentifier = home.identifier;
    tools = TestBed.inject(AgentDungeonTools);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  it('goes down as the panel does, and answers where and with whom', async () => {
    const answer = (await call({ seed: 4 })) as Record<string, unknown>;

    const run = DungeonRun.current()!;
    expect(run).not.toBeNull();
    expect(answer).toMatchObject({ zone: 'cathedral', floor: 1, seed: 4, edition: '5.2.1', grade: 'moderate' });
    expect(answer['table']).toEqual({ id: run.table!.identifier, name: run.table!.name });
    expect(answer['party']).toHaveLength(4);
    expect(TableSelecter.instance.viewTableIdentifier).toBe(run.table!.identifier);
  });

  it('asks for what the panel starts on for each choice left out', async () => {
    const begin = asked();

    await call({});

    const wish = wishOf(begin);
    expect(wish).toMatchObject({ zone: 'cathedral', floor: 1, edition: '5.2.1', grade: 'moderate', own: [] });
    expect(wish.options).toEqual(DEFAULT_RUN_OPTIONS);
    const ready = wishOfDraft(DEFAULT_RUN_DRAFT, 0).heroes;
    expect(wish.heroes).toEqual(ready.map(({ role, level }) => ({ role, level })));
    expect(Number.isInteger(wish.seed)).toBe(true);
  });

  it('asks for what was chosen, the zone of a floor and the first floor of a zone', async () => {
    const begin = asked();

    await call({
      zone: 'caverns',
      floor: 11,
      grade: 'high',
      edition: '5.1',
      level: 3,
      fighters: 2,
      wizards: 1,
      seed: 9,
      rooms: 8,
      traps: 0,
      treasure: 'much',
      pace: 'instant',
      climate: 'cold',
      altitude: 'high',
      foe_look: 'coins',
      market: 'none',
    });
    await call({ floor: 6 });
    await call({ zone: 'keep' });

    const [first, second, third] = begin.mock.calls.map(([wish]: [RunWish]) => wish);
    expect(first).toMatchObject({ zone: 'caverns', floor: 11, grade: 'high', edition: '5.1', seed: 9 });
    expect(first.heroes).toEqual([
      { role: 'fighter', level: 3 },
      { role: 'fighter', level: 3 },
      { role: 'wizard', level: 3 },
    ]);
    expect(first.options).toEqual({
      ...DEFAULT_RUN_OPTIONS,
      rooms: 8,
      traps: 0,
      treasure: 'much',
      pace: 'instant',
      climate: 'cold',
      altitude: 'high',
      foeLook: 'coins',
      market: 'none',
    });
    expect(second).toMatchObject({ zone: 'catacombs', floor: 6 });
    expect(third).toMatchObject({ zone: 'keep', floor: 13 });
  });

  it('turns over each choice that is a yes or a no by the argument of its own, and no other with it', async () => {
    const begin = asked();
    const flags = Object.entries(AGENT_RUN_FLAGS) as [keyof typeof AGENT_RUN_FLAGS, string][];

    for (const [flag, name] of flags) await call({ [name]: !DEFAULT_RUN_OPTIONS[flag] });

    const wished = begin.mock.calls.map(([wish]: [RunWish]) => wish.options);
    expect(wished).toEqual(flags.map(([flag]) => ({ ...DEFAULT_RUN_OPTIONS, [flag]: !DEFAULT_RUN_OPTIONS[flag] })));
  });

  it('takes the characters named down alone unless ready adventurers are asked for as well', async () => {
    const begin = asked();
    const hilda = guestOf('ヒルダ');
    const bram = guestOf('ブラム');

    await call({ characters: ['ヒルダ', bram.identifier, 'ヒルダ'] });
    await call({ characters: ['ヒルダ'], rogues: 1 });

    const [alone, joined] = begin.mock.calls.map(([wish]: [RunWish]) => wish);
    expect(alone.own).toEqual([hilda.identifier, bram.identifier]);
    expect(alone.heroes).toEqual([]);
    expect(joined.own).toEqual([hilda.identifier]);
    expect(joined.heroes).toEqual([{ role: 'rogue', level: 1 }]);
  });

  it('refuses a character it cannot find, or whose sheet tells no hit points, and begins nothing', async () => {
    const begin = asked();
    const empty = GameCharacter.create('影', 1, '');
    for (const child of [...empty.detailDataElement!.children]) child.destroy();

    await expect(call({ characters: ['だれか'] })).rejects.toMatchObject({ code: 'not_found' });
    await expect(call({ characters: ['影'] })).rejects.toMatchObject({ code: 'invalid_input' });
    expect(begin).not.toHaveBeenCalled();
  });

  it('refuses a floor outside its zone, and a party of nobody or too many', async () => {
    const begin = asked();

    await expect(call({ zone: 'cathedral', floor: 7 })).rejects.toMatchObject({
      code: 'invalid_input',
      message: expect.stringContaining('catacombs'),
    });
    await expect(call({ fighters: 0 })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(call({ fighters: 4, clerics: 3 })).rejects.toMatchObject({ code: 'invalid_input' });
    expect(begin).not.toHaveBeenCalled();
  });

  it('lets only a seat that may lead an adventure begin one, and none while the room is on one', async () => {
    const begin = asked();

    sitAs(PeerRole.Player, PeerRole.GameMaster);
    await expect(call({})).rejects.toMatchObject({ code: 'not_allowed' });
    sitAs(PeerRole.GameMaster);
    new DungeonRun().initialize();
    await expect(call({})).rejects.toMatchObject({ code: 'failed' });
    expect(begin).not.toHaveBeenCalled();
  });

  it('begins one at a time, and says why one could not be begun', async () => {
    let finish: (run: DungeonRun) => void = () => undefined;
    const begin = vi
      .spyOn(TestBed.inject(AdventureBeginService), 'begin')
      .mockImplementationOnce(() => new Promise((done) => (finish = done)))
      .mockRejectedValueOnce(new Error('the rules could not be read'));

    const first = call({});
    await vi.waitFor(() => expect(begin).toHaveBeenCalledTimes(1));
    await expect(call({})).rejects.toMatchObject({ code: 'failed' });
    const run = new DungeonRun();
    finish(run);
    await first;
    await expect(call({})).rejects.toMatchObject({
      code: 'failed',
      message: expect.stringContaining('the rules could not be read'),
    });
  });

  it('offers the choices the adventure knows, as the panel does', () => {
    const input = agentToolOf('begin_dungeon')!.input as AgentObjectSchema;
    const property = (name: string) => input.properties[name] as unknown as Record<string, unknown>;

    expect(property('zone')['enum']).toEqual([...ADVENTURE_ZONE_IDS]);
    expect(property('floor')['maximum']).toBe(LAST_FLOOR);
    expect(property('grade')['enum']).toEqual([...ENCOUNTER_GRADES]);
    expect(property('edition')['enum']).toEqual([...RULES_EDITIONS]);
    expect(property('level')['maximum']).toBe(MOST_LEVEL);
    expect(property('treasure')['enum']).toEqual([...RUN_TREASURES]);
    expect(property('pace')['enum']).toEqual([...RUN_PACES]);
    expect(property('climate')['enum']).toEqual([...RUN_CLIMATES]);
    expect(property('altitude')['enum']).toEqual([...RUN_ALTITUDES]);
    expect(property('foe_look')['enum']).toEqual([...FOE_LOOKS]);
    expect(property('market')['enum']).toEqual([...MARKETS]);
    for (const name of Object.values(AGENT_RUN_FLAGS)) expect(property(name)['type']).toBe('boolean');
    const choices = Object.keys(DEFAULT_RUN_OPTIONS).filter((key) => !(key in AGENT_RUN_FLAGS));
    expect(choices.toSorted()).toEqual(CHOSEN.map(([key]) => key).toSorted());
    for (const [, name] of CHOSEN) expect(property(name)).toBeDefined();
    expect([property('rooms')['minimum'], property('rooms')['maximum']]).toEqual([RUN_ROOMS.least, RUN_ROOMS.most]);
    expect(property('traps')['maximum']).toBe(MOST_RUN_TRAPS);
    expect((input.properties['characters'] as AgentArraySchema).maxItems).toBe(MOST_HEROES);
    for (const role of ADVENTURER_ROLES) expect(property(AGENT_PARTY_ARGS[role])['maximum']).toBe(MOST_HEROES);
  });
});
