import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { TableHandWatch } from '@axe/application/tabletop/history/table-hand-watch';
import type { FollowedAction } from '@axe/application/tabletop/history/table-history.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { roomReplaced$ } from '@axe/core/event/domain-events';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { networkMessage$ } from '@axe/core/network/network-messaging';
import { getPeerContext } from '@axe/core/network/peer-context-source';
import { setActionKeeper } from '@axe/core/sync/action-keeper';
import type { GameObject } from '@axe/core/sync/game-object';
import {
  amendStep,
  joinSteps,
  ObjectJournal,
  type ObjectStep,
  type Recording,
  type StepDirection,
} from '@axe/core/sync/object-journal';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isLazyLoading } from '@axe/core/util/lazy-loads';
import { SYNC_WRITE_DELAY_MS } from '@axe/core/util/sync-write-delay';
import { GameCharacter } from '@axe/domain/character/game-character';
import { isKeptFromAnyone } from '@axe/domain/disclosure/disclosure';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { TABLE_JOURNAL_RULES } from '@axe/domain/tabletop/history/table-journal-rules';
import { summarizeTableStep, type TableStepSummary } from '@axe/domain/tabletop/history/table-step';

/** How many actions can be taken back. */
export const TABLE_HISTORY_LENGTH = 50;

/** How long after the hand lets go what it did is still being written: the writes a piece puts off, twice over. */
export const HAND_SETTLE_MS = SYNC_WRITE_DELAY_MS * 2;

/** The longest what a hand did is waited for while code it called for is still being fetched. */
const LAZY_WAIT_MS = 3000;

/** What a hand is doing now: from a press until a moment after it lets go. */
interface HandGesture {
  readonly recording: Recording;
  /** The field being written in, whose edits go together as one action; null for anything else. */
  readonly field: object | null;
  /** When it let go, and the wait for the rest; null while it holds on. */
  letGo: { readonly at: number; timer: ReturnType<typeof setTimeout> } | null;
  /** Whether the field was left, after which more written in it is an action of its own. */
  left: boolean;
}

/** What goes on by itself until it is ended, as pieces walking, and how to have it end sooner. */
interface GoingAction {
  readonly recording: Recording;
  readonly callOff?: () => void;
}

interface TableAction {
  /** When it began among the actions, which is the order they are taken back in. */
  readonly order: number;
  readonly step: ObjectStep;
  readonly summary: TableStepSummary;
}

/**
 * What {@link TableHistoryService} keeps the actions of this seat with, fetched apart from the rest of
 * the app. The actions are forgotten as the page is loaded afresh, as another room is entered and as
 * the room's data is replaced.
 */
@Injectable({ providedIn: 'root' })
export class TableHistoryEngine {
  private readonly objectStore = inject(ObjectStore);
  private readonly permission = inject(RolePermissionService);
  private readonly names = inject(PieceNameService);
  private readonly chat = inject(ChatMessageService);
  private readonly snackbar = inject(SnackbarService);
  private readonly modal = inject(ModalService);
  private readonly overlayMode = inject(OverlayModeService);
  private readonly t = inject(TRANSLATE_FN);

  private readonly journal = new ObjectJournal(TABLE_JOURNAL_RULES, this.objectStore);
  private readonly done = signal<readonly TableAction[]>([]);
  private readonly undone = signal<readonly TableAction[]>([]);
  private hand: HandGesture | null = null;
  /** The recordings of work under way now, the innermost last. */
  private readonly working: Recording[] = [];
  /** What goes on by itself, the last begun last. */
  private readonly following = new Set<GoingAction>();
  /** What the reader has asked to have done, in turn, that is not done yet. */
  private readonly asked: StepDirection[] = [];
  /** What the first of that is to take back, which still goes on; null for nothing to wait for. */
  private awaited: GoingAction | null = null;
  private quietDepth = 0;
  /** Who is told as an action is taken back or made again, by the order it began in. */
  private readonly toldOf = new Map<number, (direction: StepDirection) => void>();
  /** The field the last action wrote in, which more written in it goes with; null once it was left. */
  private lastField: object | null = null;
  private roomId = getPeerContext()?.roomId ?? '';

  readonly nextUndo = computed(() => this.nameOf(this.done().at(-1)));
  readonly nextRedo = computed(() => this.nameOf(this.undone().at(-1)));

