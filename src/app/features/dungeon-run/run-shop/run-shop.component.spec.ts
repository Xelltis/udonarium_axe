import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { SIGHT_MS } from '@axe/application/adventure/at-hand.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { type RunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readRunBands, readRunOptions } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { RunShopComponent } from '@axe/features/dungeon-run/run-shop/run-shop.component';
import { ADVENTURE_PROVIDERS, asAnimal, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

/** Has this seat play in a room that somebody else leads. */
function sitAsPlayer(): void {
  PeerCursor.myCursor.role = PeerRole.Player;
  const leader = new PeerCursor('leader');
  leader.role = PeerRole.GameMaster;
  vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, leader]);
}

describe('RunShopComponent', () => {
  let fixture: ComponentFixture<RunShopComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;
  const ask = vi.fn<AdventureRunService['ask']>();

  beforeEach(() => {
    vi.useFakeTimers();
    ask.mockReset();
    TestBed.configureTestingModule({ imports: [RunShopComponent], providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(ask);
  });

  afterEach(() => {
    fixture.destroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await vi.advanceTimersByTimeAsync(SIGHT_MS);
    fixture.detectChanges();
  }

  /** A party of a fighter `a` and a wizard `b` before a shop, with so much between them. */
  async function shopping(
    pouch: Partial<RunPouch> = {},
    { edition = '5.2.1', rows = ['ab.'] }: { edition?: RulesEdition; rows?: string[] } = {}
  ): Promise<void> {
    floor = littleFloor(rows);
    floor.run.edition = edition;
    const roles: Record<string, AdventurerRole> = { a: 'fighter', b: 'wizard' };
    for (const [letter, role] of Object.entries(roles))
      floor.piece(letter).rulesKey = writeRulesKey({ edition, role, level: 1 });
    floor.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: {}, goods: {}, ...pouch });
    fixture = TestBed.createComponent(RunShopComponent);
    await settled();
  }

  const root = () => fixture.nativeElement as HTMLElement;
  const all = <T extends HTMLElement = HTMLButtonElement>(id: string) => [
    ...root().querySelectorAll<T>(`[data-testid="${id}"]`),
  ];
  const said = (id: string) => all(id).map((one) => one.textContent!.replace(/\s+/g, ' ').trim());
  const press = async (id: string) => {
    all(id)[0].click();
    await settled();
  };
  const rows = () =>
    [...root().querySelectorAll<HTMLElement>('[data-testid^="shop-row-"]')].map(({ dataset }) =>
      dataset['testid']!.slice('shop-row-'.length)
    );
  const type = async (id: string, value: string, by = 'input') => {
    const [field] = all<HTMLInputElement>(id);
    field.value = value;
    field.dispatchEvent(new Event(by));
    await settled();
  };
  const markOf = (letter: string) => floor.piece(letter).sceneKey;

  it('lays out what one shelf holds, and what is asked for by its name from all of them', async () => {
    await shopping({ gold: 30, change: 55 });
    expect(said('shop-purse')).toEqual(['30gp 5sp 5cp']);
    expect(rows()).toContain('crowbar');
    expect(rows()).not.toContain('weapon/dagger');
    await press('shop-shelf-weapon');
    expect(rows()).toContain('weapon/dagger');
    expect(rows()).not.toContain('crowbar');
    await type('shop-query', 'バール');
    expect(rows()).toEqual(['crowbar']);
    await type('shop-query', 'zzz');
    expect([rows(), said('shop-empty')]).toEqual([[], ['見つかりません']]);
  });

  it('lays a long shelf out a part at a time', async () => {
    await shopping();
    await press('shop-shelf-weapon');
    const few = rows().length;
    await press('shop-shelf-spell');
    await press('shop-shelf-gear');
    const first = rows().length;
    expect(first).toBe(40);
    expect(few).toBeLessThan(first);
    while (all('shop-lay-more').length > 0) await press('shop-lay-more');
    expect(rows().length).toBeGreaterThan(first);
  });

  it('buys as many as are counted for whoever is chosen', async () => {
    await shopping({ gold: 7 });
    await press('shop-row-crowbar');
    expect([said('shop-count'), said('shop-settle')]).toEqual([['1'], ['2gpで買う']]);
    await press('shop-more');
    await press('shop-more');
    await press('shop-more');
    expect([said('shop-count'), said('shop-settle'), all('shop-more')[0].disabled]).toEqual([
      ['3'],
      ['6gpで買う'],
      true,
    ]);
    await press('shop-fewer');
    await press('shop-settle');
    expect(ask).toHaveBeenLastCalledWith('trade', markOf('a'), 'buy 2 crowbar');

    const [who] = all<HTMLSelectElement>('shop-who');
    expect([...who.options].map(({ textContent }) => textContent?.trim())).toEqual(['a', 'b']);
    who.selectedIndex = 1;
    who.dispatchEvent(new Event('change'));
    await settled();
    expect(said('shop-doing')).toEqual([]);
    await press('shop-row-crowbar');
    await press('shop-settle');
    expect(ask).toHaveBeenLastCalledWith('trade', markOf('b'), 'buy 1 crowbar');
  });

  it('says why something is not to be had', async () => {
    await shopping({ gold: 1 });
    await press('shop-row-crowbar');
    expect([said('shop-bar'), all('shop-settle')]).toEqual([['お金が足りません'], []]);
  });

  it('sells what there is, all of it at one press, and says what cannot be sold and why', async () => {
    await shopping({ goods: { crowbar: 3, eyebright: 1 }, items: { 'potion-of-healing': 2 } });
    await press('shop-way-sell');
    expect(rows()).toEqual(expect.arrayContaining(['crowbar', 'eyebright', 'magic/potion-of-healing']));
    await press('shop-row-eyebright');
    expect(all('shop-settle')).toHaveLength(0);
    await press('shop-row-crowbar');
    await press('shop-all');
    await press('shop-settle');
    expect(ask).toHaveBeenLastCalledWith('trade', markOf('a'), 'sell 3 crowbar');
  });

  it('gives away nothing of what a thing is that nobody has told yet', async () => {
    await shopping({ items: { '?ring-of-protection': 1 } });
    await press('shop-way-sell');
    const hidden = rows().find((key) => key.startsWith('unknown'));
    expect(root().innerHTML).not.toContain('ring-of-protection');
    expect(hidden).toBeDefined();
  });

  it('offers silver by the older book alone', async () => {
    await shopping();
    expect(all('shop-way-silver')).toHaveLength(0);
    fixture.destroy();
    for (const object of store.getObjects()) if (object !== PeerCursor.myCursor) store.remove(object);
    await shopping({ gold: 100 }, { edition: '5.1' });
    await press('shop-way-silver');
    const [sword] = rows();
    await press(`shop-row-${sword}`);
    expect(said('shop-settle')).toEqual(['100gpで付ける']);
    await press('shop-settle');
    expect(ask).toHaveBeenLastCalledWith('trade', markOf('a'), `silver 1 ${sword}`);
  });

  it('has whoever leads the adventure hand over things and money, and say how large the place is', async () => {
    await shopping();
    const shelves = () => root().querySelectorAll('[data-testid^="shop-shelf-"]').length;
    expect(shelves()).toBeGreaterThan(5);
    await type('shop-coins', '12.5');
    await press('shop-give-coins');
    expect(ask).toHaveBeenLastCalledWith('trade', markOf('a'), 'coins 1250 ');
    await type('shop-coins', '3');
    await press('shop-take-coins');
    expect(ask).toHaveBeenLastCalledWith('trade', markOf('a'), 'coins -300 ');

    const [free] = all<HTMLInputElement>('shop-free');
    free.checked = true;
    free.dispatchEvent(new Event('change'));
    await settled();
    await press('shop-row-crowbar');
    await press('shop-more');
    await press('shop-settle');
    expect(ask).toHaveBeenLastCalledWith('trade', markOf('a'), 'give 2 crowbar');

    const [market] = all<HTMLSelectElement>('shop-market');
    market.selectedIndex = 0;
    market.dispatchEvent(new Event('change'));
    await settled();
    expect(readRunOptions(floor.run.options).market).toBe('none');
  });

  it('sells animals on a shelf of their own, each told of by what it is good for, and buys them back', async () => {
    await shopping({ gold: 100 }, { rows: ['ab.m..', '......'] });
    asAnimal(floor, 'm');
    await settled();
    await press('shop-shelf-mount');
    expect(rows()).toEqual(expect.arrayContaining(['mount/riding-horse', 'mount/warhorse']));
    await press('shop-row-mount/riding-horse');
    expect(said('shop-row-mount/riding-horse')[0]).toContain('480');
    await press('shop-settle');
    expect(ask).toHaveBeenLastCalledWith('trade', markOf('a'), 'buy 1 mount/riding-horse');
    await press('shop-way-sell');
    expect(rows()).toContain('mount/riding-horse');
    await press('shop-row-mount/riding-horse');
    await press('shop-settle');
    expect(ask).toHaveBeenLastCalledWith('trade', markOf('a'), 'sell 1 mount/riding-horse');
  });

  it('is shut to the party in the midst of a floor it is fighting its way through, and has no page for the leader', async () => {
    await shopping({ gold: 5 }, { rows: ['ab.G'] });
    sitAsPlayer();
    const [band] = readRunBands(floor.run.bands);
    floor.run.bands = JSON.stringify([{ ...band, roused: true }]);
    await settled();
    expect(all('shop-shut')).toHaveLength(1);
    expect(all('shop-rows')).toHaveLength(0);
    expect(all('shop-master')).toHaveLength(0);
  });
});
