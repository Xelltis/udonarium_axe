import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { RunPouchComponent } from '@axe/features/dungeon-run/run-pouch/run-pouch.component';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('RunPouchComponent', () => {
  let fixture: ComponentFixture<RunPouchComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;
  const ask = vi.fn<AdventureRunService['ask']>();

  beforeEach(() => {
    ask.mockReset();
    TestBed.configureTestingModule({ imports: [RunPouchComponent], providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    vi.spyOn(TestBed.inject(AdventureRunService), 'ask').mockImplementation(ask);
  });

  afterEach(() => {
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

  /** A party of a fighter `a` and a wizard `b`, with so much in their pouch. */
  async function carrying(items: Record<string, number>, worn: Record<string, string[]> = {}, gold = 0) {
    floor = littleFloor(['ab']);
    const roles: Record<string, AdventurerRole> = { a: 'fighter', b: 'wizard' };
    for (const [letter, role] of Object.entries(roles))
      floor.piece(letter).rulesKey = writeRulesKey({ edition: '5.2.1', role, level: 1 });
    const byMark = Object.entries(worn).map(([letter, on]) => [floor.piece(letter).sceneKey, on]);
    floor.run.pouch = writeRunPouch({ gold, items, worn: Object.fromEntries(byMark) });
    fixture = TestBed.createComponent(RunPouchComponent);
    await settled();
    await settled();
  }

  const all = (id: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(`[data-testid="${id}"]`),
  ];
  const said = (one: Element) => one.textContent!.replace(/\s+/g, ' ').trim();
  const listed = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[data-testid^="run-item-"]')]
      .filter(({ dataset }) => !['run-item-who', 'run-item-for'].includes(dataset['testid']!))
      .map(({ dataset }) => dataset['testid']!.slice('run-item-'.length));
  const choose = async (id: string) => {
    all(`run-item-${id}`)[0].click();
    await settled();
    return all('run-item-who').map((one) => `${said(one)}${one.disabled ? ' ×' : ''}`);
  };
  const markOf = (letter: string) => floor.piece(letter).sceneKey;

  it('says what comes into it while there is nothing in it', async () => {
    await carrying({});
    expect(all('run-pouch-empty')).toHaveLength(1);
    floor.run.pouch = writeRunPouch({ gold: 40, items: {}, worn: {} });
    await settled();
    expect([all('run-pouch-empty').length, said(all('run-gold')[0])]).toEqual([0, '金貨40枚']);
  });

  it('lists what is drunk before what is worn and what is read, how many of each and who can read it', async () => {
    await carrying({ 'spell-scroll/fireball': 1, 'shield-1': 1, 'potion-of-healing': 3, 'spell-scroll/bless': 1 });
    expect(listed()).toEqual([
      'potion-of-healing',
      'shield-1',
      'spell-scroll/fireball',
      expect.stringContaining('bless'),
    ]);
    expect(said(all('run-item-potion-of-healing')[0])).toContain('回復の薬×3');
    expect(said(all('run-item-spell-scroll/fireball')[0])).toContain('読める人：b');
    expect(said(all('run-item-spell-scroll/bless')[0])).toContain('読める人がいません');
    expect(all('run-item-spell-scroll/fireball')[0].tagName).toBe('DIV');
  });

  it('has what is thrown in a fight told of and not picked for anybody', async () => {
    await carrying({ 'bead-of-force': 2, 'potion-of-healing': 1 });
    expect(said(all('run-item-bead-of-force')[0])).toContain('力場のビーズ×2');
    expect(said(all('run-item-bead-of-force')[0])).toContain('戦闘中にアクションで');
    expect([all('run-item-bead-of-force')[0].tagName, all('run-item-potion-of-healing')[0].tagName]).toEqual([
      'DIV',
      'BUTTON',
    ]);
  });

  it('gives a potion to whoever is picked, and goes on asking while there is any left', async () => {
    await carrying({ 'potion-of-healing': 2 });
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 4;
    await settled();
    expect(await choose('potion-of-healing')).toEqual(['aHP 4/12', 'bHPは満タン ×']);
    all('run-item-who')[0].click();
    expect(ask.mock.calls).toEqual([['drink', markOf('a'), 'potion-of-healing']]);
    await settled();
    expect(all('run-item-who')).toHaveLength(2);
    expect(await choose('potion-of-healing')).toEqual([]);
  });

  it('gives one that heals nobody to anybody', async () => {
    await carrying({ 'potion-of-heroism': 1 });
    expect(await choose('potion-of-heroism')).toEqual(['aHP 12/12', 'bHP 12/12']);
  });

  it('puts on what one of them can wear, saying what comes off for it', async () => {
    await carrying({ 'armour-1': 1, 'ring-of-protection': 1 }, { a: ['armour-2'] });
    expect(await choose('armour-1')).toEqual(['a鎧+2を外す', 'b使えない ×']);
    all('run-item-who')[0].click();
    await settled();
    expect(ask.mock.calls).toEqual([['putOn', markOf('a'), 'armour-1']]);
    expect(all('run-item-who')).toEqual([]);
  });

  it('tells who wears what, for it to be taken off', async () => {
    await carrying({}, { a: ['armour-2'], b: ['ring-of-protection'] });
    expect(said(all('run-worn')[0])).toBe('装備中a鎧+2closeb守りの指輪close');
    all('run-take-off-ring-of-protection')[0].click();
    expect(ask.mock.calls).toEqual([['takeOff', markOf('b'), 'ring-of-protection']]);
  });

  it('only shows what there is while a fight is on, and to a seat that plays nobody', async () => {
    await carrying({ 'potion-of-healing': 1, 'shield-1': 1 }, { a: ['armour-2'] });
    const open = () => [
      ...listed().filter((id) => all(`run-item-${id}`)[0].tagName === 'BUTTON'),
      ...all('run-take-off-armour-2').map(() => 'off'),
    ];
    expect(open()).toEqual(['potion-of-healing', 'shield-1', 'off']);
    floor.run.fight = JSON.stringify({ bands: [], order: [markOf('a')], standing: [], who: '', round: 1, nth: 0 });
    await settled();
    expect([open(), listed().length]).toEqual([[], 2]);

    floor.run.fight = '';
    PeerCursor.myCursor.role = PeerRole.Guest;
    await settled();
    expect([await choose('shield-1'), all('run-take-off-armour-2').length]).toEqual([[], 0]);
  });
});