  constructor() {
    const destroyRef = inject(DestroyRef);
    roomReplaced$.subscribe(() => this.forget(), destroyRef);
    networkMessage$.subscribe((message) => {
      if (message.eventName === 'OPEN_NETWORK') this.followRoom();
    }, destroyRef);
    const watch = new TableHandWatch(this);
    setActionKeeper(this);
    destroyRef.onDestroy(() => {
      setActionKeeper(null);
      watch.destroy();
      if (this.hand?.letGo) clearTimeout(this.hand.letGo.timer);
      this.journal.destroy();
    });
  }

  /** Runs work as one action, or as part of what the hand or other work is doing now. */
  record<T>(work: () => T): T {
    return this.quietDepth > 0 || this.hand || this.working.length > 0 ? work() : this.keeping(work);
  }

  /** Runs work as an action of its own, even within another. */
  recordApart<T>(work: () => T): T {
    return this.quietDepth > 0 ? work() : this.keeping(work);
  }

  quietly<T>(work: () => T): T {
    this.quietDepth += 1;
    try {
      return this.journal.isRecording ? this.journal.unwatched(work) : work();
    } finally {
      this.quietDepth -= 1;
    }
  }

  tidy(work: () => void): void {
    if (this.done().length + this.undone().length < 1 && !this.journal.isRecording) return work();
    const tidied = this.journal.aside(work);
    if (!tidied) return;
    const amended = (next: StepDirection) => (actions: readonly TableAction[]) =>
      actions.map((action) => ({ ...action, step: amendStep(action.step, next, tidied) }));
    this.done.update(amended('undo'));
    this.undone.update(amended('redo'));
  }

  follow(objects: readonly GameObject[], callOff?: () => void): FollowedAction {
    const recording = this.journal.begin({ only: objects, discards: this.quietDepth > 0 });
    const going: GoingAction = { recording, callOff };
    this.following.add(going);
    return {
      include: (work) => this.journal.within(recording, work),
      end: () => this.end(going),
    };
  }

  /**
   * Starts keeping what a hand does, ending whatever it did before. What is written in one `field`
   * goes with what was written in it last, as long as nothing else was done in between.
   */
  press(field: object | null = null): void {
    this.settle();
    if (this.working.length > 0) return;
    if (field === null || field !== this.lastField) this.lastField = null;
    this.hand = { recording: this.journal.begin({ beneath: true }), field, letGo: null, left: false };
  }

  /** Says the hand has let go. What is written a moment after, as where a piece came to rest, still counts. */
  letGo(): void {
    const { hand } = this;
    if (!hand || hand.letGo) return;
    const at = performance.now();
    hand.letGo = { at, timer: setTimeout(() => this.settleOnceLoaded(hand), HAND_SETTLE_MS) };
  }

  /** Counts something a hand did all at once, as a click, with what it is doing now, or else as a press let go of. */
  touch(field: object | null = null): void {
    const { hand } = this;
    if (hand && hand.field === field && hand.letGo) {
      clearTimeout(hand.letGo.timer);
      hand.letGo = null;
    } else if (!hand || (hand.letGo && hand.field !== field)) {
      this.press(field);
    } else {
      return;
    }
    this.letGo();
  }

  /** Says a field was left, so that what is written in it when it is come back to is an action of its own. */
  leave(field: object): void {
    if (this.hand?.field === field) this.hand.left = true;
    else if (this.lastField === field) this.lastField = null;
  }

  /** What takes back the action being kept now, however much is done after it; null where none is kept. */
  takingBack(): (() => void) | null {
    const recording = this.working.at(-1) ?? this.hand?.recording;
    if (!recording || this.quietDepth > 0) return null;
    return () => {
      this.settle();
      this.step('undo', recording.order);
    };
  }

  /** Has `heard` told each time the action being kept now is taken back or made again, for as long as it can be. */
  whenReverted(heard: (direction: StepDirection) => void): void {
    const recording = this.working.at(-1) ?? this.hand?.recording;
    if (recording && this.quietDepth < 1) this.toldOf.set(recording.order, heard);
  }

  mayRevert(): boolean {
    return !this.modal.isShow && !this.overlayMode.active() && !isNetworkIsolated();
  }

