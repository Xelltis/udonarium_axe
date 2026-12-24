import { TranslateFn } from '@axe/application/i18n/translate.token';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GROUND_AMBIENCE_GROUPS, GROUND_AMBIENCE_KINDS } from '@axe/domain/effect/ambience/ambience-kind';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { Party } from '@axe/domain/party/party';
import type { Making } from '@axe/domain/peer/play-limits';
import {
  buildCreateObjectMenu,
  buildCreateObjectMenuGroups,
  buildGatherPartyMenu,
  buildTableCreateMenuGroups,
  CreateEntry,
  createEntryGroups,
  CreateMenuHands,
  GatherPartyHands,
} from '@axe/features/tabletop/create-menu/create-object-context-menu';
import { vi } from 'vitest';

const t: TranslateFn = (key: string, params?: Record<string, unknown>) =>
  params ? `${key}(${Object.values(params).join(',')})` : key;

const position = { x: 100, y: 200, z: 0 };

function nameOf(entry: ContextMenuAction): string {
  return entry.name;
}

describe('buildCreateObjectMenuGroups', () => {
  const made = { identifier: 'made-1', aliasName: 'character' };
  let actions: Record<string, ReturnType<typeof vi.fn>>;
  let hands: CreateMenuHands;

  beforeEach(() => {
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
    actions = {
      createGameCharacter: vi.fn(() => made),
      createGameTableMask: vi.fn(),
      createTerrain: vi.fn(),
      createTextNote: vi.fn(),
      createBlankCard: vi.fn(),
      createTrump: vi.fn(),
      createDiceSymbol: vi.fn(),
      createCoin: vi.fn(() => made),
      createRangeArea: vi.fn(),
      createSolidRangeArea: vi.fn(),
      createLightSource: vi.fn(() => made),
      createWhiteBoard: vi.fn(() => made),
      createTableAmbience: vi.fn(),
    };
    hands = {
      actions: actions as unknown as TabletopActionService,
      t,
      select: vi.fn(),
      makeManyDice: vi.fn(),
      makeDeck: vi.fn(),
      makeFloorPicture: vi.fn(),
      makeCastPlace: vi.fn(),
      editsBoard: () => true,
      makes: () => true,
    };
  });

  afterEach(() => vi.restoreAllMocks());

  it('splits the create menu into two spokes, with the one list being both in order', () => {
    const [first, second] = buildCreateObjectMenuGroups(position, hands);

    expect(first.map(nameOf)).toEqual([
      'feature.tabletop.action.createCharacter',
      'feature.tabletop.action.createMask',
      'feature.tabletop.action.createFloorPicture',
      'feature.tabletop.action.createTerrain',
      'feature.tabletop.action.createNote',
      'feature.tabletop.action.createBlankCard',
      'feature.tabletop.action.createTrump',
      'feature.tabletop.action.createDice',
    ]);
    expect(second.map(nameOf)).toEqual([
      'feature.tabletop.action.createCoin',
      'feature.tabletop.action.createRange',
      'feature.tabletop.action.createSolidRange',
      'feature.tabletop.action.createLight',
      'feature.whiteBoard.action.create',
      'feature.tabletop.action.createCastPlace',
      'feature.tabletop.action.createAmbience',
    ]);
    expect(buildCreateObjectMenu(position, hands).map(nameOf)).toEqual([...first, ...second].map(nameOf));
  });

  it('offers nothing that is part of the board to a seat that may not change it, and the rest as before', () => {
    const [first, second] = buildCreateObjectMenuGroups(position, { ...hands, editsBoard: () => false });

    expect(first.map(nameOf)).toEqual([
      'feature.tabletop.action.createCharacter',
      'feature.tabletop.action.createNote',
      'feature.tabletop.action.createBlankCard',
      'feature.tabletop.action.createTrump',
      'feature.tabletop.action.createDice',
    ]);
    expect(second.map(nameOf)).toEqual([
      'feature.tabletop.action.createCoin',
      'feature.tabletop.action.createRange',
      'feature.tabletop.action.createSolidRange',
      'feature.whiteBoard.action.create',
    ]);
  });

  it('offers only the ranges to a seat kept from making other things, and nothing to one that may make nothing', () => {
    const keptFromThings = { ...hands, makes: (making: Making) => making !== 'thing' };
    const [first, second] = buildTableCreateMenuGroups(position, keptFromThings);

    expect(first).toEqual([]);
    expect(second.map(nameOf)).toEqual([
      'feature.tabletop.action.createRange',
      'feature.tabletop.action.createSolidRange',
    ]);
    const firstLeaf = (action: ContextMenuAction): ContextMenuAction =>
      action.subActions ? firstLeaf(action.subActions[0]) : action;
    firstLeaf(second[0]).action!();
    firstLeaf(second[1]).action!();
    expect([actions['createRangeArea'], actions['createSolidRangeArea']].map((made) => made.mock.calls.length)).toEqual(
      [1, 1]
    );
    expect(buildCreateObjectMenuGroups(position, { ...hands, makes: () => false })).toEqual([[], []]);
    expect(buildTableCreateMenuGroups(position, { ...hands, makes: () => false })).toEqual([[], []]);
  });

  it('makes nothing from an entry offered before the seat came to be kept from making it', () => {
    let makes = true;
    let editsBoard = true;
    const [first, second] = createEntryGroups({
      ...hands,
      makes: (making) => making !== 'thing' || makes,
      editsBoard: () => editsBoard,
    });
    const ambience = createEntryGroups(hands)[1].find((entry) => entry.id === 'ambience')!;
    const keptAmbience = createEntryGroups({ ...hands, editsBoard: () => editsBoard })[1].find(
      (entry) => entry.id === 'ambience'
    )!;

    makes = false;
    first.find((entry) => entry.id === 'note')!.make!(position);
    expect(actions['createTextNote']).not.toHaveBeenCalled();
    const leaf = (entry: CreateEntry): CreateEntry => (entry.children ? leaf(entry.children[0]) : entry);
    leaf(second.find((entry) => entry.id === 'range')!).make!(position);
    expect(actions['createRangeArea']).toHaveBeenCalledTimes(1);

    makes = true;
    editsBoard = false;
    first.find((entry) => entry.id === 'terrain')!.make!(position);
    leaf(keptAmbience).make!(position);
    first.find((entry) => entry.id === 'note')!.make!(position);
    leaf(ambience).make!(position);
    expect(actions['createTerrain']).not.toHaveBeenCalled();
    expect(actions['createTextNote']).toHaveBeenCalledTimes(1);
    expect(actions['createTableAmbience']).toHaveBeenCalledTimes(1);
  });

  it('makes what is picked at the point, with a sound, and picks out what has a place to be worked on', () => {
    const [first, second] = buildCreateObjectMenuGroups(position, hands);

    first.find((entry) => entry.name.endsWith('createCharacter'))?.action?.();
    expect(actions['createGameCharacter']).toHaveBeenCalledWith(position);
    expect(hands.select).toHaveBeenCalledWith(made);
    expect(SoundEffect.play).toHaveBeenCalledWith(PresetSound.piecePut);

    first.find((entry) => entry.name.endsWith('createTerrain'))?.action?.();
    expect(actions['createTerrain']).toHaveBeenCalledWith(position);
    expect(hands.select).toHaveBeenCalledTimes(1);

    second.find((entry) => entry.name.endsWith('createCoin'))?.action?.();
    expect(hands.select).toHaveBeenCalledTimes(2);
  });

  it('makes a range standing up as each kind, from the shape that kind stands up from', () => {
    const [, second] = buildCreateObjectMenuGroups(position, hands);
    const solids = second.find((entry) => entry.name.endsWith('createSolidRange'))!.subActions!;

    expect(solids.map(nameOf)).toEqual([
      'feature.tabletop.action.solidRangeSphere',
      'feature.tabletop.action.solidRangeCylinder',
      'feature.tabletop.action.solidRangeCone',
      'feature.tabletop.action.solidRangeBeam',
      'feature.tabletop.action.solidRangeSquareColumn',
    ]);
    solids[0].action?.();
    expect(actions['createSolidRangeArea']).toHaveBeenCalledWith(position, 'CIRCLE', 'sphere');
    solids[2].action?.();
    expect(actions['createSolidRangeArea']).toHaveBeenCalledWith(position, 'CORN', 'cone');
    solids[4].action?.();
    expect(actions['createSolidRangeArea']).toHaveBeenCalledWith(position, 'SQUARE', 'column');
  });

  it('offers every die, then the handful asked for by count', () => {
    const [first] = buildCreateObjectMenuGroups(position, hands);
    const dice = first.find((entry) => entry.name.endsWith('createDice'))!.subActions!;

    expect(dice.length).toBeGreaterThan(1);
    expect(dice.at(-1)?.name).toBe('feature.tabletop.action.createDiceMany');

    dice[0].action?.();
    expect(actions['createDiceSymbol']).toHaveBeenCalledWith(
      position,
      expect.any(String),
      expect.anything(),
      expect.any(String)
    );

    dice.at(-1)?.action?.();
    expect(hands.makeManyDice).toHaveBeenCalledWith(position);
  });

  it('asks which picture to lay on the floor at the point, leaving the sound to the laying', () => {
    const [first] = buildCreateObjectMenuGroups(position, hands);

    first.find((entry) => entry.name.endsWith('createFloorPicture'))?.action?.();

    expect(hands.makeFloorPicture).toHaveBeenCalledWith(position);
    expect(SoundEffect.play).not.toHaveBeenCalled();
  });

  it('offers each kind of ground ambience in its group, and makes it at the point', () => {
    const [, second] = buildCreateObjectMenuGroups(position, hands);
    const groups = second.find((entry) => entry.name.endsWith('createAmbience'))!.subActions!;
    expect(groups.map((group) => group.name)).toEqual(
      GROUND_AMBIENCE_GROUPS.map((group) => `feature.ambience.groundGroup.${group}`)
    );
    const kinds = groups.flatMap((group) => group.subActions!);
    expect(kinds.map((entry) => entry.name)).toEqual(
      GROUND_AMBIENCE_KINDS.map((kind) => `feature.ambience.kind.${kind}`)
    );

    kinds[0].action?.();
    expect(actions['createTableAmbience']).toHaveBeenCalledWith(position, expect.any(String));
  });
});

