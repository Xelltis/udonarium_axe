import { computed, DestroyRef, effect, inject, Injectable, Injector, signal, untracked } from '@angular/core';
import { AgentActivity, type AgentActivityState, type AgentVoice } from '@axe/application/agent/agent-activity.service';
import { AgentToolRunner } from '@axe/application/agent/agent-tool-runner.service';
import { AiLinkViewService } from '@axe/application/agent/ai-link-view.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import {
  WRITING_NOTICE_KEEP_MS,
  WRITING_NOTICE_SEND,
  WritingNotice,
  writingNoticePeerOf,
} from '@axe/application/chat/writing-notice';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { AgentBridgeClient, type AgentLinkState } from '@axe/core/agent/agent-bridge-client';
import {
  AGENT_BRIDGE_PORT,
  type AgentScope,
  type AgentSeat,
  type GmBridgeMessage,
  type GmRun,
  type GmStatus,
  type GmTabMessage,
} from '@axe/core/agent/agent-protocol';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { canRoleSpeakTab } from '@axe/domain/chat/chat-tab-permission';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleEdit } from '@axe/domain/peer/peer-role';
import { AgentReadTools } from '@axe/features/agent-tools/agent-read-tools.service';
import { AgentToolsSetup } from '@axe/features/agent-tools/agent-tools-setup.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { version as APP_VERSION } from '@pkg';
import { Subject } from 'rxjs';

/** What this browser keeps of the link: the bridge's port, what the AI was last let do, and whether it is shown typing. */
interface StoredLink {
  readonly port: number;
  readonly scope: AgentScope;
  /** What the AI was let do before a game master was let change the room, or null where none was. */
  readonly lentFrom: AgentScope | null;
  /** Whether everyone's chat shows the AI typing while it is at work; yes unless turned off. */
  readonly typing: boolean;
}

function readStoredLink(): StoredLink {
  try {
    const stored = JSON.parse(readLocal(STORAGE_KEYS.aiLink) ?? '{}') as Partial<StoredLink>;
    const port = Number(stored.port);
    return {
      port: Number.isInteger(port) && port > 0 && port < 65536 ? port : AGENT_BRIDGE_PORT,
      scope: stored.scope === 'write' ? 'write' : 'read',
      lentFrom: stored.lentFrom === 'write' || stored.lentFrom === 'read' ? stored.lentFrom : null,
      typing: stored.typing !== false,
    };
  } catch {
    return { port: AGENT_BRIDGE_PORT, scope: 'read', lentFrom: null, typing: true };
  }
}

const IDLE: AgentActivityState = { kind: 'idle', tool: null, changing: false };

/** How long the link waits before looking for the bridge again, once it has none. */
const RETRY_MS = 3000;

/**
 * This seat's link to an AI: the bridge on this computer it connects to, what it lets the AI do, and
 * where the link stands. Once its person presses Connect, it keeps looking for the bridge until it is
 * pressed to stop, so that the AI may be started before or after and restarted at will. The link holds
 * while the panel is closed, and is let go of with the page: a page opened afresh is connected only
 * when its person presses Connect again. Everyone in the room is told when a seat starts or ends a
 * link, or changes what it lets the AI do, so that nobody plays beside an AI without knowing.
 *
 * While connected, it tells what the AI does: at work or waiting, as the tab counts its calls
 * (`AgentActivity`), or while a game master runs, as the bridge tells how it stands, which alone sees
 * the AI wait for its turn. While the AI is at work on something that changes the room, everyone's
 * chat shows the seat typing, as the chat box tells it, in the tab the AI last spoke in and as the
 * speaker it last spoke as, unless the person turned that off.
 */
