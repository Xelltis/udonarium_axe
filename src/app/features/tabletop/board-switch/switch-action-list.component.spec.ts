import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { DoorService } from '@axe/application/tabletop/door.service';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CardStack } from '@axe/domain/card/card-stack';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import {
  defaultSwitchDefinition,
  MAX_SWITCH_ACTIONS,
  MAX_SWITCH_DEPTH,
  newSwitchAction,
  SwitchAction,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { SwitchBranch, SwitchChoice, SwitchRandom } from '@axe/domain/tabletop/board-switch/switch-nested-action';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { cellCentre } from '@axe/domain/tabletop/map-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { DoorStyle, Terrain } from '@axe/domain/tabletop/terrain';
import { SwitchActionListComponent } from '@axe/features/tabletop/board-switch/switch-action-list.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** The pickers a switch's actions name things with, as the master's panel draws them. */
describe('SwitchActionListComponent', () => {
  let fixture: ComponentFixture<SwitchActionListComponent>;

  function render(actions: SwitchAction[]): void {
    fixture = TestBed.createComponent(SwitchActionListComponent);
    fixture.componentRef.setInput('actions', actions);
    fixture.detectChanges();
  }

  function offered(): string[] {
    const options = fixture.nativeElement.querySelectorAll('[data-testid="switch-action-target"] option');
    return Array.from(options as NodeListOf<HTMLOptionElement>).map((option) => option.textContent?.trim() ?? '');
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function goblinAt(place: string): GameCharacter {
    const goblin = GameCharacter.create('ゴブリン', 1, '');
    goblin.location = { name: place, x: 100, y: 100 } as never;
    return goblin;
  }

  let viewed: GameTable;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [SwitchActionListComponent], providers: [...TEST_PROVIDERS] });
    viewed = new GameTable();
    viewed.width = 10;
    viewed.height = 10;
    viewed.gridSize = 50;
    viewed.initialize();
    TableSelecter.instance.viewTableIdentifier = viewed.identifier;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    ImageStorage.instance.delete('action-list-handout-map');
  });

  it('looks the room over once for every picker, however often the panel is drawn', () => {
    const concealed = vi.spyOn(TestBed.inject(ConcealmentService), 'concealed');
    render([newSwitchAction('reveal'), newSwitchAction('reveal')]);

    fixture.componentRef.setInput('actions', [
      { ...newSwitchAction('reveal'), delayMs: 500 },
      newSwitchAction('reveal'),
    ]);
    fixture.detectChanges();

    expect(concealed).toHaveBeenCalledTimes(1);
  });

  it('offers a piece the master put out of sight after the list was first drawn', async () => {
    const goblin = goblinAt('table');
    render([newSwitchAction('reveal')]);
    expect(offered()).not.toContain('ゴブリン（キャラクター）');

    goblin.setLocation(CONCEALED_LOCATION);
    await settle();

    expect(offered()).toContain('ゴブリン（キャラクター）');
  });

  it('keeps a sound and a piece the room no longer has on offer, listed as missing and still picked', () => {
    render([
      { ...newSwitchAction('sound'), name: '消えた音' } as SwitchAction,
      { ...newSwitchAction('reveal'), target: { identifier: 'gone-piece', name: '消えたコマ' } } as SwitchAction,
    ]);

    const name = fixture.nativeElement.querySelector('[data-testid="switch-action-name"]') as HTMLSelectElement;
    const target = fixture.nativeElement.querySelector('[data-testid="switch-action-target"]') as HTMLSelectElement;
    const picked = (select: HTMLSelectElement) => Array.from(select.options).find((option) => option.selected);

    expect(picked(name)?.value).toBe('消えた音');
    expect(picked(name)?.textContent).toContain('消えた音');
    expect(picked(target)?.value).toBe('gone-piece');
    expect(picked(target)?.textContent).toContain('消えたコマ');
  });

  it('offers a move and a focus what stands on the table, a deal the decks there, and a handout the pictures', () => {
    goblinAt('table');
    const deck = CardStack.create('宝の山');
    const hidden = CardStack.create('隠し札');
    hidden.setLocation(CONCEALED_LOCATION);
    const map = TestBed.inject(ImageStorage).add('action-list-handout-map');
    map.context.name = '地図';
    render([
      newSwitchAction('move'),
      newSwitchAction('deal'),
      newSwitchAction('handout'),
      newSwitchAction('area'),
      { ...newSwitchAction('focus'), on: 'thing' },
    ]);
    const seen: SwitchAction[][] = [];
    fixture.componentInstance.actionsChange.subscribe((actions) => seen.push(actions));
    const options = (testId: string) =>
      Array.from(
        fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"] option`) as NodeListOf<HTMLOptionElement>
      ).map((option) => option.textContent?.trim() ?? '');

    expect(options('switch-action-target')).toContain('ゴブリン（キャラクター）');
    expect(options('switch-action-target')).toContain('宝の山（山札）');
    expect(options('switch-action-deck').slice(1)).toEqual(['宝の山（山札）']);
    expect(options('switch-action-image')).toContain('地図');
    expect(fixture.nativeElement.querySelector('[data-testid="switch-action-area-line"]')).not.toBeNull();
    const targetPickers = fixture.nativeElement.querySelectorAll('[data-testid="switch-action-target"]');
    expect(targetPickers).toHaveLength(2);
    expect(
      Array.from((targetPickers[1] as HTMLSelectElement).options).map((option) => option.textContent?.trim())
    ).toContain('ゴブリン（キャラクター）');

    const pick = fixture.nativeElement.querySelector('[data-testid="switch-action-deck"]') as HTMLSelectElement;
    pick.value = deck.identifier;
    pick.dispatchEvent(new Event('change'));

    expect(seen).toHaveLength(1);
    expect(seen[0][1]).toEqual({
      ...newSwitchAction('deal'),
      deck: { identifier: deck.identifier, name: '宝の山（山札）' },
    });
    expect(seen[0][0]).toEqual(newSwitchAction('move'));
  });

  it("offers the ambient sounds of a table setting from the room's sounds, and writes the story's clock", () => {
    vi.spyOn(TestBed.inject(AudioStorage), 'audios', 'get').mockReturnValue([
      { identifier: 'rain-1', name: '雨.mp3' },
    ] as never);
    const setting = newSwitchAction('tableSetting');
    const clock = newSwitchAction('clock');
    render([setting, clock]);
    const seen: SwitchAction[][] = [];
    fixture.componentInstance.actionsChange.subscribe((actions) => seen.push(actions));
    const field = <T extends HTMLElement>(testId: string) =>
      fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T;

    const sound = field<HTMLSelectElement>('switch-action-bgs');
    sound.value = 'rain-1';
    sound.dispatchEvent(new Event('change'));
    const steps = field<HTMLInputElement>('switch-action-clock-steps');
    steps.value = '3';
    steps.dispatchEvent(new Event('change'));

    expect(seen).toEqual([
      [{ ...setting, bgs: [{ identifier: 'rain-1', name: '雨' }] }, clock],
      [setting, { ...clock, steps: 3 }],
    ]);
  });

  it('offers a turn action only the pieces standing on the table, and writes the one picked', () => {
    goblinAt('table');
    CardStack.create('宝の山');
    const turn = { ...newSwitchAction('turn'), move: 'add', who: 'target' } as SwitchAction;
    render([turn]);
    const seen: SwitchAction[][] = [];
    fixture.componentInstance.actionsChange.subscribe((actions) => seen.push(actions));

    expect(offered().slice(1)).toEqual(['ゴブリン（キャラクター）']);

    const target = fixture.nativeElement.querySelector('[data-testid="switch-action-target"]') as HTMLSelectElement;
    const goblin = Array.from(target.options).find((option) => option.textContent?.includes('ゴブリン'))!;
    target.value = goblin.value;
    target.dispatchEvent(new Event('change'));

    expect(seen).toEqual([[{ ...turn, target: { identifier: goblin.value, name: 'ゴブリン（キャラクター）' } }]]);
  });

  it("writes what a countdown does once it runs out in a list of its own, and offers a stop the titles the room's countdowns go by", () => {
    const door = new BoardSwitch();
    door.initialize();
    door.write({
      ...defaultSwitchDefinition(),
      actions: [{ ...newSwitchAction('handout'), title: '地図' }],
      offActions: [{ ...newSwitchAction('timer'), title: '扉' }],
    });
    const timer = { ...newSwitchAction('timer'), title: '鐘', actions: [newSwitchAction('say')] } as SwitchAction;
    const stop = newSwitchAction('timerStop');
    render([timer, stop]);
    const seen: SwitchAction[][] = [];
    fixture.componentInstance.actionsChange.subscribe((actions) => seen.push(actions));

    const runsOut = fixture.nativeElement.querySelector('[data-testid="switch-timer-runs-out"]') as HTMLElement;
    const line = runsOut.querySelector('[data-testid="switch-action-text"]') as HTMLTextAreaElement;
    const titles = Array.from(
      fixture.nativeElement.querySelectorAll('datalist option') as NodeListOf<HTMLOptionElement>
    );
    expect(titles.map((option) => option.value)).toEqual(['扉', '鐘']);

    line.value = '天井が崩れた';
    line.dispatchEvent(new Event('input'));

    expect(seen).toEqual([[{ ...timer, actions: [{ ...newSwitchAction('say'), text: '天井が崩れた' }] }, stop]]);
  });

  describe('a door action', () => {
    function doorOn(parent: GameTable, col: number, row: number, name: string): Terrain {
      const door = Terrain.create(name, 1, 1, 2, 'wall.png', 'floor.png');
      door.doorStyle = DoorStyle.SWING;
      door.location = { name: 'table', x: col * 50, y: row * 50 };
      parent.appendChild(door);
      return door;
    }

    function emitted(): SwitchAction[][] {
      const seen: SwitchAction[][] = [];
      fixture.componentInstance.actionsChange.subscribe((actions) => seen.push(actions));
      return seen;
    }

    function select(testId: string): HTMLSelectElement {
      return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as HTMLSelectElement;
    }

    it('is added by its button, naming no door yet and turning it', () => {
      render([]);
      const seen = emitted();

      (fixture.nativeElement.querySelector('[data-testid="switch-action-add"]') as HTMLButtonElement).click();
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('[data-testid="switch-action-add-door"]') as HTMLButtonElement).click();

      expect(seen).toEqual([[newSwitchAction('door')]]);
    });

    it('offers the doors on the table in view, standing or put out of sight there, each with where it is', () => {
      doorOn(viewed, 3, 4, '扉');
      const hidden = doorOn(viewed, 6, 1, '隠し扉');
      TestBed.inject(ConcealmentService).conceal(hidden);
      doorOn(viewed, 7, 7, '壁').setDoor(DoorStyle.NONE);
      const cellar = new GameTable();
      cellar.initialize();
      doorOn(cellar, 1, 1, '地下の扉');
      TestBed.inject(ConcealmentService).conceal(doorOn(cellar, 2, 2, '地下の隠し扉'));

      render([newSwitchAction('door')]);

      expect(offered()).toEqual(['（選んでください）', '扉（卓上・列3・行4）', '隠し扉（伏せ・列6・行1）']);
    });

    it('lists a door on a hex table by the hex it stands in', () => {
      viewed.gridType = GridType.HEX_VERTICAL;
      const grid = cellGridOf(viewed.width, viewed.height, viewed.gridSize, viewed.gridType);
      const middle = cellCentre({ x: 3, y: 4 }, grid);
      const door = doorOn(viewed, 0, 0, '扉');
      door.location = { name: 'table', x: middle.x - 25, y: middle.y - 25 };

      render([newSwitchAction('door')]);

      expect(offered()).toContain('扉（卓上・列3・行4）');
    });

    it('offers a block once it is made a door, and says so once it is put out of sight', async () => {
      const block = doorOn(viewed, 2, 2, '石の扉');
      block.setDoor(DoorStyle.NONE);
      render([newSwitchAction('door')]);
      expect(offered()).not.toContain('石の扉（卓上・列2・行2）');

      block.setDoor(DoorStyle.SLIDE);
      await settle();
      expect(offered()).toContain('石の扉（卓上・列2・行2）');

      TestBed.inject(ConcealmentService).conceal(block);
      await settle();
      expect(offered()).toEqual(['（選んでください）', '石の扉（伏せ・列2・行2）']);
    });

    it('tells how many in the room a switch working a door does nothing for, and nothing where none is', () => {
      const unaware = signal(2);
      TestBed.overrideProvider(DoorService, { useValue: { unawareSeats: unaware } });
      render([newSwitchAction('door')]);
      const note = () =>
        (fixture.nativeElement as HTMLElement).querySelector('[data-testid="switch-action-door-unaware"]');

      expect(note()?.textContent).toContain('2');

      unaware.set(0);
      fixture.detectChanges();
      expect(note()).toBeNull();
    });

    it('points the action at the door picked, by name too, and at what to do to it', () => {
      const gate = doorOn(viewed, 3, 4, '鉄格子');
      render([newSwitchAction('door')]);
      const seen = emitted();

      const target = select('switch-action-target');
      target.value = gate.identifier;
      target.dispatchEvent(new Event('change'));
      const move = select('switch-action-door-move');
      move.value = 'close';
      move.dispatchEvent(new Event('change'));

      expect(seen[0]).toEqual([
        { ...newSwitchAction('door'), target: { identifier: gate.identifier, name: '鉄格子' } },
      ]);
      expect(seen[1]).toEqual([{ ...newSwitchAction('door'), move: 'close' }]);
      expect(Array.from(move.options).map((option) => option.textContent?.trim())).toEqual([
        '開け閉めを切り替える',
        '開ける',
        '閉める',
      ]);
    });
  });

  it('shows how many copies a reveal sets out and where once it shows copies, and writes each down', () => {
    render([newSwitchAction('reveal')]);
    const seen: SwitchAction[][] = [];
    fixture.componentInstance.actionsChange.subscribe((actions) => seen.push(actions));
    const element = fixture.nativeElement as HTMLElement;
    const field = <T extends HTMLElement>(testId: string) => element.querySelector(`[data-testid="${testId}"]`) as T;
    expect(field('switch-action-copy-count')).toBeNull();

    const copy = field<HTMLInputElement>('switch-action-copy');
    copy.checked = true;
    copy.dispatchEvent(new Event('change'));
    fixture.componentRef.setInput('actions', seen[0]);
    fixture.detectChanges();
    const count = field<HTMLInputElement>('switch-action-copy-count');
    count.value = '30';
    count.dispatchEvent(new Event('change'));
    const place = field<HTMLSelectElement>('switch-action-copy-place');
    expect(Array.from(place.options).map((option) => option.textContent?.trim())).toEqual([
      '元の場所に出す',
      'スイッチのそばに出す',
      '押した人のコマのそばに出す',
    ]);
    place.value = 'presser';
    place.dispatchEvent(new Event('change'));

    expect(seen).toEqual([
      [{ ...newSwitchAction('reveal'), copy: true }],
      [{ ...newSwitchAction('reveal'), copy: true, count: 10 }],
      [{ ...newSwitchAction('reveal'), copy: true, place: 'presser' }],
    ]);
  });

  it('says where a template is kept as it moves', async () => {
    const goblin = goblinAt('table');
    render([newSwitchAction('spawn')]);
    expect(offered()).toContain('ゴブリン（卓上）');

    goblin.setLocation('graveyard');
    await settle();

    expect(offered()).toContain('ゴブリン（墓場）');
  });

  describe('adding and nesting actions', () => {
    function emitted(): SwitchAction[][] {
      const seen: SwitchAction[][] = [];
      fixture.componentInstance.actionsChange.subscribe((actions) => seen.push(actions));
      return seen;
    }

    function all(testId: string): HTMLElement[] {
      return Array.from(fixture.nativeElement.querySelectorAll(`[data-testid="${testId}"]`));
    }

    function first<T extends HTMLElement>(testId: string, within: ParentNode = fixture.nativeElement): T {
      return within.querySelector(`[data-testid="${testId}"]`) as T;
    }

    function openMenu(within: ParentNode = fixture.nativeElement): void {
      first<HTMLButtonElement>('switch-action-add', within).click();
      fixture.detectChanges();
    }

    function headings(): string[] {
      return all('switch-action-menu')[0]
        ? Array.from(all('switch-action-menu')[0].querySelectorAll('span')).map(
            (span) => span.textContent?.trim() ?? ''
          )
        : [];
    }

    it('adds an action from the menu, sorted under headings, and closes the menu', () => {
      render([]);
      const seen = emitted();
      expect(all('switch-action-menu')).toHaveLength(0);

      openMenu();
      expect(headings()).toEqual([
        '話す',
        '見せる・隠す',
        '動かす',
        'コマに効く',
        '分ける',
        'つなぐ',
        '演出',
        '卓と時間',
      ]);
      first<HTMLButtonElement>('switch-action-add-flag').click();
      fixture.detectChanges();

      expect(seen).toEqual([[newSwitchAction('flag')]]);
      expect(all('switch-action-menu')).toHaveLength(0);
    });

    it('brings the whole menu into view as it opens below its button, and nothing as it closes', async () => {
      render([]);
      const brought = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});

      openMenu();
      await fixture.whenStable();
      expect(brought).toHaveBeenCalledExactlyOnceWith({ block: 'nearest' });
      expect(brought.mock.contexts[0]).toBe(all('switch-action-menu')[0]);

      openMenu();
      await fixture.whenStable();
      expect(all('switch-action-menu')).toHaveLength(0);
      expect(brought).toHaveBeenCalledOnce();
    });

    it('offers no fork, question or draw in the deepest list, where what they held would not be kept', () => {
      fixture = TestBed.createComponent(SwitchActionListComponent);
      fixture.componentRef.setInput('actions', []);
      fixture.componentRef.setInput('depth', MAX_SWITCH_DEPTH);
      fixture.detectChanges();

      openMenu();

      expect(headings()).not.toContain('分ける');
      expect(all('switch-action-add-branch')).toHaveLength(0);
      expect(all('switch-action-add-flag')).toHaveLength(1);
    });

    it('adds nothing once the whole switch holds as many actions as it may, and counts them all', () => {
      fixture = TestBed.createComponent(SwitchActionListComponent);
      fixture.componentRef.setInput('actions', [newSwitchAction('say')]);
      fixture.componentRef.setInput('spare', 0);
      fixture.detectChanges();

      expect(first<HTMLButtonElement>('switch-action-add').disabled).toBe(true);
      expect(first('switch-action-count').textContent?.trim()).toBe(
        `入れ子を含めて${MAX_SWITCH_ACTIONS}／${MAX_SWITCH_ACTIONS}`
      );
    });

    it('counts the actions held inside others when it is told nothing of the rest of the switch', () => {
      render([{ ...newSwitchAction('branch'), then: [newSwitchAction('say'), newSwitchAction('say')] }]);

      expect(first('switch-action-count').textContent?.trim()).toBe(`入れ子を含めて3／${MAX_SWITCH_ACTIONS}`);
      expect(all('switch-action-count')).toHaveLength(1);
    });

    it('turns an action into another that holds no list, but never an action that holds lists into another', () => {
      render([newSwitchAction('say'), newSwitchAction('random')]);
      const seen = emitted();
      const kinds = first<HTMLSelectElement>('switch-action-kind');
      const offered = Array.from(kinds.options).map((option) => option.value);

      expect(offered).toContain('switch');
      expect(offered).toContain('flag');
      expect(offered).not.toContain('branch');
      expect(all('switch-action-kind')).toHaveLength(1);
      expect(first('switch-action-nested-kind').textContent?.trim()).toBe('ランダム');

      kinds.value = 'flag';
      kinds.dispatchEvent(new Event('change'));

      expect(seen).toEqual([[newSwitchAction('flag'), newSwitchAction('random')]]);
    });

    it('keeps an action this panel cannot write yet as it came, saying so', () => {
      const later: SwitchAction = { kind: 'unknown', raw: { kind: 'dance', steps: 3 }, delayMs: 0, extra: {} };
      render([later]);
      const seen = emitted();

      expect(fixture.nativeElement.textContent).toContain('この版では扱えない動作');
      expect(all('switch-action-kind')).toHaveLength(0);

      first<HTMLButtonElement>('switch-action-add').click();
      fixture.detectChanges();
      first<HTMLButtonElement>('switch-action-add-say').click();

      expect(seen).toEqual([[later, newSwitchAction('say')]]);
    });

    it("writes what a fork asks, and adds to the list for where it passes inside the fork's own frame", () => {
      render([newSwitchAction('branch')]);
      const seen = emitted();

      const formula = first<HTMLInputElement>('switch-test-formula');
      formula.value = '2d6>=10';
      formula.dispatchEvent(new Event('input'));
      const then = first('switch-branch-then');
      openMenu(then);
      first<HTMLButtonElement>('switch-action-add-say', then).click();

      const [asked, added] = seen.map((list) => list[0] as SwitchBranch);
      expect(asked.test).toEqual({ kind: 'roll', formula: '2d6>=10', secret: false, extra: {} });
      expect(added.then).toEqual([newSwitchAction('say')]);
      expect(added.otherwise).toEqual([]);
    });

    it("adds to the fork's list for where it fails without touching the one for where it passes", () => {
      render([{ ...newSwitchAction('branch'), then: [newSwitchAction('say')] }]);
      const seen = emitted();

      const otherwise = first('switch-branch-otherwise');
      openMenu(otherwise);
      first<HTMLButtonElement>('switch-action-add-flag', otherwise).click();

      const added = seen[0][0] as SwitchBranch;
      expect(added.then).toEqual([newSwitchAction('say')]);
      expect(added.otherwise).toEqual([newSwitchAction('flag')]);
    });

    it('says a list does nothing yet only for the list of the switch itself, the button under a held list saying enough', () => {
      render([newSwitchAction('branch')]);

      expect(fixture.nativeElement.querySelectorAll('ui-empty-state')).toHaveLength(0);

      fixture.componentRef.setInput('actions', []);
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelectorAll('ui-empty-state')).toHaveLength(1);
    });

    it('hands the lists held inside a fork how deep they are and what the whole switch has left', () => {
      fixture = TestBed.createComponent(SwitchActionListComponent);
      fixture.componentRef.setInput('actions', [newSwitchAction('branch')]);
      fixture.componentRef.setInput('depth', MAX_SWITCH_DEPTH - 1);
      fixture.componentRef.setInput('spare', 7);
      fixture.detectChanges();

      const then = first('switch-branch-then');
      openMenu(then);

      expect(all('switch-action-add-branch')).toHaveLength(0);
      expect(then.querySelector('[data-testid="switch-action-count"]')).toBeNull();
    });

    it('lets a question hold from two to six buttons, each with its words and its own list', () => {
      render([newSwitchAction('choice')]);
      const seen = emitted();
      const removes = () => all('switch-arm-remove') as HTMLButtonElement[];

      expect(all('switch-choice-arm')).toHaveLength(2);
      expect(removes().every((button) => button.disabled)).toBe(true);

      const label = first<HTMLInputElement>('switch-choice-label');
      label.value = '開ける';
      label.dispatchEvent(new Event('input'));
      first<HTMLButtonElement>('switch-arm-add').click();

      const [named, grown] = seen.map((list) => list[0] as SwitchChoice);
      expect(named.options.map((option) => option.label)).toEqual(['開ける', '']);
      expect(grown.options).toHaveLength(3);

      const six = {
        ...newSwitchAction('choice'),
        options: Array.from({ length: 6 }, () => ({ label: '', actions: [], extra: {} })),
      };
      fixture.componentRef.setInput('actions', [six]);
      fixture.detectChanges();
      expect(first<HTMLButtonElement>('switch-arm-add').disabled).toBe(true);
      removes()[5].click();
      expect((seen.at(-1)![0] as SwitchChoice).options).toHaveLength(5);
    });

    it('takes out the very button asked for, with what it holds', () => {
      const button = (label: string) => ({ label, actions: [], extra: {} });
      render([{ ...newSwitchAction('choice'), options: [button('開ける'), button('調べる'), button('立ち去る')] }]);
      const seen = emitted();

      (all('switch-arm-remove')[1] as HTMLButtonElement).click();

      expect((seen[0][0] as SwitchChoice).options.map((option) => option.label)).toEqual(['開ける', '立ち去る']);
    });

    it('asks whether a question tells the room which button was chosen', () => {
      render([newSwitchAction('choice')]);
      const seen = emitted();
      const box = first<HTMLInputElement>('switch-choice-announce');
      expect(box.checked).toBe(true);

      box.checked = false;
      box.dispatchEvent(new Event('change'));

      expect((seen[0][0] as SwitchChoice).announce).toBe(false);
    });

    it('weighs each lot of a draw from one to a hundred, and tells the room which was drawn only when asked', () => {
      render([newSwitchAction('random')]);
      const seen = emitted();

      const weight = all('switch-random-weight')[1] as HTMLInputElement;
      weight.value = '500';
      weight.dispatchEvent(new Event('change'));
      const box = first<HTMLInputElement>('switch-random-announce');
      expect(box.checked).toBe(false);
      box.checked = true;
      box.dispatchEvent(new Event('change'));

      const [weighed, told] = seen.map((list) => list[0] as SwitchRandom);
      expect(weighed.lots.map((lot) => lot.weight)).toEqual([1, 100]);
      expect(told.announce).toBe(true);
    });

    it('offers every switch of the room for another to work, by what it hangs on, its face and its name', () => {
      const block = Terrain.create('北の壁', 1, 1, 2, 'wall.png', 'floor.png');
      viewed.appendChild(block);
      const whole = new BoardSwitch();
      whole.initialize();
      whole.write({ ...defaultSwitchDefinition(), label: 'レバー' });
      block.appendChild(whole);
      const side = new BoardSwitch();
      side.face = 'n';
      side.initialize();
      block.appendChild(side);
      render([newSwitchAction('switch')]);
      const seen = emitted();

      const picker = first<HTMLSelectElement>('switch-action-other');
      expect(Array.from(picker.options).map((option) => option.textContent?.trim())).toEqual([
        '（選んでください）',
        '北の壁（レバー）',
        '北の壁（北の面）',
      ]);
      picker.value = side.identifier;
      picker.dispatchEvent(new Event('change'));
      const move = first<HTMLSelectElement>('switch-action-other-move');
      move.value = 'disable';
      move.dispatchEvent(new Event('change'));

      expect(seen[0]).toEqual([
        { ...newSwitchAction('switch'), target: { identifier: block.identifier, name: '北の壁', face: 'n' } },
      ]);
      expect(seen[1]).toEqual([{ ...newSwitchAction('switch'), move: 'disable' }]);
    });

    it('shows the switch an action names picked, found by what it hangs on and its face', () => {
      const block = Terrain.create('北の壁', 1, 1, 2, 'wall.png', 'floor.png');
      viewed.appendChild(block);
      const whole = new BoardSwitch();
      whole.initialize();
      block.appendChild(whole);
      const side = new BoardSwitch();
      side.face = 'n';
      side.initialize();
      block.appendChild(side);
      render([{ ...newSwitchAction('switch'), target: { identifier: block.identifier, name: '北の壁', face: 'n' } }]);

      const picker = first<HTMLSelectElement>('switch-action-other');
      const picked = Array.from(picker.options).find((option) => option.selected);

      expect(picked?.value).toBe(side.identifier);
      expect(picked?.textContent?.trim()).toBe('北の壁（北の面）');
    });

    it('keeps a switch the room no longer has picked, listed as missing', () => {
      render([{ ...newSwitchAction('switch'), target: { identifier: 'gone', name: '消えた壁', face: '' } }]);

      const picker = first<HTMLSelectElement>('switch-action-other');
      const picked = Array.from(picker.options).find((option) => option.selected);

      expect(picked?.value).toBe('gone');
      expect(picked?.textContent).toContain('消えた壁');
    });

    it("changes a flag by name, offering the room's flags, by setting, adding or taking away a number", () => {
      TestBed.inject(SwitchFlagService).create('レバー');
      render([newSwitchAction('flag')]);
      const seen = emitted();

      const options = fixture.nativeElement.querySelectorAll('datalist option') as NodeListOf<HTMLOptionElement>;
      expect(Array.from(options).map((option) => option.value)).toEqual(['レバー']);
      const name = first<HTMLInputElement>('switch-action-flag-name');
      name.value = 'レバー';
      name.dispatchEvent(new Event('input'));
      const move = first<HTMLSelectElement>('switch-action-flag-move');
      move.value = 'set';
      move.dispatchEvent(new Event('change'));
      const value = first<HTMLInputElement>('switch-action-flag-value');
      value.value = '3.6';
      value.dispatchEvent(new Event('change'));

      expect(seen.map((list) => list[0])).toEqual([
        { ...newSwitchAction('flag'), name: 'レバー' },
        { ...newSwitchAction('flag'), move: 'set' },
        { ...newSwitchAction('flag'), value: 4 },
      ]);
    });
  });
});
