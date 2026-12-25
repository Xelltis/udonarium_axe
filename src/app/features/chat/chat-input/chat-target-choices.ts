import { computed, inject } from '@angular/core';
import { WhisperTargetsService } from '@axe/application/chat/whisper-targets.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { joinList } from '@axe/core/util/join-list';
import { recipientsOf, sameRecipients, toggleRecipient, writeRecipients } from '@axe/domain/chat/whisper-recipients';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { ChatPickRow } from '@axe/features/chat/chat-input/chat-pick-list';

/** Where a chat input keeps whom its line goes to, as `writeRecipients` writes the seats' cursors. */
export interface ChatTargetChoice {
  /** The choice as it stands, read as a signal is. */
  chosen(): string;
  /** Changes the choice. */
  choose(chosen: string): void;
}

/**
 * Whom a chat input's line goes to, as its button says it and its list offers it: everyone, the
 * groups whispered to last, or the seats, one alone by its name or several by the boxes before them.
 * Made where the input injects, as its colours are.
 */
export class ChatTargetChoices {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly targets = inject(WhisperTargetsService);
  private readonly language = inject(LanguageService);
  private readonly t = inject(TRANSLATE_FN);

  constructor(private readonly choice: ChatTargetChoice) {}

  /** The seats offered, followed as seats come and go and change their names and roles. */
  readonly seats = computed<PeerCursor[]>(
    () => {
      this.objectChange.collectionOf(PeerCursor.aliasName)();
      this.objectChange.trackMyCursor();
      const seats = this.targets.offered(this.choice.chosen());
      for (const seat of seats) this.objectChange.versionOf(seat.identifier)();
      return seats;
    },
    { equal: () => false }
  );

  /** Whom the line is whispered to by name, as the button says it; empty for a line to everyone. */
  readonly whisperLabel = computed(() => {
    const lang = this.language.currentLang();
    const chosen = recipientsOf(this.choice.chosen());
    if (chosen.length < 1) return '';
    for (const identifier of chosen) this.objectChange.versionOf(identifier)();
    return this.t('feature.chat.input.whisperTo', { name: this.namesOf(chosen, lang) });
  });

  /** The rows of the list, in the order they stand. */
  readonly rows = computed<ChatPickRow[]>(() => {
    const lang = this.language.currentLang();
    const seats = this.seats();
    const chosen = recipientsOf(this.choice.chosen());
    const groups = this.targets.recentGroups(seats);
    const seatsHeading = groups.length > 0 ? this.t('feature.chat.input.whisperSeats') : undefined;
    return [
      { id: '', name: this.t('feature.chat.input.everyone'), icon: 'groups' },
      ...groups.map((group) => ({
        id: group,
        name: this.namesOf(recipientsOf(group), lang),
        icon: 'history',
        group: this.t('feature.chat.input.recentGroups'),
      })),
      ...seats.map((seat) => ({
        id: seat.identifier,
        name: seat.name,
        note: seat === PeerCursor.myCursor ? this.t('feature.chat.input.you') : undefined,
        group: seatsHeading,
        ticked: chosen.includes(seat.identifier),
      })),
    ];
  });

  /** The row standing chosen: a group's where its members are the ones chosen, else the one seat's or everyone's. */
  readonly chosenRow = computed(() => {
    const chosen = this.choice.chosen();
    return this.rows().find((row) => sameRecipients(row.id, chosen))?.id ?? chosen;
  });

  /** Whether the whisper is kept from the game master, as is said under the list. */
  readonly keptFromGameMaster = computed(() => {
    this.seats();
    return this.targets.keptFromGameMaster(this.choice.chosen());
  });

  /** The game masters that could be let in on the whisper. */
  readonly gameMasters = computed(() => this.targets.gameMasters(this.seats()));

  /** Adds a seat to those chosen, or takes it off them. */
  toggle(identifier: string): void {
    this.choice.choose(toggleRecipient(this.choice.chosen(), identifier));
  }

  /** Lets the game masters in on the whisper. */
  addGameMasters(): void {
    const chosen = recipientsOf(this.choice.chosen());
    this.choice.choose(writeRecipients([...chosen, ...this.gameMasters().map((seat) => seat.identifier)]));
  }

  private namesOf(chosen: readonly string[], lang: string): string {
    return joinList(
      chosen.map((identifier) => PeerCursor.standingFor(identifier)?.name ?? ''),
      lang
    );
  }
}