  /**
   * Takes back the last action begun, or makes the one last taken back again, and tells the reader how that
   * went. An action still going on is called off, and taken back as soon as it has ended; what is asked for
   * meanwhile waits its turn.
   */
  revert(direction: StepDirection): void {
    if (!this.mayStep()) return;
    this.asked.push(direction);
    this.answerAsked();
  }

  /** Forgets every action kept, and whatever is being kept now. */
  forget(): void {
    if (this.hand?.letGo) clearTimeout(this.hand.letGo.timer);
    if (this.hand) this.journal.finish(this.hand.recording);
    this.hand = null;
    const going = [...this.following].map(({ recording }) => recording);
    for (const recording of [...this.working.splice(0), ...going]) this.journal.finish(recording);
    this.following.clear();
    this.asked.length = 0;
    this.awaited = null;
    this.lastField = null;
    this.done.set([]);
    this.undone.set([]);
    this.toldOf.clear();
  }

  /** Does what the reader has asked for in turn, until it comes to taking back what still goes on. */
  private answerAsked(): void {
    while (this.asked.length > 0 && !this.awaited) {
      this.settle();
      const [direction] = this.asked;
      const last = (direction === 'undo' ? this.done() : this.undone()).at(-1)?.order;
      const going = direction === 'undo' ? this.begunSince(last).at(-1) : undefined;
      if (going) {
        going.callOff?.();
        // One that stood still has ended by now, and is the last action done where it did anything at all.
        if (this.following.has(going)) this.awaited = going;
        continue;
      }
      this.asked.shift();
      this.step(direction, last);
    }
  }

  /**
   * Ends what went on by itself. Where it was waited for to be taken back it is, ahead of anything it set off
   * on its way; one called off before anything came of it has nothing to put back, and nothing else is.
   */
  private end(going: GoingAction): void {
    if (!this.following.delete(going)) return;
    const { recording } = going;
    this.keep(recording, null);
    if (this.awaited !== going) return;
    this.awaited = null;
    this.asked.shift();
    if (this.done().some(({ order }) => order === recording.order)) this.step('undo', recording.order);
    this.answerAsked();
  }

  /** What goes on by itself and was begun after the `order`th action, the last begun last; not what is not kept. */
  private begunSince(order = 0): GoingAction[] {
    return [...this.following].filter(({ recording }) => !recording.discards && recording.order > order);
  }

  private mayStep(): boolean {
    return this.permission.canEditTabletop() && !isNetworkIsolated();
  }

  private keeping<T>(work: () => T): T {
    const recording = this.journal.begin();
    this.working.push(recording);
    try {
      return work();
    } finally {
      const at = this.working.indexOf(recording);
      if (at >= 0) {
        this.working.splice(at, 1);
        this.keep(recording, null);
      }
    }
  }

  /** Ends what the hand did, once what it called for has arrived where that is still being fetched. */
  private settleOnceLoaded(hand: HandGesture): void {
    if (this.hand !== hand || !hand.letGo) return;
    if (isLazyLoading() && performance.now() - hand.letGo.at < LAZY_WAIT_MS) {
      hand.letGo.timer = setTimeout(() => this.settleOnceLoaded(hand), HAND_SETTLE_MS);
      return;
    }
    this.settle();
  }

  /** Ends what the hand is doing now, whether or not it has let go or all it put off has been written. */
  private settle(): void {
    const { hand } = this;
    if (!hand) return;
    if (hand.letGo) clearTimeout(hand.letGo.timer);
    this.hand = null;
    this.keep(hand.recording, hand.field);
    if (hand.left) this.lastField = null;
  }

  private keep(recording: Recording, field: object | null): void {
    const step = this.journal.finish(recording);
    if (!step) return;
    const last = this.done().at(-1);
    const joined = field && field === this.lastField && last ? joinSteps(last.step, step) : null;
    const earlier = joined ? this.done().slice(0, -1) : this.done();
    const order = joined && last ? last.order : recording.order;
    const action = { order, step: joined ?? step, summary: summarizeTableStep(joined ?? step) };
    const actions = joined?.changes.length === 0 ? earlier : [...earlier, action];
    this.lastField = actions === earlier ? null : field;
    this.done.set([...actions].sort((a, b) => a.order - b.order).slice(-TABLE_HISTORY_LENGTH));
    this.undone.set([]);
    for (const told of this.toldOf.keys()) {
      if (told !== order && !this.done().some((one) => one.order === told)) this.toldOf.delete(told);
    }
    if (action.summary.kind === 'delete' && step.lost < 1) this.offerBack(action);
  }

