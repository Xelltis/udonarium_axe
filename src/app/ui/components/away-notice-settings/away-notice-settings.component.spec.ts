import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PushNoticeService, type PushState } from '@axe/application/push/push-notice.service';
import { AwayNoticePreferenceService } from '@axe/application/ui/away-notice-preference.service';
import { BrowserNoticeService, type BrowserNoticeState } from '@axe/application/ui/browser-notice.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { DEFAULT_PUSH_MANNER } from '@axe/domain/push/push-wishes';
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

  it('has the room tell the reader while the page is closed where the server does, on a phone as well', async () => {
    const pushState = signal<PushState>('absent');
    const manner = signal(DEFAULT_PUSH_MANNER);
    const push = {
      state: pushState,
      manner,
      turnOn: vi.fn(async () => pushState.set('on')),
      turnOff: vi.fn(async () => pushState.set('off')),
      setManner: vi.fn((change: object) => manner.update((held) => ({ ...held, ...change }))),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [UiAwayNoticeSettingsComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: BrowserNoticeService, useValue: { state: signal('unsupported'), request: async () => false } },
        { provide: PushNoticeService, useValue: push },
      ],
    });
    fixture = TestBed.createComponent(UiAwayNoticeSettingsComponent);
    fixture.detectChanges();
    const at = <T extends HTMLElement>(selector: string) => root().querySelector<T>(selector);
    expect(at('input[name="push-on"]')).toBeNull();
    expect(at('[data-testid="away-notice-unsupported"]')).not.toBeNull();

    pushState.set('off');
    fixture.detectChanges();
    expect(at('[data-testid="away-notice-kinds"]')).toBeNull();
    const box = at<HTMLInputElement>('input[name="push-on"]')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    fixture.detectChanges();
    expect(push.turnOn).toHaveBeenCalledOnce();
    expect(at('[data-testid="away-notice-kinds"]')).not.toBeNull();
    const words = at<HTMLInputElement>('input[name="push-words"]')!;
    words.checked = true;
    words.dispatchEvent(new Event('change'));
    expect(manner()).toEqual({ ...DEFAULT_PUSH_MANNER, showsWords: true });

    pushState.set('unsupported');
    fixture.detectChanges();
    expect(at<HTMLInputElement>('input[name="push-on"]')!.disabled).toBe(true);
    expect(at('[data-testid="push-not-able"]')).not.toBeNull();
  });
});
