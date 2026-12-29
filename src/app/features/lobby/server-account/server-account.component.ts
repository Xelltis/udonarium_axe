import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { ServerAuthService } from '@axe/application/lobby/server-auth.service';
import { PushNoticeService } from '@axe/application/push/push-notice.service';
import { OperatorContactComponent } from '@axe/features/lobby/operator-contact/operator-contact.component';
import { TranslocoModule } from '@jsverse/transloco';

/** The translation key for each reason a login can fail with; anything else asks to try again. */
const LOGIN_ERROR_KEYS: Readonly<Record<string, string>> = {
  denied: 'feature.lobby.account.errors.denied',
  'provider-failed': 'feature.lobby.account.errors.providerFailed',
  'rate-limited': 'feature.lobby.account.errors.rateLimited',
  banned: 'feature.lobby.account.errors.banned',
  paused: 'feature.lobby.account.errors.paused',
  network: 'feature.lobby.account.errors.network',
};

/**
 * The login with the room server, at the top of the lobby and, for a guest, in the connection
 * panel: a button to log in with Discord, or who is logged in with a way out and a way to delete
 * the account, asked twice.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'server-account',
  templateUrl: './server-account.component.html',
  host: { class: 'block' },
  imports: [OperatorContactComponent, TranslocoModule],
})
export class ServerAccountComponent {
  private readonly auth = inject(ServerAuthService);
  private readonly push = inject(PushNoticeService);

  /** Whether it is ruled off from what comes below, as at the top of the lobby. */
  readonly framed = input(true);

  protected readonly account = this.auth.account;
  protected readonly isLoggingIn = this.auth.isLoggingIn;
  protected readonly offersLogin = this.auth.offersLogin;
  /**
   * Whether the reader has asked to delete the account and is being asked again. A login, however
   * it came, from this button, the lobby's or another tab, starts afresh: the deleting asked about
   * was the account before it.
   */
  protected readonly isConfirmingDelete = linkedSignal<unknown, boolean>({
    source: this.account,
    computation: (account, previous) => (account ? false : (previous?.value ?? false)),
  });
  protected readonly isDeleting = signal(false);
  /** Whether deleting the account failed, said until a login comes back, as the asking again is. */
  protected readonly deleteFailed = linkedSignal<unknown, boolean>({
    source: this.account,
    computation: (account, previous) => (account ? false : (previous?.value ?? false)),
  });

  /** The operator's contact a login turned away for a ban or a stop came back with. */
  protected readonly errorContact = this.auth.errorContact;

  protected readonly errorKey = computed(() => {
    const error = this.auth.error();
    return error ? (LOGIN_ERROR_KEYS[error] ?? 'feature.lobby.account.errors.retry') : '';
  });

  protected login(): void {
    void this.auth.startLogin();
  }

  protected async logout(): Promise<void> {
    this.isConfirmingDelete.set(false);
    await this.push.turnOffAll();
    await this.auth.logout();
  }

  protected async deleteAccount(): Promise<void> {
    this.isDeleting.set(true);
    this.deleteFailed.set(false);
    try {
      await this.auth.deleteAccount();
      await this.push.turnOffAll();
      this.isConfirmingDelete.set(false);
    } catch {
      this.deleteFailed.set(true);
    } finally {
      this.isDeleting.set(false);
    }
  }
}
