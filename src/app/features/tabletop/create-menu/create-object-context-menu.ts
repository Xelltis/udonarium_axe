import { TranslateFn } from '@axe/application/i18n/translate.token';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import {
  getDiceMenuItems,
  getRangeMenuEntries,
  getSolidRangeMenuItems,
  RangeMenuItem,
} from '@axe/application/tabletop/tabletop-action-helpers';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { GROUND_AMBIENCE_KINDS } from '@axe/domain/effect/ambience/ambience-kind';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { Party } from '@axe/domain/party/party';

/** The table's create menu at a point, as the menus of the objects standing on the table offer it. */
export interface CreateObjectMenu {
  menuAt(position: PointerCoordinate): ContextMenuAction[];
}

/** What the create menu makes things with, and what follows a pick. */
export interface CreateMenuHands {
  readonly actions: TabletopActionService;
  readonly t: TranslateFn;
  /** Picks out what was just made, so it can be worked on at once. */
  readonly select: (made: { identifier: string; aliasName: string }) => void;
  /** Asks which die and how many, then makes them. */
  readonly makeManyDice: (position: PointerCoordinate) => void;
  /** Asks which pictures to make a deck of, then makes it. */
  readonly makeDeck: (position: PointerCoordinate) => void;
  /** Asks which picture to lay on the floor, then lays it with its middle at the point. */
  readonly makeFloorPicture: (position: PointerCoordinate) => void;
  /**
   * Whether this seat may change the board (`RolePermissionService.canEditBoard`), without which what
   * is part of it is not offered to make.
   */
  readonly editsBoard: () => boolean;
  /**
   * Whether this seat may make things on the table (`RolePermissionService.canMake`), without which
   * nothing is offered to make.
   */
  readonly makesThings: () => boolean;
}

/**
 * One thing the table can have made on it: what it is called, the mark it goes by, and how it is
 * made at a point; or a kind that holds several of them.
 *
 * The table's right-click menu and the dock of things to place are both drawn from these, so that
 * what one offers the other offers, made the same way.
 */
export interface CreateEntry {
  /** Tells it apart from the others, and is what the tests and the light on a place find it by. */
  readonly id: string;
  readonly icon: string;
  readonly name: string;
  /** Makes it at a point of the table; absent for a kind that only holds others. */
  readonly make?: (position: PointerCoordinate) => void;
  readonly children?: readonly CreateEntry[];
  /** Whether it stands where the table puts it rather than at the point it is made at. */
  readonly standsByItself?: boolean;
  /** Whether only the table's own menu offers it, and not the menus of the objects standing on it. */
  readonly tableOnly?: boolean;
  /** Whether what it makes is part of the board, which is offered only to a seat that may change the board. */
  readonly board?: boolean;
}

/**
 * Everything the table can have made on it, in two halves, less what is part of the board where this
 * seat may not change it (`CreateMenuHands.editsBoard`): the masks, the terrain, the pictures laid on
 * the floor, the lights and the ambience. Nothing where this seat may not make things at all
 * (`CreateMenuHands.makesThings`). Each entry makes only while it would still be offered, as a thing
 * taken up from the dock is put down later, and a menu opened before the room changed is picked from
 * after.
 *
 * The halves let the table's rotating menu spread the create items over two spokes instead of
 * piling them all onto one group; everything else takes them as one list.
 */
export function createEntryGroups(hands: CreateMenuHands): [CreateEntry[], CreateEntry[]] {
  if (!hands.makesThings()) return [[], []];
  const editsBoard = hands.editsBoard();
  const offered = (entries: CreateEntry[]) =>
    entries.filter((entry) => editsBoard || !entry.board).map((entry) => madeWhileOffered(entry, hands));
  const [first, second] = everyCreateEntry(hands);
  return [offered(first), offered(second)];
}

/**
 * An entry, and what it holds, making only while this seat may still make it when it is made: may make
 * things, and may change the board where it is part of the board, as the entry it is under may be.
 */
function madeWhileOffered(entry: CreateEntry, hands: CreateMenuHands, board = entry.board === true): CreateEntry {
  const make = entry.make;
  const offered = () => hands.makesThings() && (!board || hands.editsBoard());
  return {
    ...entry,
    ...(make ? { make: (position: PointerCoordinate) => (offered() ? make(position) : undefined) } : {}),
    ...(entry.children
      ? { children: entry.children.map((child) => madeWhileOffered(child, hands, board || child.board === true)) }
      : {}),
  };
}

