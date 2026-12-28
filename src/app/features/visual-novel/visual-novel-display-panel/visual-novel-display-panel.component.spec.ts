import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PortraitScaleService } from '@axe/application/chat/portrait-scale.service';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { VisualNovelDisplayPanelComponent } from '@axe/features/visual-novel/visual-novel-display-panel/visual-novel-display-panel.component';
import { VisualNovelSettingsService } from '@axe/features/visual-novel/visual-novel-settings.service';
import { VnStageCastService } from '@axe/features/visual-novel/vn-stage-cast.service';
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

  describe('how large portraits stand', () => {
    const rows = () => [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
        '[data-testid="vn-portrait-sizes"] label'
      ),
    ];
    const said = () => rows().map((row) => row.textContent!.replace('restart_alt', '').replace(/\s+/g, ''));
    const slider = (row: number) => rows()[row].querySelector('input')!;

    beforeEach(() => {
      TestBed.inject(VnStageCastService).tell([
        { name: 'レオン', url: 'blob:leon' },
        { name: 'ゴブリン', url: '' },
        { name: 'ゴブリン', url: 'blob:goblin' },
      ]);
      fixture.detectChanges();
    });

    it('offers the size of them all, and of each name standing on the stage once', () => {
      expect(said()).toEqual(['全体100%', 'レオン100%', 'ゴブリン100%']);
      expect(rows()[2].querySelector('img')).not.toBeNull();
      expect([slider(0).min, slider(0).max, slider(1).min, slider(1).max]).toEqual(['25', '150', '50', '150']);
    });

    it('sets a size as its slider moves, and puts it back to the usual one', () => {
      const settings = TestBed.inject(VisualNovelSettingsService);
      slider(0).value = '60';
      slider(0).dispatchEvent(new Event('input'));
      slider(2).value = '80';
      slider(2).dispatchEvent(new Event('input'));
      fixture.detectChanges();
      expect(said()).toEqual(['全体60%', 'レオン100%', 'ゴブリン80%']);
      expect([settings.portraitScale(), TestBed.inject(PortraitScaleService).scaleOf('ゴブリン')]).toEqual([60, 80]);

      rows()[0].querySelector('button')!.click();
      fixture.detectChanges();

      expect(settings.portraitScale()).toBe(100);
      expect(rows()[0].querySelector('button')!.classList).toContain('invisible');
    });
  });

  it('offers the backdrop to the game master alone', () => {
    expect(component.scene.canDirect()).toBe(false);
  });
});
