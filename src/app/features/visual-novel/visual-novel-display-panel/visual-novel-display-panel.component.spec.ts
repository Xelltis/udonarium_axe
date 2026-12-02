import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { VisualNovelDisplayPanelComponent } from '@axe/features/visual-novel/visual-novel-display-panel/visual-novel-display-panel.component';
import { VisualNovelSettingsService } from '@axe/features/visual-novel/visual-novel-settings.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('VisualNovelDisplayPanelComponent', () => {
  let fixture: ComponentFixture<VisualNovelDisplayPanelComponent>;
  let component: VisualNovelDisplayPanelComponent;

  beforeEach(async () => {
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({
      imports: [VisualNovelDisplayPanelComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    fixture = TestBed.createComponent(VisualNovelDisplayPanelComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture?.destroy();
    localStorage.removeItem('vn-settings');
    PeerCursor.myCursor.role = PeerRole.Player;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('settles a display setting where the rest of novel mode reads it', () => {
    component.settings.setLayout('adv');
    expect(TestBed.inject(VisualNovelSettingsService).layout()).toBe('adv');
  });

  describe('where a balloon stands', () => {
    const places = () => [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '[data-testid="vn-balloon-place"] button'
      ),
    ];

    it('offers one height and the speaker by name, the speaker chosen until the reader picks the other', () => {
      expect(places().map((button) => button.textContent?.trim())).toEqual(['決まった高さ', '話し手の頭の上']);
      expect(places().map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true']);

      places()[0].click();
      fixture.detectChanges();

      expect(TestBed.inject(VisualNovelSettingsService).balloonPlace()).toBe('fixed');
      expect(places().map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    });

    it('is left to be chosen only while lines are shown in balloons', () => {
      component.settings.setLayout('adv');
      fixture.detectChanges();

      expect(places().every((button) => button.disabled)).toBe(true);

      component.settings.setLayout('bubble');
      fixture.detectChanges();

      expect(places().some((button) => button.disabled)).toBe(false);
    });
  });

  it('offers the backdrop to the game master alone', () => {
    expect(component.scene.canDirect()).toBe(false);
  });
});
