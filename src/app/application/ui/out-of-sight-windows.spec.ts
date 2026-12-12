import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  Injector,
  input,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { BottomSheetRef, BottomSheetService } from '@axe/application/ui/bottom-sheet.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import {
  BOTTOM_SHEET_FRAME_COMPONENT,
  CONFIRM_DIALOG_LOADER,
  ContentFrame,
  MODAL_FRAME_COMPONENT,
} from '@axe/application/ui/overlay-components';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { withdrawnWindow } from '@axe/application/ui/withdrawn-window';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { Coin } from '@axe/domain/coin/coin';
import { DataElement } from '@axe/domain/data/data-element';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GameTableMask } from '@axe/domain/tabletop/game-table-mask';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TextNote } from '@axe/domain/tabletop/text-note';
import { DOCK_ISLAND_GAP_PX } from '@axe/domain/ui/panel-dock';
import { DOCKING_PROVIDERS, dockingAtHand } from '@axe/testing/docked-stand-ins';
import { installPanelLayer } from '@axe/testing/panel-layer';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** Content that writes what was left half typed as it goes, unless its window was withdrawn. */
@Component({ selector: 'about-body', template: '', changeDetection: ChangeDetectionStrategy.OnPush })
class AboutBodyComponent {
  readonly thing = input<GameObject | null>(null);

  constructor() {
    const withdrawn = withdrawnWindow();
    AboutBodyComponent.dialogs.push(inject(ModalService));
    AboutBodyComponent.questions.push(inject(ConfirmService));
    inject(DestroyRef).onDestroy(() => {
      if (!withdrawn()) AboutBodyComponent.writes.push('half typed');
    });
  }

  static writes: string[] = [];

  /** What each content was given to open its dialogs through, the latest last. */
  static dialogs: ModalService[] = [];

  /** What each content was given to ask its questions through, the latest last. */
  static questions: ConfirmService[] = [];
}

/** A dialog opened through what a window's content was given, in a layer that only notes whether it is up. */
function openDialogThrough(dialogs: ModalService): { answer: Promise<unknown>; isUp: () => boolean } {
  let up = false;
  let gone: (() => void) | undefined;
  const frame = {
    instance: { content: () => ({ createComponent: () => ({ instance: {} }) }) },
    destroy: () => {
      up = false;
      gone?.();
    },
    onDestroy: (callback: () => void) => (gone = callback),
  };
  const layer = {
    injector: Injector.create({
      providers: [{ provide: MODAL_FRAME_COMPONENT, useValue: class {} }],
      parent: TestBed.inject(Injector),
    }),
    length: 0,
    createComponent: () => {
      up = true;
      return frame;
    },
  } as unknown as ViewContainerRef;
  return { answer: dialogs.open(class {}, { title: 'picture' }, layer), isUp: () => up };
}

