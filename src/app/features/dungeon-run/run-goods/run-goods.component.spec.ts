import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AtHandService, SIGHT_MS } from '@axe/application/adventure/at-hand.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { type RunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { readRunBands } from '@axe/domain/adventure/run-records';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { RunGoodsComponent } from '@axe/features/dungeon-run/run-goods/run-goods.component';
import { ADVENTURE_PROVIDERS, asAnimal, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

/** Has this seat play in a room that somebody else leads. */
function sitAsPlayer(): PeerCursor {
  PeerCursor.myCursor.role = PeerRole.Player;
  const leader = new PeerCursor('leader');
  leader.role = PeerRole.GameMaster;
  vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, leader]);
  return leader;
}

describe('RunGoodsComponent', () => {
  let fixture: ComponentFixture<RunGoodsComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [RunGoodsComponent],
      providers: [...ADVENTURE_PROVIDERS, AtHandService],
    });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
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

  async function carrying(goods: RunPouch['goods'], rows = ['ab.']): Promise<void> {
    floor = littleFloor(rows);
    floor.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: {}, goods });
    fixture = TestBed.createComponent(RunGoodsComponent);
    await settled();
  }

  const all = (id: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(`[data-testid="${id}"]`),
  ];
  const said = (id: string) => all(id).map((one) => one.textContent!.replace(/\s+/g, ' ').trim());

  it('lists what the party has between them, and tells what a thing is for as it is pressed', async () => {
    await carrying({ crowbar: 2, 'material/ruby-dust': 50 });
    expect(said('run-good-crowbar')).toEqual(['バール×2']);
    expect(said('run-good-material/ruby-dust')).toHaveLength(1);
    all('run-good-crowbar')[0].click();
    await settled();
    expect(said('run-good-does')).toHaveLength(1);
    expect(said('run-good-does')[0]).not.toBe('');
    all('run-good-crowbar')[0].click();
    await settled();
    expect(all('run-good-does')).toHaveLength(0);
  });

  it('shows the way to the shop, and why it is shut', async () => {
    await carrying({}, ['ab.G']);
    const shops = vi.fn();
    fixture.componentInstance.shops.subscribe(shops);
    all('run-shops')[0].click();
    expect(shops).toHaveBeenCalledOnce();

    sitAsPlayer();
    const [band] = readRunBands(floor.run.bands);
    floor.run.bands = JSON.stringify([{ ...band, roused: true }]);
    await settled();
    expect(all('run-shops')[0].disabled).toBe(true);
    expect(said('run-shops-note')).toEqual(['階段のそばに集まるか、この階の敵をすべて倒すと、買い物に行けます']);
  });

  describe('of armour', () => {
    let ask: ReturnType<typeof vi.fn<AdventureRunService['ask']>>;

    /** A party with some goods between them, whose `d` is a wizard, who has never been trained in any armour. */
    async function among(goods: RunPouch['goods'], ...rows: string[]): Promise<void> {
      await carrying(goods ?? {}, rows);
      if (rows.join('').includes('d')) {
        floor.piece('d').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'wizard', level: 1 });
      }
      ask = vi.fn<AdventureRunService['ask']>();
      vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(ask);
      await settled();
    }

    const markOf = (letter: string) => floor.piece(letter).sceneKey;

    it('shows what each of the party wears, to be taken off by whoever plays them', async () => {
      await among({}, 'ab..');
      expect(all('run-clad-armour')).toHaveLength(1);
      expect(said('run-clad-one')).toEqual([expect.stringMatching(/^a.*鎖帷子.*盾/), expect.stringMatching(/^b.*盾/)]);
      all('run-unclad-chain-mail')[0].click();
      expect(ask.mock.calls).toEqual([['takeOff', markOf('a'), 'chain-mail']]);
      floor.piece('a').owner = sitAsPlayer().userId = 'somebody else';
      await settled();
      expect(all('run-unclad-chain-mail').length).toBeLessThan(2);
    });

    it('asks who is to put on a suit of it, and says what comes off for it and who is not trained in it', async () => {
      await among({ plate: 1 }, 'ad..');
      all('run-good-plate')[0].click();
      await settled();
      expect(said('run-clad-who')).toEqual([
        expect.stringMatching(/^a.*鎖帷子と着替える/),
        expect.stringMatching(/^d.*慣れていない/),
      ]);
      all('run-clad-who')[1].click();
      expect(ask.mock.calls).toEqual([['putOn', markOf('d'), 'plate']]);
    });

    it('offers nobody another shield who has one on the arm', async () => {
      await among({ shield: 1 }, 'ad..');
      all('run-good-shield')[0].click();
      await settled();
      expect(all('run-clad-who').map(({ disabled }) => !disabled)).toEqual([false, true]);
    });
  });

  describe('of the animals', () => {
    let ask: ReturnType<typeof vi.fn<AdventureRunService['ask']>>;

    /** A party of one with two horses, with some goods and with something on the first horse. */
    async function stabled(goods: RunPouch['goods'], on: string[] = [], worn: string[] = []): Promise<void> {
      floor = littleFloor(['a.m..n.', '.......']);
      const [mark] = ['m', 'n'].map((letter) => asAnimal(floor, letter));
      floor.run.pouch = writeRunPouch({ gold: 0, items: {}, worn: { [mark]: worn }, goods, clad: { [mark]: on } });
      ask = vi.fn<AdventureRunService['ask']>();
      vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(ask);
      fixture = TestBed.createComponent(RunGoodsComponent);
      await settled();
    }

    const markOf = (letter: string) => floor.piece(letter).sceneKey;
    const openOf = () => all('run-clad-who').map(({ disabled }) => !disabled);

    it('shows what each has on, to be taken off again by whoever plays it', async () => {
      await stabled({}, ['saddle-riding'], ['horseshoes-of-speed']);
      const worn = expect.stringMatching(/^a.*鎖帷子.*盾/);
      expect(said('run-clad-one')).toEqual([worn, expect.stringMatching(/^m.*乗用の鞍.*疾走の蹄鉄/)]);
      for (const id of ['saddle-riding', 'horseshoes-of-speed']) all(`run-unclad-${id}`)[0].click();
      expect(ask.mock.calls).toEqual([
        ['takeOff', markOf('m'), 'saddle-riding'],
        ['takeOff', markOf('m'), 'horseshoes-of-speed'],
      ]);
      floor.piece('m').owner = sitAsPlayer().userId = 'somebody else';
      await settled();
      expect(said('run-clad-one')).toHaveLength(2);
      expect(all('run-unclad-saddle-riding')).toHaveLength(0);
    });

    it('leaves the saddle somebody sits in where it is, though not the shoes', async () => {
      await stabled({}, ['saddle-riding'], ['horseshoes-of-speed']);
      floor.piece('m').mountable = '1';
      floor.piece('a').ridingOn = floor.piece('m').identifier;
      await settled();
      expect(['saddle-riding', 'horseshoes-of-speed'].map((id) => all(`run-unclad-${id}`).length)).toEqual([0, 1]);
    });

    it('asks which of them is to have on what is pressed, and says what comes off for it', async () => {
      await stabled({ 'saddle-pack': 1, crowbar: 1 }, ['saddle-riding']);
      all('run-good-crowbar')[0].click();
      await settled();
      expect(all('run-clad-for')).toHaveLength(0);
      all('run-good-saddle-pack')[0].click();
      await settled();
      expect(said('run-clad-who')).toEqual([expect.stringMatching(/^m.*乗用の鞍/), 'n']);
      expect(openOf()).toEqual([true, true]);
      all('run-clad-who')[1].click();
      expect(ask.mock.calls).toEqual([['putOn', markOf('n'), 'saddle-pack']]);
    });

    it('does not offer one with somebody on it, nor another of the saddle one has on already', async () => {
      await stabled({ 'saddle-riding': 1 }, ['saddle-riding']);
      floor.piece('n').mountable = '1';
      floor.piece('a').ridingOn = floor.piece('n').identifier;
      await settled();
      all('run-good-saddle-riding')[0].click();
      await settled();
      expect(openOf()).toEqual([false, false]);
      expect(said('run-clad-who')[1]).toMatch(/^n./);
    });

    it('says so where the party has none', async () => {
      await carrying({ 'saddle-riding': 1 });
      all('run-good-saddle-riding')[0].click();
      await settled();
      expect(all('run-clad-who')).toHaveLength(0);
      expect(said('run-clad-for')[0]).not.toBe('');
      expect(all('run-clad')).toHaveLength(0);
    });
  });
});