  private offerBack(action: TableAction): void {
    this.snackbar.show(this.t('feature.history.deleted', { target: this.targetOf(action.summary) }), {
      action: { label: this.t('feature.history.undo'), run: () => this.step('undo', action.order) },
    });
  }

  /**
   * Takes back, or makes again, the action that began as the `order`th. None is made again once something has
   * been done since it was first made, even something still going on.
   */
  private step(direction: StepDirection, order: number | undefined): void {
    if (!this.mayStep()) return;
    this.settle();
    this.lastField = null;
    const [from, to] = direction === 'undo' ? [this.done, this.undone] : [this.undone, this.done];
    const action = from().find((one) => one.order === order);
    const overtaken =
      direction === 'redo' && this.begunSince(order).some(({ recording }) => this.journal.hasChanged(recording));
    if (!action || overtaken) {
      this.snackbar.show(this.t(`feature.history.nothingTo_${direction}`));
      return;
    }
    from.update((actions) => actions.filter((one) => one !== action));
    const outcome = this.journal.revert(action.step, direction, (object) => this.permission.canHandle(object));
    const reverted = { ...action, step: outcome.step };
    if (outcome.done > 0) {
      to.update((actions) => [...actions, reverted]);
      this.toldOf.get(action.order)?.(direction);
    }
    this.tell(reverted, direction, outcome.done, outcome.left);
  }

  private tell(action: TableAction, direction: StepDirection, done: number, left: number): void {
    const what = this.nameOf(action);
    if (done < 1) {
      this.snackbar.show(
        this.t(`feature.history.${action.step.lost > 0 ? 'withheld' : `left_${direction}`}`, { what })
      );
      return;
    }
    const back = direction === 'undo' ? 'redo' : 'undo';
    this.snackbar.show(this.t(`feature.history.${left > 0 ? 'partly' : 'done'}_${direction}`, { what, left }), {
      action: { label: this.t(`feature.history.${back}`), run: () => this.step(back, action.order) },
    });
    this.reportNumber(action.summary, direction);
  }

  /**
   * Tells the room of a value on a piece's sheet put back, since the lines that changed it stay in the
   * chat as they were: to the game master alone where the sheet is kept from anyone.
   */
  private reportNumber(summary: TableStepSummary, direction: StepDirection): void {
    if (summary.kind !== 'value') return;
    const piece = this.objectStore.get(summary.subject?.identifier ?? '');
    if (!(piece instanceof GameCharacter)) return;
    const { number } = summary;
    const [before, after] = direction === 'undo' ? [number?.after, number?.before] : [number?.before, number?.after];
    this.chat.sendSystemNotice(
      'undo',
      encodeI18nMessage(`feature.history.notice.${number ? 'number' : 'values'}_${direction}`, {
        who: PeerCursor.myCursor?.name ?? '',
        name: this.names.said(piece),
        ...(number ? { element: number.name, before, after } : {}),
      }),
      { secret: isKeptFromAnyone(piece) }
    );
  }

  /** An action as it is named to the reader, such as the move of a piece; null for none. */
  private nameOf(action: TableAction | undefined): string | null {
    if (!action) return null;
    const { summary } = action;
    const { number } = summary;
    if (number && summary.count === 1) {
      return this.t('feature.history.what.number', { target: this.targetOf(summary), ...number });
    }
    return this.t(`feature.history.what.${summary.kind}`, { target: this.targetOf(summary) });
  }

  private targetOf({ subject, count }: TableStepSummary): string {
    if (!subject) return this.t('feature.history.target.table');
    const named = this.names.shown(subject) || this.t(`feature.boardSwitch.thing.${subject.aliasName}`);
    return count > 1
      ? this.t('feature.history.target.several', { name: named, count, others: count - 1 })
      : this.t('feature.history.target.one', { name: named });
  }

  private followRoom(): void {
    const roomId = getPeerContext()?.roomId ?? '';
    if (roomId === this.roomId) return;
    this.roomId = roomId;
    this.forget();
  }
}