@Component({
  selector: 'test-sheet-frame',
  template: '<ng-container #content />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SheetFrameComponent implements ContentFrame {
  private readonly slot = viewChild.required('content', { read: ViewContainerRef });

  content(): ViewContainerRef {
    return this.slot();
  }
}

@Component({
  selector: 'test-sheet-host',
  template: '<ng-container #layer />',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [{ provide: BOTTOM_SHEET_FRAME_COMPONENT, useValue: SheetFrameComponent }],
})
class SheetHostComponent {
  readonly layer = viewChild.required('layer', { read: ViewContainerRef });
}

function seat(userId: string, role: PeerRole): PeerCursor {
  const cursor = new PeerCursor();
  cursor.userId = userId;
  cursor.role = role;
  cursor.initialize();
  PeerCursor.myCursor = cursor;
  return cursor;
}

/** Lets the room's changes be told, as they are a moment after they are made, and the app catch up. */
async function settle(): Promise<void> {
  await Promise.resolve();
  TestBed.tick();
}

/** Tells whatever follows a thing that it changed, as a change arriving over the network does. */
function changed(object: GameObject): void {
  TestBed.inject(ObjectChangeService).notifyChanged(object.identifier);
}

describe('the windows about something a seat may lose sight of', () => {
  let undoLayer: () => void;
  let panels: PanelService;
  let concealment: ConcealmentService;
  let table: GameTable;
  let standingBefore: Set<PanelService>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        ...DOCKING_PROVIDERS,
        { provide: CONFIRM_DIALOG_LOADER, useValue: () => Promise.resolve(class {}) },
      ],
    });
    table = new GameTable();
    table.width = 10;
    table.height = 10;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    seat('p1', PeerRole.Player);
    undoLayer = installPanelLayer();
    panels = TestBed.inject(PanelService);
    concealment = TestBed.inject(ConcealmentService);
    standingBefore = new Set(panels.standingPanels());
    AboutBodyComponent.writes = [];
    AboutBodyComponent.dialogs = [];
    AboutBodyComponent.questions = [];
  });

  afterEach(() => {
    for (const panel of openedHere()) panel.close();
    TestBed.inject(BottomSheetService).closeAll();
    undoLayer();
    TestBed.inject(VisionService).previewAsUserId.set(null);
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  function onTable<T extends GameCharacter | TextNote | DiceSymbol | Coin | CardStack>(thing: T): T {
    thing.setLocation('table');
    return thing;
  }

  /** One of everything the master can put out of sight, standing on the table being looked at. */
  function oneOfEach(): GameObject[] {
    const wall = Terrain.create('隠し扉', 1, 1, 2, '', '');
    table.appendChild(wall);
    const cover = GameTableMask.create('霧', 2, 2, 1);
    table.appendChild(cover);
    return [
      onTable(GameCharacter.create('ゴブリン', 1, '')),
      onTable(TextNote.create('秘密のメモ', '本文')),
      onTable(DiceSymbol.create('ダイス', DiceType.D6, 1)),
      onTable(Coin.create('コイン')),
      onTable(CardStack.create('山札')),
      wall,
      cover,
    ];
  }

  /** The panels standing that this spec opened, whatever other specs left standing beside them. */
  function openedHere(): PanelService[] {
    return panels.standingPanels().filter((panel) => !standingBefore.has(panel));
  }

  function openAbout(thing: GameObject): PanelService {
    panels.open(AboutBodyComponent, { title: 'sheet', about: thing });
    return panels.standingPanels().at(-1)!;
  }

  function stands(panel: PanelService): boolean {
    return panels.standingPanels().includes(panel);
  }

  it('withdraws a panel about each thing the master can put out of sight, from a seat neither master nor owner', async () => {
    const things = oneOfEach();
    const concealable = concealment.concealable();
    expect(concealable).toEqual(expect.arrayContaining(things));

    for (const thing of concealable) {
      const panel = openAbout(thing);
      await settle();
      expect(stands(panel), thing.aliasName).toBe(true);

      concealment.conceal(thing as never);
      await settle();

      expect(stands(panel), thing.aliasName).toBe(false);
      expect(panel.isWithdrawn, thing.aliasName).toBe(true);
    }
  });

  it('withdraws a panel about what is held in a thing put away: a card in its deck, a row of a piece’s sheet', async () => {
    const deck = onTable(CardStack.create('山札'));
    const card = Card.create('剣の1', '', '');
    deck.putOnTop(card);
    const piece = onTable(GameCharacter.create('ゴブリン', 1, ''));
    const row = piece.detailDataElement!.children[0] as DataElement;
    const aboutCard = openAbout(card);
    const aboutRow = openAbout(row);

    concealment.conceal(deck);
    concealment.conceal(piece);
    await settle();

    expect(stands(aboutCard)).toBe(false);
    expect(stands(aboutRow)).toBe(false);
  });

  it('keeps the panels of the master, of the one who owns the thing, and of the master looking as a player would', async () => {
    const owned = onTable(GameCharacter.create('自分のコマ', 1, ''));
    owned.owner = 'p1';
    const npc = onTable(GameCharacter.create('ゴブリン', 1, ''));
    const ownersPanel = openAbout(owned);
    concealment.conceal(owned);
    await settle();
    expect(stands(ownersPanel)).toBe(true);

    const master = seat('gm', PeerRole.GameMaster);
    changed(master);
    const mastersPanel = openAbout(npc);
    TestBed.inject(VisionService).previewAsUserId.set('p1');
    concealment.conceal(npc);
    await settle();

    expect(stands(mastersPanel)).toBe(true);
    expect(stands(ownersPanel)).toBe(true);
  });

  it('withdraws the panels of a seat that stops being the master, and of an owner whose piece passes to another while away', async () => {
    const master = seat('gm', PeerRole.GameMaster);
    const npc = onTable(GameCharacter.create('ゴブリン', 1, ''));
    const mine = onTable(GameCharacter.create('自分のコマ', 1, ''));
    mine.owner = 'gm';
    const aboutNpc = openAbout(npc);
    concealment.conceal(npc);
    await settle();
    expect(stands(aboutNpc)).toBe(true);

    master.role = PeerRole.Player;
    changed(master);
    await settle();
    expect(stands(aboutNpc)).toBe(false);

    const aboutMine = openAbout(mine);
    concealment.conceal(mine);
    await settle();
    expect(stands(aboutMine)).toBe(true);

    mine.owner = 'p2';
    await settle();
    expect(stands(aboutMine)).toBe(false);
  });

  it('leaves the panels about a piece whose name is hidden, or one sent to the graveyard', async () => {
    const named = onTable(GameCharacter.create('ゴブリン', 1, ''));
    const fallen = onTable(GameCharacter.create('倒れたコマ', 1, ''));
    const aboutNamed = openAbout(named);
    const aboutFallen = openAbout(fallen);

    named.hideName = true;
    fallen.setLocation('graveyard');
    await settle();

    expect(stands(aboutNamed)).toBe(true);
    expect(stands(aboutFallen)).toBe(true);
  });

  it('tells the reader a panel went, without saying what it showed, and opens nothing once it is back', async () => {
    const npc = onTable(GameCharacter.create('ゴブリン', 1, ''));
    const panel = openAbout(npc);
    const opened = vi.spyOn(panels, 'open');

    concealment.conceal(npc);
    await settle();
    const notice = TestBed.inject(SnackbarService).current()?.message ?? '';
    concealment.reveal(npc);
    await settle();

    expect(notice).toBe('見えなくなった物のパネルを閉じました');
    expect(notice).not.toContain('ゴブリン');
    expect(stands(panel)).toBe(false);
    expect(opened).not.toHaveBeenCalled();
    opened.mockRestore();
  });

  it('lets what the content left half typed go unwritten when withdrawn, and writes it when closed by hand', async () => {
    const npc = onTable(GameCharacter.create('ゴブリン', 1, ''));
    const withdrawn = openAbout(npc);
    const closedByHand = openAbout(onTable(GameCharacter.create('オーク', 1, '')));

    concealment.conceal(npc);
    await settle();
    closedByHand.close();

    expect(withdrawn.isWithdrawn).toBe(true);
    expect(closedByHand.isWithdrawn).toBe(false);
    expect(AboutBodyComponent.writes).toEqual(['half typed']);
  });

  it('withdraws a panel docked at a side of the screen, and takes its column with it', async () => {
    const npc = onTable(GameCharacter.create('ゴブリン', 1, ''));
    const panel = openAbout(npc);
    await settle();
    await dockingAtHand();
    panel.standingFrame!.dockAt('left');
    await settle();
    const dock = TestBed.inject(PanelDockService);
    expect(dock.docked()).toBe(true);

    concealment.conceal(npc);
    await settle();

    expect(stands(panel)).toBe(false);
    expect(dock.docked()).toBe(false);
  });

  it('withdraws one of two panels sharing a column, and leaves the column to the other', async () => {
    const npc = onTable(GameCharacter.create('ゴブリン', 1, ''));
    const hero = onTable(GameCharacter.create('勇者', 1, ''));
    const hidden = openAbout(npc);
    const seen = openAbout(hero);
    await settle();
    await dockingAtHand();
    seen.standingFrame!.dockAt('left');
    hidden.standingFrame!.dockAt('left');
    await settle();
    const dock = TestBed.inject(PanelDockService);
    expect(dock.dockedFrames()).toHaveLength(2);

    concealment.conceal(npc);
    await settle();

    expect(stands(hidden)).toBe(false);
    expect(dock.dockedFrames().map((held) => held.frame)).toEqual([seen.standingFrame]);
    expect(seen.standingFrame!.restingBox().height).toBe(window.innerHeight - 2 * DOCK_ISLAND_GAP_PX);
  });

  it('watches whatever the content comes to show instead', async () => {
    const first = onTable(GameCharacter.create('ゴブリン', 1, ''));
    const second = onTable(GameCharacter.create('オーク', 1, ''));
    const panel = openAbout(first);

    panel.about.set(second);
    concealment.conceal(first);
    await settle();
    expect(stands(panel)).toBe(true);

    concealment.conceal(second);
    await settle();
    expect(stands(panel)).toBe(false);
  });

  it('takes away unanswered a dialog opened from a panel withdrawn, and opens none asked for from it after', async () => {
    const piece = onTable(GameCharacter.create('ゴブリン', 1, ''));
    openAbout(piece);
    await settle();
    const fromPanel = AboutBodyComponent.dialogs.at(-1)!;
    const picking = openDialogThrough(fromPanel);
    expect(picking.isUp()).toBe(true);
    expect(TestBed.inject(ModalService).isShow).toBe(true);

    concealment.conceal(piece);
    await settle();

    expect(picking.isUp()).toBe(false);
    await expect(picking.answer).resolves.toBeNull();
    expect(TestBed.inject(ModalService).isShow).toBe(false);
    const late = openDialogThrough(fromPanel);
    expect(late.isUp()).toBe(false);
    await expect(late.answer).resolves.toBeNull();
  });

  it('leaves up a dialog opened from a panel that stays', async () => {
    const piece = onTable(GameCharacter.create('ゴブリン', 1, ''));
    const other = onTable(GameCharacter.create('オーク', 1, ''));
    openAbout(piece);
    await settle();
    const picking = openDialogThrough(AboutBodyComponent.dialogs.at(-1)!);

    concealment.conceal(other);
    await settle();

    expect(picking.isUp()).toBe(true);
  });

  /** Stands for the dialog every question opens in, held up until whatever it was opened with aborts. */
  function questionsHeldUp(): { up: () => number } {
    let up = 0;
    vi.spyOn(TestBed.inject(ModalService), 'open').mockImplementation(
      (_component, _option, _layer, signal) =>
        new Promise((resolve) => {
          up++;
          signal?.addEventListener('abort', () => {
            up--;
            resolve(null as never);
          });
        })
    );
    return { up: () => up };
  }

  it('takes away a question asked from a panel withdrawn, answering no', async () => {
    const shown = questionsHeldUp();
    const piece = onTable(GameCharacter.create('ゴブリン', 1, ''));
    openAbout(piece);
    await settle();
    const fromPanel = AboutBodyComponent.questions.at(-1)!;
    expect(fromPanel).not.toBe(TestBed.inject(ConfirmService));
    const asking = fromPanel.ask('この画像を外しますか？');
    await settle();
    expect(shown.up()).toBe(1);

    concealment.conceal(piece);
    await settle();

    await expect(asking).resolves.toBe(false);
    expect(shown.up()).toBe(0);
  });

  describe('a question about a thing, asked from a menu', () => {
    it('is taken away once this seat may no longer know of the thing, answering no', async () => {
      const shown = questionsHeldUp();
      const piece = onTable(GameCharacter.create('ゴブリン', 1, ''));
      const asking = TestBed.inject(ConfirmService).ask({ message: 'リセットしますか？', about: piece });
      await settle();
      expect(shown.up()).toBe(1);

      concealment.conceal(piece);
      await settle();

      await expect(asking).resolves.toBe(false);
      expect(shown.up()).toBe(0);
    });

    it('is answered no at once about a thing already out of sight, and stays about one in sight', async () => {
      const shown = questionsHeldUp();
      const away = onTable(GameCharacter.create('ゴブリン', 1, ''));
      const here = onTable(GameCharacter.create('オーク', 1, ''));
      concealment.conceal(away);
      await settle();

      await expect(TestBed.inject(ConfirmService).ask({ message: '?', about: away })).resolves.toBe(false);
      void TestBed.inject(ConfirmService).ask({ message: '?', about: here });
      concealment.conceal(onTable(GameCharacter.create('スライム', 1, '')));
      await settle();

      expect(shown.up()).toBe(1);
    });
  });

  describe('a panel asked for', () => {
    it('opens nothing about a thing out of sight, or gone from the room, by the time it arrives', async () => {
      const npc = onTable(GameCharacter.create('ゴブリン', 1, ''));
      const gone = onTable(GameCharacter.create('オーク', 1, ''));
      concealment.conceal(npc);
      ObjectStore.instance.remove(gone);
      const opened = vi.spyOn(panels, 'open');

      panels.openLazy(() => Promise.resolve(AboutBodyComponent), { about: npc, single: 'sheet-npc' });
      panels.openLazy(() => Promise.resolve(AboutBodyComponent), { about: gone });
      await vi.waitFor(() => expect(panels.hasSingle('sheet-npc')).toBe(false));
      await Promise.resolve();

      expect(opened).not.toHaveBeenCalled();
      opened.mockRestore();
    });

    it('opens about a thing in sight, and is withdrawn at once when opened straight about one out of sight', async () => {
      const npc = onTable(GameCharacter.create('ゴブリン', 1, ''));
      panels.openLazy(() => Promise.resolve(AboutBodyComponent), { about: npc, single: 'sheet-npc' });
      await vi.waitFor(() => expect(openedHere().length).toBe(1));
      const lazy = openedHere()[0];

      concealment.conceal(npc);
      const straight = openAbout(npc);
      await settle();

      expect(stands(lazy)).toBe(false);
      expect(stands(straight)).toBe(false);
      expect(straight.isWithdrawn).toBe(true);
    });
  });

  describe('a sheet from the bottom', () => {
    function openSheet(thing: GameObject): BottomSheetRef {
      const host = TestBed.createComponent(SheetHostComponent);
      host.detectChanges();
      return TestBed.inject(BottomSheetService).open(AboutBodyComponent, {
        title: '項目の編集',
        inputs: { thing },
        layer: host.componentInstance.layer(),
      });
    }

    it('is withdrawn, letting what was half typed go, once this seat may no longer know of what it was handed', async () => {
      const piece = onTable(GameCharacter.create('ゴブリン', 1, ''));
      const ref = openSheet(piece.detailDataElement!);
      await settle();
      expect(ref.isOpen).toBe(true);

      concealment.conceal(piece);
      await settle();

      expect(ref.isOpen).toBe(false);
      expect(ref.isWithdrawn).toBe(true);
      expect(AboutBodyComponent.writes).toEqual([]);
    });

    it('takes away unanswered a dialog opened from the sheet as it is withdrawn', async () => {
      const piece = onTable(GameCharacter.create('ゴブリン', 1, ''));
      openSheet(piece.detailDataElement!);
      await settle();
      const picking = openDialogThrough(AboutBodyComponent.dialogs.at(-1)!);
      expect(picking.isUp()).toBe(true);

      concealment.conceal(piece);
      await settle();

      expect(picking.isUp()).toBe(false);
      await expect(picking.answer).resolves.toBeNull();
    });

    it('stays for the master', async () => {
      const master = seat('gm', PeerRole.GameMaster);
      changed(master);
      const piece = onTable(GameCharacter.create('ゴブリン', 1, ''));
      const ref = openSheet(piece.detailDataElement!);

      concealment.conceal(piece);
      await settle();

      expect(ref.isOpen).toBe(true);
    });
  });
});
