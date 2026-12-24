import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { DEFAULT_RUN_DRAFT, type PartyDraft, type RunDraft } from '@axe/application/adventure/run-draft';
import { ADVENTURER_ROLES } from '@axe/domain/rules5e/adventurers';
import { RunPicksComponent } from '@axe/features/dungeon-run/run-picks/run-picks.component';
import { ADVENTURE_PROVIDERS } from '@axe/testing/adventure-room';

const NOBODY = Object.fromEntries(ADVENTURER_ROLES.map((role) => [role, 0])) as PartyDraft;

describe('RunPicksComponent', () => {
  let fixture: ComponentFixture<RunPicksComponent>;
  let draft: RunDraft;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [RunPicksComponent], providers: ADVENTURE_PROVIDERS });
  });

  /** Lays out what those of a party choose, each choice put among them as it is made, as the setup does. */
  async function show(over: Partial<RunDraft>, seed = 7): Promise<void> {
    draft = { ...DEFAULT_RUN_DRAFT, ...over };
    fixture = TestBed.createComponent(RunPicksComponent);
    fixture.componentRef.setInput('draft', draft);
    fixture.componentRef.setInput('seed', seed);
    fixture.componentInstance.changed.subscribe((change) => put({ ...draft, ...change }));
    await settled();
  }

  function put(next: RunDraft): void {
    draft = next;
    fixture.componentRef.setInput('draft', draft);
  }

  async function toggle(details: HTMLDetailsElement, isOpen: boolean): Promise<void> {
    details.open = isOpen;
    details.dispatchEvent(new Event('toggle'));
    await settled();
  }

  const open = (): Promise<void> => toggle(host().querySelector('details')!, true);
  const levelBox = (level: number): HTMLDetailsElement => found<HTMLDetailsElement>(`run-picks-level-${level}`)!;

  /** Looks in, and lays the choices of some levels open besides those of the first. */
  async function openAt(...levels: readonly number[]): Promise<void> {
    await open();
    for (const level of levels) await toggle(levelBox(level), true);
  }

  async function settled(): Promise<void> {
    for (let pass = 0; pass < 3; pass++) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
  }

  const host = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const found = <T extends HTMLElement>(testId: string): T | null => host().querySelector(`[data-testid="${testId}"]`);
  const textsOf = (all: Iterable<Element>): string[] => [...all].map((one) => one.textContent?.trim() ?? '');
  const labelsAt = (level: number): string[] =>
    textsOf(found(`run-picks-level-${level}`)?.querySelectorAll('label span') ?? []);
  const optionsOf = (id: string): string[] => textsOf(found<HTMLSelectElement>(`run-pick-${id}`)!.options);
  const chosen = (id: string): string => optionsOf(id)[found<HTMLSelectElement>(`run-pick-${id}`)!.selectedIndex];

  async function choose(id: string, name: string): Promise<void> {
    const box = found<HTMLSelectElement>(`run-pick-${id}`)!;
    box.selectedIndex = optionsOf(id).indexOf(name);
    box.dispatchEvent(new Event('change'));
    await settled();
  }

  it('reads the rules only as somebody looks in, and is not there with nobody ready to go', async () => {
    const shelf = vi.spyOn(TestBed.inject(RulesLibraryService), 'shelf');
    await show({ party: NOBODY, own: ['勇者'] });
    expect(host().querySelector('details')).toBeNull();
    put({ ...draft, party: { ...NOBODY, cleric: 1 } });
    await settled();
    expect([host().querySelector('details') !== null, shelf.mock.calls]).toEqual([true, []]);
    await open();
    expect(shelf.mock.calls).toEqual([['5.2.1']]);
    expect(labelsAt(1)).toContain('神の役目');
  });

  it('lays out what one of them has chosen by its level, what nobody chose told as it is drawn', async () => {
    await show({ party: { ...NOBODY, cleric: 1 }, level: 7 });
    await openAt(4, 7);
    const headings = textsOf(host().querySelectorAll('[id^="run-picks-level-"]'));
    expect(headings).toEqual(['はじめに', ...[2, 3, 4, 5, 6, 7].map((level) => `レベル${level}`)]);
    expect(found('run-picks-who')).toBeNull();
    expect(labelsAt(1)).toEqual(expect.arrayContaining(['クラスの技能1', 'レベルごとのヒットポイント']));
    expect(labelsAt(7)).toEqual(expect.arrayContaining(['祝福された打撃', '覚える呪文1']));
    expect(chosen('divine-order')).toBe('おまかせ（守り手）');
    expect(optionsOf('divine-order')).toEqual(['おまかせ（守り手）', '守り手', '奇跡の使い手']);
    expect(optionsOf('first-arms')[0]).toBe('おまかせ');
    expect(optionsOf('first-arms').filter((name) => name.startsWith('おまかせ'))).toHaveLength(1);

    await choose('divine-order', '奇跡の使い手');
    expect(chosen('divine-order')).toBe('奇跡の使い手');
    expect(optionsOf('divine-order')[0]).toBe('おまかせ');
    expect(draft.picks).toEqual({ '5.2.1/cleric/1': { 'divine-order': 'thaumaturge' } });
    await choose('divine-order', 'おまかせ');
    expect([draft.picks, chosen('divine-order')]).toEqual([{}, 'おまかせ（守り手）']);
  });

  it('lays out what is chosen to begin with under a heading for each kind of thing, and what a level brings under none', async () => {
    await show({ party: { ...NOBODY, wizard: 1 }, level: 2 });
    await openAt(2);
    const groups = (level: number): [string, string[]][] =>
      [...found(`run-picks-level-${level}`)!.querySelectorAll('[role="group"]')].map((group) => [
        host()
          .querySelector(`#${group.getAttribute('aria-labelledby')}`)!
          .textContent!.trim(),
        textsOf(group.querySelectorAll('label span')),
      ]);
    const [birth, calling, scores, practice, spells] = groups(1);
    expect(groups(1).map(([heading]) => heading)).toEqual([
      '種族と背景',
      'クラス',
      '能力値',
      '技能・道具・言語',
      '呪文',
    ]);
    expect(birth[1]).toEqual(expect.arrayContaining(['種族', '背景']));
    expect(calling[1]).toContain('レベルごとのヒットポイント');
    expect(scores[1]).toEqual(expect.arrayContaining(['能力値の決め方', '15を割り当てる能力値']));
    expect(practice[1]).toContain('クラスの技能1');
    expect(spells[1]).toContain('初級呪文1');
    expect(groups(2)).toHaveLength(1);
    expect(groups(2)[0][0]).toBe('レベル2');
  });

  it('lets somebody have what is only drawn for another choice, and not what they chose for one', async () => {
    await show({ party: { ...NOBODY, cleric: 1 } });
    await open();
    const drawn = /（(.*)）/.exec(chosen('skills.2'))![1];
    await choose('skills.1', drawn);
    expect(chosen('skills.1')).toBe(drawn);
    expect(chosen('skills.2')).not.toContain(drawn);
    expect(optionsOf('skills.2').slice(1)).not.toContain(drawn);
  });

  it('opens more to choose with what is chosen, and leaves out what comes only with a level', async () => {
    await show({ party: { ...NOBODY, fighter: 1 }, level: 5 });
    await openAt(4);
    await choose('grows@4', '魔法の手ほどき');
    await choose('initiate-list@4', '魔術師');
    expect(labelsAt(4)).toEqual(
      expect.arrayContaining(['魔法の手ほどき（魔術師）の初級呪文1', '魔法の手ほどき（魔術師）で使う能力値'])
    );
    await choose('initiate-cantrip@4.1', '炎の矢');
    expect(chosen('initiate-cantrip@4.1')).toBe('炎の矢');
    const ids = [...host().querySelectorAll('select')].map(({ dataset }) => dataset['testid']!);
    expect(ids).toContain('run-pick-hp');
    expect(ids.filter((id) => /~|hp@|fighting-style@|feats-beyond/.test(id))).toEqual([]);
  });

  it('has each of them choose apart, those of one calling numbered', async () => {
    await show({ party: { ...NOBODY, cleric: 2, fighter: 1 } });
    await open();
    expect(textsOf(found('run-picks-who')!.querySelectorAll('button'))).toEqual(['戦士', '僧侶 1', '僧侶 2']);
    found('run-picks-cleric-2')!.click();
    await settled();
    expect(found('run-picks-cleric-2')!.getAttribute('aria-pressed')).toBe('true');
    await choose('divine-order', '奇跡の使い手');
    found('run-picks-cleric-1')!.click();
    await settled();
    expect(chosen('divine-order')).toBe('おまかせ（守り手）');
    expect(Object.keys(draft.picks)).toEqual(['5.2.1/cleric/2']);

    found('run-picks-cleric-2')!.click();
    put({ ...draft, party: { ...NOBODY, fighter: 1 } });
    await settled();
    expect(labelsAt(1)).toContain('戦闘スタイル');
  });

  it('keeps what is chosen by one edition apart from the other', async () => {
    const picks = { '5.1/fighter/1': { 'fighting-style': 'dueling' } };
    await show({ party: { ...NOBODY, fighter: 1 }, picks });
    await open();
    expect(chosen('fighting-style')).toMatch(/^おまかせ（/);
    put({ ...draft, edition: '5.1' });
    await settled();
    expect(chosen('fighting-style')).toBe('片手剣の構え');
  });

  it('draws something else for another map', async () => {
    await show({ party: { ...NOBODY, fighter: 1 }, level: 16 });
    await openAt(4, 6, 8, 12, 14, 16);
    const drawn = () => [4, 6, 8, 12, 14, 16].map((level) => chosen(`grows@${level}`));
    const before = drawn();
    const others = [8, 9, 10, 11].map(async (seed) => {
      fixture.componentRef.setInput('seed', seed);
      await settled();
      return drawn();
    });
    expect((await Promise.all(others)).some((one) => one.join() !== before.join())).toBe(true);
  });

  it('lays open the choices of the first level alone, and those of another as somebody unfolds it', async () => {
    await show({ party: { ...NOBODY, sorcerer: 1 }, level: 3 });
    await open();
    expect([1, 2, 3].map((level) => levelBox(level).open)).toEqual([true, false, false]);
    expect(host().querySelectorAll('[data-testid^="run-pick-spell@3"]')).toHaveLength(0);
    await toggle(levelBox(3), true);
    expect(host().querySelectorAll('[data-testid^="run-pick-spell@3"]').length).toBeGreaterThan(0);
    await toggle(levelBox(3), false);
    expect(host().querySelectorAll('[data-testid^="run-pick-spell@3"]')).toHaveLength(0);
    expect(levelBox(1).open).toBe(true);
  });

  it('tells of each level how much there is to choose, and how much of it somebody did', async () => {
    await show({ party: { ...NOBODY, paladin: 1 }, level: 7 });
    await open();
    const told = (level: number) => textsOf(levelBox(level).querySelectorAll('summary span')).at(-1);
    const all = levelBox(1).querySelectorAll('select').length;
    expect(told(1)).toBe(`${all}個ともおまかせ`);
    await choose('draconic-ancestry', '金竜（火）');
    expect(told(1)).toBe(`${all}個のうち1個を指定`);
    expect(told(7)).toMatch(/^\d+個ともおまかせ$/);
  });

  it('lays the calling gone on in out before all else of a level, and what is given up for something last', async () => {
    await show({ party: { ...NOBODY, fighter: 1, warlock: 1 }, level: 4 });
    const ids = (level: number) =>
      [...levelBox(level).querySelectorAll('select')].map(({ dataset }) => dataset['testid']!.replace('run-pick-', ''));
    await openAt(4);
    expect(ids(4)[0]).toBe('calling@4');
    expect(ids(4).length).toBeGreaterThan(2);
    expect(textsOf(levelBox(3).querySelectorAll('summary span')).at(-1)).toBe('おまかせ');
    found('run-picks-warlock-1')!.click();
    await settled();
    await toggle(levelBox(3), true);
    expect(ids(3)[0]).toBe('calling@3');
    expect(labelsAt(3).at(-1)).toMatch(/^入れ替えで外す/);
  });

  it('lays spells out by their levels, below what is drawn for the choice', async () => {
    await show({ party: { ...NOBODY, sorcerer: 1 }, level: 3 });
    await openAt(3);
    const box = found<HTMLSelectElement>('run-pick-spell@3.1')!;
    expect([...box.querySelectorAll('optgroup')].map(({ label }) => label)).toEqual(['1レベル', '2レベル']);
    expect(box.options[0].parentElement).toBe(box);
    expect(box.options[0].textContent?.trim()).toMatch(/^おまかせ（.+）$/);
    await choose('spell@3.1', '透明化');
    expect(chosen('spell@3.1')).toBe('透明化');
  });

  it('lets one put a spell aside as it gained a level, kept where nobody says so, and not what is no better', async () => {
    await show({ party: { ...NOBODY, sorcerer: 1 }, level: 3 });
    await openAt(2, 3);
    expect(labelsAt(3).at(-1)).toBe('入れ替えで外す呪文');
    expect(labelsAt(3)).not.toContain('入れ替えで外す初級呪文');
    expect(optionsOf('spell-out@3').filter((name) => name === '変えない')).toHaveLength(1);
    expect(chosen('spell-out@3')).toBe('変えない');
    expect(found('run-pick-spell-in@3')).toBeNull();
    const gone = optionsOf('spell-out@3')[1];
    await choose('spell-out@3', gone);
    expect(chosen('spell-out@3')).toBe(gone);
    await choose('spell-in@3', '透明化');
    expect(chosen('spell-in@3')).toBe('透明化');
    await choose('spell-out@3', '変えない');
    expect(found('run-pick-spell-in@3')).toBeNull();
  });
});
