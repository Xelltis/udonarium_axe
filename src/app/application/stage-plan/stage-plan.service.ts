import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { callStageLeft, callStageTalk, stageLeft$, stageTalk$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { generateUuid } from '@axe/core/util/uuid';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { ChatTabList } from '@axe/domain/chat/chat-tab-list';
import { recipientsOf } from '@axe/domain/chat/whisper-recipients';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { StagePlan } from '@axe/domain/stage-plan/stage-plan';
import { newStageStep, type StageStep, withStepMoved, writeSteps } from '@axe/domain/stage-plan/stage-step';

/** How often the seat that runs the plan says how much is left, in milliseconds. */
const TOLD_EVERY_MS = 10_000;
const TICK_MS = 250;
const MINUTE_MS = 60_000;

/** Somebody who plays, to draw apart with. */
export interface StageTalker {
  readonly userId: string;
  readonly name: string;
  /** Whether they are talking apart already. */
  readonly isBusy: boolean;
}

/**
 * Runs a session through its steps by the clock. The game master begins, stops and lengthens each; what is left of it
 * is told by their seat to every other every few seconds, so that all screens agree whatever their own clocks say.
 *
 * While a step lets them, those who play draw apart to talk: a tab for them alone, opened by the game master's seat and
 * closed as the step ends.
 */
@Injectable({ providedIn: 'root' })
export class StagePlanService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly chat = inject(ChatMessageService);
  private readonly t = inject(TRANSLATE_FN);

  /** When the step at hand ends by this seat's own clock, as the seat that runs it last said. */
  private readonly told = signal<{ readonly step: string; readonly endsAt: number } | null>(null);
  private readonly clock = signal(Date.now());
  private ticking: ReturnType<typeof setInterval> | null = null;
  private saidAt = 0;
  private rung = '';

  readonly plan = computed(
    () => {
      this.objectChange.collectionOf(StagePlan.aliasName)();
      const plan = this.planNow();
      if (plan) this.objectChange.versionOf(plan.identifier)();
      return plan;
    },
    { equal: () => false }
  );
  readonly steps = computed(() => this.plan()?.list ?? []);
  readonly current = computed(() => this.plan()?.current ?? null);
  readonly next = computed(() => this.plan()?.next ?? null);
  readonly isRunning = computed(() => this.current() !== null);
  /** How much is left of the step at hand, in whole seconds; null for one with no end, and below nought past it. */
  readonly secondsLeft = computed(() => {
    const plan = this.plan();
    if (!plan?.current) return null;
    const left = this.leftOf(plan, this.clock());
    return left === null ? null : Math.ceil(left / 1000);
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    stageLeft$.subscribe(({ step, left, from }) => {
      if (!PeerCursor.findByPeerId(from)?.isGameMaster) return;
      this.told.set({ step, endsAt: Date.now() + left });
    }, destroyRef);
    stageTalk$.subscribe(({ users, from }) => this.answerTalk(users, from), destroyRef);
    effect(() => {
      const isRunning = this.isRunning();
      untracked(() => (isRunning ? this.startTicking() : this.stopTicking()));
    });
    destroyRef.onDestroy(() => this.stopTicking());
  }

  isMaster(): boolean {
    this.objectChange.trackMyCursor();
    return this.permission.isGameMaster();
  }

  /** Lays the plan out anew, in the place of what was in it. */
  write(steps: readonly StageStep[]): void {
    if (!this.isMaster()) return;
    const plan = this.planOrNew();
    plan.steps = writeSteps(steps);
    if (plan.now && !plan.current) plan.end();
  }

  add(name: string): string {
    const step = newStageStep(generateUuid(), name);
    this.write([...this.stepsNow(), step]);
    return step.id;
  }

  change(id: string, to: Partial<Omit<StageStep, 'id'>>): void {
    this.write(this.stepsNow().map((step) => (step.id === id ? { ...step, ...to } : step)));
  }

  move(id: string, by: 1 | -1): void {
    this.write(withStepMoved(this.stepsNow(), id, by));
  }

  remove(id: string): void {
    this.write(this.stepsNow().filter((step) => step.id !== id));
  }

  setTellsTalks(tells: boolean): void {
    if (this.isMaster()) this.planOrNew().tellsTalks = tells;
  }

  /** Begins a step, the talks of the one before it over. What happens as it begins is for whoever asked for it to do. */
  begin(step: StageStep): boolean {
    const plan = this.plan();
    if (!plan || !this.isMaster()) return false;
    this.closeTalks(plan);
    plan.begin(step, Date.now(), PeerCursor.myCursor.peerId);
    this.told.set(null);
    this.rung = '';
    this.say(plan);
    return true;
  }

  end(): void {
    const plan = this.plan();
    if (!plan || !this.isMaster()) return;
    this.closeTalks(plan);
    plan.end();
  }

  /** Stops the clock of the step at hand, or has it run on. */
  setPaused(isPaused: boolean): void {
    const plan = this.plan();
    const left = plan && this.leftOf(plan, Date.now());
    if (!plan || !this.isMaster() || typeof left !== 'number' || plan.isPaused === isPaused) return;
    this.runOn(plan, Math.max(0, left), isPaused);
  }

  /** Gives the step at hand more minutes, counted from now where its time was up. */
  lengthen(minutes: number): void {
    const plan = this.plan();
    const left = plan && this.leftOf(plan, Date.now());
    if (!plan || !this.isMaster() || typeof left !== 'number') return;
    this.rung = '';
    this.runOn(plan, Math.max(0, left) + minutes * MINUTE_MS, plan.isPaused);
  }

  /** Whether this reader may draw apart with others now. */
  mayTalk(): boolean {
    this.objectChange.trackMyCursor();
    return this.current()?.talks === true && PeerCursor.myCursor?.isPlayer === true;
  }

  /** The tab this reader is talking apart in, or null while they are not. */
  readonly myTalk = computed(() => {
    const me = PeerCursor.myUserId;
    return this.talkTabs().find((tab) => recipientsOf(tab.readers).includes(me)) ?? null;
  });

  /** The others who play, to draw apart with. */
  readonly talkers = computed<readonly StageTalker[]>(() => {
    this.objectChange.networkVersion();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    const busy = new Set(this.talkTabs().flatMap((tab) => recipientsOf(tab.readers)));
    return PeerCursor.linkedCursors()
      .filter((cursor) => cursor.isPlayer && cursor !== PeerCursor.myCursor && cursor.userId)
      .map(({ userId, name }) => ({ userId, name, isBusy: busy.has(userId) }));
  });

  /** Asks the game master's seat to have this reader draw apart with others, or to end it for nobody. */
  talkWith(users: readonly string[]): void {
    const master = this.runnerSeat();
    if (master && this.mayTalk()) callStageTalk(users, master.peerId);
  }

  /**
   * How much is left of the step at hand by this seat's clock, in milliseconds: as the seat that runs it last said, or
   * as the plan was written until it does. Null for a step with no end.
   */
  private leftOf(plan: StagePlan, now: number): number | null {
    const told = this.told();
    const written = plan.leftAt(now);
    return written !== null && !plan.isPaused && told?.step === plan.now ? told.endsAt - now : written;
  }

  /** Has the step at hand run on from so much left, by this seat's clock, or stand still with it. */
  private runOn(plan: StagePlan, left: number, isPaused: boolean): void {
    plan.endsAt = Date.now() + left;
    plan.pausedLeft = isPaused ? left : -1;
    plan.runner = PeerCursor.myCursor.peerId;
    this.told.set(null);
    this.say(plan);
  }

  /** The plan as it stands this moment, for what writes on from it before word of the last change has gone round. */
  private planNow(): StagePlan | null {
    return this.objectStore.getObjects(StagePlan)[0] ?? null;
  }

  private stepsNow(): StageStep[] {
    return this.planNow()?.list ?? [];
  }

  private planOrNew(): StagePlan {
    const plan = this.planNow();
    if (plan) return plan;
    const made = new StagePlan();
    made.initialize();
    return made;
  }

  private talkTabs(): ChatTab[] {
    const tabs = (this.plan()?.talkTabIdentifiers ?? []).map((identifier) => {
      this.objectChange.versionOf(identifier)();
      return this.objectStore.get(identifier);
    });
    return tabs.filter((tab) => tab instanceof ChatTab);
  }

  /** The game master's seat that runs the plan, or the first of those here where that one has left. */
  private runnerSeat(): PeerCursor | null {
    const masters = PeerCursor.linkedCursors().filter(({ isGameMaster }) => isGameMaster);
    return masters.find(({ peerId }) => peerId === this.plan()?.runner) ?? masters[0] ?? null;
  }

  /** Opens a tab for whoever asks and those they would talk with, where all are free, or closes the one they are in. */
  private answerTalk(users: readonly string[], from: string): void {
    const plan = this.plan();
    const asker = PeerCursor.findByPeerId(from);
    if (!plan?.current?.talks || !this.isMaster() || !asker?.isPlayer) return;
    const tabs = this.talkTabs();
    const own = tabs.find((tab) => recipientsOf(tab.readers).includes(asker.userId));
    if (users.length < 1) {
      if (own) this.closeTalk(plan, own);
      return;
    }
    const busy = new Set(tabs.flatMap((tab) => recipientsOf(tab.readers)));
    const others = [...new Set(users)].flatMap((userId) => {
      const cursor = userId === asker.userId ? null : PeerCursor.findByUserId(userId);
      return cursor?.isPlayer && !busy.has(userId) ? [cursor] : [];
    });
    if (own || others.length < 1) return;
    const talking = [asker, ...others];
    const names = talking.map(({ name }) => name).join('・');
    const tab = ChatTabList.instance.addChatTab(this.t('feature.stagePlan.talkTab', { names }));
    for (const { userId, name } of talking) tab.chooseReader(userId, name);
    plan.talkTabs = [...plan.talkTabIdentifiers, tab.identifier].join(' ');
    if (plan.tellsTalks) this.chat.sendSystemNotice('stage', this.t('feature.stagePlan.talkBegan', { names }));
  }

  /** Closes a tab to those who talked in it. What they said stays with the game master. */
  private closeTalk(plan: StagePlan, tab: ChatTab): void {
    tab.leaveToRoles();
    plan.talkTabs = plan.talkTabIdentifiers.filter((identifier) => identifier !== tab.identifier).join(' ');
  }

  private closeTalks(plan: StagePlan): void {
    for (const tab of this.talkTabs()) this.closeTalk(plan, tab);
  }

  /** Says how much is left to every other seat, where this one runs the step. */
  private say(plan: StagePlan): void {
    const left = this.leftOf(plan, Date.now());
    this.saidAt = Date.now();
    this.told.set(left === null ? null : { step: plan.now, endsAt: Date.now() + left });
    if (left !== null && !plan.isPaused) callStageLeft(plan.now, left);
  }

  private startTicking(): void {
    this.clock.set(Date.now());
    this.ticking ??= setInterval(() => this.tick(), TICK_MS);
  }

  private stopTicking(): void {
    if (this.ticking !== null) clearInterval(this.ticking);
    this.ticking = null;
    this.told.set(null);
    this.rung = '';
  }

  private tick(): void {
    this.clock.set(Date.now());
    const plan = this.plan();
    const step = plan?.current;
    if (!plan || !step) return;
    const isRunner = this.runnerSeat() === PeerCursor.myCursor;
    if (isRunner && Date.now() - this.saidAt >= TOLD_EVERY_MS) this.say(plan);
    const left = this.secondsLeft();
    if (left === null || left > 0 || plan.isPaused || this.rung === step.id) return;
    this.rung = step.id;
    if (step.rings && left > -5) SoundEffect.playLocal(PresetSound.alarm);
  }
}
