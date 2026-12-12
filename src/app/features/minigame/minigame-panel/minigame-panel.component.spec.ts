import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CHOHAN_SCENE_LOADER } from '@axe/application/chohan/chohan-scene-loader';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { SICBO_SCENE_LOADER } from '@axe/application/sicbo/sicbo-scene-loader';
import { PanelService } from '@axe/application/ui/panel.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { SICBO_TABLE_IDENTIFIER, SicboTable } from '@axe/domain/sicbo/sicbo-table';
import { MinigamePanelComponent } from '@axe/features/minigame/minigame-panel/minigame-panel.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MinigamePanelComponent', () => {
  let fixture: ComponentFixture<MinigamePanelComponent>;
  let table: ChohanTable;

  function element(selector: string): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  }

  async function settled(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [MinigamePanelComponent],
      providers: [
        ...TEST_PROVIDERS,
        PanelService,
        { provide: CHOHAN_SCENE_LOADER, useValue: () => Promise.resolve(null) },
        { provide: SICBO_SCENE_LOADER, useValue: () => Promise.resolve(null) },
      ],
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.role = PeerRole.Player;
    table = new ChohanTable(CHOHAN_TABLE_IDENTIFIER);
    table.initialize();
    fixture = TestBed.createComponent(MinigamePanelComponent);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    localStorage.clear();
  });

  it('offers the games as tabs, the one shown chosen, and shows that game below them', async () => {
    await settled();

    const tab = element('[data-testid="minigame-tab-chohan"]')!;
    expect(tab.getAttribute('role')).toBe('tab');
    expect(tab.getAttribute('aria-selected')).toBe('true');
    expect(tab.textContent?.trim()).toBe('丁半');
    expect(element('[data-testid="chohan-panel"]')).not.toBeNull();
  });

  it('marks a game whose round waits for this seat’s bet, and stops once the seat has bet', async () => {
    await settled();
    expect(element('[data-testid="minigame-tab-notice-chohan"]')).toBeNull();

    table.open('r1', 'someone', 1);
    await settled();
    expect(element('[data-testid="minigame-tab-notice-chohan"]')).not.toBeNull();

    PeerCursor.myCursor.chohanBet = JSON.stringify({ r: 'r1', s: 'cho', a: 10 });
    await settled();
    expect(element('[data-testid="minigame-tab-notice-chohan"]')).toBeNull();
  });

  it('turns to sic bo, marking its round where one waits for this seat’s bet', async () => {
    const sicbo = new SicboTable(SICBO_TABLE_IDENTIFIER);
    sicbo.initialize();
    sicbo.open('r1', 'someone', 1);
    await settled();

    expect(element('[data-testid="minigame-tab-notice-sicbo"]')).not.toBeNull();
    element('[data-testid="minigame-tab-sicbo"]')!.click();
    await settled();
    expect(element('[data-testid="minigame-tab-sicbo"]')?.getAttribute('aria-selected')).toBe('true');
    expect(element('[data-testid="sicbo-panel"]')).not.toBeNull();
    expect(element('[data-testid="chohan-panel"]')).toBeNull();
  });

  it('asks the frame to stand wide enough for sic bo while it is shown, and to give the width back after', async () => {
    const asked: (number | null)[] = [];
    TestBed.inject(PanelService).widenRequest$.subscribe((width) => asked.push(width));
    await settled();
    const view = TestBed.inject(MinigameViewService);

    view.show('sicbo');
    await settled();
    view.show('chohan');
    await settled();

    expect(asked).toEqual([null, 1000, null]);
  });
});
