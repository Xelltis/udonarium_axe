import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ModalService } from '@axe/application/ui/modal.service';
import { YokiDoorService } from '@axe/application/yoki/yoki-door.service';
import { siteOf } from '@axe/domain/scenario-share/scenario-link';
import { titleOfYoki } from '@axe/domain/yoki/yoki-link';
import type { YokiSheet } from '@axe/domain/yoki/yoki-session';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { RoomRestoreOfferService } from '@axe/features/room-archive/room-restore-banner/room-restore-offer.service';
import { dateWords } from '@axe/features/schedule/date-words';
import { type SheetOutcome, YokiPrepareService } from '@axe/features/yoki/yoki-prepare.service';
import { TranslocoModule } from '@jsverse/transloco';

const SOLID_BUTTON =
  'rounded-ui-sm bg-ui-accent-solid m-0 min-h-10 cursor-pointer border border-solid border-transparent px-4 text-[14px] font-semibold text-white hover:opacity-85 hover:shadow-none disabled:cursor-not-allowed disabled:opacity-50';
const PLAIN_BUTTON =
  'border-ui-border-input bg-ui-input text-ui-text hover:bg-ui-hover rounded-ui-sm m-0 min-h-10 cursor-pointer border border-solid px-4 text-[14px] hover:shadow-none disabled:cursor-not-allowed disabled:opacity-50';

/**
 * The door a session of Yoki comes in by: whose page sent it and what is in it, what of it the room is to be laid out
 * with, and once it is, what came of each sheet. Nothing is made, and no other site asked for anything, until the reader
 * says so.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'yoki-door',
  templateUrl: './yoki-door.component.html',
  imports: [FormsModule, TranslocoModule],
})
export class YokiDoorComponent {
  protected readonly door = inject(YokiDoorService);
  protected readonly prepare = inject(YokiPrepareService);
  private readonly panels = inject(RoomPanelService);
  private readonly modals = inject(ModalService);
  private readonly restoreOffer = inject(RoomRestoreOfferService);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);

  protected readonly solid = SOLID_BUTTON;
  protected readonly plain = PLAIN_BUTTON;

  protected readonly room = signal(true);
  protected readonly date = signal(true);
  protected readonly handouts = signal(true);
  protected readonly pieces = signal(true);
  protected readonly isOnto = signal(false);
  protected readonly onto = signal<File | null>(null);
  /** The sheets being read again, one after another as they are asked for. */
  protected readonly again = signal<readonly YokiSheet[]>([]);

  private readonly handed = computed(() => {
    const state = this.door.state();
    return state.at === 'handed' ? state : null;
  });
  protected readonly session = computed(() => this.handed()?.session ?? null);
  protected readonly site = computed(() => siteOf(this.handed()?.origin ?? ''));
  protected readonly title = computed(() => {
    const session = this.session();
    return session ? titleOfYoki(session) : '';
  });
  protected readonly problem = computed(() => {
    const state = this.door.state();
    return state.at === 'failed' ? state.problem : null;
  });
  protected readonly isPreparing = computed(() => this.prepare.state().at === 'preparing');
  protected readonly isUnread = computed(() => {
    const state = this.prepare.state();
    return state.at === 'choosing' && state.isUnread;
  });
  protected readonly done = computed(() => {
    const state = this.prepare.state();
    return state.at === 'done' ? state : null;
  });
  private readonly when = computed(() => {
    const at = this.session()?.at;
    return at === null || at === undefined ? '' : dateWords(at, this.language.currentLang());
  });
  protected readonly whenWords = computed(() => {
    const end = this.session()?.end;
    return this.when() && end ? `${this.when()}–${end}` : this.when();
  });
  protected readonly secrets = computed(() => this.session()?.slots.filter(({ secret }) => secret).length ?? 0);
  /** Everybody who plays, with the sheet they handed in, and those with none after them. */
  protected readonly people = computed(() => {
    const { members, sheets } = this.session() ?? { members: [], sheets: [] };
    const without = members.filter((name) => !sheets.some(({ member }) => member === name));
    return [
      ...sheets.map((sheet) => ({
        name: sheet.member,
        pc: sheet.pc,
        site: siteOf(sheet.url),
        isReadable: YokiPrepareService.isReadable(sheet),
      })),
      ...without.map((name) => ({ name, pc: '', site: '', isReadable: false })),
    ];
  });
  /** The sites that would be asked for the sheets, each once. */
  protected readonly sites = computed(() => {
    if (!this.pieces()) return '';
    const sites = this.people().flatMap(({ site, isReadable }) => (isReadable ? [site] : []));
    return [...new Set(sites)].join(this.t('feature.yoki.and'));
  });
  protected readonly mayPrepare = computed(() => !this.isPreparing() && (!this.isOnto() || this.onto() !== null));

  constructor() {
    // The room laid out is what this browser goes on with, not the one it held before.
    effect(() => {
      if (this.done()) untracked(() => this.restoreOffer.dismiss());
    });
  }

  protected start(): void {
    const session = this.session();
    if (!session || !this.mayPrepare()) return;
    void this.prepare.prepare(
      session,
      {
        room: this.room(),
        date: this.date() && session.at !== null,
        handouts: this.handouts(),
        pieces: this.pieces(),
        onto: this.isOnto() ? this.onto() : null,
      },
      this.when()
    );
  }

  protected pick(files: FileList | null): void {
    this.onto.set(files?.[0] ?? null);
  }

  protected async readAgain({ sheet }: SheetOutcome): Promise<void> {
    if (this.again().includes(sheet)) return;
    this.again.update((sheets) => [...sheets, sheet]);
    await this.prepare.readAgain(sheet);
    this.again.update((sheets) => sheets.filter((one) => one !== sheet));
  }

  protected openHandouts(): void {
    this.panels.show('handout');
    this.door.leave();
  }

  protected openLobby(): void {
    this.door.leave();
    void this.modals.openLazy(
      () => import('@axe/features/lobby/lobby/lobby.component').then((loaded) => loaded.LobbyComponent),
      { title: this.t('feature.lobby.lobby.title'), width: 700, height: 400, left: 0, top: 400 }
    );
  }
}
