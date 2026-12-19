import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AdventureBeginService, type RunWish } from '@axe/application/adventure/adventure-begin.service';
import { AdventureRunService, type LeadBar } from '@axe/application/adventure/adventure-run.service';
import { OwnHeroesService } from '@axe/application/adventure/own-heroes.service';
import { DEFAULT_RUN_DRAFT, readRunDraft } from '@axe/application/adventure/run-draft';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ADVENTURER_ROLES } from '@axe/domain/rules5e/adventurers';
import { DungeonRunSetupComponent } from '@axe/features/dungeon-run/dungeon-run-setup/dungeon-run-setup.component';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

describe('DungeonRunSetupComponent', () => {
  let fixture: ComponentFixture<DungeonRunSetupComponent>;
  const barred = signal<LeadBar | null>(null);
  const isGameMaster = signal(true);
  const dockedAt = signal<'left' | null>(null);
  const begin = vi.fn<(wish: RunWish, onProgress: (done: number) => void) => Promise<unknown>>();
  const close = vi.fn();
  /** Those of somebody's own who are in the room, and whether each has hit points to lose. */
  const here = signal<Readonly<Record<string, boolean>>>({});
  const heroOf = (identifier: string) => ({ identifier, name: identifier, owner: '', imageFile: null });
  const ownHeroes = {
    all: () => Object.keys(here()).map(heroOf),
    find: (identifier: string) => (identifier in here() ? heroOf(identifier) : null),
    standing: (piece: { identifier: string }) => ({
      piece,
      hp: 9,
      isReady: here()[piece.identifier],
      sheet: {
        numbers: { hp: 9, level: 1, ac: 10, initiative: 0, speed: 6, stealth: 0, scores: [], saves: [] },
        picks: new Map(),
        arms: [],
        blows: 1,
      },
    }),
  };

  beforeEach(() => {
    localStorage.clear();
    barred.set(null);
    isGameMaster.set(true);
    dockedAt.set(null);
    here.set({});
    begin.mockReset().mockResolvedValue({});
    close.mockReset();
    TestBed.configureTestingModule({
      imports: [DungeonRunSetupComponent],
      providers: [
        ...provideTranslocoTesting(),
        { provide: AdventureBeginService, useValue: { begin } },
        { provide: AdventureRunService, useValue: { barred } },
        { provide: RolePermissionService, useValue: { isGameMaster } },
        { provide: OwnHeroesService, useValue: ownHeroes },
      ],
    });
    const panel = TestBed.inject(PanelService);
    Object.defineProperty(panel, 'dockedAt', { value: dockedAt });
    vi.spyOn(panel, 'close').mockImplementation(close);
  });

  afterEach(() => localStorage.clear());

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(DungeonRunSetupComponent);
    await settled();
  }

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  }

  function find<T extends HTMLElement = HTMLButtonElement>(testId: string): T {
    return (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${testId}"]`)!;
  }

  function said(testId: string): string {
    return find(testId)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  }

  async function press(testId: string): Promise<void> {
    find(testId).click();
    await settled();
  }

  const kept = () => readRunDraft(localStorage.getItem(STORAGE_KEYS.dungeonRun), () => true);

  it('goes down with what it comes with at one press', async () => {
    await open();
    await press('run-enter');

    expect(begin).toHaveBeenCalledOnce();
    const [wish] = begin.mock.calls[0];
    expect(wish).toMatchObject({ zone: 'cathedral', floor: 1, grade: 'moderate', edition: '5.2.1' });
    expect(wish.heroes.map(({ role, level }) => `${role} ${level}`)).toEqual([
      'fighter 1',
      'cleric 1',
      'rogue 1',
      'wizard 1',
    ]);
  });

  it('goes down with what was chosen, and comes with it again the next time', async () => {
    await open();
    for (const id of ['run-floor-2', 'run-grade-high', 'run-level-more', 'run-level-more', 'run-edition-5.1']) {
      await press(id);
    }
    await press('run-treasure-much');
    await press('run-pace-quick');
    await press('run-foe-look-coins');
    await press('run-surprise');
    await press('run-masterExplores');
    await press('run-enter');

    const chosen = {
      floor: 2,
      grade: 'high',
      edition: '5.1',
      options: {
        ...DEFAULT_RUN_DRAFT.options,
        treasure: 'much',
        pace: 'quick',
        foeLook: 'coins',
        surprise: false,
        masterExplores: false,
      },
    };
    expect(begin.mock.calls[0][0]).toMatchObject(chosen);
    expect(begin.mock.calls[0][0].heroes.every(({ level }) => level === 3)).toBe(true);
    expect(kept()).toMatchObject({ ...chosen, level: 3 });

    fixture.destroy();
    await open();
    expect(find('run-floor-2').getAttribute('aria-pressed')).toBe('true');
    expect(find<HTMLInputElement>('run-level-number').value).toBe('3');
    expect(find('run-foe-look-coins').getAttribute('aria-pressed')).toBe('true');
    expect(find<HTMLInputElement>('run-surprise').checked).toBe(false);
  });

  it('takes more or fewer of a kind, from one to six in all', async () => {
    await open();
    await press('run-more-fighter');
    await press('run-more-fighter');
    expect(said('run-hero-count')).toContain('6人');
    expect(find('run-more-wizard').disabled).toBe(true);

    for (const role of ['fighter', 'fighter', 'fighter', 'cleric', 'rogue']) await press(`run-fewer-${role}`);
    expect(said('run-hero-count')).toContain('1人');
    expect(find('run-fewer-wizard').disabled).toBe(true);
    expect(kept().party).toMatchObject({ fighter: 0, cleric: 0, rogue: 0, wizard: 1, warlock: 0 });
    expect(Object.keys(kept().party)).toEqual([...ADVENTURER_ROLES]);
  });

  it('takes a character of somebody’s own along, who stays chosen for the next time', async () => {
    here.set({ ally: true, friend: true });
    await open();
    await press('own-bring');
    await press('own-offer');
    expect(said('run-hero-count')).toContain('5人');
    await press('run-enter');
    expect(begin.mock.calls[0][0]).toMatchObject({ own: ['ally'] });
    expect(begin.mock.calls[0][0].heroes).toHaveLength(4);

    fixture.destroy();
    await open();
    expect(said('own-hero-name')).toBe('ally');
    for (const role of ['fighter', 'cleric', 'rogue', 'wizard']) await press(`run-fewer-${role}`);
    expect([said('run-hero-count').includes('1人'), find('run-level-number')]).toEqual([true, null]);
    await press('own-hero-leave');
    expect(kept().own).toEqual(['ally']);
  });

  it('lets nobody in while one of them has no hit points to lose, nor once nobody is left to go', async () => {
    here.set({ ally: false });
    await open();
    await press('own-bring');
    await press('own-offer');
    expect(find('run-enter').disabled).toBe(true);
    here.set({ ally: true });
    await settled();
    expect(find('run-enter').disabled).toBe(false);

    for (const role of ['fighter', 'cleric', 'rogue', 'wizard']) await press(`run-fewer-${role}`);
    here.set({});
    await settled();
    expect(said('run-hero-count')).toContain('0人');
    expect(find('run-enter').disabled).toBe(true);
    await press('run-more-cleric');
    expect(find('run-enter').disabled).toBe(false);
    expect(kept()).toMatchObject({ own: [], party: { fighter: 0, cleric: 1, rogue: 0, wizard: 0 } });
  });

  it('says what each grade is like as it is chosen, and gives what the rules chosen ask to have said', async () => {
    await open();
    const note = said('run-grade-note');
    await press('run-grade-low');
    expect(said('run-grade-note')).not.toBe(note);

    expect(said('run-rules-notice')).toContain('System Reference Document 5.2.1');
    await press('run-edition-5.1');
    expect(said('run-rules-notice')).toContain('System Reference Document 5.1 ');
  });

  it('says beside the rules how they were changed to be used, as the licence they come under asks', async () => {
    await open();
    expect(said('run-rules-changed')).toContain('名前を日本語に訳して');
  });

  it('lets nobody in who may not lead, and says why', async () => {
    barred.set('master');
    await open();
    expect(find('run-enter').disabled).toBe(true);
    const why = said('run-barred');
    expect(why).not.toBe('');

    barred.set('board');
    await settled();
    expect(said('run-barred')).not.toBe(why);

    barred.set(null);
    await settled();
    expect(find('run-barred')).toBeNull();
    expect(find('run-enter').disabled).toBe(false);
  });

  it('asks whether the master sees as the party does of a master alone', async () => {
    await open();
    expect(find('run-masterExplores')).not.toBeNull();
    isGameMaster.set(false);
    await settled();
    expect(find('run-masterExplores')).toBeNull();
  });

  it('tells how far it has come, takes no second press meanwhile, and gets out of the way', async () => {
    let finish!: () => void;
    let tell!: (done: number) => void;
    begin.mockImplementation((_, onProgress) => {
      tell = onProgress;
      return new Promise((resolve) => (finish = () => resolve({})));
    });
    await open();
    find('run-enter').click();
    tell(0.42);
    fixture.detectChanges();
    expect(said('run-enter')).toContain('42');
    expect(find('run-enter').disabled).toBe(true);
    expect(find('run-more-fighter').disabled).toBe(true);
    expect(close).not.toHaveBeenCalled();

    finish();
    await settled();
    expect(begin).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it('stays where it is docked', async () => {
    dockedAt.set('left');
    await open();
    await press('run-enter');
    expect(close).not.toHaveBeenCalled();
  });

  it('says so where it could not be begun, and can be pressed again', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    begin.mockRejectedValueOnce(new Error('no rules'));
    await open();
    await press('run-enter');
    expect(find('run-failed')).not.toBeNull();
    expect(close).not.toHaveBeenCalled();

    await press('run-enter');
    expect(find('run-failed')).toBeNull();
    expect(close).toHaveBeenCalledOnce();
    warned.mockRestore();
  });

  it('draws a seed within reach, and takes the one that is typed', async () => {
    await open();
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#run-seed')!;
    for (const [typed, taken] of [
      ['12345', 12345],
      ['-3', 0],
      ['', 0],
      ['99999999999999', Number(input.max)],
    ] as const) {
      input.value = typed;
      input.dispatchEvent(new Event('input'));
      await settled();
      begin.mockClear();
      await press('run-enter');
      expect(begin.mock.calls[0][0].seed).toBe(taken);
    }
  });
});