@Injectable({ providedIn: 'root' })
export class AiLinkService {
  private readonly runner = inject(AgentToolRunner);
  private readonly chat = inject(ChatMessageService);
  private readonly permission = inject(RolePermissionService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tools = inject(AgentToolsSetup);
  private readonly panels = inject(RoomPanelService);
  private readonly view = inject(AiLinkViewService);
  private readonly calls = inject(AgentActivity);
  private readonly objectStore = inject(ObjectStore);
  private readonly injector = inject(Injector);
  private readonly writingNotice = new WritingNotice(inject(WRITING_NOTICE_SEND));
  private client: AgentBridgeClient | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private typingTimer: ReturnType<typeof setInterval> | null = null;
  /** How the game master stands, as the bridge connected last told it; off without one. */
  private readonly gmRun = signal<GmRun>('off');

  /** Where the link stands. */
  readonly state = signal<AgentLinkState>({ kind: 'idle' });
  /** The port the bridge waits on. */
  readonly port = signal(AGENT_BRIDGE_PORT);
  /** What the person at the seat lets the AI do; a seat that watches lets it read only, whatever this says. */
  readonly scope = signal<AgentScope>('read');
  /** Whether everyone's chat shows the AI typing while it is at work on the room. */
  readonly typing = signal(true);
  /** What a bridge running the game master tells of itself. */
  readonly gmHeard = new Subject<GmBridgeMessage>();
  /** Whether a game master runs through the bridge connected, which then tells how it stands. */
  readonly gmRuns = computed(() => this.state().kind === 'connected' && this.gmRun() !== 'off');
  /**
   * What the AI does now: from the calls it makes, or while a game master runs, as the bridge tells it,
   * thinking at work and waiting for its turn waiting. Nothing while unconnected.
   */
  readonly activity = computed<AgentActivityState>(() => {
    if (this.state().kind !== 'connected') return IDLE;
    const calls = this.calls.state();
    switch (this.gmRun()) {
      case 'off':
        return calls;
      case 'waiting':
        return { kind: 'waiting', tool: null, changing: false };
      case 'thinking':
        return { kind: 'working', tool: calls.tool, changing: calls.changing };
    }
  });
  /** Whether everyone's chat is shown the AI typing now. */
  private readonly showsTyping = computed(() => {
    const activity = this.activity();
    return this.typing() && activity.kind === 'working' && activity.changing;
  });
  /**
   * What the AI was let do before a game master was let change the room, to give back once it stops:
   * kept with the link, so a page opened again while it runs still gives it back.
   */
  private lentFrom: AgentScope | null = null;
  /**
   * How many AI link panels show the half the game master is run from, as that half tells it: the
   * panel is opened on it on reaching a game-master bridge if none does.
   */
  private gmPanels = 0;
  private gmKeepers = 0;
  /** What the bridge connected last told of the game master, for whoever comes to listen later. */
  private gmLatest: { status: GmStatus | null; notes: string | null } = { status: null, notes: null };

  constructor() {
    const stored = readStoredLink();
    this.port.set(stored.port);
    this.scope.set(stored.scope);
    this.lentFrom = stored.lentFrom;
    this.typing.set(stored.typing);
    effect(() => {
      const cursor = PeerCursor.myCursor;
      if (cursor) this.objectChange.versionOf(cursor.identifier)();
      this.permission.role();
      untracked(() => this.client?.tellSeat());
    });
    effect(() => {
      const shows = this.showsTyping();
      untracked(() => (shows ? this.startTyping() : this.stopTyping()));
    });
    inject(DestroyRef).onDestroy(() => {
      this.stopRetrying();
      this.stopTyping();
      this.client?.close();
    });
  }

  /** The seat as the bridge is told it. */
  seat(): AgentSeat {
    const role = this.permission.role();
    return {
      name: PeerCursor.myCursor?.name ?? '',
      role,
      scope: canRoleEdit(role) ? this.scope() : 'read',
    };
  }

  /** Whether the person wants the link: it is connected, or looking for the bridge. */
  wanted(): boolean {
    return this.client !== null;
  }

  /** Connects to the bridge, letting go of any link before, and keeps looking for it until told to stop. */
  connect(): void {
    this.tools.ensure();
    this.stopRetrying();
    this.client?.close();
    this.gmLatest = { status: null, notes: null };
    const client = new AgentBridgeClient({
      port: this.port(),
      app: APP_VERSION,
      seat: () => this.seat(),
      run: (tool, args, signal) => this.runner.run(tool, args, this.seat().scope, signal),
      onState: (state) => this.become(client, state),
      onGm: (message) => {
        if (this.client !== client) return;
        if (message.type === 'gm.status') {
          this.gmLatest = { ...this.gmLatest, status: message.status };
          this.heardRun(message.status.run);
          // With nobody here keeping the game master: what one was lent is given back once none runs,
          // and one found running, as on a page opened again, gets its panel, which hands it what happens.
          // No panel of it stands then either, as a panel makes its keeper as it opens.
          if (this.gmKeepers === 0) {
            if (message.status.run === 'off') this.takeBack();
            else this.openGmHalf();
          }
        }
        if (message.type === 'gm.notes') this.gmLatest = { ...this.gmLatest, notes: message.notes };
        this.gmHeard.next(message);
      },
    });
    this.client = client;
    client.connect();
  }

  /** Lets go of the bridge, telling the room where the AI was connected. */
  disconnect(): void {
    const client = this.client;
    if (!client) return;
    const wasConnected = client.current.kind === 'connected';
    this.client = null;
    this.stopRetrying();
    client.close();
    this.tools.release();
    this.state.set({ kind: 'idle' });
    this.calls.reset();
    this.gmRun.set('off');
    if (wasConnected) this.tellRoom('feature.aiLink.notice.ended');
  }

  /**
   * Changes what the AI is let do as the person at the seat chooses, telling the bridge, and the room
   * where the AI is connected. What the person chooses stands: nothing lent to a game master is given
   * back over it afterwards.
   */
  setScope(scope: AgentScope): void {
    this.changeScope(scope, null);
  }

  /** Lets the AI change the room for as long as a game master runs, remembering what it was let do before. */
  lendWrite(): void {
    this.changeScope('write', this.lentFrom ?? this.scope());
  }

  /** Gives back what the AI was let do before a game master was let change the room, if one was. */
  takeBack(): void {
    const before = this.lentFrom;
    if (before === null) return;
    this.changeScope(before, null);
  }

  /** Sets what the AI is let do and what it was let do before a lending, keeping both, and tells of a change. */
  private changeScope(scope: AgentScope, lentFrom: AgentScope | null): void {
    const changed = scope !== this.scope();
    this.scope.set(scope);
    this.lentFrom = lentFrom;
    this.store();
    if (!changed || this.state().kind !== 'connected') return;
    this.client?.tellSeat();
    this.tellRoom(scope === 'write' ? 'feature.aiLink.notice.nowWrite' : 'feature.aiLink.notice.nowRead');
  }

  /**
   * Told by whoever keeps the game master here, handing it what happens and giving back what it was
   * lent: for as long as one does, that is none of the link's to do. Answers how the keeper says it
   * is gone. Whoever merely listens to {@link gmHeard} is no keeper, however many do.
   */
  keepsGm(): () => void {
    this.gmKeepers++;
    let kept = true;
    return () => {
      if (kept) this.gmKeepers--;
      kept = false;
    };
  }

  /** Told by an AI GM panel as it opens (`true`) and closes (`false`). */
  noteGmPanel(open: boolean): void {
    this.gmPanels = Math.max(0, this.gmPanels + (open ? 1 : -1));
  }

  /** How the game master stood and its notebook, as the bridge connected last told them. */
  latestGm(): { readonly status: GmStatus | null; readonly notes: string | null } {
    return this.client?.current.kind === 'connected' ? this.gmLatest : { status: null, notes: null };
  }

  /** Tells a bridge running the game master something, returning whether it went. */
  tellGm(message: GmTabMessage): boolean {
    return this.client?.tellGm(message) ?? false;
  }

  /** Changes the port the bridge is looked for on, from the next connection. */
  setPort(port: number): void {
    if (!Number.isInteger(port) || port < 1 || port > 65535) return;
    this.port.set(port);
    this.store();
  }

  /** Lets everyone's chat show the AI typing while it is at work, or not, as this browser keeps it. */
  setTyping(typing: boolean): void {
    this.typing.set(typing);
    this.store();
  }

  /**
   * Takes in how the game master stands, as the bridge tells it. A turn ending ends the while the AI
   * counts as at work after its last call, and the tool it called last, as calling a wait would.
   */
  private heardRun(run: GmRun): void {
    if (this.gmRun() === 'thinking' && run !== 'thinking') this.calls.backToWaiting();
    this.gmRun.set(run);
  }

  /** Shows the AI typing from now, and again before the chat lets the last showing go, until stopped. */
  private startTyping(): void {
    if (this.typingTimer !== null) return;
    this.tellTyping();
    this.typingTimer = setInterval(() => this.tellTyping(), WRITING_NOTICE_KEEP_MS);
  }

  private stopTyping(): void {
    if (this.typingTimer !== null) clearInterval(this.typingTimer);
    this.typingTimer = null;
  }

  /** Shows the AI typing where it would speak now, to the one it whispered to alone where it did. */
  private tellTyping(): void {
    const voice = this.voiceNow();
    if (!voice) return;
    const sendTo = writingNoticePeerOf(voice.to);
    if (sendTo !== null) this.writingNotice.tell(voice.tab, sendTo, voice.speaker);
  }

  /**
   * Where the AI would speak now, as it last spoke, to the seat it whispered to if it did, or before
   * it has, the seat itself in the tab the seat would speak in by default (as send_chat takes it), to
   * the whole tab; null for a tab this seat may not speak in, where the chat box shows nobody typing
   * either. A piece the seat may no longer speak as (`RolePermissionService.canSpeakAs`) gives way to
   * the seat itself, as the chat box offers no such piece to speak as.
   */
  private voiceNow(): AgentVoice | null {
    const said = this.calls.voice();
    let tab: unknown;
    try {
      tab = said ? this.objectStore.get(said.tab) : this.injector.get(AgentReadTools).tab('');
    } catch {
      return null;
    }
    if (!(tab instanceof ChatTab) || !canRoleSpeakTab(tab, PeerCursor.myRole)) return null;
    const seat = PeerCursor.myCursor?.identifier ?? '';
    const piece = said ? this.objectStore.get(said.speaker) : null;
    const speaker =
      piece instanceof GameCharacter && !this.permission.canSpeakAs(piece) ? seat : (said?.speaker ?? seat);
    return { tab: tab.identifier, speaker, to: said?.to ?? '' };
  }

  private become(client: AgentBridgeClient, state: AgentLinkState): void {
    if (this.client !== client) return;
    const was = this.state().kind;
    this.state.set(state);
    if (state.kind !== 'connected') {
      this.calls.reset();
      this.gmRun.set('off');
    }
    if (state.kind === 'connected' && was !== 'connected') {
      this.tellRoom(
        this.seat().scope === 'write' ? 'feature.aiLink.notice.startedWrite' : 'feature.aiLink.notice.startedRead'
      );
      // A bridge running the game master is worked from the AI GM panel, which also hands it what happens.
      if (state.mode === 'gm' && this.gmPanels === 0) this.openGmHalf();
    }
    if (state.kind === 'lost') {
      if (was === 'connected') this.tellRoom('feature.aiLink.notice.lost');
      this.stopRetrying();
      this.retry = setTimeout(() => {
        this.retry = null;
        if (this.client === client) client.connect();
      }, RETRY_MS);
    }
  }

  /** Opens the AI link panel on the half the game master is run from, or turns it to that half where it stands. */
  private openGmHalf(): void {
    this.view.show('gm');
    // One standing already is turned by that alone: opened again it would be closed and made anew,
    // losing where its person put it.
    if (!this.panels.isOpen('aiLink')) this.panels.open('aiLink');
  }

  private stopRetrying(): void {
    if (this.retry !== null) clearTimeout(this.retry);
    this.retry = null;
  }

  private tellRoom(key: string): void {
    this.chat.sendSystemNotice('room', encodeI18nMessage(key, { name: PeerCursor.myCursor?.name ?? '' }));
  }

  private store(): void {
    writeLocal(
      STORAGE_KEYS.aiLink,
      JSON.stringify({ port: this.port(), scope: this.scope(), lentFrom: this.lentFrom, typing: this.typing() })
    );
  }
}
