import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { CHOHAN_SCENE_LOADER } from '@axe/application/chohan/chohan-scene-loader';
import { MinigameLookService } from '@axe/application/minigame/minigame-look.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { readBet } from '@axe/domain/chohan/chohan-bet';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { DataElement, DataElementType } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ChohanPanelComponent } from '@axe/features/chohan/chohan-panel/chohan-panel.component';
import { ChohanStageComponent } from '@axe/features/chohan/chohan-stage/chohan-stage.component';
import type { ChohanScenePoint } from '@axe/infrastructure/chohan-3d/chohan-scene-port';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChohanPanelComponent', () => {
  let fixture: ComponentFixture<ChohanPanelComponent>;
  let table: ChohanTable;

  function element<T extends HTMLElement>(testId: string): T | null {
    return (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${testId}"]`);
  }

  function text(testId: string): string {
    return element(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  async function press(testId: string): Promise<void> {
    element<HTMLButtonElement>(testId)!.click();
    await settled();
  }

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  function stage(): ChohanStageComponent {
    return fixture.debugElement.query(By.directive(ChohanStageComponent)).componentInstance as ChohanStageComponent;
  }

  const CUP: ChohanScenePoint = { kind: 'cup' };
  const CHO: ChohanScenePoint = { kind: 'side', side: 'cho' };
  const HAN: ChohanScenePoint = { kind: 'side', side: 'han' };

  /** Presses a point of the scene, or takes back from it, as the stage tells the panel. */
  async function onScene(point: ChohanScenePoint, how: 'press' | 'lift' = 'press'): Promise<void> {
    if (how === 'press') stage().pressed.emit(point);
    else stage().lifted.emit(point);
    await settled();
  }

  function amount(): number {
    return Number(element<HTMLInputElement>('chohan-amount')?.value);
  }

  function sideChosen(): string | null {
    return element('chohan-side-cho')?.getAttribute('aria-checked') === 'true' ? 'cho' : 'han';
  }

  async function typeAmount(points: number): Promise<void> {
    const input = element<HTMLInputElement>('chohan-amount')!;
    input.value = String(points);
    input.dispatchEvent(new Event('input'));
    await settled();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [ChohanPanelComponent],
      providers: [...TEST_PROVIDERS, { provide: CHOHAN_SCENE_LOADER, useValue: () => Promise.resolve(null) }],
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'アリス';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new ChohanTable(CHOHAN_TABLE_IDENTIFIER);
    table.initialize();
    fixture = TestBed.createComponent(ChohanPanelComponent);
  });

  afterEach(() => {
    fixture.destroy();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    localStorage.clear();
  });

  it('opens a round from the cup shaken, with this seat dealing and its points shown', async () => {
    await settled();

    expect(text('chohan-status')).toBe('まだ場が立っていません');
    expect(text('chohan-points')).toContain('1,000');
    await press('chohan-shake');

    expect(table.currentPhase).toBe('open');
    expect(text('chohan-status')).toBe('アリス（あなた）が壺を伏せました・0人が張っています');
    expect(element('chohan-stage-cup-down')).not.toBeNull();
  });

  it('puts a bet of points down on the side chosen, and lists it as this seat’s', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();
    await press('chohan-side-han');
    await press('chohan-amount-all');
    await press('chohan-bet');

    expect(readBet(PeerCursor.myCursor.chohanBet)).toEqual({
      round: 'r1',
      side: 'han',
      amount: 1000,
      stake: { kind: 'points' },
    });
    expect(text('chohan-bet-row-mine')).toContain('アリス（あなた）');
    expect(text('chohan-bet')).toBe('張り直す');
  });

  it("asks before it stakes a character's number, showing what it comes to either way", async () => {
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.owner = 'me';
    const gold = DataElement.create('所持金', 20, { type: DataElementType.NUMBER_RESOURCE, currentValue: '12' });
    piece.detailDataElement!.appendChild(gold);
    table.open('r1', 'me-peer', 1);
    await settled();
    const select = element<HTMLSelectElement>('chohan-stake')!;
    const option = [...select.options].find((each) => each.textContent!.includes('所持金'))!;
    select.value = option.value;
    select.dispatchEvent(new Event('change'));
    await settled();
    await press('chohan-amount-all');
    await press('chohan-bet');

    expect(PeerCursor.myCursor.chohanBet).toBe('');
    expect([text('chohan-check-now'), text('chohan-check-win'), text('chohan-check-lose')]).toEqual([
      '12',
      '20 (+8)',
      '0 (−12)',
    ]);
    await press('chohan-check-cancel');
    expect(element('chohan-stake-check')).toBeNull();
    expect(PeerCursor.myCursor.chohanBet).toBe('');

    await press('chohan-bet');
    await press('chohan-check-ok');
    expect(readBet(PeerCursor.myCursor.chohanBet)?.stake).toEqual({
      kind: 'item',
      character: piece.identifier,
      item: gold.identifier,
    });
  });

  it('calls the round out with what each bet came to', async () => {
    table.open('r1', 'me-peer', 1);
    TestBed.inject(ChohanService).bet('cho', 200, { kind: 'points' });
    table.show([4, 6], 2);
    await settled();

    expect(text('chohan-called')).toBe('四・六の丁丁に張った1人の勝ち');
    expect(text('chohan-row-outcome')).toBe('+200');
    expect(element('chohan-stage-stamp')?.textContent?.trim()).toBe('丁');
  });

  it('lets a seat that only watches see the round and do nothing in it', async () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    await settled();

    expect(element('chohan-shake')).toBeNull();
    expect(element('chohan-watch-only')).not.toBeNull();
    table.open('r1', 'someone', 1);
    await settled();
    expect(element('chohan-bet-form')).toBeNull();
    expect(element('chohan-call')).toBeNull();
  });

  it('stacks the amount to bet once more with each press of a side of the scene, and starts over on the other', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();
    expect(stage().draft()).toBeNull();
    expect(stage().describe()(CHO, false)).toEqual({
      title: '丁（偶数）',
      aside: '1:1',
      hint: '押す：100点積む　右クリック：1回分戻す',
    });

    await onScene(CHO);
    await onScene(CHO);
    await onScene(CHO);
    expect([sideChosen(), amount()]).toEqual(['cho', 300]);
    expect(stage().draft()).toEqual({ side: 'cho', amount: 300, label: '下書き', change: '300' });
    expect(stage().describe()(HAN, true)?.hint).toBe('タップ：100点積む　長押し：1回分戻す');

    await onScene(HAN);
    expect([sideChosen(), amount()]).toEqual(['han', 100]);
    await onScene(HAN);
    await onScene(HAN, 'lift');
    await onScene(CHO, 'lift');
    expect(amount()).toBe(100);
    await onScene(HAN, 'lift');
    expect(stage().draft()).toBeNull();
    expect(PeerCursor.myCursor.chohanBet).toBe('');
  });

  it('takes an amount set by hand as the step stacked from there, and puts the bet down with 張る', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();
    await onScene(HAN);
    await onScene(HAN);
    await typeAmount(50);
    expect(stage().describe()(HAN, false)?.hint).toBe('押す：50点積む　右クリック：1回分戻す');
    await onScene(HAN);
    await onScene(HAN);
    expect(amount()).toBe(100);

    await press('chohan-bet');
    expect(readBet(PeerCursor.myCursor.chohanBet)).toMatchObject({ round: 'r1', side: 'han', amount: 100 });
    expect(stage().draft()).toBeNull();
  });

  it('stacks no more than the stake holds', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();
    await typeAmount(600);
    await onScene(CHO);
    await onScene(CHO);

    expect(amount()).toBe(600);
    expect(text('chohan-refused')).toBe('張るものの値より多くは張れません');
  });

  it('shakes the cup from the scene while no round is open, and calls the round from it once a bet is down', async () => {
    await settled();
    expect(stage().describe()(CUP, false)).toEqual({ title: '壺を振る', hint: '場を立てる' });
    await onScene(CUP);
    expect(table.currentPhase).toBe('open');

    expect(stage().describe()(CUP, false)).toBeNull();
    await press('chohan-bet');
    expect(stage().describe()(CUP, false)).toEqual({ title: '壺を開ける（勝負）', aside: '胴元だけ', hint: '' });
    await onScene(CUP);
    expect(table.currentPhase).toBe('shown');
  });

  it('lets a seat that only watches press nothing on the scene', async () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    table.open('r1', 'someone', 1);
    await settled();

    expect(stage().describe()(CHO, false)).toBeNull();
    expect(stage().describe()(CUP, false)).toBeNull();
    await onScene(CHO);
    expect(stage().draft()).toBeNull();
  });

  it('spreads the scene over the panel, folding the bet to three rows and hiding the bets and the throws before', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();
    await press('chohan-enlarge');

    expect(stage().enlarged()).toBe(true);
    expect(element('chohan-history')).toBeNull();
    expect(element('chohan-bets')).toBeNull();
    expect(element('chohan-strip')?.querySelector('[data-testid="chohan-bet-form"]')).not.toBeNull();
    expect(element('chohan-call')).not.toBeNull();
    await press('chohan-side-han');
    await press('chohan-bet');
    expect(readBet(PeerCursor.myCursor.chohanBet)).toMatchObject({ side: 'han', amount: 100 });

    await press('chohan-enlarge');
    expect(stage().enlarged()).toBe(false);
    expect(element('chohan-history')).not.toBeNull();
  });

  it('dresses the table as this browser chooses, or as the room does', async () => {
    await settled();
    await press('chohan-look-button');
    await press('chohan-look-casino');

    expect(TestBed.inject(MinigameLookService).look()).toBe('casino');
    expect(element('chohan-stage')?.getAttribute('data-look')).toBe('casino');
    await press('chohan-look-button');
    await press('chohan-look-room');
    expect(element('chohan-stage')?.getAttribute('data-look')).toBe('wa');
  });
});
