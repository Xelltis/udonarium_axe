import { ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import {
  buildMultiSelectionContextMenu,
  tryBuildMultiSelectionContextMenu,
} from '@axe/application/ui/multi-selection-context-menu';
import { type PictureEffectChanger } from '@axe/application/ui/picture-effect-context-menu';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PICTURE_EFFECT_PRESETS } from '@axe/domain/character/picture-effect';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FloorPicture, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { beMyself } from '@axe/testing/peer-context-stub';

const t = ((key: string, params?: Record<string, unknown>) => {
  if (params?.count != null) return `${key}(${params.count})`;
  return key;
}) as Parameters<typeof buildMultiSelectionContextMenu>[1]['t'];
/** A seat that may handle everything selected, as every seat but a guest may while the room keeps nobody back. */
const handlesAll = () => true;

function makeObj(id: string, opts: { isLock?: boolean } = {}): TabletopObject {
  const cloneCalls = { x: 0, y: 0 };
  const obj: Record<string, unknown> = {
    identifier: id,
    aliasName: 'character',
    isLock: opts.isLock ?? false,
    location: { name: 'table', x: 100, y: 100 },
    setLocation(_n: string) {
      this.lastSetLocation = _n;
    },
    update() {
      this.updateCalls = ((this.updateCalls as number | undefined) ?? 0) + 1;
    },
    clone(): unknown {
      const newId = `${id}-clone`;
      cloneCalls.x += 1;
      const inner: Record<string, unknown> = {
        identifier: newId,
        aliasName: 'character',
        location: { name: 'table', x: (obj.location as { x: number }).x, y: (obj.location as { y: number }).y },
      };
      inner.update = () => {
        inner.updateCalls = ((inner.updateCalls as number | undefined) ?? 0) + 1;
      };
      return inner;
    },
  };
  return obj as unknown as TabletopObject;
}

/**
 * Stands in for a piece's copy, which is made through its XML: happy-dom refuses the dotted attribute
 * names a piece is written with, so the copy is made by hand of what the test reads.
 */
function copiedByHand(piece: GameCharacter): void {
  vi.spyOn(piece, 'clone').mockImplementation(() => {
    const copy = GameCharacter.create(piece.name, 1, '');
    copy.ridingOn = piece.ridingOn;
    copy.rideSeat = piece.rideSeat;
    copy.location.name = piece.location.name;
    copy.location.x = piece.location.x;
    copy.location.y = piece.location.y;
    return copy as never;
  });
}

/** The entry of a menu named by a key. */
function entryNamed(menu: readonly ContextMenuAction[], key: string): ContextMenuAction {
  return menu.find((entry) => entry.name === key)!;
}

const copyAllOf = (menu: readonly ContextMenuAction[]) => entryNamed(menu, 'feature.tabletop.selection.copyAll');
const putAwayOf = (menu: readonly ContextMenuAction[]) =>
  entryNamed(menu, 'feature.character.contextMenu.putAwayGroup').subActions!;
const graveyardOf = (menu: readonly ContextMenuAction[]) =>
  entryNamed(putAwayOf(menu), 'feature.character.contextMenu.moveGraveyard');