/** Everything the table can have made on it, in its two halves, whoever is asking. */
function everyCreateEntry(hands: CreateMenuHands): [CreateEntry[], CreateEntry[]] {
  const { actions, t, select } = hands;
  const made = (
    id: string,
    icon: string,
    name: string,
    sound: string,
    make: (position: PointerCoordinate) => unknown
  ): CreateEntry => ({
    id,
    icon,
    name: t(name),
    make: (position) => {
      make(position);
      SoundEffect.play(sound);
    },
  });
  const madeAndPicked = (
    id: string,
    icon: string,
    name: string,
    sound: string,
    make: (position: PointerCoordinate) => { identifier: string; aliasName: string }
  ) => made(id, icon, name, sound, (position) => select(make(position)));
  return [
    [
      madeAndPicked('character', 'person_add', 'feature.tabletop.action.createCharacter', PresetSound.piecePut, (at) =>
        actions.createGameCharacter(at)
      ),
      {
        ...made('mask', 'texture', 'feature.tabletop.action.createMask', PresetSound.cardPut, (at) =>
          actions.createGameTableMask(at)
        ),
        board: true,
      },
      {
        id: 'floorPicture',
        icon: 'wallpaper',
        name: t('feature.tabletop.action.createFloorPicture'),
        make: (position) => hands.makeFloorPicture(position),
        board: true,
      },
      {
        ...made('terrain', 'terrain', 'feature.tabletop.action.createTerrain', PresetSound.blockPut, (at) =>
          actions.createTerrain(at)
        ),
        board: true,
      },
      made('note', 'sticky_note_2', 'feature.tabletop.action.createNote', PresetSound.cardPut, (at) =>
        actions.createTextNote(at)
      ),
      made('blankCard', 'crop_portrait', 'feature.tabletop.action.createBlankCard', PresetSound.cardPut, (at) =>
        actions.createBlankCard(at)
      ),
      made('trump', 'style', 'feature.tabletop.action.createTrump', PresetSound.cardPut, (at) =>
        actions.createTrump(at)
      ),
      diceEntry(hands),
    ],
    [
      madeAndPicked('coin', 'paid', 'feature.tabletop.action.createCoin', PresetSound.dicePut, (at) =>
        actions.createCoin(at)
      ),
      rangeEntry(hands),
      solidRangeEntry(hands),
      {
        ...madeAndPicked('light', 'lightbulb', 'feature.tabletop.action.createLight', PresetSound.cardPut, (at) =>
          actions.createLightSource(at)
        ),
        board: true,
      },
      {
        ...madeAndPicked('whiteBoard', 'draw', 'feature.whiteBoard.action.create', PresetSound.cardPut, (at) =>
          actions.createWhiteBoard(at)
        ),
        standsByItself: true,
      },
      {
        id: 'ambience',
        icon: 'water_drop',
        name: t('feature.tabletop.action.createAmbience'),
        board: true,
        children: GROUND_AMBIENCE_KINDS.map((kind) =>
          made(`ambience-${kind}`, 'water_drop', `feature.ambience.kind.${kind}`, PresetSound.cardPut, (at) =>
            actions.createTableAmbience(at, kind)
          )
        ),
      },
      {
        id: 'deck',
        icon: 'collections_bookmark',
        name: t('feature.tabletop.action.createDeck'),
        make: (position) => hands.makeDeck(position),
        tableOnly: true,
      },
    ],
  ];
}

/** An entry as the right-click menu offers it at a point: made there when picked, or opening what it holds. */
export function createMenuActionOf(entry: CreateEntry, position: PointerCoordinate): ContextMenuAction {
  if (entry.children) {
    return {
      name: entry.name,
      action: undefined,
      subActions: entry.children.map((child) => createMenuActionOf(child, position)),
    };
  }
  return { name: entry.name, action: () => entry.make?.(position) };
}

/**
 * The create menu at a point as the table's own menu offers it, in its two halves: everything the
 * table can have made on it.
 */
export function buildTableCreateMenuGroups(
  position: PointerCoordinate,
  hands: CreateMenuHands
): [ContextMenuAction[], ContextMenuAction[]] {
  const [first, second] = createEntryGroups(hands);
  return [
    first.map((entry) => createMenuActionOf(entry, position)),
    second.map((entry) => createMenuActionOf(entry, position)),
  ];
}

/**
 * The create menu at a point as the menus of the objects standing on the table offer it, in its two
 * halves: what the table's own menu offers, without what is the table's alone.
 */
export function buildCreateObjectMenuGroups(
  position: PointerCoordinate,
  hands: CreateMenuHands
): [ContextMenuAction[], ContextMenuAction[]] {
  const [first, second] = createEntryGroups(hands);
  const offered = (entries: CreateEntry[]) =>
    entries.filter((entry) => !entry.tableOnly).map((entry) => createMenuActionOf(entry, position));
  return [offered(first), offered(second)];
}

