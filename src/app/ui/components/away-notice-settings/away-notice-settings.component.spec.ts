import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AwayNoticePreferenceService } from '@axe/application/ui/away-notice-preference.service';
import { BrowserNoticeService, type BrowserNoticeState } from '@axe/application/ui/browser-notice.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { UiAwayNoticeSettingsComponent } from '@axe/ui/components/away-notice-settings/away-notice-settings.component';

describe('UiAwayNoticeSettingsComponent', () => {
  const state = signal<BrowserNoticeState>('default');
  let answer: BrowserNoticeState;
  let fixture: ComponentFixture<UiAwayNoticeSettingsComponent>;
  const root = () => fixture.nativeElement as HTMLElement;
  const box = (name: string) => root().querySelector<HTMLInputElement>(`input[name="away-notice-${name}"]`);

  async function turn(name: string, on: boolean): Promise<void> {
    const input = box(name)!;
    input.checked = on;
    input.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.awayNotice);
    state.set('default');
    answer = 'granted';
    const request = async () => {
      state.set(answer);
      return answer === 'granted';
    };
    TestBed.configureTestingModule({
      imports: [UiAwayNoticeSettingsComponent],
      providers: [...TEST_PROVIDERS, { provide: BrowserNoticeService, useValue: { state, request } }],
    });
    fixture = TestBed.createComponent(UiAwayNoticeSettingsComponent);
    fixture.detectChanges();
  });

  afterEach(() => localStorage.removeItem(STORAGE_KEYS.awayNotice));

  it('offers what to be told of once the browser gives leave, and keeps each choice', async () => {
    expect(root().querySelector('[data-testid="away-notice-kinds"]')).toBeNull();

    await turn('browser', true);
    await turn('lines', true);
    await turn('turn', false);

    const setting = TestBed.inject(AwayNoticePreferenceService).setting();
    expect(setting.browser).toBe(true);
    expect([setting.kinds.lines, setting.kinds.turn]).toEqual([true, false]);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.awayNotice)!)).toEqual(setting);
  });

  it('stays off where the browser refuses, and says how to change that', async () => {
    answer = 'denied';
    await turn('browser', true);

    expect(TestBed.inject(AwayNoticePreferenceService).setting().browser).toBe(false);
    expect(box('browser')!.disabled).toBe(true);
    expect(root().querySelector('[data-testid="away-notice-denied"]')?.textContent).toContain('許可に変えて');
  });

  it('leaves the count in the title alone where the browser has no notices to show', () => {
    state.set('unsupported');
    fixture.detectChanges();

    expect(box('title')).not.toBeNull();
    expect(box('browser')).toBeNull();
    expect(root().querySelector('[data-testid="away-notice-unsupported"]')).not.toBeNull();
  });
});
