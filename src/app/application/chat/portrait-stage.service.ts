import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { BalloonShapeService } from '@axe/application/chat/balloon-shape.service';
import { ChatClockService } from '@axe/application/chat/chat-clock.service';
import { readsLinesIn } from '@axe/application/chat/readable-message';
import { SPEECH_BUBBLE_WAIT_MS } from '@axe/application/chat/speech-bubble.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { answeredLineKeys, speechLineKey } from '@axe/domain/chat/speech-bubble';
import { STAGED_LINE_MS, type StagedLine, stagedLineOf } from '@axe/domain/chat/staged-line';

/** The portraits a chat docked at an edge of the screen stands at the foot of the table: those of the tab it shows. */
export interface StagedPortraits {
  /** The identifier of the chat tab the docked chat shows, whose portraits stand. */
  readonly tab: string;
  /** Whether the pointer is over the docked chat. */
  readonly hovered: boolean;
}

/** A balloon over a place on the stage: the line it shows, and how far through its time it is. */
export interface StageBalloon extends StagedLine {
  /** New for every line shown, so the same words said twice come up twice; a later line's is higher. */
  readonly key: number;
  /** Whether the balloon is fading away, in the last of its time. */
  readonly leaving: boolean;
}

/** How long before its time is up a balloon starts to fade, as `animate-vn-leave` waits and fades. */
export const STAGE_BALLOON_LEAVE_MS = 2100;

/** How long the tool's answers are remembered, to tell a command line that arrives late. */
const ANSWER_MEMORY_MS = 60_000;

interface Shown {
  readonly tab: string;
  readonly messageIdentifier: string;
  readonly lineKey: string;
  readonly balloon: StageBalloon;
  readonly timers: readonly ReturnType<typeof setTimeout>[];
}

/**
 * The portraits of the chats docked at an edge of the screen, which stand at the foot of the table
 * rather than in their windows: an edge leaves no room over a window's head, and a docked chat's
 * writing no room for a band of them. Each docked chat says here which tab it shows and whether the
 * pointer is over it for as long as it stays docked, and the stage at the foot of the table reads it.
 * A chat floating on the page says here which tab it shows as well, for as long as it floats: the
 * portraits of that tab stand over its head alone, and not on the stage as well.
 *
 * While any chat is docked, what the characters standing there say comes up in balloons over their
 * places, as in novel mode (see `stagedLineOf`): one balloon for each speaker, its latest line, for
 * {@link STAGED_LINE_MS} from when it was said. Only lines said now come up: one that arrives from
 * before, as the log does on joining, comes up for what is left of its time, which is usually none.
 * A line waits a moment before it comes up, for the tool to answer it: a roll's result then comes
 * up in its place, and a line answered as a resource change does not come up at all. A balloon goes
 * when its line is deleted, whispered after the fact, or otherwise stops coming up; an edited line
 * shows its new words.
 */