describe('buildMultiSelectionContextMenu', () => {
  it('offers list, putting away, copy all and clear', () => {
    const selection = new SelectionSignalService();
    const objs = [makeObj('a'), makeObj('b'), makeObj('c')];
    selection.replaceSelection(['a', 'b', 'c']);
    const menu = buildMultiSelectionContextMenu(objs, {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
    });

    expect(menu[0].name).toContain('countLabel(3)');
    expect(menu[1]).toBe(ContextMenuSeparator);
    expect((menu[2] as ContextMenuAction).name).toBe('feature.character.contextMenu.putAwayGroup');
    expect((menu[3] as ContextMenuAction).name).toContain('copyAll');
    expect(menu[4]).toBe(ContextMenuSeparator);
    expect((menu[5] as ContextMenuAction).name).toContain('clear');
  });

  it('copies and puts away only what the seat may handle, and offers neither where it may handle none', () => {
    const selection = new SelectionSignalService();
    const mine = makeObj('mine');
    const theirs = makeObj('theirs');
    selection.replaceSelection(['mine', 'theirs']);
    const mayHandle = (object: TabletopObject) => object === mine;
    const deps = { t, selectionSignalService: selection, gridSize: 50, mayHandle };
    const putIn = (object: TabletopObject) => (object as unknown as { lastSetLocation?: string }).lastSetLocation;

    copyAllOf(buildMultiSelectionContextMenu([mine, theirs], deps)).action?.();
    expect([...selection.selectedObjects()]).toEqual(['mine-clone']);
    graveyardOf(buildMultiSelectionContextMenu([mine, theirs], deps)).action?.();
    expect([putIn(mine), putIn(theirs)]).toEqual(['graveyard', undefined]);

    const none = buildMultiSelectionContextMenu([theirs, makeObj('also-theirs')], deps);
    expect(none.map((entry) => entry.name)).toEqual([
      'feature.tabletop.selection.countLabel(2)',
      '',
      'feature.tabletop.selection.clear',
    ]);
  });

  it('clears the selection from the clear action', () => {
    const selection = new SelectionSignalService();
    selection.replaceSelection(['a', 'b']);
    const menu = buildMultiSelectionContextMenu([makeObj('a'), makeObj('b')], {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
    });
    const clearAction = menu[5] as ContextMenuAction;
    clearAction.action?.();
    expect(selection.selectionSize()).toBe(0);
  });

  it('hangs every copy on whatever the original hung from', () => {
    const table = { appendChild: vi.fn() };
    const one = makeObj('a');
    (one as unknown as { parent: unknown }).parent = table;
    const selection = new SelectionSignalService();
    selection.replaceSelection(['a']);
    const menu = buildMultiSelectionContextMenu([one], {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
    });

    copyAllOf(menu).action?.();

    expect(table.appendChild).toHaveBeenCalledTimes(1);
    expect((table.appendChild.mock.calls[0][0] as { identifier: string }).identifier).toBe('a-clone');
  });

  it('copies a body picked with its part once, the part coming with the body rather than onto it again', () => {
    const body = GameCharacter.create('竜', 3, '');
    body.setLocation('table');
    const arm = GameCharacter.create('腕', 1, '');
    arm.ridingOn = body.identifier;
    arm.rideSeat = 'part';
    arm.setLocation('table');
    copiedByHand(body);
    copiedByHand(arm);
    const selection = new SelectionSignalService();
    selection.replaceSelection([body.identifier, arm.identifier]);
    const menu = buildMultiSelectionContextMenu([body, arm], {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
    });

    copyAllOf(menu).action?.();

    const pieces = ObjectStore.instance.getObjects(GameCharacter);
    const bodyCopy = pieces.find((piece) => piece !== body && !piece.isWrittenAsPart)!;
    expect(pieces.filter((piece) => piece.ridingOn === body.identifier)).toEqual([arm]);
    expect(pieces.filter((piece) => piece.ridingOn === bodyCopy.identifier)).toHaveLength(1);
    for (const piece of pieces) ObjectStore.instance.delete(piece, false);
    ObjectStore.instance.clearDeleteHistory();
  });

  it('leaves locked objects out of copy all and move all', () => {
    const selection = new SelectionSignalService();
    const a = makeObj('a');
    const b = makeObj('b', { isLock: true });
    selection.replaceSelection(['a', 'b']);
    const menu = buildMultiSelectionContextMenu([a, b], {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
    });
    const moveAll = graveyardOf(menu);
    moveAll.action?.();
    expect((a as unknown as { lastSetLocation?: string }).lastSetLocation).toBe('graveyard');
    expect((b as unknown as { lastSetLocation?: string }).lastSetLocation).toBeUndefined();
  });

  describe('putting the selection away', () => {
    const made: GameCharacter[] = [];
    afterEach(() => {
      for (const piece of made.splice(0)) piece.destroy();
    });

    function onTable(name: string, isLock = false): GameCharacter {
      const piece = GameCharacter.create(name, 1, '');
      piece.setLocation('table');
      piece.isLock = isLock;
      made.push(piece);
      return piece;
    }

    function menuFor(objects: TabletopObject[], selection: SelectionSignalService): ContextMenuAction[] {
      selection.replaceSelection(objects.map((object) => object.identifier));
      return buildMultiSelectionContextMenu(objects, {
        t,
        selectionSignalService: selection,
        gridSize: 50,
        mayHandle: handlesAll,
      });
    }

    it('gathers the shared inventory, this seat’s own and the graveyard under one entry, as a piece’s menu does', () => {
      const menu = menuFor([onTable('戦士'), makeObj('memo')], new SelectionSignalService());

      expect(putAwayOf(menu).map((entry) => entry.name)).toEqual([
        'feature.character.contextMenu.moveCommon',
        'feature.character.contextMenu.movePersonal',
        'feature.character.contextMenu.moveGraveyard',
      ]);
    });

    it('puts the characters it may move into an inventory, leaving the rest and a locked one, and clears the selection', () => {
      beMyself('peer-me');
      const selection = new SelectionSignalService();
      const warrior = onTable('戦士');
      const thief = onTable('盗賊');
      const locked = onTable('像', true);
      const memo = makeObj('memo');

      entryNamed(putAwayOf(menuFor([warrior, locked, memo], selection)), 'feature.character.contextMenu.moveCommon')
        .action!();
      expect([warrior.location.name, locked.location.name, selection.selectionSize()]).toEqual(['common', 'table', 0]);
      expect((memo as unknown as { lastSetLocation?: string }).lastSetLocation).toBeUndefined();

      entryNamed(putAwayOf(menuFor([thief, memo], selection)), 'feature.character.contextMenu.movePersonal').action!();
      expect(thief.location.name).toBe('peer-me-peer');
    });

    it('offers no inventory where no character among the selection may be moved', () => {
      const menu = menuFor([onTable('像', true), makeObj('memo')], new SelectionSignalService());

      expect(putAwayOf(menu).map((entry) => entry.name)).toEqual(['feature.character.contextMenu.moveGraveyard']);
    });
  });

  it('offers the groups given for the things selected, after the effects on pictures and before putting away', () => {
    const selection = new SelectionSignalService();
    const objs = [makeObj('a'), makeObj('b')];
    const groups = vi.fn(() => [{ name: '表示と扱い', action: undefined, subActions: [] }]);

    const menu = buildMultiSelectionContextMenu(objs, {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
      groups,
    });

    expect(groups).toHaveBeenCalledWith(objs);
    expect(menu.map((entry) => entry.name).slice(2, 5)).toEqual([
      '表示と扱い',
      '',
      'feature.character.contextMenu.putAwayGroup',
    ]);
  });

  describe('a picture laid on the floor among the selection', () => {
    let table: GameTable;

    beforeEach(() => {
      table = new GameTable();
      table.initialize();
    });

    afterEach(() => table.destroy());

    /** A picture on the table, copied by hand as a piece is: happy-dom refuses the dotted names a copy is made through. */
    function laidOnTable(name: string): FloorPicture {
      const picture = FloorPicture.create(name, 'map', 2, 2);
      table.appendChild(picture);
      vi.spyOn(picture, 'clone').mockImplementation(() => FloorPicture.create(name, 'map', 2, 2) as never);
      return picture;
    }

    it('stays where it lies as the rest go to the graveyard', () => {
      const picture = laidOnTable('地図');
      const piece = makeObj('a');
      const selection = new SelectionSignalService();
      selection.replaceSelection([picture.identifier, 'a']);
      const menu = buildMultiSelectionContextMenu([picture, piece], {
        t,
        selectionSignalService: selection,
        gridSize: 50,
        mayHandle: handlesAll,
      });

      graveyardOf(menu).action?.();

      expect(picture.location.name).toBe('table');
      expect((piece as unknown as { lastSetLocation?: string }).lastSetLocation).toBe('graveyard');
    });

    it('is copied while its table has room for one more, and not once the table holds as many as it may', () => {
      const picture = laidOnTable('地図');
      for (let more = 1; more < MAX_FLOOR_PICTURES - 1; more++)
        table.appendChild(FloorPicture.create('敷物', 'rug', 1, 1));
      const selection = new SelectionSignalService();
      selection.replaceSelection([picture.identifier]);
      const copyAll = () =>
        copyAllOf(
          buildMultiSelectionContextMenu([picture], {
            t,
            selectionSignalService: selection,
            gridSize: 50,
            mayHandle: handlesAll,
          })
        ).action?.();

      copyAll();
      expect(table.floorPictures).toHaveLength(MAX_FLOOR_PICTURES);

      copyAll();
      expect(table.floorPictures).toHaveLength(MAX_FLOOR_PICTURES);
    });

    it('copies several one after another while their table has room, and says once that the rest were left out', () => {
      const pictures = [laidOnTable('東'), laidOnTable('西'), laidOnTable('南')];
      while (table.floorPictures.length < MAX_FLOOR_PICTURES - 1)
        table.appendChild(FloorPicture.create('敷物', 'rug', 1, 1));
      const piece = makeObj('a');
      const selection = new SelectionSignalService();
      selection.replaceSelection([...pictures.map((picture) => picture.identifier), 'a']);
      const full = vi.fn();
      const menu = buildMultiSelectionContextMenu([...pictures, piece], {
        t,
        selectionSignalService: selection,
        gridSize: 50,
        mayHandle: handlesAll,
        tellNoRoomForFloorPictures: full,
      });

      copyAllOf(menu).action?.();

      expect(table.floorPictures).toHaveLength(MAX_FLOOR_PICTURES);
      expect(selection.selectedObjects().has('a-clone')).toBe(true);
      expect(full).toHaveBeenCalledTimes(1);
    });
  });
});