describe('what the table can have made on it', () => {
  let hands: CreateMenuHands;

  beforeEach(() => {
    vi.spyOn(SoundEffect, 'play').mockImplementation(() => undefined);
    hands = {
      actions: {
        createTextNote: vi.fn(),
        createRangeArea: vi.fn(),
        createSolidRangeArea: vi.fn(),
      } as unknown as TabletopActionService,
      t,
      select: vi.fn(),
      makeManyDice: vi.fn(),
      makeDeck: vi.fn(),
      makeFloorPicture: vi.fn(),
      makeCastPlace: vi.fn(),
      editsBoard: () => true,
      makes: () => true,
    };
  });

  afterEach(() => vi.restoreAllMocks());

  /** Every entry with the ones it holds, however deep. */
  function everyEntry(entries: readonly CreateEntry[]): CreateEntry[] {
    return entries.flatMap((entry) => [entry, ...everyEntry(entry.children ?? [])]);
  }

  it('is listed once, each thing under a name of its own and with a mark to go by', () => {
    const all = everyEntry(createEntryGroups(hands).flat());

    expect(new Set(all.map((entry) => entry.id)).size).toBe(all.length);
    expect(all.every((entry) => entry.icon.length > 0 && entry.name.length > 0)).toBe(true);
    expect(
      createEntryGroups(hands)
        .flat()
        .map((entry) => entry.id)
    ).toEqual([
      'character',
      'mask',
      'floorPicture',
      'terrain',
      'note',
      'blankCard',
      'trump',
      'dice',
      'coin',
      'range',
      'solidRange',
      'light',
      'whiteBoard',
      'castPlace',
      'ambience',
      'deck',
    ]);
  });

  it('is either made at a point or holds what is, never both and never neither', () => {
    for (const entry of everyEntry(createEntryGroups(hands).flat())) {
      expect(Boolean(entry.make) !== Boolean(entry.children?.length), entry.id).toBe(true);
    }
  });

  it('says of the whiteboard and of the bench that they stand where the table puts them, and where that is', () => {
    const byItself = everyEntry(createEntryGroups(hands).flat()).filter((entry) => entry.standsByItself);

    expect(byItself.map((entry) => [entry.id, entry.standsByItself])).toEqual([
      ['whiteBoard', 'behind'],
      ['castPlace-bench', 'beside'],
    ]);
  });

  it('sets out a bench or a stage for characters, each by its own name', () => {
    const places = createEntryGroups(hands)
      .flat()
      .find((entry) => entry.id === 'castPlace')!.children!;

    expect(places.map((entry) => entry.name)).toEqual(['feature.castPlace.bench', 'feature.castPlace.stage']);

    for (const place of places) place.make!(position);
    expect(vi.mocked(hands.makeCastPlace).mock.calls).toEqual([
      ['bench', position],
      ['stage', position],
    ]);
  });

  it('gives the table’s own menu everything, a deck from the pictures under a tag last, asked for at the point', () => {
    const [first, second] = buildTableCreateMenuGroups(position, hands);
    const [, entries] = createEntryGroups(hands);

    expect([...first, ...second].map(nameOf)).toEqual(
      createEntryGroups(hands)
        .flat()
        .map((entry) => entry.name)
    );
    expect(second.at(-1)?.name).toBe('feature.tabletop.action.createDeck');
    second.at(-1)?.action?.();
    expect(hands.makeDeck).toHaveBeenCalledWith(position);
    expect(entries.at(-1)?.tableOnly).toBe(true);
  });

  it('gives the menus of the objects on the table the same without what is the table’s alone', () => {
    const table = buildTableCreateMenuGroups(position, hands).flat().map(nameOf);
    const objects = buildCreateObjectMenu(position, hands).map(nameOf);

    expect(objects).toEqual(table.filter((name) => name !== 'feature.tabletop.action.createDeck'));
  });

  it('makes a thing the same way from an entry as from the menu drawn from it', () => {
    const note = createEntryGroups(hands)
      .flat()
      .find((entry) => entry.id === 'note')!;
    const at = { x: 7, y: 8, z: 9 };

    note.make?.(at);

    expect(hands.actions.createTextNote).toHaveBeenCalledWith(at);
    expect(SoundEffect.play).toHaveBeenCalledWith(PresetSound.cardPut);
  });
});