@Injectable({ providedIn: 'root' })
export class PortraitStageService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly clock = inject(ChatClockService);
  private readonly balloonShapes = inject(BalloonShapeService);
  private readonly read = readsLinesIn(inject(TRANSLATE_FN));

  private readonly stood = signal<ReadonlyMap<object, StagedPortraits>>(new Map());
  /** The tab each chat floating on the page shows the portraits of over its own head, by the chat. */
  private readonly windowed = signal<ReadonlyMap<object, string>>(new Map());
  private readonly standing = signal<ReadonlyMap<string, StageBalloon>>(new Map());
  private readonly shown = new Map<string, Shown>();
  private readonly waiting = new Set<ReturnType<typeof setTimeout>>();
  private readonly answered = new Map<string, number>();
  private nextKey = 0;

  /**
   * The tabs whose portraits stand on the stage, each once, in the order their chats were docked:
   * those the docked chats show that no chat floating on the page shows.
   */
  readonly tabs = computed<readonly string[]>(
    () => {
      const inWindows = new Set(this.windowed().values());
      return [...new Set([...this.stood().values()].map((at) => at.tab))].filter((tab) => !inWindows.has(tab));
    },
    { equal: (a, b) => a.length === b.length && a.every((tab, index) => tab === b[index]) }
  );

  /** Whether any portraits stand on the stage. */
  readonly staged = computed(() => this.tabs().length > 0);

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.objectChange.messageAdded$.subscribe((event) => this.hear(event.messageIdentifier), destroyRef);
    this.objectChange.onObjectChangedFor(
      () => [...this.shown.values()].map((shown) => shown.messageIdentifier),
      (event) => this.recheck(event.identifier),
      destroyRef
    );
    destroyRef.onDestroy(() => this.clear());
  }

  /** Whether the pointer is over a docked chat that shows the tab. */
  hovered(tab: string): boolean {
    for (const at of this.stood().values()) if (at.tab === tab && at.hovered) return true;
    return false;
  }

  /** The balloons over the places of a tab's portraits, the one said last at the end. */
  balloonsOf(tab: string): readonly StageBalloon[] {
    const balloons: StageBalloon[] = [];
    for (const [at, balloon] of this.standing()) if (at.startsWith(`${tab}\n`)) balloons.push(balloon);
    return balloons.sort((a, b) => a.key - b.key);
  }

  /** Stands the portraits of a docked chat, known by the chat itself, or moves them to the tab it shows now. */
  stand(chat: object, portraits: StagedPortraits): void {
    this.outOfWindow(chat);
    const was = this.stood().get(chat);
    if (was && was.tab === portraits.tab && was.hovered === portraits.hovered) return;
    const next = new Map(this.stood());
    next.set(chat, { tab: portraits.tab, hovered: portraits.hovered });
    this.stood.set(next);
  }

  /**
   * Notes the tab a chat floating on the page shows the portraits of over its own head, known by the
   * chat itself, which then stand there alone; and takes the chat's portraits off the stage.
   */
  standInWindow(chat: object, tab: string): void {
    this.offStage(chat);
    if (this.windowed().get(chat) === tab) return;
    this.windowed.set(new Map(this.windowed()).set(chat, tab));
  }

  /**
   * Forgets a chat as it goes or no longer shows portraits over its head: takes them off the stage,
   * and their balloons with the last docked chat's, or out of its window.
   */
  leave(chat: object): void {
    this.outOfWindow(chat);
    this.offStage(chat);
  }

  private offStage(chat: object): void {
    if (!this.stood().has(chat)) return;
    const next = new Map(this.stood());
    next.delete(chat);
    this.stood.set(next);
    if (next.size < 1) this.clear();
  }

  private outOfWindow(chat: object): void {
    if (!this.windowed().has(chat)) return;
    const next = new Map(this.windowed());
    next.delete(chat);
    this.windowed.set(next);
  }

  /** Takes every balloon down. */
  clear(): void {
    for (const timer of this.waiting) clearTimeout(timer);
    this.waiting.clear();
    for (const at of [...this.shown.keys()]) this.takeDown(at);
  }

  private hear(messageIdentifier: string): void {
    if (!this.staged()) return;
    const message = this.objectStore.get<ChatMessage>(messageIdentifier);
    if (!(message instanceof ChatMessage)) return;
    const answered = answeredLineKeys(message);
    if (answered.length > 0) this.rememberAnswers(answered);
    if (message.isDicebot) {
      this.show(messageIdentifier);
      return;
    }
    if (answered.length > 0 || !this.lineOf(message)) return;
    const timer = setTimeout(() => {
      this.waiting.delete(timer);
      this.show(messageIdentifier);
    }, SPEECH_BUBBLE_WAIT_MS);
    this.waiting.add(timer);
  }

  private rememberAnswers(keys: readonly string[]): void {
    const now = Date.now();
    for (const [key, at] of this.answered) if (now - at > ANSWER_MEMORY_MS) this.answered.delete(key);
    for (const key of keys) this.answered.set(key, now);
    for (const [at, shown] of this.shown) if (keys.includes(shown.lineKey)) this.takeDown(at);
  }

  /** What a line shows over its speaker's place, or null where it does not come up. */
  private lineOf(message: ChatMessage): StagedLine | null {
    if (!message.isDicebot && this.answered.has(this.lineKeyOf(message))) return null;
    const tab = this.objectStore.get<ChatTab>(message.tabIdentifier);
    if (!(tab instanceof ChatTab)) return null;
    const rollSource = message.isDicebot ? tab.findRollSource(message) : null;
    return stagedLineOf(message, rollSource, this.read, this.balloonShapes.followsNow());
  }

  private lineKeyOf(message: ChatMessage): string {
    return speechLineKey(message.tabIdentifier, `${message.from ?? ''}`, message.timestamp);
  }

  private show(messageIdentifier: string): void {
    const message = this.objectStore.get<ChatMessage>(messageIdentifier);
    if (!(message instanceof ChatMessage) || !this.staged()) return;
    const line = this.lineOf(message);
    if (!line) return;
    const left = STAGED_LINE_MS - (this.clock.now() - message.timestamp);
    if (left <= 0) return;

    const tab = message.tabIdentifier;
    for (const [at, shown] of this.shown) {
      const was = shown.balloon;
      if (shown.tab === tab && (was.pos === line.pos || was.name === line.name)) this.takeDown(at);
    }
    const at = `${tab}\n${line.pos}`;
    const key = ++this.nextKey;
    const balloon: StageBalloon = { ...line, key, leaving: false };
    const timers = [
      setTimeout(() => this.fade(at, key), Math.max(0, left - STAGE_BALLOON_LEAVE_MS)),
      setTimeout(() => {
        if (this.shown.get(at)?.balloon.key === key) this.takeDown(at);
      }, left),
    ];
    this.shown.set(at, { tab, messageIdentifier, lineKey: this.lineKeyOf(message), balloon, timers });
    this.write(at, balloon);
  }

  private fade(at: string, key: number): void {
    const shown = this.shown.get(at);
    if (shown?.balloon.key !== key) return;
    const balloon = { ...shown.balloon, leaving: true };
    this.shown.set(at, { ...shown, balloon });
    this.write(at, balloon);
  }

  /** Looks again at a shown line that changed: takes its balloon down or shows its new words and look. */
  private recheck(messageIdentifier: string): void {
    for (const [at, shown] of this.shown) {
      if (shown.messageIdentifier !== messageIdentifier) continue;
      const message = this.objectStore.get<ChatMessage>(messageIdentifier);
      const line = message instanceof ChatMessage ? this.lineOf(message) : null;
      if (!line || line.pos !== shown.balloon.pos) {
        this.takeDown(at);
        continue;
      }
      const was = shown.balloon;
      const same =
        line.text === was.text &&
        line.stamp === was.stamp &&
        line.shape === was.shape &&
        line.animation === was.animation &&
        line.portraitEmote === was.portraitEmote &&
        line.emotionMark === was.emotionMark &&
        line.messBubbleLight === was.messBubbleLight &&
        line.messBubbleDark === was.messBubbleDark;
      if (same) continue;
      const balloon = {
        ...was,
        text: line.text,
        stamp: line.stamp,
        shape: line.shape,
        animation: line.animation,
        portraitEmote: line.portraitEmote,
        emotionMark: line.emotionMark,
        messBubbleLight: line.messBubbleLight,
        messBubbleDark: line.messBubbleDark,
      };
      this.shown.set(at, { ...shown, balloon });
      this.write(at, balloon);
    }
  }

  private takeDown(at: string): void {
    const shown = this.shown.get(at);
    if (!shown) return;
    for (const timer of shown.timers) clearTimeout(timer);
    this.shown.delete(at);
    this.write(at, null);
  }

  private write(at: string, balloon: StageBalloon | null): void {
    const next = new Map(this.standing());
    if (balloon) next.set(at, balloon);
    else next.delete(at);
    this.standing.set(next);
  }
}