describe('the dice among a selection', () => {
  const created: DiceSymbol[] = [];

  function makeDie(name: string): TabletopObject {
    const die = DiceSymbol.create(name, DiceType.D6, 1);
    die.location.name = 'table';
    created.push(die);
    return die as unknown as TabletopObject;
  }

  afterEach(() => {
    for (const die of created.splice(0)) die.destroy();
  });

  const owners = [{ identifier: 'goblin', name: 'ゴブリンA' }];

  it('offers to throw them together', () => {
    const selection = new SelectionSignalService();
    const menu = buildMultiSelectionContextMenu([makeDie('a'), makeDie('b')], {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
      rollDice: () => undefined,
    });

    expect(menu.map((entry) => (entry as ContextMenuAction).name)).toContain(
      'feature.tabletop.selection.rollAllDice(2)'
    );
  });

  it('offers to put them away into a piece', () => {
    const selection = new SelectionSignalService();
    const menu = buildMultiSelectionContextMenu([makeDie('a'), makeDie('b')], {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
      diceOwners: owners,
      storeDice: () => undefined,
    });
    const away = menu.find(
      (entry) => (entry as ContextMenuAction).name === 'feature.tabletop.selection.storeAllDice(2)'
    ) as ContextMenuAction;

    expect(away.subActions?.map((entry) => entry.name)).toEqual(['ゴブリンA']);
  });

  it('puts every one of them away into the piece that was chosen', () => {
    const selection = new SelectionSignalService();
    const stored: { count: number; owner: string }[] = [];
    const menu = buildMultiSelectionContextMenu([makeDie('a'), makeDie('b')], {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
      diceOwners: owners,
      storeDice: (dice, owner) => stored.push({ count: dice.length, owner }),
    });

    const away = menu.find(
      (entry) => (entry as ContextMenuAction).name === 'feature.tabletop.selection.storeAllDice(2)'
    ) as ContextMenuAction;
    away.subActions?.[0].action?.();

    expect(stored).toEqual([{ count: 2, owner: 'goblin' }]);
  });

  it('throws and puts away a die another seat keeps for the game master alone, as its own menu rolls it', () => {
    beMyself('me');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.userId = 'me';
    const theirs = makeDie('theirs');
    (theirs as unknown as DiceSymbol).owner = 'somebody-else';
    const menuFor = (role: PeerRole) => {
      PeerCursor.myCursor.role = role;
      return buildMultiSelectionContextMenu([makeDie('a'), theirs], {
        t,
        selectionSignalService: new SelectionSignalService(),
        gridSize: 50,
        mayHandle: handlesAll,
        rollDice: () => undefined,
        diceOwners: owners,
        storeDice: () => undefined,
      }).map((entry) => (entry as ContextMenuAction).name);
    };

    try {
      expect(menuFor(PeerRole.Player)).toEqual(
        expect.arrayContaining([
          'feature.tabletop.selection.rollAllDice(1)',
          'feature.tabletop.selection.storeAllDice(1)',
        ])
      );
      expect(menuFor(PeerRole.GameMaster)).toEqual(
        expect.arrayContaining([
          'feature.tabletop.selection.rollAllDice(2)',
          'feature.tabletop.selection.storeAllDice(2)',
        ])
      );
    } finally {
      PeerCursor.myCursor = null!;
    }
  });

  it('offers neither where the selection holds no dice', () => {
    const selection = new SelectionSignalService();
    const menu = buildMultiSelectionContextMenu([makeObj('a')], {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
      rollDice: () => undefined,
      diceOwners: owners,
      storeDice: () => undefined,
    });
    const names = menu.map((entry) => (entry as ContextMenuAction).name);

    expect(names).not.toContain('feature.tabletop.selection.rollAllDice(1)');
    expect(names).not.toContain('feature.tabletop.selection.storeAllDice(1)');
  });

  it('offers no destination with no pieces to put them into', () => {
    const selection = new SelectionSignalService();
    const menu = buildMultiSelectionContextMenu([makeDie('a')], {
      t,
      selectionSignalService: selection,
      gridSize: 50,
      mayHandle: handlesAll,
      storeDice: () => undefined,
    });

    expect(menu.map((entry) => (entry as ContextMenuAction).name)).not.toContain(
      'feature.tabletop.selection.storeAllDice(1)'
    );
  });
});