describe('buildGatherPartyMenu', () => {
  const parties: Party[] = [];

  function party(name: string): Party {
    const made = new Party();
    made.name = name;
    made.initialize();
    parties.push(made);
    return made;
  }

  function handsWith(members: ReadonlyMap<Party, readonly boolean[]>, isGameMaster = true): GatherPartyHands {
    return {
      isGameMaster,
      parties: [...members.keys()],
      membersOf: (party) => (members.get(party) ?? []).map((isVisibleOnTable) => ({ isVisibleOnTable })),
      gather: vi.fn<GatherPartyHands['gather']>(),
      t,
    };
  }

  afterEach(() => {
    for (const made of parties.splice(0)) made.destroy();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.delete(object, false);
    ObjectStore.instance.clearDeleteHistory();
  });

  it('is the master alone who may gather, and only where there is a party', () => {
    const members = new Map([[party('冒険者'), [true]]]);

    expect(buildGatherPartyMenu(handsWith(members, false))).toEqual([]);
    expect(buildGatherPartyMenu(handsWith(new Map()))).toEqual([]);
  });

  it('names each party, and shows one that has lost its members without letting it be picked', () => {
    const members = new Map([
      [party('冒険者'), [true, true]],
      [party(''), []],
    ]);

    const [entry] = buildGatherPartyMenu(handsWith(members));

    expect(entry.name).toBe('feature.gmTools.party.gather');
    expect(entry.subActions?.map((action) => [action.name, action.enabled ?? true])).toEqual([
      ['冒険者', true],
      ['common.party.unnamed', false],
    ]);
  });

  it('offers a party with members put away twice, by how many each would move', () => {
    const away = party('斥候');
    const members = new Map([[away, [true, false, false]]]);
    const hands = handsWith(members);

    const entries = buildGatherPartyMenu(hands)[0].subActions!;

    expect(entries.map(nameOf)).toEqual([
      'feature.gmTools.party.gatherOnTable(斥候,1)',
      'feature.gmTools.party.gatherWithAway(斥候,2)',
    ]);
    entries[0].action?.();
    expect(hands.gather).toHaveBeenLastCalledWith(away, false);
    entries[1].action?.();
    expect(hands.gather).toHaveBeenLastCalledWith(away, true);
  });

  it('offers a party with everyone put away only as all of them', () => {
    const members = new Map([[party('留守'), [false]]]);

    const entries = buildGatherPartyMenu(handsWith(members))[0].subActions!;

    expect(entries.map(nameOf)).toEqual(['feature.gmTools.party.gatherWithAway(留守,1)']);
  });
});
