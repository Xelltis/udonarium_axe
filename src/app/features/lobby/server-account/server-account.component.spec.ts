import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ServerAuthService } from '@axe/application/lobby/server-auth.service';
import { PushNoticeService } from '@axe/application/push/push-notice.service';
import { Account } from '@axe/core/network/server/server-protocol';
import { ServerAccountComponent } from '@axe/features/lobby/server-account/server-account.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ServerAccountComponent', () => {
  const account = signal<Account | null>(null);
  const providers = signal<boolean | null>(true);
  const error = signal<string | null>(null);
  const errorContact = signal<string | null>(null);
  const auth = {
    account,
    isLoggingIn: signal(false),
    offersLogin: computed(() => providers()),
    error,
    errorContact,
    startLogin: vi.fn(async () => undefined),
    logout: vi.fn(async () => undefined),
    deleteAccount: vi.fn(async () => undefined),
  };

  const render = () => {
    const fixture = TestBed.createComponent(ServerAccountComponent);
    fixture.detectChanges();
    return fixture;
  };
  const find = (element: HTMLElement, id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  beforeEach(() => {
    account.set(null);
    providers.set(true);
    error.set(null);
    errorContact.set(null);
    vi.clearAllMocks();
    TestBed.configureTestingModule({
      imports: [ServerAccountComponent],
      providers: [...TEST_PROVIDERS, { provide: ServerAuthService, useValue: auth }],
    });
  });

  it('offers a login to somebody who has not logged in', () => {
    const element = render().nativeElement as HTMLElement;

    find(element, 'server-account-login')!.click();

    expect(auth.startLogin).toHaveBeenCalled();
    expect(find(element, 'server-account-name')).toBeNull();
  });

  it('shows who is logged in, and logs out once no room tells this browser of anything any more', async () => {
    const turnOffAll = vi.spyOn(TestBed.inject(PushNoticeService), 'turnOffAll');
    account.set({ userId: 'acct_1', name: 'Kai', avatarUrl: null });
    const element = render().nativeElement as HTMLElement;

    expect(find(element, 'server-account-name')!.textContent).toContain('Kai');
    find(element, 'server-account-logout')!.click();
    await vi.waitFor(() => expect(auth.logout).toHaveBeenCalledOnce());
    expect(turnOffAll).toHaveBeenCalledOnce();
  });

  it('asks again before deleting the account', () => {
    account.set({ userId: 'acct_1', name: 'Kai', avatarUrl: null });
    const fixture = render();
    const element = fixture.nativeElement as HTMLElement;

    find(element, 'server-account-delete')!.click();
    fixture.detectChanges();
    expect(auth.deleteAccount).not.toHaveBeenCalled();
    find(element, 'server-account-delete-confirm')!.click();

    expect(auth.deleteAccount).toHaveBeenCalled();
  });

  it('still says the account was not deleted once the attempt has logged it out, until a login comes back', async () => {
    account.set({ userId: 'acct_1', name: 'Kai', avatarUrl: null });
    auth.deleteAccount.mockImplementationOnce(async () => {
      account.set(null);
      throw new Error('login-required');
    });
    const fixture = render();
    const element = fixture.nativeElement as HTMLElement;
    find(element, 'server-account-delete')!.click();
    fixture.detectChanges();

    find(element, 'server-account-delete-confirm')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(find(element, 'server-account-delete-failed')!.textContent).toContain('ログインし直して');
    find(element, 'server-account-login')!.click();
    fixture.detectChanges();
    expect(find(element, 'server-account-delete-failed')).not.toBeNull();

    // logged in again, however: here, from the lobby's button or from another tab
    account.set({ userId: 'acct_1', name: 'Kai', avatarUrl: null });
    TestBed.tick();
    fixture.detectChanges();
    expect(find(element, 'server-account-delete-failed')).toBeNull();
    expect(find(element, 'server-account-delete-confirm')).toBeNull();
  });

  it('says why a login failed', () => {
    error.set('denied');
    const element = render().nativeElement as HTMLElement;

    expect(find(element, 'server-account-error')!.textContent).toContain('ログインがキャンセルされました');
  });

  it.each([
    ['paused', '新しいログインを一時的に止めています'],
    ['banned', 'このアカウントか回線を止めています'],
  ])('says in words when the room server’s operator turned the login away as %s', (code, words) => {
    error.set(code);
    const element = render().nativeElement as HTMLElement;

    expect(find(element, 'server-account-error')!.textContent).toContain(words);
  });

  it('links the operator’s contact under a login turned away for a ban, where it came with one', () => {
    error.set('banned');
    errorContact.set('mailto:admin@example.com');
    const element = render().nativeElement as HTMLElement;

    expect(find(element, 'operator-contact-link')!.getAttribute('href')).toBe('mailto:admin@example.com');
  });

  it('says the server keeps no rooms when it offers no login', () => {
    providers.set(false);
    const element = render().nativeElement as HTMLElement;

    expect(find(element, 'server-account-unavailable')).not.toBeNull();
    expect(find(element, 'server-account-login')).toBeNull();
  });
});