describe('the effects on the pictures of the characters among a selection', () => {
  const created: GameCharacter[] = [];
  const PICTURE_EFFECTS = 'feature.character.pictureEffect.menu';

  function character(name: string, pictureEffects = ''): GameCharacter {
    const made = GameCharacter.create(name, 1, '');
    made.pictureEffects = pictureEffects;
    created.push(made);
    return made;
  }

  /** A changer that lets the pieces given be changed, writing a state's code and taking every effect off as the service does. */
  function changer(mayChange: (piece: GameCharacter) => boolean): PictureEffectChanger {
    return {
      mayChange,
      applyPreset: (piece, preset) => {
        piece.pictureEffects = PICTURE_EFFECT_PRESETS.find((one) => one.id === preset)!.code;
      },
      clear: (piece) => (piece.pictureEffects = ''),
    };
  }

  function menuOf(objects: TabletopObject[], pictureEffects?: PictureEffectChanger): ContextMenuAction[] {
    return buildMultiSelectionContextMenu(objects, {
      t,
      selectionSignalService: new SelectionSignalService(),
      gridSize: 50,
      mayHandle: handlesAll,
      pictureEffects,
    });
  }

  const entryOf = (menu: ContextMenuAction[], name: string) =>
    menu.find((entry) => (entry as ContextMenuAction).name === name) as ContextMenuAction | undefined;

  afterEach(() => {
    for (const one of created.splice(0)) one.destroy();
  });

  it('lays a state on every character that may be changed, passing over the rest and what is no character', () => {
    const [hero, part, villain] = [character('勇者'), character('頭'), character('魔王', 'color:mono')];
    const menu = menuOf(
      [hero, part, villain, makeObj('a')].map((one) => one as unknown as TabletopObject),
      changer((one) => one !== part)
    );

    entryOf(entryOf(menu, PICTURE_EFFECTS)!.subActions!, 'feature.character.pictureEffect.preset.poison')!.action!();

    expect([hero, part, villain].map((one) => one.pictureEffects)).toEqual([
      'blink:flash/green',
      '',
      'blink:flash/green',
    ]);
  });

  it('takes the effects off every character that may be changed', () => {
    const [hero, kept] = [character('勇者', 'glow:yellow'), character('他人のコマ', 'motion:sway')];
    const menu = menuOf(
      [hero, kept] as unknown as TabletopObject[],
      changer((one) => one === hero)
    );

    entryOf(entryOf(menu, PICTURE_EFFECTS)!.subActions!, 'feature.character.pictureEffect.clear')!.action!();

    expect([hero.pictureEffects, kept.pictureEffects]).toEqual(['', 'motion:sway']);
  });

  it('offers it apart from the rest of the menu, and before copying the selection', () => {
    const names = menuOf(
      [character('勇者'), character('魔王')] as unknown as TabletopObject[],
      changer(() => true)
    ).map((entry) => (entry as ContextMenuAction).name);

    expect(names.indexOf(PICTURE_EFFECTS)).toBeGreaterThan(-1);
    expect(names.indexOf(PICTURE_EFFECTS)).toBeLessThan(names.indexOf('feature.tabletop.selection.copyAll'));
  });

  it('offers nothing where no character among them may be changed, none is among them, or they are not offered', () => {
    const pieces = [character('勇者'), character('魔王')] as unknown as TabletopObject[];
    const names = (menu: ContextMenuAction[]) => menu.map((entry) => (entry as ContextMenuAction).name);

    expect(
      names(
        menuOf(
          pieces,
          changer(() => false)
        )
      )
    ).not.toContain(PICTURE_EFFECTS);
    expect(
      names(
        menuOf(
          [makeObj('a'), makeObj('b')],
          changer(() => true)
        )
      )
    ).not.toContain(PICTURE_EFFECTS);
    expect(names(menuOf(pieces))).not.toContain(PICTURE_EFFECTS);
  });
});

describe('tryBuildMultiSelectionContextMenu', () => {
  it('offers nothing for a selection of one', () => {
    const selection = new SelectionSignalService();
    selection.addSelection('a');
    const objectStore = ObjectStore.instance;
    const obj = makeObj('a');
    expect(
      tryBuildMultiSelectionContextMenu({
        self: obj,
        selectionSignalService: selection,
        objectStore,
        t,
        gridSize: 50,
        mayHandle: handlesAll,
      })
    ).toBeNull();
  });

  it('offers nothing when the object is outside the selection', () => {
    const selection = new SelectionSignalService();
    selection.replaceSelection(['a', 'b']);
    const objectStore = ObjectStore.instance;
    const other = makeObj('c');
    expect(
      tryBuildMultiSelectionContextMenu({
        self: other,
        selectionSignalService: selection,
        objectStore,
        t,
        gridSize: 50,
        mayHandle: handlesAll,
      })
    ).toBeNull();
  });
});
