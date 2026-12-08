import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { AgentToolDefinition } from '@axe/core/agent/agent-tools';

/**
 * How long an AI counts as at work after a call of its own came back, in milliseconds: the tab cannot
 * see it think, only call, and an AI that has just heard back is about to answer.
 */
export const AGENT_AT_WORK_MS = 15_000;

/** What an AI linked to this seat is doing, as far as the tab can tell: at work, waiting, or neither. */
export type AgentActivityKind = 'working' | 'waiting' | 'idle';

/** What an AI linked to this seat is doing, as the tab can tell it from the calls it makes. */
export interface AgentActivityState {
  readonly kind: AgentActivityKind;
  /** The tool it called last while at work, other than a wait; null for none since it last waited. */
  readonly tool: string | null;
  /** Whether it is at work on something that changes the room: such a call running, or come back a while ago. */
  readonly changing: boolean;
}

/**
 * Where an AI last spoke: the chat tab, who said it, the seat or one of its pieces, and the seat it
 * whispered to by its cursor's identifier, or empty for a line to the whole tab.
 */
export interface AgentVoice {
  readonly tab: string;
  readonly speaker: string;
  readonly to: string;
}

const IDLE: AgentActivityState = { kind: 'idle', tool: null, changing: false };

/**
 * What the AI linked to this seat is doing, read from the calls it makes: at work from a call until a
 * while after the last came back ({@link AGENT_AT_WORK_MS}), waiting while it calls only a tool that
 * waits (`AgentToolDefinition.waits`), and neither otherwise. A wait that comes back starts the while
 * over, as the AI is about to answer what it heard; calling a wait again ends it, as the AI has gone
 * back to waiting. It holds one timer, for the end of that while, and none once it is reset.
 */
@Injectable({ providedIn: 'root' })
export class AgentActivity {
  private readonly current = signal<AgentActivityState>(IDLE);
  private readonly lastVoice = signal<AgentVoice | null>(null);
  private atWork = 0;
  private changingNow = 0;
  private waiting = 0;
  private workUntil = 0;
  private changeUntil = 0;
  private tool: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** Counts up on each reset, so that a call begun before one is not counted after it. */
  private round = 0;

  /** What the AI is doing now. */
  readonly state = this.current.asReadonly();
  /** Where it last spoke, or null where it has not since it was linked. */
  readonly voice = this.lastVoice.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.reset());
  }

  /**
   * Counts a call of the AI from now until the function given back is called, as it comes back.
   *
   * @param changes whether the call may change the room, as one is let do where the seat allows it
   */
  begin(tool: Pick<AgentToolDefinition, 'name' | 'waits'>, changes: boolean): () => void {
    const round = this.round;
    const waits = tool.waits === true;
    if (waits) {
      this.waiting++;
      this.backToWaiting();
    } else {
      this.atWork++;
      this.tool = tool.name;
      if (changes) this.changingNow++;
    }
    this.update();
    let ended = false;
    return () => {
      if (ended || round !== this.round) return;
      ended = true;
      const until = Date.now() + AGENT_AT_WORK_MS;
      this.workUntil = until;
      if (waits) {
        this.waiting--;
      } else {
        this.atWork--;
        if (changes) {
          this.changingNow--;
          this.changeUntil = until;
        }
      }
      this.update();
    };
  }

  /**
   * Counts the AI as gone back to waiting: the while it was at work after its last call is over, and
   * the tool it called last forgotten, as when its turn as the game master ends.
   */
  backToWaiting(): void {
    this.workUntil = 0;
    this.changeUntil = 0;
    this.tool = null;
    this.update();
  }

  /** Notes where the AI just spoke. */
  spoke(voice: AgentVoice): void {
    this.lastVoice.set(voice);
  }

  /** Forgets everything, the calls still running included, as the link ends. */
  reset(): void {
    this.round++;
    this.atWork = 0;
    this.changingNow = 0;
    this.waiting = 0;
    this.workUntil = 0;
    this.changeUntil = 0;
    this.tool = null;
    this.lastVoice.set(null);
    this.update();
  }

  /** Works out what the AI is doing now, and waits for the next time that changes by the clock alone. */
  private update(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    const now = Date.now();
    const working = this.atWork > 0 || now < this.workUntil;
    const kind: AgentActivityKind = working ? 'working' : this.waiting > 0 ? 'waiting' : 'idle';
    const next: AgentActivityState = {
      kind,
      tool: working ? this.tool : null,
      changing: working && (this.changingNow > 0 || now < this.changeUntil),
    };
    const was = this.current();
    if (was.kind !== next.kind || was.tool !== next.tool || was.changing !== next.changing) this.current.set(next);
    const later = [this.workUntil, this.changeUntil].filter((at) => at > now);
    if (later.length > 0) this.timer = setTimeout(() => this.update(), Math.min(...later) - now);
  }
}
