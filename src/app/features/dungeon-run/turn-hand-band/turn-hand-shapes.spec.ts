import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureTurnService } from '@axe/application/adventure/adventure-turn.service';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { handOrder$, type HandOrderEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { keepFighters } from '@axe/domain/adventure/run-board';
import { writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readFightersKept, readRunFight } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { possess } from '@axe/domain/rules5e/possessing';
import { TurnHandBandComponent } from '@axe/features/dungeon-run/turn-hand-band/turn-hand-band.component';
import { ADVENTURE_PROVIDERS, floorInFight, type LittleFloor } from '@axe/testing/adventure-room';

describe('the hand of a monster a game master plays', () => {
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

  async function begun(rows: readonly string[], foes: Record<string, string>): Promise<void> {
    floor = await floorInFight(rows, 'G', { foes });
    hand = TestBed.inject(HandTurnService);
    fixture = TestBed.createComponent(TurnHandBandComponent);
    await settled();
  }

  const found = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const press = (id: string) => {
    found(id)!.click();
    return settled();
  };
  const usesNamed = (name: string) => hand.turn()!.uses.filter((use) => use.name === name);
  /** Does whatever was last asked for, as the seat that runs the adventure does. */
  async function obeyed(): Promise<void> {
    const { run: _run, ...order } = asked.at(-1)!;
    await TestBed.inject(AdventureTurnService).obey(floor.run, order, PeerCursor.myCursor);
    await settled();
  }
  const keptOf = (letter: string) => readFightersKept(floor.run.fighters)[floor.piece(letter).sceneKey];

  it('has the shape a weretiger changes into chosen, each told by what it is good for, and changes it', async () => {
    await begun(['a.......', '........', '.....G..', '........', '........'], { G: 'weretiger' });
    const [first] = usesNamed('Shape-Shift').filter(({ isReady }) => isReady);
    await press(`turn-hand-use-${first.key}`);
    const forms = found('turn-hand-forms') as HTMLSelectElement;
    expect(forms.getAttribute('aria-label')).toBe('姿');
    const told = [...forms.options].map(({ text }) => text.trim());
    expect(told.map((one) => one.split('（')[0])).toEqual(['本来の姿', '虎']);
    expect(told[1]).toMatch(/^虎（AC\d+、歩行40フィート/);

    forms.selectedIndex = 1;
    forms.dispatchEvent(new Event('change'));
    await settled();
    await press('turn-hand-do');
    expect(asked).toHaveLength(1);
    await obeyed();
    expect(keptOf('G').shift).toBe('tiger');
    expect(usesNamed('Shape-Shift').some(({ way }) => way === 'tiger')).toBe(false);
  });

  it('offers a spell to be cast into the guardian of whoever wears its amulet, and does so', async () => {
    await begun(['a.......GH.', '...........', '...........'], { G: 'mage', H: 'shield-guardian' });
    await press('turn-hand-spell-list');
    await press(`turn-hand-use-${usesNamed('fireball')[0].key}`);
    const chip = found('turn-hand-keep')!;
    expect([chip.textContent!.trim(), chip.getAttribute('aria-pressed')]).toEqual(['Hに蓄える', 'false']);

    await press('turn-hand-keep');
    expect(found('turn-hand-keep')!.getAttribute('aria-pressed')).toBe('true');
    await press('turn-hand-do');
    expect(asked.map(({ key }) => key)).toEqual([`${usesNamed('fireball')[0].key}~kept`]);
    await obeyed();
    expect(keptOf('H').stored).toMatchObject({ known: { spell: 'fireball', level: 4 } });
  });

  it('lets a spell be put out of the guardian again, and offers none for what it cannot hold', async () => {
    await begun(['a.......GH.', '...........', '...........'], { G: 'mage', H: 'shield-guardian' });
    await press('turn-hand-spell-list');
    await press(`turn-hand-use-${usesNamed('fireball')[0].key}`);
    await press('turn-hand-keep');
    await press('turn-hand-keep');
    expect(hand.armed()?.key).toBe(usesNamed('fireball')[0].key);
    await press('turn-hand-spell-list');
    await press(`turn-hand-use-${usesNamed('cone-of-cold')[0].key}`);
    expect(found('turn-hand-keep')).toBeNull();
  });

  it('does in the turn of a ghost what the body it is in does, and has it leave that', async () => {
    await begun(['a...G.', '......'], { G: 'ghost' });
    const boards = TestBed.inject(AdventureBoardService);
    const { battle } = boards.read(floor.run)!;
    const [hero, ghost] = ['a', 'G'].map((one) => battle.fighters.find(({ id }) => id === floor.piece(one).sceneKey)!);
    possess(battle, ghost, hero, { name: 'Possession' });
    keepFighters(floor.run, battle.fighters);
    const fight = readRunFight(floor.run.fight)!;
    floor.run.fight = JSON.stringify({ ...fight, nth: fight.nth + 1 });
    await settled();

    const turn = hand.turn()!;
    expect([turn.current.piece, turn.battle.turn]).toEqual([floor.piece('G'), hero.id]);
    const [leave] = usesNamed('Leave the Body');
    expect(leave.isReady).toBe(true);
    hand.choose(leave);
    expect(asked.map(({ who }) => who)).toEqual([ghost.id]);
    await obeyed();
    expect([keptOf('a').effects?.some(({ rides }) => rides) ?? false, keptOf('G').gone]).toEqual([false, undefined]);
    expect(Number(rulesFieldOf(floor.piece('a'), 'hp')!.currentValue)).toBeGreaterThan(0);
  });

  describe('of one of the party that casts a spell that turns somebody into a shape', () => {
    async function begunAs(
      role: AdventurerRole,
      level: number,
      { items = {}, picks }: { items?: Record<string, number>; picks?: ClassPicks } = {}
    ): Promise<void> {
      floor = await floorInFight(['a....G..', '........', '........', '........'], 'a', { role, level });
      if (picks) floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role, level, seed: '1', picks });
      if (Object.keys(items).length > 0) floor.run.pouch = writeRunPouch({ gold: 0, items, worn: {} });
      hand = TestBed.inject(HandTurnService);
      fixture = TestBed.createComponent(TurnHandBandComponent);
      await settled();
    }
    const formsOf = () => found('turn-hand-forms') as HTMLSelectElement;
    const told = () => [...formsOf().options].map(({ text }) => text.trim());
    async function choose(name: string): Promise<void> {
      formsOf().selectedIndex = told().findIndex((one) => one.startsWith(`${name}（`));
      formsOf().dispatchEvent(new Event('change'));
      await settled();
    }

    it('has the beast chosen out of a list, each told by the temporary hit points it brings, and casts that', async () => {
      await begunAs('druid', 7, { picks: { 'circle-of-the-land': 'tropical' } });
      await press('turn-hand-spell-list');
      const tile = fixture.nativeElement.querySelector('[data-testid*="/spell/polymorph/"]') as HTMLElement;
      tile.click();
      await settled();
      expect(formsOf().getAttribute('aria-label')).toBe('姿');
      expect(told().length).toBeGreaterThan(20);
      expect(told().every((one) => /、一時HP\d+、/.test(one))).toBe(true);
      expect(found('turn-hand-ways')).toBeNull();
      await choose('ヒグマ');
      expect(hand.armed()).toMatchObject({ name: 'polymorph', form: 'brown-bear' });
      expect(formsOf().selectedIndex).toBeGreaterThan(0);

      await press(`turn-hand-target-${floor.piece('a').sceneKey}`);
      expect(asked).toHaveLength(1);
      await obeyed();
      expect(keptOf('a').form?.id).toBe('brown-bear');
    });

    it('has the way of true polymorph chosen, each with a list of its own, out of a scroll as well', async () => {
      await begunAs('wizard', 17, { items: { 'spell-scroll/true-polymorph': 1 } });
      await press('turn-hand-item-list');
      const scrolls = hand.turn()!.uses.filter(({ key }) => key.includes('/pouch/spell-scroll/true-polymorph'));
      const shown = [...fixture.nativeElement.querySelectorAll('[data-testid*="/pouch/spell-scroll/"]')];
      expect(shown).toHaveLength(1);
      await press(`turn-hand-use-${scrolls[0].key}`);
      const ways = () =>
        ['into-creature', 'into-thing', 'out-of-thing'].map((way) => {
          const chip = found(`turn-hand-way-${way}`)!;
          return [chip.textContent!.trim(), chip.getAttribute('aria-pressed')];
        });
      expect(ways()).toEqual([
        ['別のクリーチャーに変える', 'true'],
        ['物に変える', 'false'],
        ['物をクリーチャーに変える', 'false'],
      ]);
      await press('turn-hand-way-into-thing');
      expect(ways().map(([, pressed]) => pressed)).toEqual(['false', 'true', 'false']);
      expect(told()[0]).toMatch(/^中型のアダマンティンの物（AC23、HP18/);
      await press('turn-hand-way-out-of-thing');
      expect(hand.armed()).toMatchObject({ how: 'out-of-thing', asks: 'place' });
      await choose('トロル');
      hand.turnOnCell(9);
      await settled();
      expect(asked).toHaveLength(1);
      expect(asked[0]).toMatchObject({ key: expect.stringContaining('out-of-thing@troll'), at: 9 });
    });
  });
});
