import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { HandPlacesService } from '@axe/application/adventure/hand-places.service';
import { HandTurnService, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { RollShowService } from '@axe/application/adventure/roll-show.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TurnAimService } from '@axe/application/turn/turn-aim.service';
import {
  handOrder$,
  type HandOrderEvent,
  partyOrder$,
  type PartyOrderEvent,
  rollsShown$,
} from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { HAND_COMPELLED, HAND_LET_HIT_GO, type HandUse } from '@axe/domain/rules5e/hand';
import { HandPressService } from '@axe/features/dungeon-run/hand-press.service';
import { TurnHandBandComponent } from '@axe/features/dungeon-run/turn-hand-band/turn-hand-band.component';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor, littleFloor, webUp } from '@axe/testing/adventure-room';
import { seedKnowing } from '@axe/testing/wall-casters';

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
    await laidOut();
  }

  async function laidOut(): Promise<void> {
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
    expect(found('turn-hand-action')!.getAttribute('aria-label')).toBe('アクション：まだ使える');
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

  it('has what anybody may do in several ways once among the tiles, the way of it chosen as it is taken up', async () => {
    await begun(['ab..G.'], 'a', { role: 'cleric' });
    const names = [
      ...fixture.nativeElement.querySelectorAll('[data-testid="turn-hand-uses"] [data-testid="deed-name"]'),
    ]
      .map((one: HTMLElement) => one.textContent!.trim())
      .filter((name) => ['判定の手助け', '影響', '走る'].includes(name));
    expect(names.sort()).toEqual(['判定の手助け', '影響', '走る'].sort());
    const [assist] = idsOf('turn-hand-use-action/plain/assist/');
    expect(found('turn-hand-ways')).toBeNull();
    await press(`turn-hand-use-action/plain/assist/${assist}`);
    expect(found('turn-hand-ways')!.getAttribute('aria-label')).toBe('技能');
    const ways = idsOf('turn-hand-way-');
    expect(ways).toContain('insight');
    await press('turn-hand-way-insight');
    expect([hand.armed()?.key, words('turn-hand-way-insight')]).toEqual(['action/plain/assist/insight', '洞察']);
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

  it('names the webs that hold a friend among whom a blow may be turned on', async () => {
    await begun(['ab.G..']);
    const web = webUp(floor, 'b', 'G');
    await settled();
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(idsOf('turn-hand-target-')).toEqual([web, markOf('G')]);
    expect(words(`turn-hand-target-${web}`)).toMatch(/^bを縛る蜘蛛の巣 \d+%$/);
    hand.point({ who: web, cell: 1 });
    await press(`turn-hand-target-${web}`);
    expect(asked).toMatchObject([{ key: LONGSWORD, targets: [web] }]);
  });

  it('turns a blow on somebody at two presses: the blow, and whom', async () => {
    await begun(['a..G..']);
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(asked).toEqual([]);
    expect(found(`turn-hand-use-${LONGSWORD}`)!.getAttribute('aria-pressed')).toBe('true');
    expect(words('turn-hand-armed')).toBe('長剣 相手を選んでください 味方にも向ける キャンセル');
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
    expect(shelves.map(wordsOf)).toEqual(['初級 何度でも', '1レベル あと2回']);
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
    expect(idsOf('turn-hand-level-').map((level) => words(`turn-hand-level-${level}`))).toEqual(['枠なし', '1レベル']);
    await press('turn-hand-level-1');
    expect(hand.armed()?.key).toBe('bonus/spell/healing-word/1');
    expect(found('turn-hand-level-1')!.getAttribute('aria-pressed')).toBe('true');
    await press('turn-hand-level-1');
    expect(hand.armed()?.key).toBe('bonus/spell/healing-word/1');
  });

  it('has the charges put into what a wand casts chosen as the level of a slot is', async () => {
    await begun(['a......', '......G'], 'a', { role: 'fighter' });
    const wand = (count: number): HandUse => ({
      key: `action/spell/magic-missile/0*${count}@wand-of-magic-missiles`,
      as: 'action',
      sort: 'spell',
      name: 'magic-missile',
      asks: 'nothing',
      most: 1,
      times: 1,
      left: 3,
      isReady: true,
      castWith: 'wand-of-magic-missiles',
      charges: { count, level: count },
    });
    await struck(wand(1), wand(2), wand(3));
    await press('turn-hand-spell-list');
    expect(idsOf('turn-hand-use-').filter((key) => key.includes('magic-missile'))).toEqual([wand(1).key]);
    await press(`turn-hand-use-${wand(1).key}`);
    expect(idsOf('turn-hand-charges-')).toEqual(['1', '2', '3']);
    expect(words('turn-hand-charges-2')).toBe('チャージ2（2レベル）');
    await press('turn-hand-charges-2');
    expect([hand.armed()?.key, found('turn-hand-charges-2')!.getAttribute('aria-pressed')]).toEqual([
      wand(2).key,
      'true',
    ]);
  });

  /** Has the turn of `a` offer the uses given besides its own, as though it had just struck a hit. */
  async function struck(...uses: HandUse[]): Promise<void> {
    const read = hand.turn()!;
    const turn = { ...read, uses: [...read.uses, ...uses] };
    Object.assign(hand, { turn: () => turn, laidOut: () => turn });
    fixture.destroy();
    fixture = TestBed.createComponent(TurnHandBandComponent);
    await settled();
  }

  /** A divine smite out of a slot of the level given, cast right after a hit on `G`. */
  const smite = (slot: number, isReady = true): HandUse => ({
    key: `bonus/spell/divine-smite/${slot}`,
    as: 'bonus',
    sort: 'spell',
    name: 'divine-smite',
    asks: 'hit',
    most: 1,
    times: 1,
    slot,
    isReady,
    struck: markOf('G'),
  });

  it('offers the spells cast right after a hit on what it struck, cast at the level chosen', async () => {
    await begun(['aG.....']);
    expect(found('turn-hand-after-hit')).toBeNull();
    await struck(smite(1, false), smite(2, false));
    expect(found('turn-hand-after-hit')).toBeNull();
    await struck(smite(1), smite(2));
    expect(words('turn-hand-after-hit')).toBe('命中のあと Gに 神の一撃 唱えない');
    expect(idsOf('turn-hand-use-').some((key) => key.includes('divine-smite'))).toBe(false);
    await press('turn-hand-after-hit-spell');
    expect([hand.armed()?.key, words('turn-hand-hint')]).toEqual(['bonus/spell/divine-smite/1', '命中のあと']);
    expect(idsOf('turn-hand-level-')).toEqual(['1', '2']);
    await press('turn-hand-level-2');
    expect(words('turn-hand-do')).toBe('Gに使う');
    await press('turn-hand-do');
    expect(asked).toEqual([expect.objectContaining({ key: 'bonus/spell/divine-smite/2', targets: [markOf('G')] })]);
  });

  it('gets ready to do something, by what that is and what it waits for', async () => {
    await begun(['a....G']);
    await press('turn-hand-use-poise');
    expect(words('turn-hand-poising')).toBe(
      '構える きっかけが起きたらリアクションでする行動を、下から選んでください キャンセル'
    );
    const offered = idsOf('turn-hand-use-');
    expect(offered).toEqual(expect.arrayContaining([LONGSWORD, 'action/plain/dodge', 'go']));
    expect(offered).not.toContain('action/plain/dash');
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(idsOf('turn-hand-target-')).toEqual([]);
    const triggers = ['敵が近づいたら', '敵が攻撃したら', '敵が呪文を唱えたら', '味方が攻撃したら', '味方が倒れたら'];
    expect(words('turn-hand-triggers')).toBe(triggers.join(' '));
    expect(found('turn-hand-trigger-near')!.getAttribute('aria-pressed')).toBe('true');
    await press('turn-hand-trigger-attacks');
    expect(found('turn-hand-trigger-attacks')!.getAttribute('aria-pressed')).toBe('true');
    expect(asked).toEqual([]);
    await press('turn-hand-do');
    expect(asked).toEqual([expect.objectContaining({ key: `poise/attacks/${LONGSWORD}` })]);
  });

  it('gets ready to move to a cell that is chosen on the floor', async () => {
    await begun(['a....G']);
    await press('turn-hand-use-poise');
    await press('turn-hand-use-go');
    expect(words('turn-hand-hint')).toBe('きっかけが起きたら向かう先を、床を押して選んでください');
    expect((found('turn-hand-do') as HTMLButtonElement).disabled).toBe(true);
    const at = hand.turn()!.current.fighter.at + 2;
    hand.point({ who: null, cell: at });
    await settled();
    await press('turn-hand-do');
    expect(asked).toEqual([expect.objectContaining({ key: 'poise/near/go', at })]);
  });

  it('has the place of a spell got ready chosen on the floor beforehand', async () => {
    await begun(['a....G']);
    const read = hand.turn()!;
    const key = 'action/spell/dimension-door/4';
    const told = { sort: 'spell', name: 'dimension-door', asks: 'place', most: 1, times: 1, slot: 4 } as const;
    const turn = { ...read, poises: [{ ...told, key, as: 'action', isReady: true } as HandUse] };
    Object.assign(hand, { turn: () => turn, laidOut: () => turn });
    fixture.destroy();
    fixture = TestBed.createComponent(TurnHandBandComponent);
    await settled();
    await press('turn-hand-use-poise');
    await press('turn-hand-spell-list');
    await press(`turn-hand-use-${key}`);
    expect(words('turn-hand-hint')).toBe('きっかけが起きたら使う場所を、床を押して選んでください');
  });

  it('goes back to all there is to do once nothing is to be got ready for', async () => {
    await begun(['a....G']);
    await press('turn-hand-use-poise');
    await press('turn-hand-cancel');
    expect(found('turn-hand-poising')).toBeNull();
    expect(idsOf('turn-hand-use-')).toContain('action/plain/dash');
    expect(asked).toEqual([]);
  });

  it('lets a hit go with none of the spells cast right after one', async () => {
    await begun(['aG.....']);
    await struck(smite(1));
    await press('turn-hand-let-hit-go');
    expect(asked).toEqual([expect.objectContaining({ key: HAND_LET_HIT_GO })]);
  });

  it('tells of freeing a friend held the check it is made by, its DC and its odds', async () => {
    await begun(['ab.G...']);
    const free: HandUse = {
      key: 'action/plain/free',
      as: 'action',
      sort: 'plain',
      name: 'Free',
      asks: 'ally',
      most: 1,
      times: 1,
      isReady: true,
    };
    const check = { ability: 'str', skill: 'athletics', dc: 13 } as const;
    const prospect = { who: markOf('b'), from: 0, feet: 0, isDaring: false, is: 'frees', amount: 0, times: 1 } as const;
    Object.assign(hand, { prospects: () => [{ ...prospect, chance: 0.4, check }] });
    await struck(free);
    await press('turn-hand-use-action/plain/free');
    expect(words('turn-hand-armed')).toBe('解く だれに使いますか キャンセル');
    expect(words(`turn-hand-target-${markOf('b')}`)).toBe('b 40%');
    expect(toldOf('b')).toBe('b 筋力（運動）判定 難易度13・成功40%');
    Object.assign(hand, { prospects: () => [{ ...prospect, chance: 0.25, check: { ability: 'dex', dc: 12 } }] });
    await struck();
    await press('turn-hand-use-action/plain/free');
    expect(toldOf('b')).toBe('b 敏捷力判定 難易度12・成功25%');
  });

  it('tells which way those a spell compels are pointed, as it is turned on a cell', async () => {
    await begun(['a......', '......G']);
    const steer: HandUse = {
      key: 'bonus/spell/compulsion/0',
      as: 'bonus',
      sort: 'spell',
      name: 'compulsion',
      asks: 'place',
      most: 1,
      times: 1,
      isReady: true,
      steers: true,
    };
    const taken = { cells: [1], caught: [] };
    Object.assign(hand, { takenAt: () => taken, taken: () => taken });
    await struck(steer);
    await press('turn-hand-spell-list');
    await press(`turn-hand-use-${steer.key}`);
    expect(words('turn-hand-armed')).toContain('強制：向き');
    hand.point({ who: null, cell: 1 });
    await settled();
    expect(words('turn-hand-toward')).toBe('東へ');
    hand.point({ who: null, cell: 7 });
    await settled();
    expect(words('turn-hand-toward')).toBe('南へ');
  });

  it('has one a spell compels moved that way at a press, and says which', async () => {
    await begun(['a....G']);
    expect(found('turn-hand-compelled')).toBeNull();
    const turn = { ...hand.turn()!, compelled: { spell: 'compulsion', way: 'northEast' } as const };
    Object.assign(hand, { turn: () => turn, laidOut: () => turn });
    await struck();
    expect(words('turn-hand-compelled')).toBe('強制で北東へ 動く');
    await press('turn-hand-compelled-move');
    expect(asked).toEqual([expect.objectContaining({ key: HAND_COMPELLED })]);
  });

  it('asks for no level where there is but the one a spell is written at', async () => {
    await begun(['a......', '......G'], 'a', { role: 'wizard' });
    await press('turn-hand-spell-list');
    await press('turn-hand-use-action/spell/sleep/1');
    expect(idsOf('turn-hand-level-')).toEqual([]);
  });

  it('has a spell there are several ways to cast chosen between them beside its levels, the first way to begin with', async () => {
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
      '言葉で告げる',
    ]);
    expect(idsOf('turn-hand-way-').map((way) => found(`turn-hand-way-${way}`)!.getAttribute('aria-pressed'))).toEqual([
      'true',
      'false',
      'false',
    ]);
    await press('turn-hand-way-stop');
    expect(hand.armed()?.key).toBe('action/spell/suggestion/2/stop');
    expect(found('turn-hand-way-stop')!.getAttribute('aria-pressed')).toBe('true');
    expect(idsOf('turn-hand-level-')).toEqual([]);
    await press('turn-hand-way-leave');
    expect(hand.armed()?.key).toBe('action/spell/suggestion/2/leave');
  });

  it('has the shape a druid takes chosen out of those it knows, each with what it is good for', async () => {
    await begun(['a......', '.......', '......G'], 'a', { role: 'druid', level: 4 });
    await press('turn-hand-spell-list');
    await press('turn-hand-use-bonus/spell/wild-shape-0.5-4/0/black-bear');
    const forms = found('turn-hand-forms') as HTMLSelectElement;
    expect(forms.getAttribute('aria-label')).toBe('姿');
    const told = [...forms.options].map(({ text }) => text.trim());
    expect(told).toHaveLength(6);
    expect(told.find((one) => one.startsWith('オオカミ'))).toBe(
      'オオカミ（AC12、歩行40フィート、かみつき +4（1d6+2刺突））'
    );
    expect(found('turn-hand-ways')).toBeNull();
    forms.selectedIndex = told.findIndex((one) => one.startsWith('オオカミ'));
    forms.dispatchEvent(new Event('change'));
    await settled();
    expect(hand.armed()?.key).toBe('bonus/spell/wild-shape-0.5-4/0/wolf');
    expect(words('turn-hand-hint')).toBe('どう使うか選んでください');
    expect(asked).toEqual([]);
    await press('turn-hand-do');
    expect(asked).toMatchObject([{ key: 'bonus/spell/wild-shape-0.5-4/0/wolf' }]);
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

  describe('a weapon pulled away', () => {
    const OBJECT = 'action/spell/telekinesis/5/object';
    const isShut = (id: string) => (found(id) as HTMLButtonElement).disabled;
    const isOn = (id: string) => found(id)!.getAttribute('aria-pressed') === 'true';

    it('has the weapon chosen and where to put it pressed for the one pressed, and asks for that as it is done', async () => {
      await begun(['a.G....', '.......', '.......'], 'a', { role: 'wizard', level: 9, seed: 't5' });
      const g = markOf('G');
      await press('turn-hand-spell-list');
      await press('turn-hand-use-action/spell/telekinesis/5/creature');
      await press('turn-hand-way-object');
      expect([hand.armed()?.key, found('turn-hand-carry-items')]).toEqual([OBJECT, null]);
      await press(`turn-hand-target-${g}`);
      expect(asked).toEqual([]);
      expect(words('turn-hand-hint')).toBe('G 落とす所を押す');
      expect(found('turn-hand-carry-items')!.getAttribute('aria-label')).toBe('Gの武器');
      expect(idsOf('turn-hand-carry-item-')).toEqual(['Scimitar', 'Shortbow']);
      expect([isOn('turn-hand-carry-item-Scimitar'), isOn('turn-hand-carry-item-Shortbow')]).toEqual([true, false]);
      expect(isShut('turn-hand-do')).toBe(true);
      await press('turn-hand-carry-item-Shortbow');
      expect([isOn('turn-hand-carry-item-Scimitar'), isOn('turn-hand-carry-item-Shortbow')]).toEqual([false, true]);
      hand.carry({ cell: 12 });
      await settled();
      expect([words('turn-hand-hint'), isShut('turn-hand-do')]).toEqual(['G 短弓 → 15フィート先', false]);
      await press('turn-hand-do');
      expect(asked).toMatchObject([{ key: OBJECT, targets: [g], at: 12, item: 'Shortbow' }]);
    });
  });

  describe('one gripped and moved', () => {
    const CREATURE = 'action/spell/telekinesis/5/creature';
    const isShut = (id: string) => (found(id) as HTMLButtonElement).disabled;
    const isOn = (id: string) => found(id)!.getAttribute('aria-pressed') === 'true';

    it('has where to move the one pressed chosen, there or where they stand, and how high, and asks for that', async () => {
      await begun(['a.G....', '.......', '.......'], 'a', { role: 'wizard', level: 9, seed: 't5' });
      const g = markOf('G');
      await press('turn-hand-spell-list');
      await press(`turn-hand-use-${CREATURE}`);
      await press(`turn-hand-target-${g}`);
      expect(asked).toEqual([]);
      expect(words('turn-hand-hint')).toBe('G 行き先を押す（30フィートまで）');
      expect([found('turn-hand-carry-items'), found('turn-hand-carry-lift'), isShut('turn-hand-do')]).toEqual([
        null,
        null,
        true,
      ]);
      await press(`turn-hand-target-${g}`);
      expect(asked).toEqual([]);
      expect([words('turn-hand-hint'), words('turn-hand-carry-lift'), isOn('turn-hand-carry-lift')]).toEqual([
        'G → その場',
        '30フィート持ち上げる',
        false,
      ]);
      await press('turn-hand-carry-lift');
      expect(isOn('turn-hand-carry-lift')).toBe(true);
      await press('turn-hand-carry-lift');
      expect(isOn('turn-hand-carry-lift')).toBe(false);
      await press('turn-hand-carry-lift');
      hand.carry({ cell: 12 });
      await settled();
      expect([words('turn-hand-hint'), isOn('turn-hand-carry-lift'), isShut('turn-hand-do')]).toEqual([
        'G → 15フィート先',
        true,
        false,
      ]);
      await press('turn-hand-do');
      expect(asked).toMatchObject([{ key: CREATURE, targets: [g], at: 12, up: 30 }]);
    });
  });

  describe('a store of healing', () => {
    const HANDS = 'bonus/deed/Lay on Hands';
    const amount = () => (found('turn-hand-pool-amount') as HTMLInputElement).value;
    const isOn = (id: string) => found(id)!.getAttribute('aria-pressed') === 'true';
    const isShut = (id: string) => (found(id) as HTMLButtonElement).disabled;

    async function handsOnB(kept: object = {}): Promise<string> {
      await begun(['ab.....', '......G'], 'a', { role: 'paladin', level: 3 });
      const b = markOf('b');
      rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 6;
      floor.run.fighters = JSON.stringify({
        [b]: { effects: [{ name: 'Venom', from: 'x', condition: 'poisoned' }] },
        [markOf('a')]: kept,
      });
      await settled();
      await press(`turn-hand-use-${HANDS}`);
      return b;
    }

    it('lays out how much to heal and what to end for the one pressed, and asks for that as it is done', async () => {
      const b = await handsOnB();
      expect(toldOf('b')).toBe('b 6回復');
      await press(`turn-hand-target-${b}`);
      expect(asked).toEqual([]);
      expect(words('turn-hand-hint')).toBe('b HP 6/12');
      expect([amount(), isOn('turn-hand-cure-poisoned'), words('turn-hand-pool-left')]).toEqual([
        '6',
        true,
        '蓄え15 → 4',
      ]);
      expect(words('turn-hand-pool')).toBe('− ＋ 毒に侵されている 5 蓄え15 → 4');
      for (let times = 0; times < 5; times++) await press('turn-hand-pool-more');
      expect([amount(), isShut('turn-hand-pool-more'), words('turn-hand-pool-left')]).toEqual([
        '10',
        true,
        '蓄え15 → 0',
      ]);
      await press('turn-hand-cure-poisoned');
      expect([amount(), isOn('turn-hand-cure-poisoned'), isShut('turn-hand-pool-more')]).toEqual(['10', false, false]);
      const input = found('turn-hand-pool-amount') as HTMLInputElement;
      input.value = '20';
      input.dispatchEvent(new Event('change'));
      await settled();
      expect([amount(), words('turn-hand-pool-left')]).toEqual(['15', '蓄え15 → 0']);
      input.value = 'many';
      input.dispatchEvent(new Event('change'));
      await settled();
      expect(amount()).toBe('15');
      await press('turn-hand-cure-poisoned');
      await press('turn-hand-pool-less');
      expect([amount(), isOn('turn-hand-cure-poisoned'), words('turn-hand-pool-left')]).toEqual([
        '9',
        true,
        '蓄え15 → 1',
      ]);
      await press('turn-hand-do');
      expect(asked).toMatchObject([{ key: HANDS, targets: [b], amount: 9, cures: ['poisoned'] }]);
    });

    it('is done at a second press on the one pressed, and not while nothing is drawn', async () => {
      const b = await handsOnB();
      await press(`turn-hand-target-${b}`);
      await press('turn-hand-cure-poisoned');
      for (let times = 0; times < 6; times++) await press('turn-hand-pool-less');
      expect([amount(), isShut('turn-hand-pool-less'), isShut('turn-hand-do')]).toEqual(['0', true, true]);
      await press(`turn-hand-target-${b}`);
      expect(asked).toEqual([]);
      await press('turn-hand-pool-more');
      await press(`turn-hand-target-${b}`);
      expect(asked).toMatchObject([{ key: HANDS, targets: [b], amount: 1, cures: [] }]);
    });

    it('leaves an ending chosen to be taken back, however little the store has besides', async () => {
      const b = await handsOnB({ used: { 'Lay on Hands pool': 10 } });
      await press(`turn-hand-target-${b}`);
      const chip = 'turn-hand-cure-poisoned';
      expect([amount(), isOn(chip), isShut(chip), isShut('turn-hand-pool-more')]).toEqual(['0', true, false, true]);
      await press(chip);
      expect([amount(), isOn(chip), words('turn-hand-pool-left')]).toEqual(['0', false, '蓄え5 → 5']);
    });

    it('offers no ending the store cannot pay for, and starts again for somebody else pressed', async () => {
      const b = await handsOnB({ used: { 'Lay on Hands pool': 12 } });
      await press(`turn-hand-target-${b}`);
      expect([amount(), isOn('turn-hand-cure-poisoned'), isShut('turn-hand-cure-poisoned')]).toEqual([
        '3',
        false,
        true,
      ]);
      await press('turn-hand-pool-less');
      expect(amount()).toBe('2');
      await press(`turn-hand-target-${markOf('a')}`);
      expect([words('turn-hand-hint'), amount(), found('turn-hand-cure-poisoned')]).toEqual(['a HP 12/12', '0', null]);
      await press(`turn-hand-target-${b}`);
      expect(amount()).toBe('3');
    });
  });

  it('lays out what the party carries at a list of its own, while they carry anything', async () => {
    floor = await floorInFight(['ab.....', '......G'], 'a', { role: 'wizard' });
    floor.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: {}, goods: {} });
    await laidOut();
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

  it('puts a spell where it is pointed, telling how many that would catch, and not where it is cast on nobody', async () => {
    await begun(['a......', '......G'], 'a', { role: 'wizard' });
    const isShut = () => (found('turn-hand-do') as HTMLButtonElement).disabled;
    await press('turn-hand-spell-list');
    await press('turn-hand-use-action/spell/sleep/1');
    expect(words('turn-hand-hint')).toBe('敵1体を巻き込みます');
    hand.point({ who: null, cell: 3 });
    await settled();
    expect([words('turn-hand-hint'), isShut()]).toEqual(['だれも巻き込みません', true]);
    await press('turn-hand-do');
    expect(asked).toEqual([]);
    hand.point({ who: null, cell: 13 });
    await settled();
    expect(isShut()).toBe(false);
    await press('turn-hand-do');
    expect(asked).toMatchObject([{ key: 'action/spell/sleep/1', at: 13, targets: [markOf('G')] }]);
  });

  describe('an area cast on those picked of whom it catches', () => {
    const isShut = (id: string) => (found(id) as HTMLButtonElement).disabled;
    const isOn = (id: string) => found(id)!.getAttribute('aria-pressed') === 'true';
    const putAt = async (cell: number) => {
      fixture.debugElement.injector.get(HandPressService).press({ who: null, cell }, false);
      await settled();
    };

    it('lays out whom an area put down catches, foes picked, and asks for those picked as it is done', async () => {
      await begun(['a.....', '...GH.', '....b.'], 'a', { role: 'wizard', level: 9, seed: 't5' });
      const [g, h, b] = ['G', 'H', 'b'].map(markOf);
      await press('turn-hand-spell-list');
      await press('turn-hand-use-action/spell/sleep/1');
      expect(found('turn-hand-picks')).toBeNull();
      await putAt(10);
      expect(words('turn-hand-hint')).toBe('選んだ者だけ');
      expect(idsOf('turn-hand-pick-').sort()).toEqual([g, h, b].sort());
      expect([words(`turn-hand-pick-${b}`), isOn(`turn-hand-pick-${b}`), isOn(`turn-hand-pick-${g}`)]).toEqual([
        'b（味方）',
        false,
        true,
      ]);
      expect(words('turn-hand-do')).toBe('選んだ相手に使う（2）');
      await press(`turn-hand-pick-${b}`);
      await press(`turn-hand-pick-${g}`);
      await press(`turn-hand-pick-${h}`);
      expect([words('turn-hand-do'), isOn(`turn-hand-pick-${b}`), isOn(`turn-hand-pick-${g}`)]).toEqual([
        '選んだ相手に使う（1）',
        true,
        false,
      ]);
      await press(`turn-hand-pick-${b}`);
      expect(isShut('turn-hand-do')).toBe(true);
      await press(`turn-hand-pick-${h}`);
      expect(asked).toEqual([]);
      await press('turn-hand-do');
      expect(asked).toMatchObject([{ key: 'action/spell/sleep/1', at: 10, targets: [h] }]);
    });

    it('tells how many may be spared, and tells it again each time one more is refused', async () => {
      await begun(['abcG..', '...d..', '......'], 'a', { role: 'wizard', level: 9, seed: 't5' });
      const g = markOf('G');
      await press('turn-hand-spell-list');
      await press('turn-hand-use-action/spell/burning-hands/1');
      await putAt(8);
      const most = () => found('turn-hand-picks-most')!;
      expect([words('turn-hand-hint'), most().classList.contains('animate-limit-glow')]).toEqual([
        '外す者を選ぶ（2体まで）',
        false,
      ]);
      const hit = ['b', 'c', 'd'].map(markOf).find((who) => isOn(`turn-hand-pick-${who}`))!;
      await press(`turn-hand-pick-${hit}`);
      const glowing = most();
      expect([isOn(`turn-hand-pick-${hit}`), glowing.classList.contains('animate-limit-glow')]).toEqual([true, true]);
      await press(`turn-hand-pick-${g}`);
      expect([isOn(`turn-hand-pick-${g}`), most() === glowing]).toEqual([true, false]);
      expect(words('turn-hand-do')).toBe('ここに使う');
      await press('turn-hand-do');
      expect(asked).toMatchObject([{ key: 'action/spell/burning-hands/1', at: 8 }]);
      expect(asked[0].spared).toHaveLength(2);
      expect(asked[0].spared).not.toContain(hit);
    });
  });

  it('turns a blow on a friend as well once that is asked for, and not of what is taken up next', async () => {
    await begun(['ab.G..']);
    const isShown = (letter: string): boolean => found(`turn-hand-target-${markOf(letter)}`) !== null;
    await press(`turn-hand-use-${LONGSWORD}`);
    expect(found('turn-hand-whoever')!.getAttribute('aria-pressed')).toBe('false');
    expect([words('turn-hand-whoever'), isShown('b'), isShown('G')]).toEqual(['味方にも向ける', false, true]);
    await press('turn-hand-whoever');
    expect(found('turn-hand-whoever')!.getAttribute('aria-pressed')).toBe('true');
    expect([isShown('b'), isShown('G')]).toEqual([true, true]);
    await press(`turn-hand-use-${LONGSWORD}`);
    await press(`turn-hand-use-${LONGSWORD}`);
    expect([found('turn-hand-whoever')!.getAttribute('aria-pressed'), isShown('b')]).toEqual(['false', false]);
    await press('turn-hand-whoever');
    await press(`turn-hand-target-${markOf('b')}`);
    expect(asked).toMatchObject([{ key: LONGSWORD, targets: [markOf('b')], whoever: true }]);
  });

  it('asks for something else done at once with nothing of whom a blow was to be turned on', async () => {
    await begun(['ab.G..']);
    await press(`turn-hand-use-${LONGSWORD}`);
    await press('turn-hand-whoever');
    await press('turn-hand-use-action/plain/dodge');
    expect(asked).toEqual([expect.not.objectContaining({ whoever: true })]);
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
    const targets = [markOf('G'), markOf('G'), markOf('H')];
    expect(asked).toMatchObject([{ key: 'action/spell/magic-missile/1', targets }]);
  });

  it('lays out how many darts go at each of those picked, for one more or fewer to go at them', async () => {
    await begun(['a......', '.G...H.'], 'a', { role: 'wizard' });
    await press('turn-hand-spell-list');
    await press('turn-hand-use-action/spell/magic-missile/1');
    expect(found('turn-hand-shots')).toBeNull();
    await press('turn-hand-share');
    const [g, h] = [markOf('G'), markOf('H')];
    await press(`turn-hand-target-${g}`);
    await press(`turn-hand-target-${h}`);
    const counts = () => [g, h].map((who) => words(`turn-hand-shots-count-${who}`));
    const isShut = (id: string) => (found(id) as HTMLButtonElement).disabled;
    expect(found('turn-hand-shots')!.getAttribute('aria-label')).toBe('相手ごとの本数');
    expect(found(`turn-hand-shots-${g}`)!.getAttribute('aria-label')).toBe('G');
    expect(found(`turn-hand-shots-more-${h}`)!.getAttribute('aria-label')).toBe('Hへの本数を1本増やす');
    expect(counts()).toEqual(['2', '1']);
    expect([isShut(`turn-hand-shots-more-${h}`), isShut(`turn-hand-shots-less-${h}`)]).toEqual([false, true]);
    expect([isShut(`turn-hand-shots-more-${g}`), isShut(`turn-hand-shots-less-${g}`)]).toEqual([true, false]);
    await press(`turn-hand-shots-more-${h}`);
    expect(counts()).toEqual(['1', '2']);
    expect([toldOf('G'), toldOf('H')]).toEqual(['G 必ず当たる・平均4', 'H 必ず当たる・平均4×2']);
    await press(`turn-hand-shots-less-${h}`);
    expect(counts()).toEqual(['2', '1']);
    expect(asked).toEqual([]);
    await press(`turn-hand-shots-less-${g}`);
    await press('turn-hand-do');
    expect(asked).toMatchObject([{ key: 'action/spell/magic-missile/1', targets: [g, h, h] }]);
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
      expect([name, takes]).toEqual(['長剣', 'アクション']);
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
      expect(words('turn-hand-tip')).toBe('2マス歩く 残り4マス 離れるときに攻撃を受けます 攻撃を受けて歩く キャンセル');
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

  describe('with no fight on', () => {
    let orders: PartyOrderEvent[];
    let stop: () => void;

    beforeEach(() => {
      orders = [];
      stop = partyOrder$.subscribe((order) => orders.push(order));
    });

    afterEach(() => stop());

    async function about(role: AdventurerRole, ...rows: string[]): Promise<void> {
      floor = littleFloor(rows);
      floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role, level: 5 });
      await TestBed.inject(AdventureBoardService).prepare(floor.run);
      hand = TestBed.inject(HandTurnService);
      hand.callFor(markOf('a'));
      fixture = TestBed.createComponent(TurnHandBandComponent);
      await settled();
    }

    it('lays the spells out at once, and the others who may in place of what is left of a turn', async () => {
      await about('cleric', 'ab.');
      expect(found('turn-hand')!.getAttribute('aria-label')).toBe('aが唱える呪文と使う特徴');
      expect(found('turn-hand-spells')).not.toBeNull();
      expect(idsOf('turn-hand-caster-')).toEqual([markOf('a'), markOf('b')]);
      expect(found('turn-hand-feet')!.parentElement!.classList).toContain('hidden');
      expect(found('turn-hand-auto')).toBeNull();
      expect(fixture.nativeElement.querySelector('[data-testid="turn-hand-of-bonus"]')).toBeNull();
      expect(words('turn-hand-end')).toBe('探索に戻る 戻る');

      await press(`turn-hand-caster-${markOf('b')}`);
      expect(found(`turn-hand-caster-${markOf('b')}`)!.getAttribute('aria-pressed')).toBe('true');
      expect(hand.turn()!.current.piece).toBe(floor.piece('b'));
      expect(found('turn-hand-spells')).toBeNull();
      await press('turn-hand-end');
      expect(found('turn-hand')).toBeNull();
    });

    it('lays out what the party carries where that was asked for, for each of them in turn', async () => {
      await about('cleric', 'ab.');
      floor.run.pouch = writeRunPouch({ gold: 0, items: { 'potion-of-healing': 1 }, worn: {} });
      await settled();
      hand.callFor(markOf('a'), 'items');
      await settled();
      expect([found('turn-hand-spells'), found('turn-hand-items')].map((one) => one !== null)).toEqual([false, true]);
      await press(`turn-hand-caster-${markOf('b')}`);
      expect(found('turn-hand-items')).not.toBeNull();
      await press('turn-hand-use-bonus/pouch/potion-of-healing');
      expect(found('turn-hand-items')).toBeNull();
      floor.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: {}, goods: {} });
      await settled();
      hand.callFor(markOf('a'), 'items');
      await settled();
      expect([found('turn-hand-spells'), found('turn-hand-items')]).toEqual([null, null]);
    });

    it('says how long what has been taken up takes, and casts it as a ritual or out of a slot as chosen', async () => {
      await about('paladin', 'a..');
      const DETECT = 'action/spell/detect-poison-and-disease';
      await press(`turn-hand-use-${DETECT}/ritual`);
      expect(orders).toEqual([]);
      expect(found('turn-hand-spells')).toBeNull();
      expect(words('turn-hand-takes')).toBe('所要10分');
      expect(['ritual', '1'].map((level) => words(`turn-hand-level-${level}`))).toEqual(['儀式', '1レベル']);
      expect(words('turn-hand-do')).toBe('唱える');
      await press('turn-hand-level-1');
      expect(words('turn-hand-takes')).toBe('所要6秒');
      await press('turn-hand-do');
      expect(orders).toMatchObject([{ doing: 'cast', who: markOf('a'), order: { key: `${DETECT}/1` } }]);
    });

    it('offers a spell only a ritual is left of as one', async () => {
      await about('paladin', 'a..');
      floor.run.fighters = JSON.stringify({ [markOf('a')]: { used: { 'slot:1': 4, 'slot:2': 2 } } });
      await settled();
      await press('turn-hand-use-action/spell/detect-poison-and-disease/ritual');
      expect(idsOf('turn-hand-level-')).toEqual(['ritual']);
    });
  });

  describe('what a ranger knows of whoever is under its mark', () => {
    const marked = async (level: number): Promise<void> => {
      await begun(['a....G'], 'a', { role: 'ranger', level });
      const [me, foe] = [markOf('a'), markOf('G')];
      floor.piece('G').rulesKey = '5.2.1/skeleton';
      const mark = { name: 'hunters-mark', from: me, boon: { marked: [{ dice: '1d6', type: 'force' }] } };
      floor.run.fighters = JSON.stringify({ [foe]: { effects: [mark] } });
      await settled();
    };

    it('is told in its turn from level 3, by what it is of', async () => {
      await marked(3);
      expect(words('turn-hand-lore')).toBe('狩人の印：G 免疫 毒、消耗、毒に侵されている 脆弱 打撃');
    });

    it('is told of nobody by one that has not learnt it', async () => {
      await marked(2);
      expect(found('turn-hand-lore')).toBeNull();
    });
  });

  it('has lights put up one by one, told how many there are and of one too far off, and casts them all at once', async () => {
    const seed = seedKnowing('dancing-lights', 'wizard', 5);
    await begun(['a.............G'], 'a', { role: 'wizard', level: 5, seed });
    const lights = TestBed.inject(HandPlacesService);
    hand.choose(hand.turn()!.uses.find(({ name }) => name === 'dancing-lights')!);
    await settled();
    const isShut = () => (found('turn-hand-do') as HTMLButtonElement).disabled;
    expect([words('turn-hand-places-hint'), words('turn-hand-places-count'), isShut()]).toEqual([
      '床を押して場所を選んでください',
      '光 0/4',
      true,
    ]);
    for (const cell of [2, 9]) lights.press(cell);
    await settled();
    expect([words('turn-hand-places-count'), words('turn-hand-places-stop'), isShut()]).toEqual([
      '光 2/4',
      'ほかから20フィートより離れた所があります',
      true,
    ]);
    lights.press(5);
    await settled();
    expect([found('turn-hand-places-stop'), isShut()]).toEqual([null, false]);
    await press('turn-hand-do');
    expect(asked).toMatchObject([{ points: [2, 9, 5] }]);
  });

  it('has the cubes of a storm of fire put side by side, telling whom they catch and of one that touches no other', async () => {
    const seed = seedKnowing('fire-storm', 'sorcerer', 13);
    await begun(['a.........', '..........', '.......GH.', '..........'], 'a', { role: 'sorcerer', level: 13, seed });
    const cubes = TestBed.inject(HandPlacesService);
    hand.choose(hand.turn()!.uses.find(({ name }) => name === 'fire-storm')!);
    await settled();
    expect(words('turn-hand-places-count')).toBe('立方体 0/10');
    cubes.press(27);
    await settled();
    const caught = words('turn-hand-places-caught');
    cubes.press(3);
    await settled();
    expect([words('turn-hand-places-count'), words('turn-hand-places-stop')]).toEqual([
      '立方体 2/10',
      'ほかの立方体に接していない所があります',
    ]);
    cubes.press(3);
    cubes.press(25);
    await settled();
    expect([caught, found('turn-hand-places-stop')]).toEqual(['敵2体を巻き込みます', null]);
    await press('turn-hand-do');
    expect(asked).toMatchObject([{ points: [27, 25] }]);
  });

  it('has the hit points of a spell that divides them told of each picked out, and changed there', async () => {
    const seed = seedKnowing('mass-heal', 'cleric', 17);
    await begun(['abc..G'], 'a', { role: 'cleric', level: 17, seed });
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 2;
    await settled();
    hand.choose(hand.turn()!.uses.find(({ name }) => name === 'mass-heal')!);
    await settled();
    const share = () => (found(`turn-hand-share-amount-${markOf('b')}`) as HTMLInputElement).value;
    expect(found('turn-hand-shares')!.getAttribute('aria-label')).toBe('相手ごとに分ける回復量');
    expect(share()).toBe('10');
    await press(`turn-hand-share-less-${markOf('b')}`);
    expect(share()).toBe('9');
    hand.turnOnPicked();
    const [{ targets, shares }] = asked;
    expect(shares![targets!.indexOf(markOf('b'))]).toBe(9);
  });

  describe('the ways a spell that has been taken up is cast', () => {
    it('is from the space of the one its caster perceives through, as chosen', async () => {
      floor = await floorInFight(['a.b..G'], 'a', { role: 'warlock', level: 5 });
      const [me, friend] = [markOf('a'), markOf('b')];
      const gaze = { name: 'Gaze of Two Minds', from: me, boon: { through: { who: friend, casts: true } } };
      floor.run.fighters = JSON.stringify({ [me]: { effects: [gaze] } });
      await laidOut();
      await press('turn-hand-spell-list');
      await press('turn-hand-use-action/spell/fire-bolt/0');
      expect(words('turn-hand-through')).toBe('bの位置から');
      expect(found('turn-hand-through')!.getAttribute('aria-pressed')).toBe('false');
      await press('turn-hand-through');
      expect(found('turn-hand-through')!.getAttribute('aria-pressed')).toBe('true');
      expect(idsOf('turn-hand-target-')).toContain(markOf('G'));
    });

    it('is bent by a sorcerer as chosen, each way told with the points it takes', async () => {
      await begun(['a....G'], 'a', { role: 'sorcerer', level: 5 });
      await press('turn-hand-spell-list');
      await press('turn-hand-use-action/spell/sorcerous-burst/0/acid');
      expect(idsOf('turn-hand-bend-')).toEqual(['quickened']);
      expect(words('turn-hand-bend-quickened')).toBe('呪文をすばやく 2点');
      await press('turn-hand-bend-quickened');
      expect(found('turn-hand-bend-quickened')!.getAttribute('aria-pressed')).toBe('true');
      await press(`turn-hand-target-${markOf('G')}`);
      expect(asked).toMatchObject([{ key: 'action/spell/sorcerous-burst/0/acid~quickened', targets: [markOf('G')] }]);
    });
  });

  it('has the turn end, and has the one whose turn it is see to itself', async () => {
    await begun(['a....G']);
    await press('turn-hand-end');
    expect(asked).toMatchObject([{ key: 'end' }]);
    await press('turn-hand-auto');
    expect(floor.piece('a').autoPlay).toBe('1');
  });
});
