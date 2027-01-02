import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CreatureTypesService } from '@axe/application/adventure/creature-types.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { FloorCanvasesService } from '@axe/application/tabletop/floor-canvases.service';
import { PieceQuickActionsService } from '@axe/application/tabletop/piece-quick-actions.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { type TurnAiming, TurnAimService } from '@axe/application/turn/turn-aim.service';
import { type ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { RoomSettingsViewService } from '@axe/application/ui/room-settings-view.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement, DataElementAttribute, DataElementType } from '@axe/domain/data/data-element';
import { DisclosureMode } from '@axe/domain/disclosure/disclosure';
import { Party } from '@axe/domain/party/party';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { NO_HOLDING, TurnState, writeTurnHolding } from '@axe/domain/tabletop/turn-state';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TurnBarComponent } from '@axe/features/widgets/turn-bar/turn-bar.component';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import type { MockInstance } from 'vitest';

describe('TurnBarComponent', () => {
  let fixture: ComponentFixture<TurnBarComponent>;
  let store: ObjectStore;
  let turnState: TurnState;
  let heroes: Party;
  let pieces: GameCharacter[];

  function piece(name: string, hp: number, more: Partial<GameCharacter> = {}): GameCharacter {
    const one = GameCharacter.create(name, 1, '');
    one.location = { name: 'table', x: 0, y: 0 };
    const gauge = DataElement.create('HP', 20, { type: DataElementType.NUMBER_RESOURCE, currentValue: hp });
    gauge.setAttribute(DataElementAttribute.PIECE_GAUGE, 'true');
    const sheet = one.detailDataElement!;
    for (const child of [...sheet.children]) sheet.removeChild(child);
    sheet.appendChild(gauge);
    return Object.assign(one, more);
  }

  function turnOf(one: GameCharacter | null, more: Partial<TurnState> = {}): void {
    Object.assign(turnState, { phase: 'acting', round: 1, currentIdentifier: one?.identifier ?? '', ...more });
    TestBed.inject(ObjectChangeService).notifyChanged(turnState.identifier);
  }

  async function settled(): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function shown(): Promise<void> {
    fixture = TestBed.createComponent(TurnBarComponent);
    fixture.detectChanges();
    await settled();
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TurnBarComponent], providers: [...TEST_PROVIDERS] });
    store = TestBed.inject(ObjectStore);
    beMyself('gm');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    Config.forget();
    Config.instance.turnOrderMode = 'initiative';
    turnState = TurnState.instance;
    Object.assign(turnState, { phase: 'idle', round: 0, currentIdentifier: '', currentSide: '', holding: '' });
    turnState.actedIdentifiers = [];
    heroes = new Party();
    Object.assign(heroes, { name: '味方', color: '#7dd3fc' });
    heroes.initialize();
    pieces = [piece('戦士', 20, { partyIdentifier: heroes.identifier }), piece('グール', 5), piece('盗賊', 0)];
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.delete(object, false);
    store.clearDeleteHistory();
    Config.forget();
  });

  const all = (id: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(`[data-testid="${id}"]`),
  ];
  const found = (id: string) => all(id)[0] ?? null;
  const faces = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-turn-face]')];
  const faceOf = (one: GameCharacter) => faces().find((face) => face.dataset['turnFace'] === one.identifier)!;
  const names = () => faces().map((face) => face.getAttribute('aria-label')!.split(' / ')[0]);
  const pointer = (type: string, pointerType = 'mouse') => new PointerEvent(type, { pointerType, bubbles: true });

  it('is there for as long as the turn order runs, and for a seat that has not put it away', async () => {
    await shown();
    expect(found('turn-bar')).toBeNull();
    turnOf(pieces[0]);
    await settled();
    expect(found('turn-bar')).not.toBeNull();
    found('turn-bar-close')!.click();
    await settled();
    expect(found('turn-bar')).toBeNull();
    expect(TestBed.inject(WidgetVisibilityService).turnBar()).toBe(false);
    TestBed.inject(WidgetVisibilityService).turnBar.set(true);
    turnOf(null, { phase: 'idle', round: 0 });
    await settled();
    expect(found('turn-bar')).toBeNull();
  });

  it('has whoever is up first and large, and those who have had their turn past the mark of the next round', async () => {
    turnOf(pieces[0]);
    await shown();
    expect(names()).toEqual(['戦士', 'グール', '盗賊']);
    expect(found('turn-bar-next-round')).toBeNull();
    expect(faceOf(pieces[0]).getAttribute('aria-current')).toBe('step');
    expect(found('turn-bar-name')!.textContent!.trim()).toBe('戦士');
    // First in the line, which cuts off what stands past its end: a name wider than the face runs inward.
    expect(found('turn-bar-name')!.classList).toContain('justify-start');

    turnOf(pieces[1], { actedIdentifiers: [pieces[0].identifier] });
    await settled();
    expect(names()).toEqual(['グール', '盗賊', '戦士']);
    expect(found('turn-bar-next-round')!.textContent).toContain('2');
    expect(faceOf(pieces[0]).dataset['done']).toBe('true');
    expect(all('turn-bar-done')).toHaveLength(1);
    const height = (one: GameCharacter) =>
      Number.parseFloat(faceOf(one).querySelector<HTMLElement>('[data-testid="turn-bar-frame"]')!.style.height);
    expect(height(pieces[1])).toBeGreaterThan(height(pieces[2]));
  });

  it('shows no face as done where nobody has begun the round it waits for', async () => {
    turnOf(null, { phase: 'roundEnd', actedIdentifiers: pieces.map(({ identifier }) => identifier) });
    await shown();
    expect(names()).toEqual(['戦士', 'グール', '盗賊']);
    expect(all('turn-bar-done')).toEqual([]);
  });

  it('shows how each stands: how full its bar is, what lasts on it, and whether it is down', async () => {
    pieces[1].buffs.addRound('毒', '', 2);
    turnOf(pieces[0]);
    await shown();
    const bar = faceOf(pieces[1]).querySelector<HTMLElement>('[data-testid="turn-bar-gauge"] > span')!;
    expect(bar.style.width).toBe('25%');
    expect(faceOf(pieces[1]).querySelector('[data-testid="turn-bar-marks"]')!.childElementCount).toBe(1);
    expect(faceOf(pieces[0]).querySelector('[data-testid="turn-bar-marks"]')).toBeNull();
    expect(faceOf(pieces[2]).querySelector('[data-testid="turn-bar-down"]')).not.toBeNull();
    expect(faceOf(pieces[1]).querySelector('[data-testid="turn-bar-down"]')).toBeNull();
    expect(faceOf(pieces[0]).querySelector<HTMLElement>('[data-testid="turn-bar-frame"]')!.style.borderColor).not.toBe(
      faceOf(pieces[1]).querySelector<HTMLElement>('[data-testid="turn-bar-frame"]')!.style.borderColor
    );
  });

  describe('a monster of the rules', () => {
    const COIN = 'assets/images/creatures/undead.webp';
    const coinOn = (one: GameCharacter) =>
      faceOf(one).querySelector<HTMLImageElement>('[data-testid="turn-bar-type-coin"]');

    beforeEach(() => {
      pieces[1].rulesKey = '5.2.1/ghoul';
      vi.spyOn(TestBed.inject(CreatureTypesService), 'typeOf').mockImplementation((key) =>
        key === '5.2.1/ghoul' ? 'undead' : null
      );
    });

    it('has the coin of its kind laid on its face, and its kind told of it, and nobody else', async () => {
      turnOf(pieces[0]);
      await shown();
      expect(coinOn(pieces[1])!.getAttribute('src')).toBe(COIN);
      expect(coinOn(pieces[1])!.style.width).toBe('22px');
      expect(faceOf(pieces[1]).getAttribute('aria-label')).toContain('アンデッド');
      expect([coinOn(pieces[0]), coinOn(pieces[2])]).toEqual([null, null]);
      faceOf(pieces[1]).dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse', bubbles: true }));
      await settled();
      const told = found('turn-bar-peek-type')!;
      expect([...told.querySelectorAll('span')].map((one) => one.textContent!.trim())).toEqual(['種別', 'アンデッド']);
      expect(told.querySelector('img')!.getAttribute('src')).toBe(COIN);
    });

    it('has no coin laid on a face that is the coin itself, and tells its kind all the same', async () => {
      ImageStorage.instance.add(COIN);
      pieces[1].imageDataElement!.getFirstElementByName('imageIdentifier')!.value = COIN;
      turnOf(pieces[0]);
      await shown();
      expect(coinOn(pieces[1])).toBeNull();
      expect(faceOf(pieces[1]).getAttribute('aria-label')).toContain('アンデッド');
      ImageStorage.instance.delete(COIN);
    });

    it('tells nothing of the kind of one whose name is kept from this seat', async () => {
      pieces[1].hideName = true;
      PeerCursor.myCursor.role = PeerRole.Player;
      turnOf(pieces[0]);
      await shown();
      expect(coinOn(pieces[1])).toBeNull();
      expect(faceOf(pieces[1]).getAttribute('aria-label')).not.toContain('アンデッド');
    });
  });

  it('shows nothing of what lasts on a piece that keeps it to itself', async () => {
    pieces[1].buffs.addRound('毒', '', 2);
    pieces[1].hideBuff = true;
    turnOf(pieces[0]);
    await shown();
    expect(found('turn-bar-marks')).toBeNull();
  });

  it('marks whoever waits to step in, until their turn is taken', async () => {
    turnOf(pieces[0], { holding: writeTurnHolding({ ...NO_HOLDING, held: [pieces[1].identifier] }) });
    await shown();
    expect(names()).toEqual(['戦士', '盗賊', 'グール']);
    expect(all('turn-bar-held')).toHaveLength(1);
    expect(faceOf(pieces[1]).querySelector('[data-testid="turn-bar-held"]')).not.toBeNull();
  });

  it('tells nothing of whoever this seat cannot see, but that somebody takes a turn', async () => {
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation((one) => one !== pieces[1]);
    turnOf(pieces[0]);
    await shown();
    expect(names()).toEqual(['戦士', '盗賊']);
    turnOf(pieces[1], { actedIdentifiers: [pieces[0].identifier] });
    await settled();
    expect(names()[0]).toBe('見えない相手の手番');
    const html = fixture.nativeElement.innerHTML as string;
    expect(html).not.toContain('グール');
    expect(html).not.toContain(pieces[1].identifier);
    expect(faces()[0].querySelector('[data-testid="turn-bar-gauge"]')).toBeNull();
  });

  it('tells nothing of whoever goes along with somebody unseen', async () => {
    const horse = piece('馬', 10, { mountable: '1' });
    pieces[0].ridingOn = horse.identifier;
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation((one) => one !== pieces[0]);
    turnOf(pieces[0]);
    await shown();
    expect(names()[0]).toBe('見えない相手の手番');
    expect(found('turn-bar-companions')).toBeNull();
  });

  it('keeps how much is left of a piece whose sheet this seat may not read', async () => {
    PeerCursor.myCursor.role = PeerRole.Player;
    Object.assign(pieces[1], { owner: 'another', disclosureMode: DisclosureMode.GameMaster });
    turnOf(pieces[0]);
    await shown();
    const bar = faceOf(pieces[1]).querySelector<HTMLElement>('[data-testid="turn-bar-gauge"] > span')!;
    expect([bar.dataset['kept'], bar.style.width]).toEqual(['true', '100%']);
    expect(faceOf(pieces[1]).getAttribute('aria-label')).not.toContain('5/20');
  });

  describe('a face', () => {
    let focusOn: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      focusOn = vi.spyOn(TestBed.inject(TableFocusService), 'focusOn').mockReturnValue(undefined);
    });

    it('brings the view to its piece as it is pressed, and leaves a view through somebody’s eyes alone', async () => {
      turnOf(pieces[0]);
      await shown();
      faceOf(pieces[1]).click();
      expect(focusOn).toHaveBeenCalledWith(pieces[1]);
      expect(TestBed.inject(SelectionSignalService).selectedObject()?.identifier).toBe(pieces[1].identifier);
      vi.spyOn(TestBed.inject(FirstPersonService), 'showing').mockReturnValue(true);
      faceOf(pieces[2]).click();
      expect(focusOn).toHaveBeenCalledOnce();
      expect(TestBed.inject(SelectionSignalService).selectedObject()?.identifier).toBe(pieces[2].identifier);
    });

    it('tells of its piece, and rings it on the table, while a pointer is on it', async () => {
      const ringed = vi.spyOn(TestBed.inject(FloorCanvasesService), 'show');
      turnOf(pieces[0]);
      await shown();
      faceOf(pieces[1]).dispatchEvent(pointer('pointerenter'));
      await settled();
      expect(found('turn-bar-peek')!.textContent).toContain('グール');
      expect(found('turn-bar-peek')!.textContent).toContain('5/20');
      expect(found('turn-bar-peek')!.textContent).toContain('次の手番');
      expect(ringed).toHaveBeenCalledWith('turn-bar-0', expect.anything(), expect.any(Number), undefined);
      faceOf(pieces[1]).dispatchEvent(pointer('pointerleave'));
      await settled();
      expect(found('turn-bar-peek')).toBeNull();
    });

    it('rings nothing on the table for a piece that is not on it', async () => {
      const ringed = vi.spyOn(TestBed.inject(FloorCanvasesService), 'show');
      pieces[0].location = { name: 'graveyard', x: 0, y: 0 };
      turnOf(pieces[0]);
      await shown();
      faceOf(pieces[0]).dispatchEvent(pointer('pointerenter'));
      await settled();
      expect(found('turn-bar-peek')!.textContent).toContain('戦士');
      expect(ringed).not.toHaveBeenCalled();
    });

    it('tells of its piece from a tap until the next anywhere else', async () => {
      turnOf(pieces[0]);
      await shown();
      faceOf(pieces[1]).dispatchEvent(pointer('pointerenter', 'touch'));
      await settled();
      expect(found('turn-bar-peek')).toBeNull();
      faceOf(pieces[1]).click();
      await settled();
      expect(found('turn-bar-peek')!.textContent).toContain('グール');
      document.body.dispatchEvent(pointer('pointerdown', 'touch'));
      await settled();
      expect(found('turn-bar-peek')).toBeNull();
    });

    it('is whom something taken up is turned on, where it may be', async () => {
      const press = vi.fn();
      const point = vi.fn();
      const aim = { short: '75%', told: ['命中75%'], isDaring: false, isPicked: false };
      const aiming: TurnAiming = { targets: new Map([[pieces[1].identifier, aim]]), press, point };
      turnOf(pieces[0]);
      await shown();
      TestBed.inject(TurnAimService).set(aiming);
      await settled();
      expect(all('turn-bar-aim').map((one) => one.textContent!.trim())).toEqual(['75%']);
      faceOf(pieces[1]).dispatchEvent(pointer('pointerenter'));
      await settled();
      expect(point).toHaveBeenLastCalledWith(pieces[1].identifier);
      expect(found('turn-bar-peek')!.textContent).toContain('命中75%');
      faceOf(pieces[1]).click();
      expect(press).toHaveBeenCalledWith(pieces[1].identifier);
      expect(focusOn).not.toHaveBeenCalled();
      faceOf(pieces[1]).dispatchEvent(pointer('pointerleave'));
      expect(point).toHaveBeenLastCalledWith(null);
      faceOf(pieces[2]).click();
      expect(focusOn).toHaveBeenCalledWith(pieces[2]);
    });
  });

  it('tells whose faces it shows, for as long as it shows them', async () => {
    const shownFaces = () => [...TestBed.inject(TurnAimService).faces()].sort();
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation((one) => one !== pieces[1]);
    await shown();
    expect(shownFaces()).toEqual([]);
    turnOf(pieces[1]);
    await settled();
    expect(shownFaces()).toEqual([pieces[0].identifier, pieces[2].identifier].sort());
    TestBed.inject(WidgetVisibilityService).turnBar.set(false);
    await settled();
    expect(shownFaces()).toEqual([]);
    TestBed.inject(WidgetVisibilityService).turnBar.set(true);
    await settled();
    expect(shownFaces()).toHaveLength(2);
    fixture.destroy();
    expect(shownFaces()).toEqual([]);
  });

  describe('a line longer than there is room for', () => {
    let slideTo: ReturnType<typeof vi.fn>;

    /** Has the line be as wide as one face, each face standing 100 px from the last. */
    async function narrow(): Promise<void> {
      turnOf(pieces[0]);
      await shown();
      const row = faces()[0].parentElement!;
      Object.defineProperty(row, 'clientWidth', { value: 100 });
      slideTo = vi.fn();
      row.scrollTo = slideTo as unknown as typeof row.scrollTo;
      for (const [index, face] of faces().entries()) {
        Object.defineProperties(face, { offsetLeft: { value: index * 100 }, offsetWidth: { value: 60 } });
      }
    }

    function aimAt(...those: GameCharacter[]): Promise<void> {
      const aim = { short: '75%', told: [], isDaring: false, isPicked: false };
      const targets = new Map(those.map(({ identifier }) => [identifier, aim]));
      TestBed.inject(TurnAimService).set({ targets, press: () => undefined, point: () => undefined });
      return settled();
    }

    it('is slid to the first of those to be chosen where none of them is to be seen', async () => {
      await narrow();
      await aimAt(pieces[1], pieces[2]);
      expect(slideTo).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ left: 96 }));
    });

    it('stays as it is where one of them is', async () => {
      await narrow();
      await aimAt(pieces[0], pieces[2]);
      expect(slideTo).not.toHaveBeenCalled();
    });
  });

  it('parts the sides where the round goes by them', async () => {
    Config.instance.turnOrderMode = 'faction';
    Config.instance.factionOrder = heroes.identifier;
    turnOf(pieces[0], { currentSide: heroes.identifier });
    await shown();
    expect(all('turn-bar-side-name').map((one) => one.textContent!.trim())[0]).toBe('味方');
    expect(all('turn-bar-side')).toHaveLength(2);
  });

  describe('the sides, for a reader who may change how the round is taken', () => {
    let monsters: Party;
    let menus: MockInstance<ContextMenuService['open']>;

    beforeEach(() => {
      monsters = new Party();
      Object.assign(monsters, { name: '敵', color: '#fca5a5' });
      monsters.initialize();
      pieces[1].partyIdentifier = monsters.identifier;
      Config.instance.turnOrderMode = 'faction';
      Config.instance.factionOrder = `${heroes.identifier},${monsters.identifier}`;
      menus = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
    });

    const unassigned = () => TestBed.inject(TRANSLATE_FN)('feature.turnOrder.unassignedSide');
    const sideNames = () => all('turn-bar-side-name').map((one) => one.textContent!.trim());
    const heading = (index: number) => all('turn-bar-side')[index];
    const button = (index: number, way: 'earlier' | 'later') =>
      heading(index).querySelector<HTMLButtonElement>(`[data-testid="turn-bar-side-${way}"]`)!;

    /** Right-clicks a part of the bar, and hands back what the menus opened from it offer. */
    async function rightClick(part: HTMLElement): Promise<ContextMenuAction[]> {
      TestBed.inject(PointerDeviceService).primeForContextMenu(0, 0);
      menus.mockClear();
      part.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      await settled();
      return menus.mock.calls.flatMap((call) => call[1]);
    }

    /** Right-clicks a part of the bar, and hands back what its menu offers once it opens. */
    async function menuOf(part: HTMLElement): Promise<ContextMenuAction[]> {
      const offered = await rightClick(part);
      if (offered.length > 0) return offered;
      await vi.waitFor(() => expect(menus).toHaveBeenCalled());
      return menus.mock.calls[0][1];
    }
    const entry = (menu: readonly ContextMenuAction[], name: string) => menu.find((one) => one.name === name)!;

    it('moves a side one place earlier, and the order the room holds with it', async () => {
      turnOf(null, { phase: 'roundStart' });
      await shown();
      expect(sideNames()).toEqual(['味方', '敵', unassigned()]);

      button(1, 'earlier').click();
      await settled();

      expect(sideNames()).toEqual(['敵', '味方', unassigned()]);
      expect(Config.instance.factionOrder).toBe(`${monsters.identifier},${heroes.identifier},@none`);
    });

    it('moves a side past a side with nobody in the round, which keeps its place', async () => {
      const bystanders = new Party();
      Object.assign(bystanders, { name: '中立', color: '#bef264' });
      bystanders.initialize();
      Config.instance.factionOrder = `${heroes.identifier},${bystanders.identifier},${monsters.identifier}`;
      turnOf(null, { phase: 'roundStart' });
      await shown();

      button(1, 'earlier').click();
      await settled();

      expect(sideNames()).toEqual(['敵', '味方', unassigned()]);
      expect(Config.instance.factionOrder).toBe(
        `${monsters.identifier},${heroes.identifier},${bystanders.identifier},@none`
      );
    });

    it('counts the first side headed on the bar as first, where only a side with nobody stands before it', async () => {
      const bystanders = new Party();
      Object.assign(bystanders, { name: '中立', color: '#bef264' });
      bystanders.initialize();
      Config.instance.factionOrder = `${bystanders.identifier},${heroes.identifier},${monsters.identifier}`;
      turnOf(null, { phase: 'roundStart' });
      await shown();

      expect(sideNames()).toEqual(['味方', '敵', unassigned()]);
      expect(button(0, 'earlier').disabled).toBe(true);
      expect(entry(await menuOf(heading(0)), '先攻にする').enabled).toBe(false);
    });

    it('puts a side first from its menu, and keeps the others as they stood', async () => {
      turnOf(null, { phase: 'roundStart' });
      await shown();

      entry(await menuOf(heading(2)), '先攻にする').action!();
      await settled();

      expect(sideNames()).toEqual([unassigned(), '味方', '敵']);
    });

    it('cannot move the first side earlier, nor the last later', async () => {
      turnOf(null, { phase: 'roundStart' });
      await shown();

      expect(button(0, 'earlier').disabled).toBe(true);
      expect(button(0, 'later').disabled).toBe(false);
      expect(button(2, 'later').disabled).toBe(true);
      const first = await menuOf(heading(0));
      expect(['先攻にする', '1つ先へ', '1つ後へ'].map((name) => entry(first, name).enabled)).toEqual([
        false,
        false,
        true,
      ]);
      expect(entry(await menuOf(heading(2)), '1つ後へ').enabled).toBe(false);
    });

    it('keeps the side and the piece up as the order changes, and brings the sides still to move by it', async () => {
      turnOf(pieces[0], { currentSide: heroes.identifier });
      await shown();

      entry(await menuOf(heading(2)), '先攻にする').action!();
      await settled();

      expect(faceOf(pieces[0]).getAttribute('aria-current')).toBe('step');
      expect(sideNames()).toEqual(['味方', unassigned(), '敵']);
    });

    it('changes how the round is taken from the menu of its box, and heads the sides at once', async () => {
      Config.instance.turnOrderMode = 'initiative';
      turnOf(pieces[0]);
      await shown();
      expect(all('turn-bar-side')).toHaveLength(0);

      const menu = await menuOf(found('turn-bar-round')!);
      menu[0].subActions!.find((one) => one.name.endsWith('陣営ごと（フェイズ制）'))!.action!();
      await settled();

      expect(Config.instance.turnOrderMode).toBe('faction');
      expect(sideNames()).toEqual(['味方', '敵', unassigned()]);
    });

    it('offers the docking of the bar after what may be done with the side or the round', async () => {
      vi.spyOn(ToolDockDirective.prototype, 'withMenuEntries').mockImplementation((open) =>
        open([{ name: '上にドッキング', action: () => undefined }])
      );
      turnOf(null, { phase: 'roundStart' });
      await shown();

      for (const part of [heading(0), found('turn-bar-round')!]) {
        const offered = (await menuOf(part)).map((one) => one.name).filter((name) => name);
        expect(offered.slice(-2)).toEqual(['部屋設定の戦闘を開く', '上にドッキング']);
      }
    });

    it('opens the room settings on the round', async () => {
      const opened = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => undefined);
      turnOf(null, { phase: 'roundStart' });
      await shown();

      entry(await menuOf(heading(0)), '部屋設定の戦闘を開く').action!();

      expect(TestBed.inject(RoomSettingsViewService).tab()).toBe('battle');
      expect(opened).toHaveBeenCalledExactlyOnceWith('roomSettings');
    });

    it('brings out the buttons of a heading a finger presses, until it presses anywhere else, keeping their room meanwhile', async () => {
      turnOf(null, { phase: 'roundStart' });
      await shown();
      const moves = () => heading(1).querySelector('[data-testid="turn-bar-side-moves"]')!;

      expect(moves().classList).toContain('invisible');
      expect(moves().classList).not.toContain('hidden');
      expect(heading(1).querySelector('[data-testid="turn-bar-side-name"]')!.classList).toContain('line-clamp-2');
      heading(1).dispatchEvent(pointer('pointerup'));
      await settled();
      expect(moves().classList).not.toContain('visible!');

      heading(1).dispatchEvent(pointer('pointerup', 'touch'));
      await settled();
      expect(moves().classList).toContain('visible!');

      document.body.dispatchEvent(pointer('pointerdown', 'touch'));
      await settled();
      expect(moves().classList).not.toContain('visible!');
    });

    it('offers nothing to move to somebody watching, whose menu is the docking alone', async () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      turnOf(null, { phase: 'roundStart' });
      await shown();

      expect(all('turn-bar-side-moves')).toHaveLength(0);
      expect(heading(0).hasAttribute('tabindex')).toBe(false);
      expect(heading(0).querySelector('[data-testid="turn-bar-side-name"]')!.classList).toContain('line-clamp-3');
      const offered = [...(await rightClick(heading(0))), ...(await rightClick(found('turn-bar-round')!))].map(
        (one) => one.name
      );
      expect(offered).not.toContain('先攻にする');
      expect(offered).not.toContain('部屋設定の戦闘を開く');
    });
  });

  it('shows those carried beside whoever they go with', async () => {
    const horse = piece('馬', 10, { mountable: '1' });
    pieces[0].ridingOn = horse.identifier;
    turnOf(pieces[0]);
    await shown();
    expect(names()).not.toContain('馬');
    expect(faceOf(pieces[0]).querySelector('[data-testid="turn-bar-companions"]')).not.toBeNull();
  });

  describe('the parts of a body', () => {
    let head: GameCharacter;

    beforeEach(() => {
      head = piece('頭', 3, { ridingOn: pieces[1].identifier, rideSeat: 'part' });
    });

    const partsFrame = () => found('turn-bar-parts');
    const framed = () =>
      [...(partsFrame()?.querySelectorAll<HTMLElement>('[data-turn-face]') ?? [])].map(
        (face) => face.getAttribute('aria-label')!.split(' / ')[0]
      );

    it('lists the parts right after their body, in one frame, lit with it in its turn', async () => {
      turnOf(pieces[1], { actedIdentifiers: [pieces[0].identifier] });
      await shown();

      expect(names()).toEqual(['グール', '頭', '盗賊', '戦士']);
      expect(framed()).toEqual(['グール', '頭']);
      expect(faceOf(head).getAttribute('aria-current')).toBe('step');
      expect(faceOf(head).dataset['partFace']).toBe('true');
      expect(faceOf(head).getAttribute('aria-label')).toContain('グールと同時に動く部位');
      expect(partsFrame()!.style.borderColor).not.toBe('');
      expect(faceOf(pieces[1]).querySelector('[data-testid="turn-bar-companions"]')).toBeNull();

      turnOf(pieces[2], { actedIdentifiers: [pieces[0].identifier, pieces[1].identifier] });
      await settled();

      expect(faceOf(head).getAttribute('aria-current')).toBeNull();
      expect(faceOf(head).dataset['done']).toBe('true');
      expect(partsFrame()!.style.borderColor).toBe('');
    });

    it('lists each part as a turn of its own where its body has them take their own', async () => {
      pieces[1].partTurns = 'own';
      turnOf(pieces[0]);
      await shown();

      expect(names()).toEqual(['戦士', 'グール', '盗賊', '頭']);
      expect(partsFrame()).toBeNull();
      expect(faceOf(head).dataset['partFace']).toBeUndefined();
    });
  });

  describe('the menu of a face', () => {
    let menus: MockInstance<ContextMenuService['open']>;

    beforeEach(() => {
      menus = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
      vi.spyOn(TestBed.inject(PieceQuickActionsService), 'withFaceEntries').mockImplementation((_, take) =>
        take([{ name: '詳細を見る', action: () => undefined }])
      );
      vi.spyOn(ToolDockDirective.prototype, 'withMenuEntries').mockImplementation((open) =>
        open([{ name: '上にドッキング', action: () => undefined }])
      );
    });

    /** Right-clicks a face, and hands back what its menu offers and what the menu is called, or null where none opened. */
    async function menuOf(face: HTMLElement): Promise<{ title: string; offered: ContextMenuAction[] } | null> {
      TestBed.inject(PointerDeviceService).primeForContextMenu(0, 0);
      menus.mockClear();
      const opened = face.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      await settled();
      const call = menus.mock.calls[0];
      if (opened && !call) return null;
      return { title: call[2]!, offered: call[1] };
    }
    const offered = async (one: GameCharacter) =>
      ((await menuOf(faceOf(one)))?.offered ?? []).map((entry) => entry.name);
    const press = async (one: GameCharacter, name: string) =>
      (await menuOf(faceOf(one)))!.offered.find((entry) => entry.name === name)!.action!();

    it('offers the turn and the round settings, then what the piece offers, under its name and without the docking', async () => {
      turnOf(pieces[0]);
      await shown();

      const menu = (await menuOf(faceOf(pieces[1])))!;

      expect(menu.title).toBe('グール');
      expect(menu.offered.map((entry) => entry.name)).toEqual([
        'この手番にする',
        '行動済みにする',
        '待機させる',
        '部屋設定の戦闘を開く',
        '',
        '詳細を見る',
      ]);
    });

    it('has a piece not up take its turn and end it, leaving whoever is up, and marks it as not having had it again', async () => {
      turnOf(pieces[0]);
      await shown();

      await press(pieces[1], '行動済みにする');
      expect(turnState.currentIdentifier).toBe(pieces[0].identifier);
      expect(turnState.actedIdentifiers).toEqual([pieces[1].identifier]);
      expect(await offered(pieces[1])).toContain('行動済みを外す');

      await press(pieces[1], '行動済みを外す');
      expect(turnState.actedIdentifiers).toEqual([]);
      expect(await offered(pieces[1])).toContain('行動済みにする');
    });

    it('ends the turn of the piece up, and gives the turn to another', async () => {
      turnOf(pieces[0]);
      await shown();

      await press(pieces[0], '行動済みにする');
      expect(turnState.currentIdentifier).toBe(pieces[1].identifier);

      await press(pieces[2], 'この手番にする');
      expect(turnState.currentIdentifier).toBe(pieces[2].identifier);
    });

    it('has a piece wait, and one waiting step in', async () => {
      turnOf(pieces[0]);
      await shown();

      await press(pieces[1], '待機させる');
      expect(turnState.currentIdentifier).toBe(pieces[0].identifier);
      await press(pieces[1], '割り込む');
      expect(turnState.currentIdentifier).toBe(pieces[1].identifier);
    });

    it('offers nothing of the turn of a piece this seat may not take it for, nor to somebody watching', async () => {
      turnOf(pieces[0]);
      await shown();
      const handles = vi.spyOn(TestBed.inject(RolePermissionService), 'canHandle').mockReturnValue(false);

      expect(await offered(pieces[1])).toEqual(['部屋設定の戦闘を開く', '', '詳細を見る']);

      handles.mockRestore();
      PeerCursor.myCursor.role = PeerRole.Guest;
      expect(await offered(pieces[1])).toEqual(['詳細を見る']);
    });

    it('offers neither acting out nor waiting once the round has ended', async () => {
      turnOf(pieces[0], { phase: 'roundEnd' });
      await shown();

      const listed = await offered(pieces[1]);
      expect(listed).toContain('この手番にする');
      expect(listed).not.toContain('行動済みにする');
      expect(listed).not.toContain('待機させる');
    });

    it('offers nothing of the turn of a part, which acts in its body’s', async () => {
      const head = piece('頭', 3, { ridingOn: pieces[1].identifier, rideSeat: 'part' });
      turnOf(pieces[0]);
      await shown();

      expect(await offered(head)).not.toContain('この手番にする');
      expect(await offered(pieces[1])).toContain('この手番にする');
    });

    it('opens nothing of its own on the face of somebody unseen', async () => {
      vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation((one) => one !== pieces[1]);
      turnOf(pieces[1]);
      await shown();

      expect(await menuOf(faces()[0])).toBeNull();
    });
  });

  it('stands across a small screen, with nothing on it to put it away or to drag it by', async () => {
    vi.spyOn(TestBed.inject(MobileLayoutService), 'isActive').mockReturnValue(true);
    turnOf(pieces[0]);
    await shown();
    expect(found('turn-bar')!.classList).toContain('w-full!');
    expect(found('turn-bar-close')).toBeNull();
  });
});
