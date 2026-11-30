import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FirstStepsService } from '@axe/application/ui/first-steps.service';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FirstStepsComponent } from '@axe/features/feature-guide/first-steps/first-steps.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FirstStepsComponent', () => {
  let fixture: ComponentFixture<FirstStepsComponent>;
  let root: HTMLElement;

  async function drawnFor(role: PeerRole): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [FirstStepsComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    PeerCursor.createMyCursor().role = role;
    fixture = TestBed.createComponent(FirstStepsComponent);
    root = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  const stepIds = () =>
    [...root.querySelectorAll<HTMLElement>('[data-testid^="first-step-"]')]
      .map((step) => step.dataset['testid']!)
      .filter((id) => id !== 'first-step-place')
      .map((id) => id.replace('first-step-', ''));
  const within = (testId: string) => root.querySelector<HTMLElement>(`[data-testid="${testId}"]`);

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.firstSteps);
    for (const key of ['axe.menu.fab', 'axe.menu.gmToolbar', 'axe.menu.plToolbar']) localStorage.removeItem(key);
  });

  afterEach(() => {
    TestBed.inject(PlaceSpotlightService).clear();
    localStorage.removeItem(STORAGE_KEYS.firstSteps);
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it('lists the game master’s steps to a game master, in order, under their heading', async () => {
    await drawnFor(PeerRole.GameMaster);

    expect(within('first-steps-heading')?.textContent?.trim()).toBe('GMのはじめの手順');
    expect(stepIds()).toEqual(['room', 'table', 'pieces', 'music', 'turns']);
    expect(within('first-step-room')?.textContent).toContain('1. 部屋を作って招待する');
  });

  it('lists a player their own steps, and a guest theirs', async () => {
    await drawnFor(PeerRole.Player);
    expect(stepIds()).toEqual(['name', 'piece', 'dice', 'move', 'resource']);
    fixture.destroy();
    PeerCursor.myCursor = null!;
    TestBed.resetTestingModule();

    await drawnFor(PeerRole.Guest);
    expect(within('first-steps-heading')?.textContent?.trim()).toBe('見学のはじめの手順');
    expect(stepIds()).toEqual(['name', 'view', 'talk']);
  });

  it('lights the place a step is done from: the menu entry inside its small menu, or the tile of the dock', async () => {
    await drawnFor(PeerRole.GameMaster);
    const spotlight = TestBed.inject(PlaceSpotlightService);
    const place = (id: string) =>
      within(`first-step-${id}`)!.querySelector<HTMLButtonElement>('[data-testid="first-step-place"]');

    place('music')!.click();
    expect(spotlight.shown()).toEqual({ surface: 'fab', item: 'jukebox', group: 'media' });

    place('pieces')!.click();
    expect(spotlight.shown()).toEqual({ surface: 'dock', item: 'character', group: null });
  });

  it('offers to light nothing for a step done on the table itself, nor a dock tile to a guest', async () => {
    await drawnFor(PeerRole.Guest);

    expect(within('first-step-view')!.querySelector('[data-testid="first-step-place"]')).toBeNull();
    expect(within('first-step-name')!.querySelector('[data-testid="first-step-place"]')).not.toBeNull();
  });

  it('marks a step as done by hand, counts the marks, and keeps them', async () => {
    await drawnFor(PeerRole.Player);
    expect(within('first-steps-progress')?.textContent?.trim()).toBe('0／5');

    within('first-step-dice')!.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    fixture.detectChanges();

    expect(within('first-steps-progress')?.textContent?.trim()).toBe('1／5');
    expect(TestBed.inject(FirstStepsService).isDone('player:dice')).toBe(true);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.firstSteps)!).done).toEqual(['player:dice']);
  });

  it('folds down to its heading and opens again', async () => {
    await drawnFor(PeerRole.Player);

    within('first-steps-fold')!.click();
    fixture.detectChanges();
    expect(stepIds()).toEqual([]);
    expect(within('first-steps-heading')).not.toBeNull();

    within('first-steps-fold')!.click();
    fixture.detectChanges();
    expect(stepIds()).toHaveLength(5);
  });

  it('is put away for good from its own button, and brought back from the one left in its place', async () => {
    await drawnFor(PeerRole.Player);

    within('first-steps-hide')!.click();
    fixture.detectChanges();

    expect(within('first-steps')).toBeNull();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.firstSteps)!).hidden).toBe(true);

    within('first-steps-show')!.click();
    fixture.detectChanges();
    expect(stepIds()).toHaveLength(5);
  });

  it('stays away in a browser that put it away before', async () => {
    localStorage.setItem(STORAGE_KEYS.firstSteps, JSON.stringify({ hidden: true, folded: false, done: [] }));

    await drawnFor(PeerRole.Player);

    expect(within('first-steps')).toBeNull();
    expect(within('first-steps-show')).not.toBeNull();
  });
});
