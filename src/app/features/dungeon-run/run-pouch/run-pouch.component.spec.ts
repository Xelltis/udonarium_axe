import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AtHandService } from '@axe/application/adventure/at-hand.service';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunPouch, writeRunPouch } from '@axe/domain/adventure/run-pouch';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { coatingAsked } from '@axe/domain/rules5e/coating';
import { RunPouchComponent } from '@axe/features/dungeon-run/run-pouch/run-pouch.component';
import { ADVENTURE_PROVIDERS, asAnimal, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

describe('RunPouchComponent', () => {
  let fixture: ComponentFixture<RunPouchComponent>;
  let floor: LittleFloor;
  let store: ObjectStore;
  const ask = vi.fn<AdventureRunService['ask']>();

  beforeEach(() => {
    ask.mockReset();
    TestBed.configureTestingModule({
      imports: [RunPouchComponent],
      providers: [...ADVENTURE_PROVIDERS, AtHandService],
    });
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
    floor.run.pouch = writeRunPouch({ gold, items, worn: Object.fromEntries(byMark), goods: {} });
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
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'cleric', level: 1 });
    await settled();
    expect(all('run-pouch-empty')).toHaveLength(1);
    floor.run.pouch = writeRunPouch({ gold: 40, items: {}, worn: {}, goods: {} });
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
    expect(all('run-item-spell-scroll/bless')[0].tagName).toBe('DIV');
  });

  it('has what takes in a place, thrown or read, taken up by whoever of those who may is picked', async () => {
    await carrying({ 'bead-of-force': 2, 'spell-scroll/fireball': 1, 'spell-scroll/guiding-bolt': 1 });
    await vi.waitFor(async () => {
      await settled();
      expect(all('run-item-bead-of-force')[0].tagName).toBe('BUTTON');
    });
    expect(said(all('run-item-bead-of-force')[0])).toContain('力場のビーズ×2');
    expect(all('run-item-spell-scroll/guiding-bolt')[0].tagName).toBe('DIV');
    const users = async (id: string) => {
      all(`run-item-${id}`)[0].click();
      await settled();
      return [said(all('run-doing-used')[0]), all('run-item-who').length];
    };
    expect(await users('spell-scroll/fireball')).toEqual(['だれが使いますかb', 0]);
    expect(await users('bead-of-force')).toEqual(['だれが使いますかab', 0]);
    all('run-doing-who')[1].click();
    const hand = TestBed.inject(HandTurnService);
    expect([hand.turn()?.current.mark, hand.armed()?.name, ask.mock.calls]).toEqual([markOf('b'), 'bead-of-force', []]);
    hand.putDown();
    expect(hand.led()).toBe('items');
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
    expect(all('run-doing-attune')).toEqual([]);
    all('run-item-who')[0].click();
    await settled();
    expect(ask.mock.calls).toEqual([['putOn', markOf('a'), 'armour-1']]);
    expect(all('run-item-who')).toEqual([]);
  });

  it('tells who wears what, for it to be taken off', async () => {
    await carrying({}, { a: ['armour-2'], b: ['ring-of-protection'] });
    expect(said(all('run-worn')[0])).toBe('装備中a鎧+2close矢×20blink守りの指輪close同調 1/3');
    all('run-take-off-ring-of-protection')[0].click();
    expect(ask.mock.calls).toEqual([['takeOff', markOf('b'), 'ring-of-protection']]);
  });

  it('tells what a body wears of the one whose soul is in it, and has nobody in a container put anything on', async () => {
    await carrying({ 'potion-of-heroism': 1 }, { a: ['ring-of-protection'], b: ['cloak-of-protection'] });
    const [host, soul] = ['a', 'b'].map(markOf);
    floor.run.fighters = JSON.stringify({
      [host]: { effects: [{ name: 'gone', from: soul, jarred: true }] },
      [soul]: { outside: { left: 'left', host } },
    });
    await settled();
    expect(said(all('run-worn')[0])).toBe('装備中a矢×20blink守りの指輪close同調 1/3');
    all('run-take-off-ring-of-protection')[0].click();
    expect(ask.mock.calls).toEqual([['takeOff', soul, 'ring-of-protection']]);
    expect(await choose('potion-of-heroism')).toEqual(['bHP 12/12']);
  });

  it('tells who is attuned to what they wear, and what they give their next short rest to', async () => {
    await carrying({});
    const [a, b] = [markOf('a'), markOf('b')];
    const has = { gold: 0, items: {}, worn: { [a]: ['ring-of-protection'], [b]: ['cloak-of-protection'] } };
    const focus = { [b]: { id: 'cloak-of-protection', to: 'attune' as const } };
    floor.run.pouch = writeRunPouch({ ...has, attuned: { [a]: ['ring-of-protection'] }, focus });
    await settled();
    expect(said(all('run-worn-ring-of-protection')[0])).toBe('link守りの指輪close');
    expect(said(all('run-worn-cloak-of-protection')[0])).toBe('link_off守りの外套close');
    expect(all('run-bonds').map(said)).toEqual(['同調 1/3', '次の短い休憩で守りの外套に同調する']);
  });

  it('has what is in the pouch attuned to at the next short rest of whoever may', async () => {
    await carrying({ 'ring-of-protection': 1 });
    await choose('ring-of-protection');
    expect(all('run-item-who').map(said)).toEqual(['a働かせるには同調が要る', 'b働かせるには同調が要る']);
    expect(all('run-doing-who').map(said)).toEqual(['a', 'b']);
    all('run-doing-who')[1].click();
    expect(ask.mock.calls).toEqual([['focus', markOf('b'), 'attune ring-of-protection']]);
    floor.run.pouch = writeRunPouch({
      ...readRunPouch(floor.run.pouch),
      attuned: {},
      focus: { [markOf('b')]: { id: 'ring-of-protection', to: 'attune' } },
    });
    await settled();
    expect(all('run-doing-who').map((one) => [said(one), one.disabled])).toEqual([
      ['a', false],
      ['b次の短い休憩でする', true],
    ]);
  });

  it('tells how much is left in what does anything only so often, worn or not', async () => {
    await carrying({ 'wand-of-web': 1 }, { a: ['ring-of-evasion'] });
    floor.run.fighters = JSON.stringify({ [markOf('a')]: { used: { 'ring-of-evasion': 2 } } });
    floor.run.pouch = writeRunPouch({
      ...readRunPouch(floor.run.pouch),
      kept: { 'wand-of-web': [{ 'wand-of-web': { used: 4 } }] },
    });
    await settled();
    expect(said(all('run-worn-ring-of-evasion')[0])).toContain('残り1/3');
    expect(said(all('run-item-wand-of-web')[0])).toContain('残り3/7');
  });

  it('keeps what a curse has hold of on whoever is under it', async () => {
    await carrying({}, { a: ['shield-1'] });
    expect(all('run-take-off-shield-1')).toHaveLength(1);
    expect(said(all('run-worn-shield-1')[0])).not.toContain('呪い');
  });

  it('tells of what nobody knows no more than what sort of thing it is, wherever it stands on the page', async () => {
    await carrying({ '?potion-of-flying': 1, '?ring-of-protection': 1, '?spell-scroll/wish': 1 });
    const page = fixture.nativeElement as HTMLElement;
    expect(listed().sort()).toEqual(['unknown-0', 'unknown-1', 'unknown-2']);
    expect(page.innerHTML).not.toMatch(/flying|飛行|protection|守り|wish|願い/);
    expect(said(page)).toContain('正体を見る');
    all('run-truth')[0].click();
    await settled();
    expect(all('run-truth-of').map(said).sort()).toEqual(
      ['正体：守りの指輪', '正体：飛行の薬', '正体：願いの巻物'].sort()
    );
    PeerCursor.myCursor.role = PeerRole.Player;
    await settled();
    expect([all('run-truth').length, all('run-truth-of').length]).toEqual([0, 0]);
  });

  it('has what nobody knows tasted, tried or studied at a short rest', async () => {
    await carrying({ '?potion-of-flying': 1, '?ring-of-protection': 1 });
    await choose('unknown-0');
    expect(all('run-item-who').map(said)).toEqual(['aHP 12/12', 'bHP 12/12']);
    all('run-taste')[0].click();
    all('run-doing-who')[0].click();
    await choose('unknown-1');
    expect(all('run-taste')).toEqual([]);
    all('run-doing-who')[1].click();
    all('run-item-who')[1].click();
    expect(ask.mock.calls).toEqual([
      ['taste', markOf('a'), ''],
      ['focus', markOf('a'), 'learn ?potion-of-flying'],
      ['focus', markOf('b'), 'learn ?ring-of-protection'],
      ['putOn', markOf('b'), '?ring-of-protection'],
    ]);
  });

  it('tells how much each has left to shoot', async () => {
    await carrying({});
    const quivers = () => all('run-quiver').map(said);
    expect(quivers()).toEqual(['矢×20']);
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'cleric', level: 1 });
    await settled();
    expect(quivers()).toEqual([]);
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'ranger', level: 1 });
    await settled();
    expect(quivers()).toEqual(['矢×20']);
    floor.run.fighters = JSON.stringify({ [markOf('a')]: { quiver: { arrow: 7, 'silvered/arrow': 2 } } });
    await settled();
    expect(quivers()).toEqual(['矢×7、銀の矢×2']);
  });

  it('puts an oil on a weapon or on what is shot, asking whose and which', async () => {
    await carrying({ 'oil-of-sharpness': 1 });
    floor.piece('a').rulesKey = writeRulesKey({ edition: '5.2.1', role: 'ranger', level: 1 });
    await settled();
    const open = await choose('oil-of-sharpness');
    expect(said(all('run-item-for')[0])).toContain('何に塗りますか');
    expect(open).toContain('a小剣');
    expect(open).toContain('b短剣');
    all('run-item-who')[open.indexOf('a矢×20')].click();
    expect(ask.mock.calls).toEqual([['coat', markOf('a'), coatingAsked('oil-of-sharpness', 'arrow')]]);
  });

  it('has magic ammunition told of and not picked for anybody', async () => {
    await carrying({ 'ammunition-1/arrow': 3 });
    expect(listed()).toEqual(['ammunition-1/arrow']);
    expect(all('run-item-ammunition-1/arrow')[0].tagName).toBe('DIV');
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

  it('has horseshoes put on the animals of the party that have hooves, and on nobody else', async () => {
    floor = littleFloor(['a.m..n', '......']);
    asAnimal(floor, 'm');
    asAnimal(floor, 'n', 'mastiff', 1);
    floor.run.pouch = writeRunPouch({ gold: 0, items: { 'horseshoes-of-speed': 1 }, worn: {}, goods: {} });
    fixture = TestBed.createComponent(RunPouchComponent);
    await settled();
    await settled();
    expect(await choose('horseshoes-of-speed')).toEqual([expect.stringMatching(/^m/)]);
    all('run-item-who')[0].click();
    expect(ask).toHaveBeenCalledExactlyOnceWith('putOn', markOf('m'), 'horseshoes-of-speed');
  });
});
