import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HandTurnService, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TurnAimService } from '@axe/application/turn/turn-aim.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TurnHandBandComponent } from '@axe/features/dungeon-run/turn-hand-band/turn-hand-band.component';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor } from '@axe/testing/adventure-room';

describe('TurnHandBandComponent', () => {
  const LONGSWORD = 'action/blow/Longsword';
  let fixture: ComponentFixture<TurnHandBandComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;
  let hand: HandTurnService;
  let asked: HandOrderEvent[];
  let unsub: () => void;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TurnHandBandComponent], providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    asked = [];
    unsub = handOrder$.subscribe((order) => asked.push(order));
  });

  afterEach(() => {
    unsub();
    fixture.destroy();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function begun(...given: Parameters<typeof floorInFight>): Promise<void> {
    floor = await floorInFight(...given);
    hand = TestBed.inject(HandTurnService);
    fixture = TestBed.createComponent(TurnHandBandComponent);
    await settled();
  }

  const found = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const words = (id: string) => found(id)!.textContent!.replace(/\s+/g, ' ').trim();
  const press = (id: string) => {
    found(id)!.click();
    return settled();
  };
  const idsOf = (start: string) =>
    [...fixture.nativeElement.querySelectorAll(`[data-testid^="${start}"]`)].map((one: HTMLElement) =>
      one.dataset['testid']!.slice(start.length)
    );
  const markOf = (letter: string) => floor.piece(letter).sceneKey;

  it('tells whose turn it is and what is left of it, and is not there for a tool in hand or a turn of somebody else', async () => {
    await begun(['a....G']);
    expect(words('turn-hand-name')).toContain('aの手番');
    expect(words('turn-hand-feet')).toContain('残り6マス');
    expect(found('turn-hand-action')!.getAttribute('aria-label')).toBe('行動：まだ使える');
    const ruler = TestBed.inject(RulerService);
    ruler.inHand.set(true);
    await settled();
    expect(found('turn-hand')).toBeNull();
    ruler.inHand.set(false);
    await settled();
    expect(found('turn-hand')).not.toBeNull();
    floor.piece('a').autoPlay = '1';
    await settled();
    expect(found('turn-hand')).toBeNull();
  });

  it('offers what there is to do, and to be done above all once there is nothing left of it', async () => {
    await begun(['a....G']);
    expect(idsOf('turn-hand-use-')).toEqual(
      expect.arrayContaining([LONGSWORD, 'action/plain/dodge', 'action/plain/dash'])
    );
    const isAboveAll = () => found('turn-hand-end')!.className.includes('bg-ui-accent-solid');
    expect(isAboveAll()).toBe(false);
    const read = hand.turn()!;
    const spent = { ...read, uses: read.uses.map((use) => ({ ...use, isReady: false })) };
    Object.assign(hand, { turn: () => spent, laidOut: () => spent });
    fixture.destroy();
    fixture = TestBed.createComponent(TurnHandBandComponent);
    await settled();
    expect(isAboveAll()).toBe(true);
  });

  it('turns a blow on somebody at two presses: the blow, and whom', async () => {
    await begun(['a..G..']);
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(asked).toEqual([]);
    expect([found('turn-hand-uses'), words('turn-hand-hint')]).toEqual([null, '相手を選んでください']);
    expect(words(`turn-hand-target-${markOf('G')}`)).toMatch(/^G 命中\d+%・平均\d+ 2マス歩く/);
    await press(`turn-hand-target-${markOf('G')}`);
    expect(asked).toMatchObject([{ key: LONGSWORD, targets: [markOf('G')], to: 2 }]);
  });

  it('asks a second time before a walk that draws a blow, and says so', async () => {
    await begun(['a....', 'G...H']);
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(idsOf('turn-hand-target-')).toEqual([markOf('G'), markOf('H')]);
    await press(`turn-hand-target-${markOf('H')}`);
    expect([asked, words('turn-hand-hint')]).toEqual([[], '離れるときに攻撃を受けます。もう一度押すと実行します']);
    const { targets } = TestBed.inject(TurnAimService).aiming()!;
    const told = (letter: string) => targets.get(floor.piece(letter).identifier)!.told.join();
    expect([told('G'), told('H')].map((one) => one.includes('離れるときに攻撃を受けます'))).toEqual([false, true]);
    await press(`turn-hand-target-${markOf('H')}`);
    expect(asked).toMatchObject([{ key: LONGSWORD, targets: [markOf('H')] }]);
  });

  it('tells first of whoever is the nearest, however they came to the fight', async () => {
    await begun(['G...a.H']);
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(idsOf('turn-hand-target-')).toEqual([markOf('H'), markOf('G')]);
    TestBed.inject(HandTurnService).putDown();
    for (const [letter, x] of [
      ['G', 250],
      ['H', 0],
    ] as const) {
      floor.piece(letter).location = { name: 'table', x, y: 0 };
    }
    await settled();
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(idsOf('turn-hand-target-')).toEqual([markOf('G'), markOf('H')]);
  });

  it('goes back to what there is to do as it is put down', async () => {
    await begun(['a..G..']);
    await press(`turn-hand-use-${LONGSWORD}`);
    await press('turn-hand-cancel');
    expect([hand.armed(), found('turn-hand-uses') !== null]).toEqual([null, true]);
  });

  it('says there is nobody to turn it on where there is not', async () => {
    await begun(['a.#.G']);
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(words('turn-hand-hint')).toBe('歩いて届く相手がいません');
  });

  it('lays the spells out in place of the rest, each at the levels it may be cast at', async () => {
    await begun(['a......', '......G'], 'a', { role: 'wizard' });
    expect(idsOf('turn-hand-use-').some((key) => key.includes('/spell/'))).toBe(false);
    await press('turn-hand-spell-list');
    expect(found('turn-hand-spell-list')!.getAttribute('aria-expanded')).toBe('true');
    expect(idsOf('turn-hand-use-')).toEqual(
      expect.arrayContaining(['action/spell/fire-bolt/0', 'action/spell/sleep/1'])
    );
    expect(idsOf('turn-hand-use-')).not.toContain('action/plain/dodge');
    expect(words('turn-hand-use-action/spell/sleep/1')).toBe('1環 残り2');
    await press('turn-hand-spell-list');
    expect(idsOf('turn-hand-use-')).toContain('action/plain/dodge');
  });

  it('names a spell cast without a slot for that, beside the levels it may be cast at', async () => {
    await begun(['a......', '......G'], 'a', { role: 'cleric' });
    await press('turn-hand-spell-list');
    expect(words('turn-hand-use-bonus/spell/healing-word/0')).toBe('枠なし 残り1');
    expect(found('turn-hand-use-bonus/spell/healing-word/0')!.getAttribute('aria-label')).toBe(
      '癒やしの言葉 枠なし 残り1'
    );
    expect(words('turn-hand-use-bonus/spell/healing-word/1')).toBe('1環 残り2');
    await press('turn-hand-use-bonus/spell/healing-word/0');
    expect(words('turn-hand-level-0')).toBe('枠なし');
  });

  it('lays out what the party carries at a list of its own, while they carry anything', async () => {
    await begun(['ab.....', '......G'], 'a', { role: 'wizard' });
    expect(found('turn-hand-item-list')).toBeNull();
    floor.run.pouch = writeRunPouch({
      gold: 5,
      items: { 'potion-of-healing': 2, 'spell-scroll/magic-missile': 1, 'shield-1': 1 },
      worn: {},
    });
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 5;
    await settled();
    expect(idsOf('turn-hand-use-').some((key) => key.includes('/pouch/'))).toBe(false);

    await press('turn-hand-item-list');
    expect(idsOf('turn-hand-use-')).toEqual([
      'action/pouch/spell-scroll/magic-missile',
      'bonus/pouch/potion-of-healing',
    ]);
    expect(words('turn-hand-use-bonus/pouch/potion-of-healing')).toBe('▲ 回復の薬 残り2');
    await press('turn-hand-use-bonus/pouch/potion-of-healing');
    expect(words('turn-hand-hint')).toBe('だれに使いますか');
    await press(`turn-hand-target-${markOf('b')}`);
    expect(asked).toMatchObject([{ key: 'bonus/pouch/potion-of-healing', targets: [markOf('b')] }]);
  });

  it('says what something that cannot be done yet is waiting for', async () => {
    await begun(['aG.....'], 'a', { role: 'rogue' });
    const offHand = 'turn-hand-use-action/blow/Off-Hand Dagger';
    expect(words(offHand)).toBe('逆手の短剣 攻撃の後');
    expect((found(offHand) as HTMLButtonElement).disabled).toBe(true);
  });

  it('puts a spell where it is pointed, telling how many that would catch', async () => {
    await begun(['a......', '......G'], 'a', { role: 'wizard' });
    await press('turn-hand-spell-list');
    await press('turn-hand-use-action/spell/sleep/1');
    expect(words('turn-hand-hint')).toBe('敵1体を巻き込みます');
    hand.point({ who: null, cell: 3 });
    await settled();
    expect(words('turn-hand-hint')).toBe('だれも巻き込みません');
    await press('turn-hand-do');
    expect(asked).toMatchObject([{ key: 'action/spell/sleep/1', at: 3 }]);
  });

  it('shares out what may be turned on several, those picked first and then done', async () => {
    await begun(['a......', '.G...H.'], 'a', { role: 'wizard' });
    await press('turn-hand-spell-list');
    await press('turn-hand-use-action/spell/magic-missile/1');
    const oddsOf = (letter: string) => words(`turn-hand-target-${markOf(letter)}`);
    expect([oddsOf('G'), oddsOf('H')]).toEqual(['G 必ず当たる・平均4×3', 'H 必ず当たる・平均4×3']);
    await press('turn-hand-share');
    expect((found('turn-hand-do') as HTMLButtonElement).disabled).toBe(true);
    await press(`turn-hand-target-${markOf('G')}`);
    await press(`turn-hand-target-${markOf('H')}`);
    expect(asked).toEqual([]);
    expect(found(`turn-hand-target-${markOf('G')}`)!.getAttribute('aria-pressed')).toBe('true');
    expect([oddsOf('G'), oddsOf('H')]).toEqual(['G 必ず当たる・平均4×2', 'H 必ず当たる・平均4']);
    await press('turn-hand-do');
    expect(asked).toMatchObject([{ key: 'action/spell/magic-missile/1', targets: [markOf('G'), markOf('H')] }]);
  });

  it('points at whoever it is passed over, for them to be shown on the table', async () => {
    await begun(['a..G..']);
    await press(`turn-hand-use-${LONGSWORD}`);
    found(`turn-hand-target-${markOf('G')}`)!.dispatchEvent(new PointerEvent('pointerenter'));
    expect(hand.pointed()).toEqual({ who: markOf('G'), cell: null });
    found(`turn-hand-target-${markOf('G')}`)!.dispatchEvent(new PointerEvent('pointerleave'));
    expect(hand.pointed()).toEqual(NOWHERE);
  });

  describe('what is told beside the pointer', () => {
    let table: HTMLElement;
    let pressedAt: ReturnType<typeof vi.spyOn>;

    beforeEach(() => {
      table = document.createElement('div');
      table.id = 'app-table-layer';
      document.body.appendChild(table);
      const pick = TestBed.inject(TablePickService);
      vi.spyOn(pick, 'faceAt').mockReturnValue('floor');
      vi.spyOn(pick, 'landingAt').mockReturnValue({ x: 125, y: 25, z: 0 });
      pressedAt = vi.spyOn(pick, 'pressedAt').mockReturnValue(null);
    });

    afterEach(() => table.remove());

    async function touch(): Promise<void> {
      const at = { clientX: 300, clientY: 200, bubbles: true, cancelable: true };
      table.dispatchEvent(new PointerEvent('pointerdown', { ...at, pointerType: 'touch' }));
      table.dispatchEvent(new PointerEvent('click', { ...at, detail: 1 }));
      await settled();
    }

    it('is how far a walk is and what it leaves, clear over a finger', async () => {
      await begun(['a....', 'G....']);
      await touch();
      expect(words('turn-hand-tip')).toBe(
        '2マス歩く残り4マスwarning 離れるときに攻撃を受けます もう一度押すと実行します'
      );
      expect(parseFloat(found('turn-hand-tip')!.style.top)).toBeLessThan(200 - 124);
    });

    it('is nothing for a finger on somebody, who is lit up in the band', async () => {
      await begun(['a....', 'G...H']);
      await press(`turn-hand-use-${LONGSWORD}`);
      pressedAt.mockReturnValue({ target: { id: floor.piece('H').identifier, layer: 'character' } } as never);
      await touch();
      expect([asked, found('turn-hand-tip')]).toEqual([[], null]);
      expect(words('turn-hand-hint')).toContain('もう一度押すと実行します');
      expect(found(`turn-hand-target-${markOf('H')}`)!.className).toContain('bg-ui-accent-solid');
    });
  });

  it('tells the turn order whom what is taken up may be turned on, and is answered from there', async () => {
    await begun(['a.G..G', '......', '.....H']);
    const aims = TestBed.inject(TurnAimService);
    expect(aims.aiming()).toBeNull();
    await press(`turn-hand-use-${LONGSWORD}`);
    const { targets } = aims.aiming()!;
    const near = targets.get(floor.piece('G').identifier)!;
    expect(near.short).toMatch(/^\d+%$/);
    expect(near.told[0]).toContain(`命中${near.short}`);
    aims.aiming()!.point(floor.piece('G').identifier);
    expect(hand.pointed().who).toBe(markOf('G'));
    aims.aiming()!.point(null);
    expect(hand.pointed()).toEqual(NOWHERE);
    aims.aiming()!.press(floor.piece('G').identifier);
    expect(asked).toHaveLength(1);
    fixture.destroy();
    expect(aims.aiming()).toBeNull();
  });

  it('has the turn end, and has the one whose turn it is see to itself', async () => {
    await begun(['a....G']);
    await press('turn-hand-end');
    expect(asked).toMatchObject([{ key: 'end' }]);
    await press('turn-hand-auto');
    expect(floor.piece('a').autoPlay).toBe('1');
  });
});