/** Everything the menus of the objects standing on the table offer to make at a point, as one list. */
export function buildCreateObjectMenu(position: PointerCoordinate, hands: CreateMenuHands): ContextMenuAction[] {
  return buildCreateObjectMenuGroups(position, hands).flat();
}

function diceEntry({ actions, t, makeManyDice }: CreateMenuHands): CreateEntry {
  const children: CreateEntry[] = getDiceMenuItems().map((item, index) => ({
    id: `dice-${index}`,
    icon: 'casino',
    name: item.menuName,
    make: (position) => {
      actions.createDiceSymbol(position, item.diceName, item.type, item.imagePathPrefix);
      SoundEffect.play(PresetSound.dicePut);
    },
  }));
  children.push({
    id: 'dice-many',
    icon: 'casino',
    name: t('feature.tabletop.action.createDiceMany'),
    make: (position) => makeManyDice(position),
  });
  return { id: 'dice', icon: 'casino', name: t('feature.tabletop.action.createDice'), children };
}

function rangeEntry({ actions, t }: CreateMenuHands): CreateEntry {
  const make = (item: RangeMenuItem): CreateEntry => ({
    id: `range-${item.typeName}`,
    icon: 'radar',
    name: t(item.menuName),
    make: (position) => {
      actions.createRangeArea(position, item.typeName);
      SoundEffect.play(PresetSound.dicePut);
    },
  });
  return {
    id: 'range',
    icon: 'radar',
    name: t('feature.tabletop.action.createRange'),
    children: getRangeMenuEntries().map((entry) =>
      entry.variants
        ? {
            id: `range-family-${entry.variants[0].typeName}`,
            icon: 'radar',
            name: t(entry.menuName),
            children: entry.variants.map(make),
          }
        : make(entry)
    ),
  };
}

function solidRangeEntry({ actions, t }: CreateMenuHands): CreateEntry {
  return {
    id: 'solidRange',
    icon: 'blur_circular',
    name: t('feature.tabletop.action.createSolidRange'),
    children: getSolidRangeMenuItems().map((item) => ({
      id: `solidRange-${item.typeName}-${item.kind}`,
      icon: 'blur_circular',
      name: t(item.menuName),
      make: (position) => {
        actions.createSolidRangeArea(position, item.typeName, item.kind);
        SoundEffect.play(PresetSound.dicePut);
      },
    })),
  };
}

/** What gathering a party on one spot is offered from. */
export interface GatherPartyHands {
  readonly isGameMaster: boolean;
  readonly parties: readonly Party[];
  readonly membersOf: (party: Party) => readonly { readonly isVisibleOnTable: boolean }[];
  readonly gather: (party: Party, bringInAway: boolean) => void;
  readonly t: TranslateFn;
}

/**
 * Gathering a party on one spot, which is the master's to offer.
 *
 * A room may keep several parties - the players, and whoever is travelling with them - so each
 * is named and picked in turn rather than the table guessing which one was meant. A party
 * nobody belongs to is shown and cannot be picked, since a party that has lost its members
 * should say so rather than going quiet.
 */
export function buildGatherPartyMenu(hands: GatherPartyHands): ContextMenuAction[] {
  if (!hands.isGameMaster || hands.parties.length === 0) return [];
  return [
    {
      name: hands.t('feature.gmTools.party.gather'),
      action: undefined,
      subActions: hands.parties.flatMap((party) => gatherOnePartyMenu(party, hands)),
    },
  ];
}

/**
 * What a party is offered as, which is one entry unless some of it is off the table.
 *
 * A party with members put away is offered twice - the ones on the table, and all of them -
 * rather than asked about after the fact. The entry says how many it will move, so which of
 * the two was wanted is read before it is picked instead of in a dialogue afterwards.
 */
function gatherOnePartyMenu(party: Party, { membersOf, gather, t }: GatherPartyHands): ContextMenuAction[] {
  const name = party.name.length ? party.name : t('common.party.unnamed');
  const members = membersOf(party);
  if (members.length === 0) return [{ name, enabled: false }];

  const away = members.filter((member) => !member.isVisibleOnTable).length;
  const here = members.length - away;
  const entries: ContextMenuAction[] = [];
  if (here > 0) {
    entries.push({
      name: away > 0 ? t('feature.gmTools.party.gatherOnTable', { name, count: here }) : name,
      action: () => gather(party, false),
    });
  }
  if (away > 0) {
    entries.push({
      name: t('feature.gmTools.party.gatherWithAway', { name, count: away }),
      action: () => gather(party, true),
    });
  }
  return entries;
}
