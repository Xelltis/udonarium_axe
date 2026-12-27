import { TestBed } from '@angular/core/testing';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { ThirdPersonService } from '@axe/application/tabletop/third-person.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import {
  PERF_CHARACTER_ROSTER,
  PERF_CHARACTER_ROSTER_CARD,
  PERF_VISION_SCENE,
  perfCounters,
} from '@axe/core/util/perf-counters';
import { GameCharacter } from '@axe/domain/character/game-character';
import { HIDDEN_GAUGE_NUMBERS } from '@axe/domain/character/piece-gauge';
import { DataElement, DataElementAttribute, DataElementType } from '@axe/domain/data/data-element';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { CharacterRosterPanelComponent } from '@axe/features/tabletop/character-roster/character-roster-panel.component';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

interface PieceSetup {
  readonly side?: string;
  readonly owner?: string;
  readonly place?: string;
  readonly bench?: string;
  readonly stealth?: boolean;
  readonly hideName?: boolean;
  readonly hideInventory?: boolean;
}

/** Lets the room's word of what changed reach whatever follows it. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** How long to wait to be past the pause the sight takes before it is worked out again for a piece that moved. */
const PAST_SIGHT_PAUSE_MS = 80;

describe('CharacterRosterPanelComponent', () => {
  let store: ObjectStore;

  function clearStore(): void {
    store.getObjects().forEach((object) => store.delete(object, false));
    store.clearDeleteHistory();
  }

  function piece(name: string, setup: PieceSetup = {}): GameCharacter {
    const one = GameCharacter.create(name, 1, '');
    one.location = { name: setup.place ?? 'table', x: 0, y: 0, ...(setup.bench ? { bench: setup.bench } : {}) };
    one.battleSide = setup.side ?? '';
    one.owner = setup.owner ?? '';
    if (setup.stealth) one.stealth = '1';
    if (setup.hideName) one.hideName = true;
    if (setup.hideInventory) one.hideInventory = true;
    return one;
  }

  function cursorOf(userId: string, role: PeerRole): PeerCursor {
    const cursor = new PeerCursor();
    cursor.userId = userId;
    cursor.role = role;
    cursor.initialize();
    return cursor;
  }

  /** Seats this screen as a user of a role, as the room is told of it. */
  function sitAs(userId: string, role: PeerRole): void {
    PeerCursor.myCursor.userId = userId;
    PeerCursor.myCursor.role = role;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CharacterRosterPanelComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    store = ObjectStore.instance;
    clearStore();
    beMyself('gm');
    PeerCursor.createMyCursor();
    sitAs('gm', PeerRole.GameMaster);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    perfCounters.enabled = false;
    perfCounters.clear();
    clearStore();
    PeerCursor.myCursor = null!;
  });

  function render() {
    const fixture = TestBed.createComponent(CharacterRosterPanelComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const sides = () =>
      fixture.componentInstance
        .sections()
        .map((section) => [
          section.side,
          section.items.map((card) => (card.standing.hiddenFromInventory ? `${card.name} (hidden)` : card.name)),
        ]);
    const cardOf = (name: string) =>
      [...element.querySelectorAll<HTMLButtonElement>('[data-testid="character-roster-card"]')].find(
        (card) => card.querySelector('[data-testid="character-roster-name"]')?.textContent?.trim() === name
      ) ?? null;
    return { fixture, element, sides, cardOf };
  }

  describe('what each seat is shown', () => {
    beforeEach(() => {
      cursorOf('pl1', PeerRole.Player);
      cursorOf('pl2', PeerRole.Player);
      piece('勇者', { side: 'left', owner: 'pl1' });
      piece('密偵', { side: 'left', owner: 'pl2', stealth: true });
      piece('伏兵', { side: 'right', stealth: true });
      piece('黒幕', { side: 'right', hideName: true });
      piece('楽屋', { hideInventory: true });
      piece('倒れた者', { place: 'graveyard' });
      piece('伏せた者', { place: CONCEALED_LOCATION, owner: 'pl1' });
      piece('控え', { place: 'common' });
      piece('出番待ち', { side: 'left', owner: 'pl1', bench: 'bench-1' });
    });

    it.each([
      {
        seat: 'the game master, every piece on the table by its own name and the one hidden from the inventory marked',
        sit: () => sitAs('gm', PeerRole.GameMaster),
        shown: [
          ['left', ['勇者', '密偵']],
          ['right', ['伏兵', '黒幕']],
          ['none', ['楽屋 (hidden)']],
        ],
      },
      {
        seat: 'a player, the pieces their own eyes see, none in stealth but their own, nor one whose name is kept',
        sit: () => sitAs('pl1', PeerRole.Player),
        shown: [['left', ['勇者']]],
      },
      {
        seat: 'a guest, the pieces in the sight of every player, none whose name is kept',
        sit: () => sitAs('guest-1', PeerRole.Guest),
        shown: [['left', ['勇者', '密偵']]],
      },
      {
        seat: 'the game master looking at the table as a player, the pieces that player sees, by the master’s own reading of names and of the inventory',
        sit: () => {
          sitAs('gm', PeerRole.GameMaster);
          TestBed.inject(VisionService).previewAsUserId.set('pl1');
        },
        shown: [
          ['left', ['勇者']],
          ['right', ['黒幕']],
          ['none', ['楽屋 (hidden)']],
        ],
      },
    ])('shows $seat', ({ sit, shown }) => {
      sit();
      const { sides } = render();

      expect(sides()).toEqual(shown);
    });

    it('lists nothing off the table, put out of sight, in the graveyard or an inventory, even to the game master', () => {
      const { cardOf } = render();

      expect([cardOf('倒れた者'), cardOf('伏せた者'), cardOf('控え')]).toEqual([null, null, null]);
    });

    it('marks the piece hidden from the inventory on the game master’s list alone, and nothing else', () => {
      const { element, cardOf } = render();

      expect(element.querySelectorAll('[data-testid="character-roster-hidden"]')).toHaveLength(1);
      expect(cardOf('楽屋')!.querySelector('[data-testid="character-roster-hidden"]')).not.toBeNull();
    });

    it('takes a piece off a player’s list as soon as it goes into stealth, and puts it back as it comes out', async () => {
      sitAs('pl1', PeerRole.Player);
      const scout = piece('斥候', { side: 'left' });
      const { element, sides } = render();
      expect(sides()).toEqual([['left', ['勇者', '斥候']]]);
      expect(element.querySelectorAll('[data-testid="character-roster-side"]')).toHaveLength(1);

      scout.stealth = '1';
      await settle();
      expect(sides()).toEqual([['left', ['勇者']]]);

      scout.stealth = '';
      await settle();
      expect(sides()).toEqual([['left', ['勇者', '斥候']]]);
    });
  });

  describe('a card', () => {
    it('shows the picture’s stand-in, the name and the first three bars of the piece with their numbers', () => {
      const hero = piece('勇者', { side: 'left' });
      const sheet = hero.detailDataElement!;
      for (const [name, value] of [
        ['SAN', 50],
        ['弾', 6],
      ] as const) {
        const extra = DataElement.create(name, value, { type: DataElementType.NUMBER_RESOURCE, currentValue: value });
        extra.setAttribute(DataElementAttribute.PIECE_GAUGE, 'true');
        sheet.appendChild(extra);
      }
      const { cardOf } = render();
      const card = cardOf('勇者')!;
      const gauges = [...card.querySelectorAll('[data-testid="character-roster-gauge"]')].map((row) =>
        (row.textContent ?? '').replace(/\s+/g, ' ').trim()
      );

      expect(card.textContent).toContain('勇');
      expect(gauges).toHaveLength(3);
      expect(gauges[0]).toMatch(/^HP\s*\d+\/\d+$/);
      expect(gauges[1]).toMatch(/^MP\s*\d+\/\d+$/);
    });

    it('shows the bars of a piece whose sheet this seat may not read full, striped, with marks for the numbers', () => {
      piece('秘密', { side: 'right' });
      vi.spyOn(TestBed.inject(DisclosureService), 'canView').mockReturnValue(false);
      const { cardOf } = render();
      const bar = cardOf('秘密')!.querySelector<HTMLElement>('[data-kept]')!;

      expect(bar).not.toBeNull();
      expect(bar.style.background).toContain('repeating-linear-gradient');
      expect(cardOf('秘密')!.textContent).toContain(HIDDEN_GAUGE_NUMBERS);
    });

    it('still shows the bars while this seat has the bars over the pieces switched off', () => {
      piece('勇者');
      const overlay = TestBed.inject(PieceOverlayPreferenceService);
      overlay.toggleResourceBars();
      try {
        expect(overlay.resourceBars()).toBe(false);
        const { cardOf } = render();

        expect(cardOf('勇者')!.querySelectorAll('[data-testid="character-roster-gauge"]').length).toBeGreaterThan(0);
      } finally {
        overlay.toggleResourceBars();
        localStorage.removeItem(STORAGE_KEYS.pieceOverlay);
      }
    });

    it('marks the piece whose turn it is, and moves the mark as the turn passes on', () => {
      const hero = piece('勇者');
      const goblin = piece('ゴブリン');
      const turns = TurnState.instance;
      const objectChange = TestBed.inject(ObjectChangeService);
      try {
        turns.currentIdentifier = hero.identifier;
        objectChange.notifyChanged(turns.identifier);
        const { fixture, cardOf } = render();
        const marked = () =>
          [hero, goblin].filter(
            (one) => cardOf(one.name)!.querySelector('[data-testid="character-roster-turn"]') !== null
          );
        expect(marked()).toEqual([hero]);

        turns.currentIdentifier = goblin.identifier;
        objectChange.notifyChanged(turns.identifier);
        fixture.detectChanges();
        expect(marked()).toEqual([goblin]);
      } finally {
        turns.currentIdentifier = '';
      }
    });

    it('reads whose turn it is without making the room’s turn state, and follows one that arrives later', () => {
      const hero = piece('勇者');
      const { fixture } = render();
      expect(store.get('TurnState')).toBeNull();

      const turns = new TurnState('TurnState');
      turns.initialize();
      turns.currentIdentifier = hero.identifier;
      fixture.detectChanges();

      expect(fixture.componentInstance.turnHolder()).toBe(hero.identifier);
    });
  });

  describe('a press on a card', () => {
    it('selects the piece and brings the view to it', () => {
      const hero = piece('勇者');
      const selected = vi.spyOn(TestBed.inject(SelectionSignalService), 'selectObject');
      const focused = vi.spyOn(TestBed.inject(TableFocusService), 'focusOn').mockImplementation(() => undefined);
      const { cardOf } = render();

      cardOf('勇者')!.click();

      expect(selected).toHaveBeenCalledExactlyOnceWith(hero.identifier, hero.aliasName);
      expect(focused).toHaveBeenCalledExactlyOnceWith(hero);
    });

    it.each([
      { looking: 'out of a piece', first: true, third: false },
      { looking: 'after a piece from behind', first: false, third: true },
    ])('only selects the piece while the view looks $looking, which it is not taken away from', ({ first, third }) => {
      const hero = piece('勇者');
      vi.spyOn(TestBed.inject(FirstPersonService), 'showing').mockReturnValue(first);
      vi.spyOn(TestBed.inject(ThirdPersonService), 'following').mockReturnValue(third);
      const selected = vi.spyOn(TestBed.inject(SelectionSignalService), 'selectObject');
      const focused = vi.spyOn(TestBed.inject(TableFocusService), 'focusOn').mockImplementation(() => undefined);
      const { cardOf } = render();

      cardOf('勇者')!.click();

      expect(selected).toHaveBeenCalledExactlyOnceWith(hero.identifier, hero.aliasName);
      expect(focused).not.toHaveBeenCalled();
    });
  });

  describe('following the room', () => {
    it('follows a change to a bar, to the inventory’s hiding, to where a piece is and to a party’s side', async () => {
      sitAs('pl1', PeerRole.Player);
      const party = new Party('party-goblins');
      party.initialize();
      const hero = piece('勇者', { side: 'left' });
      const goblin = piece('ゴブリン');
      goblin.partyIdentifier = party.identifier;
      const { fixture, sides, cardOf } = render();
      const hp = DataElement.findElementByReference(hero.rootDataElement!, 'HP')!;
      expect(sides()).toEqual([
        ['left', ['勇者']],
        ['none', ['ゴブリン']],
      ]);

      hp.currentValue = 3;
      await settle();
      fixture.detectChanges();
      expect(cardOf('勇者')!.textContent).toMatch(/HP\s*3\/\d+/);

      party.battleSide = 'right';
      await settle();
      expect(sides()).toEqual([
        ['left', ['勇者']],
        ['right', ['ゴブリン']],
      ]);

      goblin.hideInventory = true;
      await settle();
      expect(sides()).toEqual([['left', ['勇者']]]);

      hero.setLocation('graveyard');
      await settle();
      expect(sides()).toEqual([]);
    });

    it('lists a piece put on the table after it opened, and lets go of one taken away', async () => {
      const { element, sides } = render();
      expect(sides()).toEqual([]);

      const hero = piece('勇者');
      await settle();
      expect(sides()).toEqual([['none', ['勇者']]]);
      expect(element.querySelector('[data-testid="character-roster-side"]')).toBeNull();

      hero.destroy();
      await settle();
      expect(sides()).toEqual([]);
    });

    it('says there is nothing to show where nothing on the table is seen', () => {
      const { element } = render();

      expect(element.querySelector('[data-testid="character-roster-card"]')).toBeNull();
      expect(element.textContent).toContain('卓の上に見えるキャラクターがいません');
    });
  });

  describe('with many pieces', () => {
    const PIECES = 12;
    let pieces: GameCharacter[];
    let table: GameTable;

    beforeEach(() => {
      table = new GameTable();
      table.width = 40;
      table.height = 40;
      table.gridSize = 50;
      table.initialize();
      pieces = Array.from({ length: PIECES }, (_, at) => piece(`コマ${at}`, { side: at % 3 === 0 ? 'left' : '' }));
    });

    it('works the list out once on opening, reading each piece once', () => {
      perfCounters.enabled = true;
      perfCounters.clear();
      const { element } = render();
      const counts = perfCounters.drain();

      expect(element.querySelectorAll('[data-testid="character-roster-card"]')).toHaveLength(PIECES);
      expect(counts.get(PERF_CHARACTER_ROSTER)).toBe(1);
      expect(counts.get(PERF_CHARACTER_ROSTER_CARD)).toBe(store.getObjects(GameCharacter).length);
    });

    it('works nothing out again for the list while a piece is carried about a dark table, reading that piece alone', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      sitAs('pl1', PeerRole.Player);
      table.darknessEnabled = true;
      const { fixture } = render();
      const before = fixture.componentInstance.sections();
      perfCounters.enabled = true;
      perfCounters.clear();

      for (const step of [1, 2, 3]) {
        pieces[5].location.x = step * 50;
        pieces[5].update();
        await vi.advanceTimersByTimeAsync(PAST_SIGHT_PAUSE_MS);
        fixture.detectChanges();
      }
      const counts = perfCounters.drain();

      expect(counts.get(PERF_VISION_SCENE)).toBeGreaterThan(0);
      expect(fixture.componentInstance.sections()).toBe(before);
      expect(counts.get(PERF_CHARACTER_ROSTER) ?? 0).toBe(0);
      expect(counts.get(PERF_CHARACTER_ROSTER_CARD)).toBe(3);
    });

    it('works nothing out again while this seat plans a move or measures a line, which its cursor carries', async () => {
      const { fixture } = render();
      const before = fixture.componentInstance.sections();
      perfCounters.enabled = true;
      perfCounters.clear();

      for (const step of [1, 2, 3]) {
        PeerCursor.myCursor.movingPoints = `0,0;${step * 50},0`;
        PeerCursor.myCursor.measuring = `${step}`;
        await settle();
        fixture.detectChanges();
      }
      const counts = perfCounters.drain();

      expect(fixture.componentInstance.sections()).toBe(before);
      expect(counts.get(PERF_CHARACTER_ROSTER) ?? 0).toBe(0);
      expect(counts.get(PERF_CHARACTER_ROSTER_CARD) ?? 0).toBe(0);
    });

    it('works the list out again once a card changes, reading the changed piece alone', async () => {
      const { fixture } = render();
      perfCounters.enabled = true;
      perfCounters.clear();

      DataElement.findElementByReference(pieces[7].rootDataElement!, 'HP')!.currentValue = 1;
      await settle();
      fixture.detectChanges();
      const counts = perfCounters.drain();

      expect(counts.get(PERF_CHARACTER_ROSTER)).toBe(1);
      expect(counts.get(PERF_CHARACTER_ROSTER_CARD)).toBe(1);
    });
  });
});
