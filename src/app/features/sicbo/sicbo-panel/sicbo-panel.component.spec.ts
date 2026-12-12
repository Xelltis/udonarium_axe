import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MinigameLookService } from '@axe/application/minigame/minigame-look.service';
import { SicboService } from '@axe/application/sicbo/sicbo.service';
import { SICBO_SCENE_LOADER } from '@axe/application/sicbo/sicbo-scene-loader';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement, DataElementType } from '@axe/domain/data/data-element';
import { POINTS_STAKE } from '@axe/domain/minigame/minigame-stake';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { readBet } from '@axe/domain/sicbo/sicbo-bet';
import { SICBO_TABLE_IDENTIFIER, SicboTable } from '@axe/domain/sicbo/sicbo-table';
import { SicboPanelComponent } from '@axe/features/sicbo/sicbo-panel/sicbo-panel.component';
import { SicboStageComponent } from '@axe/features/sicbo/sicbo-stage/sicbo-stage.component';
import type { SicboScenePoint } from '@axe/infrastructure/sicbo-3d/sicbo-scene-port';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('SicboPanelComponent', () => {
  let fixture: ComponentFixture<SicboPanelComponent>;
  let table: SicboTable;

  function element<T extends HTMLElement>(testId: string): T | null {
    return (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${testId}"]`);
  }

  function text(testId: string): string {
    return element(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  /**
   * The text of each part a selector finds under a test id, or of the element itself with no selector,
   * each part's own parts parted by a space.
   */
  function parts(testId: string, selector?: string): string[] {
    const found = element(testId);
    const all = selector ? [...(found?.querySelectorAll(selector) ?? [])] : found ? [found] : [];
    return all.map((part) => [...part.children].map((child) => child.textContent?.trim()).join(' '));
  }

  function mark(spot: string, kind: 'mine' | 'draft' | 'others'): string | null {
    return (
      element(`sicbo-spot-${spot}`)?.querySelector(`[data-testid="sicbo-mark-${kind}"]`)?.textContent?.trim() ?? null
    );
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

  function stage(): SicboStageComponent {
    return fixture.debugElement.query(By.directive(SicboStageComponent)).componentInstance as SicboStageComponent;
  }

  const DISH: SicboScenePoint = { kind: 'dish' };

  function spot(name: string): SicboScenePoint {
    return { kind: 'spot', spot: name } as SicboScenePoint;
  }

  /** Presses a point of the scene, or takes back from it, as the stage tells the panel. */
  async function onScene(point: SicboScenePoint, how: 'press' | 'lift' = 'press'): Promise<void> {
    if (how === 'press') stage().pressed.emit(point);
    else stage().lifted.emit(point);
    await settled();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [SicboPanelComponent],
      providers: [...TEST_PROVIDERS, { provide: SICBO_SCENE_LOADER, useValue: () => Promise.resolve(null) }],
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'アリス';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new SicboTable(SICBO_TABLE_IDENTIFIER);
    table.initialize();
    fixture = TestBed.createComponent(SicboPanelComponent);
  });

  afterEach(() => {
    fixture.destroy();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    localStorage.clear();
  });

  it('opens a round from the bowl shaken, with this seat dealing and its points shown', async () => {
    await settled();

    expect(text('sicbo-status')).toBe('まだ場が立っていません');
    expect(text('sicbo-points')).toContain('1,000');
    expect(element<HTMLButtonElement>('sicbo-spot-big')?.disabled).toBe(true);
    await press('sicbo-shake');

    expect(table.currentPhase).toBe('open');
    expect(text('sicbo-status')).toBe('アリス（あなた）が器を伏せました・0人が張っています');
    expect(element('sicbo-stage-bowl-down')).not.toBeNull();
    expect(element('sicbo-call')).not.toBeNull();
  });

  it('lays the chip chosen on each spot pressed, and puts the lot down only when told to', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();
    await press('sicbo-chip-100');
    await press('sicbo-spot-big');
    await press('sicbo-spot-big');
    await press('sicbo-chip-10');
    await press('sicbo-spot-triple-6');

    expect(PeerCursor.myCursor.sicboBets).toBe('');
    expect([mark('big', 'draft'), mark('triple-6', 'draft')]).toEqual(['200', '10']);
    expect(parts('sicbo-total')).toEqual(['合計 210 残り 790']);
    expect(text('sicbo-bet')).toBe('張る（210点）');
    await press('sicbo-bet');

    expect(readBet(PeerCursor.myCursor.sicboBets)).toEqual({
      round: 'r1',
      stake: { kind: 'points' },
      chips: [
        { spot: 'big', amount: 200 },
        { spot: 'triple-6', amount: 10 },
      ],
    });
    expect([mark('big', 'mine'), mark('big', 'draft')]).toEqual(['200', null]);
    expect(element<HTMLButtonElement>('sicbo-bet')?.disabled).toBe(true);
    expect(parts('sicbo-bets', '[data-testid="sicbo-bet-row-mine"]')).toEqual(['アリス（あなた） 210 2か所']);
  });

  it('takes chips back one at a time, off a spot by a right click, or all at once', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();
    await press('sicbo-chip-50');
    await press('sicbo-spot-small');
    await press('sicbo-spot-small');
    await press('sicbo-spot-odd');

    await press('sicbo-undo');
    expect([mark('small', 'draft'), mark('odd', 'draft')]).toEqual(['100', null]);
    element('sicbo-spot-small')!.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    await settled();
    expect(mark('small', 'draft')).toBe('50');
    await press('sicbo-clear');
    expect(mark('small', 'draft')).toBeNull();
    expect(element<HTMLButtonElement>('sicbo-bet')?.disabled).toBe(true);
  });

  it('lays no more than the stake holds', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();
    await press('sicbo-chip-500');
    await press('sicbo-spot-big');
    await press('sicbo-spot-big');
    await press('sicbo-spot-small');

    expect(mark('big', 'draft')).toBe('1,000');
    expect(mark('small', 'draft')).toBeNull();
    expect(text('sicbo-refused')).toBe('張るものの値より多くは張れません');
  });

  it('names the button for betting while nothing is laid and nothing bet yet', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();

    expect(text('sicbo-bet')).toBe('張る（0点）');
  });

  it('takes the bet back once every chip is taken off it', async () => {
    table.open('r1', 'me-peer', 1);
    TestBed.inject(SicboService).bet([{ spot: 'even', amount: 30 }], POINTS_STAKE);
    await settled();
    expect(mark('even', 'mine')).toBe('30');

    await press('sicbo-clear');
    expect(text('sicbo-bet')).toBe('張りを下げる');
    await press('sicbo-bet');
    expect(PeerCursor.myCursor.sicboBets).toBe('');
  });

  it('lays out again the chips of the round before', async () => {
    table.open('r0', 'me-peer', 1);
    TestBed.inject(SicboService).bet([{ spot: 'total-9', amount: 20 }], POINTS_STAKE);
    table.show([1, 2, 3], 2);
    table.open('r1', 'me-peer', 3);
    await settled();
    await press('sicbo-repeat');

    expect(mark('total-9', 'draft')).toBe('20');
  });

  it('shows the others’ points on each spot', async () => {
    table.open('r1', 'someone', 1);
    const other = new PeerCursor();
    other.peerId = 'other-peer';
    other.name = 'ボブ';
    other.initialize();
    other.sicboBets = JSON.stringify({ r: 'r1', p: { big: 60, 'single-5': 40 } });
    await settled();

    expect([mark('big', 'others'), mark('single-5', 'others')]).toEqual(['60', '40']);
    expect(text('sicbo-status')).toBe('席を外した胴元が器を伏せました・1人が張っています');
  });

  it("asks before it stakes a character's number, with the most and the least it can come to", async () => {
    const piece = GameCharacter.create('ゴブリン', 1, '');
    piece.owner = 'me';
    const gold = DataElement.create('所持金', 500, { type: DataElementType.NUMBER_RESOURCE, currentValue: '120' });
    piece.detailDataElement!.appendChild(gold);
    table.open('r1', 'me-peer', 1);
    await settled();
    const select = element<HTMLSelectElement>('sicbo-stake')!;
    const option = [...select.options].find((each) => each.textContent!.includes('所持金'))!;
    select.value = option.value;
    select.dispatchEvent(new Event('change'));
    await settled();
    await press('sicbo-chip-50');
    await press('sicbo-spot-big');
    await press('sicbo-chip-10');
    for (const spot of ['total-14', 'total-14', 'combo-56', 'combo-56', 'single-6', 'single-6'])
      await press(`sicbo-spot-${spot}`);
    await press('sicbo-bet');

    expect(PeerCursor.myCursor.sicboBets).toBe('');
    expect([text('sicbo-check-now'), text('sicbo-check-best'), text('sicbo-check-worst')]).toEqual([
      '120',
      '500 (+380)',
      '10 (−110)',
    ]);
    await press('sicbo-check-cancel');
    expect(element('sicbo-stake-check')).toBeNull();

    await press('sicbo-bet');
    await press('sicbo-check-ok');
    expect(readBet(PeerCursor.myCursor.sicboBets)?.stake).toEqual({
      kind: 'item',
      character: piece.identifier,
      item: gold.identifier,
    });
  });

  it('calls the round out with what this seat came to spot by spot, and lights the spots won', async () => {
    table.open('r1', 'me-peer', 1);
    TestBed.inject(SicboService).bet(
      [
        { spot: 'big', amount: 200 },
        { spot: 'single-6', amount: 100 },
      ],
      POINTS_STAKE
    );
    table.show([3, 5, 6], 2);
    await settled();

    expect(parts('sicbo-called', 'p')).toEqual(['14 大 偶']);
    expect(text('sicbo-my-result')).toContain('あなた（持ち点）');
    expect(parts('sicbo-my-result', 'li')).toEqual(['大 200 +200', '6の目 100 +100']);
    expect(text('sicbo-my-result')).toContain('+300');
    expect(element('sicbo-spot-total-14')?.getAttribute('data-won')).toBe('true');
    expect(element('sicbo-spot-small')?.getAttribute('data-won')).toBeNull();
    expect(element('sicbo-stage-stamp')?.textContent?.trim()).toBe('14 大');
    expect(element('sicbo-band')).toBeNull();
  });

  it('lets a seat that only watches see the round and do nothing in it', async () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    await settled();

    expect(element('sicbo-shake')).toBeNull();
    expect(element('sicbo-watch-only')).not.toBeNull();
    table.open('r1', 'someone', 1);
    await settled();
    expect(element('sicbo-band')).toBeNull();
    expect(element<HTMLButtonElement>('sicbo-spot-big')?.disabled).toBe(true);
  });

  it('lays the chip chosen on a spot of the scene pressed as the board does, and takes one off as a right click does', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();
    await press('sicbo-chip-10');
    expect(stage().describe()(spot('total-14'), false)).toEqual({
      title: '合計14',
      aside: '1:12',
      hint: '押す：10点を置く　右クリック：1枚外す',
    });
    expect(stage().describe()(spot('total-14'), true)?.hint).toBe('タップ：10点を置く　長押し：1枚外す');

    await onScene(spot('total-14'));
    await onScene(spot('total-14'));
    await onScene(spot('big'));
    expect([mark('total-14', 'draft'), mark('big', 'draft')]).toEqual(['20', '10']);
    expect(stage().drafts()).toEqual([
      { spot: 'big', amount: 10, label: '下書き', change: '+10' },
      { spot: 'total-14', amount: 20, label: '下書き', change: '+20' },
    ]);

    await onScene(spot('total-14'), 'lift');
    await onScene(DISH, 'lift');
    expect(mark('total-14', 'draft')).toBe('10');
    await press('sicbo-bet');
    expect(stage().drafts()).toEqual([]);
  });

  it('shakes the bowl from the dish while no round is open, and calls the round from it once a bet is down', async () => {
    await settled();
    expect(stage().describe()(DISH, false)).toEqual({ title: '器を振る', hint: '場を立てる' });
    await onScene(DISH);
    expect(table.currentPhase).toBe('open');

    expect(stage().describe()(DISH, false)).toBeNull();
    await onScene(DISH);
    expect(table.currentPhase).toBe('open');

    await press('sicbo-spot-big');
    await press('sicbo-bet');
    expect(stage().describe()(DISH, false)).toEqual({ title: '器を開ける（勝負）', aside: '胴元だけ', hint: '' });
    await onScene(DISH);
    expect(table.currentPhase).toBe('shown');
    expect(stage().describe()(DISH, false)?.title).toBe('次の勝負（器を振る）');
  });

  it('lets a seat that only watches press nothing on the scene', async () => {
    PeerCursor.myCursor.role = PeerRole.Guest;
    table.open('r1', 'someone', 1);
    await settled();

    expect(stage().describe()(spot('big'), false)).toBeNull();
    expect(stage().describe()(DISH, false)).toBeNull();
    await onScene(spot('big'));
    await onScene(DISH);
    expect(mark('big', 'draft')).toBeNull();
    expect(table.currentPhase).toBe('open');
  });

  it('spreads the scene over the panel with the board folded to one strip, and opens the board again', async () => {
    table.open('r1', 'me-peer', 1);
    await settled();
    expect(element('sicbo-enlarge')?.getAttribute('aria-label')).toBe('場面を広げる');
    await press('sicbo-enlarge');

    expect(element('sicbo-panel')?.getAttribute('data-enlarged')).toBe('true');
    expect(stage().enlarged()).toBe(true);
    expect(element('sicbo-enlarge')?.getAttribute('aria-pressed')).toBe('true');
    expect(element('sicbo-board')).toBeNull();
    expect(element('sicbo-history')).toBeNull();
    expect(element('sicbo-band')).not.toBeNull();
    expect(text('sicbo-status')).toBe('アリス（あなた）が器を伏せました・0人が張っています');

    await press('sicbo-chip-10');
    await onScene(spot('single-4'));
    await onScene(spot('single-4'));
    expect(text('sicbo-strip-draft')).toBe('下書き：4の目に+20');
    await onScene(spot('big'));
    expect(text('sicbo-strip-draft')).toBe('下書き：2か所に+30');
    await press('sicbo-bet');
    expect(text('sicbo-strip-draft')).toBe('張り：2か所に30');

    await press('sicbo-open-board');
    expect(element('sicbo-board')).not.toBeNull();
    expect(element('sicbo-strip')).toBeNull();
    expect(stage().enlarged()).toBe(false);
  });

  it('keeps the scene spread in this browser, for the panel opened again', async () => {
    await settled();
    await press('sicbo-enlarge');
    fixture.destroy();

    fixture = TestBed.createComponent(SicboPanelComponent);
    await settled();
    expect(element('sicbo-panel')?.getAttribute('data-enlarged')).toBe('true');
    expect(element('sicbo-shake')).not.toBeNull();
  });

  it('dresses the table as this browser chooses', async () => {
    await settled();
    await press('sicbo-look-button');
    await press('sicbo-look-neon');

    expect(TestBed.inject(MinigameLookService).look()).toBe('neon');
    expect(element('sicbo-stage')?.getAttribute('data-look')).toBe('neon');
  });
});
