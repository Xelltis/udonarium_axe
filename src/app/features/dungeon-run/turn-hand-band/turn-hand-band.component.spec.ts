import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { HandTurnService, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { RollShowService } from '@axe/application/adventure/roll-show.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TurnAimService } from '@axe/application/turn/turn-aim.service';
import { handOrder$, type HandOrderEvent, rollsShown$ } from '@axe/core/event/domain-events';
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
  /** The words an element says, those of each of its parts apart from the next. */
  const wordsOf = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue!.replace(/\s+/g, ' ').trim();
    if (node instanceof Element && node.getAttribute('aria-hidden') === 'true') return '';
    const parts = [...node.childNodes].map(wordsOf);
    return parts.filter((part) => part !== '').join(' ');
  };
  const words = (id: string) => wordsOf(found(id)!);
  const toldOf = (letter: string) => found(`turn-hand-target-${markOf(letter)}`)!.getAttribute('aria-label')!;
  const isLeftAlone = (id: string) => found(id)!.getAttribute('aria-disabled') === 'true';
  const press = (id: string) => {
    found(id)!.click();
    return settled();
  };
  const idsOf = (start: string) =>
    [...fixture.nativeElement.querySelectorAll(`[data-testid^="${start}"]`)].map((one: HTMLElement) =>
      one.dataset['testid']!.slice(start.length)
    );
  const markOf = (letter: string) => floor.piece(letter).sceneKey;

  it('makes way for the dice of what was asked for while it is done, and comes back as it can be played again', async () => {
    await begun(['a....G']);
    const isOut = () => found('turn-hand')!.classList.contains('opacity-0');
    const busy = (is: boolean) => {
      floor.run.fight = JSON.stringify({ ...JSON.parse(floor.run.fight), busy: is });
      return settled();
    };
    const roll = { who: '', at: '', isFoe: false, dice: [{ sides: 20, face: 4 }], plus: 0, total: 4, of: '' };
    rollsShown$.emit({ what: '', rolls: [roll], goesOn: false, ms: 800 });
    await settled();
    expect([TestBed.inject(RollShowService).show() !== null, isOut()]).toEqual([true, false]);
    await busy(true);
    expect(isOut()).toBe(true);
    await busy(false);
    expect(isOut()).toBe(false);
  });

  it('tells whose turn it is and what is left of it, and is not there for a tool in hand or a turn of somebody else', async () => {
    await begun(['a....G']);
    expect(found('turn-hand')!.getAttribute('aria-label')).toBe('aの行動');
    expect(words('turn-hand-name')).toBe('a');
    expect(words('turn-hand-feet')).toContain('残り6マス');
    expect(found('turn-hand-feet')!.querySelectorAll('[data-left]')).toHaveLength(6);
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
    const isAboveAll = () => found('turn-hand-end')!.hasAttribute('data-done');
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
    expect(found(`turn-hand-use-${LONGSWORD}`)!.getAttribute('aria-pressed')).toBe('true');
    expect(words('turn-hand-armed')).toBe('長剣 相手を選んでください やめる');
    expect(words(`turn-hand-target-${markOf('G')}`)).toMatch(/^G \d+%$/);
    expect(toldOf('G')).toMatch(/^G 命中\d+%・平均\d+ 2マス歩く$/);
    await press(`turn-hand-target-${markOf('G')}`);
    expect(asked).toMatchObject([{ key: LONGSWORD, targets: [markOf('G')], to: 2 }]);
  });

  it('asks a second time before a walk that draws a blow, and says so', async () => {
    await begun(['a....', 'G...H']);
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(idsOf('turn-hand-target-')).toEqual([markOf('G'), markOf('H')]);
    await press(`turn-hand-target-${markOf('H')}`);
    expect(asked).toEqual([]);
    expect(words('turn-hand-hint')).toMatch(
      /^H 命中\d+%・平均\d+・\d+マス歩く・離れるときに攻撃を受けます もう一度押すと実行します$/
    );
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

  it('leaves to the turn order those who have a face there', async () => {
    await begun(['a..G.H', '......']);
    TestBed.inject(TurnAimService).showFaces([floor.piece('G').identifier]);
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(idsOf('turn-hand-target-')).toEqual([markOf('H')]);
    expect(TestBed.inject(TurnAimService).aiming()!.targets.size).toBe(2);
  });

  it('lets go of what was taken up, by its own button as by pressing it again', async () => {
    await begun(['a..G..']);
    for (const undone of ['turn-hand-cancel', `turn-hand-use-${LONGSWORD}`]) {
      await press(`turn-hand-use-${LONGSWORD}`);
      expect(hand.armed()?.key).toBe(LONGSWORD);
      await press(undone);
      expect([hand.armed(), found('turn-hand-armed')]).toEqual([null, null]);
    }
  });

  it('says there is nobody to turn it on where there is not', async () => {
    await begun(['a.#.G']);
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(words('turn-hand-hint')).toBe('歩いて届く相手がいません');
  });

  it('lays the spells out over the rest, by the level they are written at', async () => {
    await begun(['a......', '......G'], 'a', { role: 'wizard' });
    expect(idsOf('turn-hand-use-').some((key) => key.includes('/spell/'))).toBe(false);
    await press('turn-hand-spell-list');
    expect(found('turn-hand-spell-list')!.getAttribute('aria-expanded')).toBe('true');
    const spells = [...found('turn-hand-spells')!.querySelectorAll<HTMLElement>('[data-testid^="turn-hand-use-"]')];
    expect(spells.map(({ dataset }) => dataset['testid']!.slice('turn-hand-use-'.length))).toEqual(
      expect.arrayContaining(['action/spell/fire-bolt/0', 'action/spell/sleep/1'])
    );
    const shelves = [...fixture.nativeElement.querySelectorAll('[data-testid="turn-hand-shelf"]')];
    expect(shelves.map(wordsOf)).toEqual(['初級 何度でも', '1環 あと2回']);
    expect(idsOf('turn-hand-use-')).toContain('action/plain/dodge');
    await press('turn-hand-spell-list');
    expect(found('turn-hand-spells')).toBeNull();
  });

  it('keeps one list out at a time, and puts it away as something is taken up', async () => {
    await begun(['a......', '......G'], 'a', { role: 'wizard' });
    floor.run.pouch = writeRunPouch({ gold: 0, items: { 'potion-of-healing': 1 }, worn: {} });
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 2;
    await settled();
    await press('turn-hand-spell-list');
    await press('turn-hand-item-list');
    expect([found('turn-hand-spells'), found('turn-hand-items') !== null]).toEqual([null, true]);
    await press('turn-hand-spell-list');
    await press('turn-hand-use-action/spell/fire-bolt/0');
    expect(found('turn-hand-spells')).toBeNull();
    expect(words('turn-hand-spell-list')).toContain('炎の矢');
  });

  it('takes a spell up the cheapest way there is to cast it, and has the others chosen over the row', async () => {
    await begun(['a......', '......G'], 'a', { role: 'cleric' });
    await press('turn-hand-spell-list');
    const healing = idsOf('turn-hand-use-').filter((key) => key.includes('healing-word'));
    expect(healing).toEqual(['bonus/spell/healing-word/0']);
    expect(found('turn-hand-use-bonus/spell/healing-word/0')!.getAttribute('aria-label')).toBe(
      '癒やしの言葉 ボーナス 残り1'
    );
    await press('turn-hand-use-bonus/spell/healing-word/0');
    expect(idsOf('turn-hand-level-').map((level) => words(`turn-hand-level-${level}`))).toEqual(['枠なし', '1環']);
    await press('turn-hand-level-1');
    expect(hand.armed()?.key).toBe('bonus/spell/healing-word/1');
    expect(found('turn-hand-level-1')!.getAttribute('aria-pressed')).toBe('true');
    await press('turn-hand-level-1');
    expect(hand.armed()?.key).toBe('bonus/spell/healing-word/1');
  });

  it('asks for no level where there is but the one a spell is written at', async () => {
    await begun(['a......', '......G'], 'a', { role: 'wizard' });
    await press('turn-hand-spell-list');
    await press('turn-hand-use-action/spell/sleep/1');
    expect(idsOf('turn-hand-level-')).toEqual([]);
  });

  it('has a spell there are two ways to cast chosen between them beside its levels, the first way to begin with', async () => {
    await begun(['a......', '......G'], 'a', { role: 'wizard', level: 5, seed: 's7' });
    await press('turn-hand-spell-list');
    expect(idsOf('turn-hand-use-').filter((key) => key.includes('suggestion'))).toEqual([
      'action/spell/suggestion/2/leave',
    ]);
    await press('turn-hand-use-action/spell/ice-knife/1');
    expect(found('turn-hand-ways')).toBeNull();
    await press('turn-hand-spell-list');
    await press('turn-hand-use-action/spell/suggestion/2/leave');
    expect(found('turn-hand-ways')!.getAttribute('aria-label')).toBe('指示');
    expect(idsOf('turn-hand-way-').map((way) => words(`turn-hand-way-${way}`))).toEqual([
      '立ち去らせる',
      '戦いをやめさせる',
    ]);
    expect(idsOf('turn-hand-way-').map((way) => found(`turn-hand-way-${way}`)!.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
    ]);
    await press('turn-hand-way-stop');
    expect(hand.armed()?.key).toBe('action/spell/suggestion/2/stop');
    expect(found('turn-hand-way-stop')!.getAttribute('aria-pressed')).toBe('true');
    expect(idsOf('turn-hand-level-')).toEqual([]);
    await press('turn-hand-way-leave');
    expect(hand.armed()?.key).toBe('action/spell/suggestion/2/leave');
  });

  it('heads the ways of a cantrip struck with a weapon by what they choose between', async () => {
    await begun(['a......', '......G'], 'a', { role: 'wizard', seed: 's2' });
    await press('turn-hand-spell-list');
    await press('turn-hand-use-action/spell/true-strike/0/weapon');
    expect(found('turn-hand-ways')!.getAttribute('aria-label')).toBe('ダメージ');
    expect(idsOf('turn-hand-way-').map((way) => words(`turn-hand-way-${way}`))).toEqual(['武器の種別', '光輝']);
    await press('turn-hand-way-radiant');
    expect(hand.armed()?.key).toBe('action/spell/true-strike/0/radiant');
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
    const pouch = ['action/pouch/spell-scroll/magic-missile', 'bonus/pouch/potion-of-healing'];
    expect(idsOf('turn-hand-use-').filter((key) => key.includes('/pouch/'))).toEqual(pouch);
    expect(words('turn-hand-use-bonus/pouch/potion-of-healing')).toBe('2 回復の薬');
    expect(found('turn-hand-use-bonus/pouch/potion-of-healing')!.getAttribute('aria-label')).toBe(
      '回復の薬 ボーナス 残り2'
    );
    const within = (key: string, id: string) =>
      found(`turn-hand-use-${key}`)!.querySelector(`[data-testid="${id}"]`) !== null;
    expect(pouch.map((key) => within(key, 'turn-hand-of-scroll'))).toEqual([true, false]);
    expect(pouch.map((key) => within(key, 'turn-hand-of-bonus'))).toEqual([false, true]);
    await press('turn-hand-use-bonus/pouch/potion-of-healing');
    expect(words('turn-hand-hint')).toBe('だれに使いますか');
    await press(`turn-hand-target-${markOf('b')}`);
    expect(asked).toMatchObject([{ key: 'bonus/pouch/potion-of-healing', targets: [markOf('b')] }]);
  });

  it('says what something that cannot be done yet is waiting for, and leaves a press on it alone', async () => {
    await begun(['aG.....'], 'a', { role: 'rogue' });
    const offHand = 'turn-hand-use-action/blow/Off-Hand Dagger';
    expect(words(offHand)).toBe('逆手の短剣 攻撃の後');
    expect(isLeftAlone(offHand)).toBe(true);
    expect(isLeftAlone('turn-hand-use-action/plain/dodge')).toBe(false);
    await press(offHand);
    expect([hand.armed(), asked]).toEqual([null, []]);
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
    expect(words(`turn-hand-target-${markOf('G')}`)).toBe('G 必中');
    expect([toldOf('G'), toldOf('H')]).toEqual(['G 必ず当たる・平均4×3', 'H 必ず当たる・平均4×3']);
    await press('turn-hand-share');
    expect((found('turn-hand-do') as HTMLButtonElement).disabled).toBe(true);
    await press(`turn-hand-target-${markOf('G')}`);
    await press(`turn-hand-target-${markOf('H')}`);
    expect(asked).toEqual([]);
    expect(found(`turn-hand-target-${markOf('G')}`)!.getAttribute('aria-pressed')).toBe('true');
    expect(words('turn-hand-do')).toBe('選んだ相手に使う（2）');
    expect([toldOf('G'), toldOf('H')]).toEqual(['G 必ず当たる・平均4×2', 'H 必ず当たる・平均4']);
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

  describe('what is told over something to press', () => {
    const over = (id: string, pointerType: string) => {
      found(id)!.dispatchEvent(new PointerEvent('pointerenter', { pointerType }));
      return settled();
    };
    const away = (id: string) => {
      found(id)!.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' }));
      return settled();
    };
    const linesOf = () => [...found('turn-hand-peek')!.firstElementChild!.children].map(wordsOf);

    it('is its name, what it takes of the turn and what it does, for a mouse over it', async () => {
      await begun(['a..G..']);
      await over(`turn-hand-use-${LONGSWORD}`, 'mouse');
      const [name, takes, does] = linesOf();
      expect([name, takes]).toEqual(['長剣', '行動']);
      expect(does).toMatch(/命中\+\d+.*斬撃/);
      await away(`turn-hand-use-${LONGSWORD}`);
      expect(found('turn-hand-peek')).toBeNull();
    });

    it('is nothing for a finger, which would lie over it', async () => {
      await begun(['a..G..']);
      await over(`turn-hand-use-${LONGSWORD}`, 'touch');
      expect(found('turn-hand-peek')).toBeNull();
    });

    it('is the odds on somebody there is to choose, and goes as they are chosen', async () => {
      await begun(['a.....', 'G....H']);
      await press(`turn-hand-use-${LONGSWORD}`);
      await over(`turn-hand-target-${markOf('H')}`, 'mouse');
      expect(linesOf()).toEqual(['H', expect.stringMatching(/^命中/), '4マス歩く', '離れるときに攻撃を受けます']);
      await press(`turn-hand-target-${markOf('H')}`);
      expect(found('turn-hand-peek')).toBeNull();
    });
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
      expect(words('turn-hand-tip')).toBe('2マス歩く 残り4マス 離れるときに攻撃を受けます もう一度押すと実行します');
      expect(innerHeight - parseFloat(found('turn-hand-tip')!.style.bottom)).toBe(200 - 44);
    });

    /** Carries the piece of the turn over a cell, the pointer at a point of the page, and lets go of it there. */
    async function carriedTo(across: number, down: number, { letsGo = true } = {}): Promise<void> {
      const warden = TestBed.inject(AdventureWardenService);
      const piece = floor.piece('a');
      warden.lifted(piece);
      piece.location = { ...piece.location, x: across * 50, y: down * 50 };
      await new Promise<void>((done) => queueMicrotask(done));
      const at = { clientX: 300, clientY: 200, buttons: 1, bubbles: true };
      document.dispatchEvent(new PointerEvent('pointermove', at));
      await settled();
      if (!letsGo) return;
      warden.setDown([piece]);
      warden.released();
      await settled();
    }

    it('asks before a walk put down where it would draw a blow, and walks it or drops it as told', async () => {
      await begun(['a....', 'G....']);
      await carriedTo(2, 0);
      expect(words('turn-hand-tip')).toBe('2マス歩く 残り4マス 離れるときに攻撃を受けます 攻撃を受けて歩く やめる');
      await press('turn-hand-walk-drop');
      expect([found('turn-hand-tip'), asked]).toEqual([null, []]);

      await carriedTo(2, 0);
      await press('turn-hand-walk-daring');
      expect(asked).toMatchObject([{ key: 'walk', to: 2 }]);
    });

    it('says of a piece carried farther than it may walk that it goes back where it stood', async () => {
      await begun(['a..........G']);
      await carriedTo(9, 0, { letsGo: false });
      expect(words('turn-hand-tip')).toBe('ここまでは歩けません 放すと元の場所に戻ります');
    });

    it('is nothing for a finger on somebody, who is lit up in the band', async () => {
      await begun(['a....', 'G...H']);
      await press(`turn-hand-use-${LONGSWORD}`);
      pressedAt.mockReturnValue({ target: { id: floor.piece('H').identifier, layer: 'character' } } as never);
      await touch();
      expect([asked, found('turn-hand-tip')]).toEqual([[], null]);
      expect(words('turn-hand-hint')).toMatch(/^H 命中.* もう一度押すと実行します$/);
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
