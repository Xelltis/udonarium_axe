import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { VOICE_CALL_DEVICES } from '@axe/application/voice/voice-call-devices';
import { VoiceChoiceService } from '@axe/application/voice/voice-choice.service';
import { VoiceRoomSpaceService } from '@axe/application/voice/voice-room-space.service';
import { VoiceSettingsService } from '@axe/application/voice/voice-settings.service';
import { networkMessage$, VOICE_CHANGED } from '@axe/core/network/network-messaging';
import { getPeerContext, getRoomKey } from '@axe/core/network/peer-context-source';
import { readVoiceCallRoom, writeVoiceCallRoom } from '@axe/core/storage/voice-call-room';
import { ObjectStore } from '@axe/core/sync/object-store';
import { MicrophoneError, type MicrophoneTrouble, stopStream } from '@axe/core/voice/microphone';
import { meterOf, rmsOf, VoiceActivityGate } from '@axe/core/voice/voice-level';
import type { VoiceMixer } from '@axe/core/voice/voice-mixer';
import type { VoiceOutlet } from '@axe/core/voice/voice-outlet';
import type { VoiceRoomStage } from '@axe/core/voice/voice-room-stage';
import type { StopTicking } from '@axe/core/voice/voice-ticker';
import type { VoiceTransport } from '@axe/core/voice/voice-transport';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { voiceChainOf } from '@axe/domain/voice/voice-effect';
import { voiceRoomChainOf } from '@axe/domain/voice/voice-room-space';
import {
  mayVoiceSpeak,
  type VoiceSeat,
  voiceSeatOf,
  voiceSeatOnJoining,
  voiceSeatOnRole,
  type VoiceSpeakAs,
  voiceSpeakAsOnSeat,
} from '@axe/domain/voice/voice-seat';
import {
  voiceGainOf,
  voicePersonOf,
  type VoiceSettings,
  type VoiceTalkMode,
  withVoicePerson,
} from '@axe/domain/voice/voice-settings';

/** How often the call reads the levels and decides who is heard, in milliseconds. */
const TICK_MS = 50;
/** The level on the meter above which another's voice counts as speaking; theirs is already gated where it is sent. */
const HEARD_THRESHOLD = 12;
const HEARD_HANGOVER_MS = 300;
const ANALYSER_SIZE = 1024;
/** The events this seat tells itself after which the room it is in may be another. */
const ROOM_EVENTS: ReadonlySet<string> = new Set(['OPEN_NETWORK', 'CLOSE_NETWORK', 'PEER_RECONNECT']);

/** Where this reader stands in the call: out of it, on the way in, or in it. */
export type VoiceCallPhase = 'out' | 'joining' | 'in';

/**
 * What went wrong: the microphone could not be had (see `MicrophoneTrouble`), the call cannot be had
 * in this room, or the voices could not be sent or taken in.
 */
export type VoiceCallTrouble = MicrophoneTrouble | 'unavailable' | 'transport';

/** The microphone's own sound as it comes into the call's audio context, before anything is done to it. */
export interface VoiceMicrophoneTap {
  readonly context: AudioContext;
  readonly source: AudioNode;
}

/**
 * Where the voices of the call can be taken from just now, each as the others hear it: this reader's
 * as it goes out, the voice chosen done to it and silent while it does not go out, and each other's as
 * it comes in, before the volume this reader chose for it.
 */
export interface VoiceCallSources {
  readonly context: AudioContext;
  /** This reader's peer id and the track their voice goes out on, while they hold a microphone. */
  readonly own: { readonly peerId: string; readonly track: MediaStreamTrack } | null;
  /** The node another seat's voice comes in on, by its peer id; null for one not heard. */
  heardOf(peerId: string): AudioNode | null;
}

/** The microphone settings that take a new microphone to change. */
export type VoiceMicrophoneSettings = Pick<
  VoiceSettings,
  'microphone' | 'echoCancellation' | 'noiseSuppression' | 'autoGainControl'
>;

interface Microphone {
  readonly stream: MediaStream;
  /** The microphone's own track, always on, which the level is read from. */
  readonly track: MediaStreamTrack;
  /** The voice's way out to the others, with the effects chosen, turned on only while the voice goes out. */
  readonly outlet: VoiceOutlet;
  readonly source: MediaStreamAudioSourceNode;
  readonly analyser: AnalyserNode;
  readonly samples: Float32Array<ArrayBuffer>;
}

/** The microphone opened out of the call only for this reader to hear their own voice, as it would go out. */
interface Rehearsal {
  readonly context: AudioContext;
  readonly stage: VoiceRoomStage;
  readonly stream: MediaStream;
  readonly source: MediaStreamAudioSourceNode;
  readonly outlet: VoiceOutlet;
}

interface Session {
  readonly transport: VoiceTransport;
  readonly context: AudioContext;
  /** The space every voice heard rings in, the others' and this reader's own heard back. */
  readonly stage: VoiceRoomStage;
  readonly mixer: VoiceMixer;
  /** Whether this reader's own voice is heard by its microphone, against the threshold chosen. */
  readonly gate: VoiceActivityGate;
  /** Whether each of the others is heard, by peer id. */
  readonly heard: Map<string, VoiceActivityGate>;
  /** What each seat taken in was asked for under, by peer id, from the moment it is asked. */
  readonly receiving: Map<string, string>;
  microphone: Microphone | null;
  /** Where this seat stands, as last written on its cursor. */
  seat: VoiceSeat;
  /** The work on the microphone under way, each piece after the one before. */
  queue: Promise<void>;
  stopTicking: StopTicking | null;
  readonly unlisten: (() => void)[];
}

/**
 * The voice call of the room, as this reader takes part in it: joining and leaving, the microphone
 * and how the voice goes out, hearing the others at the volume chosen for each, and who is speaking.
 *
 * A seat writes where it stands on its own cursor (see `VoiceSeat`) and takes in the voice of every
 * other seat with a microphone in the call. Its own voice goes out only while the microphone is on
 * and, as chosen, while it is heard or while the key is held: the track of its way out is sent and
 * turned on and off, sent anew only as the voice chosen changes it (see `VoiceOutlet`), while the
 * microphone's own stays on for its level to be read, a track turned off being silent. The level is
 * read from the voice as it is, whatever is done to it. Who is speaking is read from the sound on each
 * screen and never sent.
 *
 * The voice goes out as `VoiceChoiceService` says, changing as soon as it does. This reader can hear
 * their own voice as it goes out, in the call and out of it, the microphone being opened out of it for
 * that alone.
 *
 * The way the voices travel is handed over by what loads the call (see `useTransport`).
 *
 * The tab notes the room whose call it is in, and forgets it as the reader leaves the call. Loaded
 * again into that room, as a reload does, it offers the call back rather than joining by itself
 * (see `returnable`), the browser letting the page play sound only after a press.
 *
 * Where the room server's admin takes the room's call away, a reader in it leaves it and is told so
 * once; let back, the call is offered as ever, and not joined by itself.
 */
@Injectable({ providedIn: 'root' })
export class VoiceCallService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly devices = inject(VOICE_CALL_DEVICES);
  private readonly settingsService = inject(VoiceSettingsService);
  private readonly chatSpeaker = inject(ChatSpeakerService);
  private readonly choice = inject(VoiceChoiceService);
  /** The space the GM chose for every voice of the room's call to ring in. */
  private readonly roomSpace = inject(VoiceRoomSpaceService).space;
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  private openTransport: (() => Promise<VoiceTransport> | null) | null = null;
  private session: Session | null = null;
  private rehearsal: Rehearsal | null = null;
  /** Counts the times hearing one's own voice out of the call was started or stopped. */
  private rehearsalTurn = 0;
  /** Counts each join and leave, so a join overtaken by a leave, or by a leave and a join, gives up. */
  private turn = 0;
  private readonly tickListeners = new Set<() => void>();

  private readonly _phase = signal<VoiceCallPhase>('out');
  private readonly _microphoneOn = signal(false);
  private readonly _pushing = signal(false);
  private readonly _deafened = signal(false);
  private readonly _sending = signal(false);
  private readonly _ownMeter = signal(0);
  private readonly _speaking = signal<ReadonlySet<string>>(new Set(), { equal: sameMembers });
  private readonly _trouble = signal<VoiceCallTrouble | null>(null);
  private readonly _hearingSelf = signal(false);
  private readonly _microphoneTap = signal<VoiceMicrophoneTap | null>(null);
  /** The room this seat is in, read again as its link opens, closes or comes back; empty in none. */
  private readonly room = signal(currentRoom());
  /** The room whose call this tab was last in, as noted before the tab was loaded or since. */
  private readonly notedRoom = signal(readVoiceCallRoom());

  /** Where this reader stands in the call. */
  readonly phase = this._phase.asReadonly();
  /** Whether this reader's microphone is on, to send as the way of talking chosen says. */
  readonly microphoneOn = this._microphoneOn.asReadonly();
  /** Whether the key or button to talk is held. */
  readonly pushing = this._pushing.asReadonly();
  /** Whether this reader hears none of the others. */
  readonly deafened = this._deafened.asReadonly();
  /** Whether this reader's voice goes out just now. */
  readonly sending = this._sending.asReadonly();
  /** How loud this reader's microphone is just now, on the meter's 0 to 100. */
  readonly ownMeter = this._ownMeter.asReadonly();
  /** The peer ids of the seats heard speaking just now, this reader's own among them. */
  readonly speaking = this._speaking.asReadonly();
  /** What last went wrong, or null. */
  readonly trouble = this._trouble.asReadonly();
  /** Whether this reader hears their own voice as it goes out. */
  readonly hearingSelf = this._hearingSelf.asReadonly();
  /**
   * The microphone held in the call, its sound as it is, whatever is done to the voice going out; a
   * new one each time the microphone is opened anew, and null while none is held.
   */
  readonly microphoneTap = this._microphoneTap.asReadonly();
  /**
   * Whether this tab was in the call of the room it is in before it was loaded again, and is out of
   * it, so the call is offered back.
   */
  readonly returnable = computed(
    () => this._phase() === 'out' && this.notedRoom() !== '' && this.notedRoom() === this.room()
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.stopRehearsal();
      void this.end();
    });
    networkMessage$.subscribe((message) => {
      if (ROOM_EVENTS.has(message.eventName)) this.room.set(currentRoom());
      else if (message.eventName === VOICE_CHANGED && message.isSendFromSelf && message.data === true) {
        this.withdraw();
      }
    }, destroyRef);
    effect(() => {
      if (this._phase() !== 'in') return;
      this.chatSpeaker.identifier();
      const speakAs = this.settingsService.settings().speakAs;
      untracked(() => this.writeSpeaking(speakAs));
    });
    effect(() => {
      this.choice.voice();
      untracked(() => this.applyVoice());
    });
    effect(() => {
      this.roomSpace();
      untracked(() => this.applyRoomSpace());
    });
  }

  /**
   * Hands the call the way its voices travel, or takes it away. The opener answers null where the
   * room it is asked in has no way to carry voices.
   */
  useTransport(open: (() => Promise<VoiceTransport> | null) | null): void {
    this.openTransport = open;
  }

  /**
   * Joins the call, with the microphone on where this seat's role lets it speak and the browser lets
   * the page have one; a seat whose microphone cannot be had joins with it off, the trouble told.
   */
  async join(): Promise<void> {
    const cursor = PeerCursor.myCursor;
    if (this._phase() !== 'out') return;
    const opening = cursor ? (this.openTransport?.() ?? null) : null;
    if (!cursor || !opening) {
      this._trouble.set('unavailable');
      return;
    }
    const turn = ++this.turn;
    this._trouble.set(null);
    this._phase.set('joining');
    this.stopRehearsal();
    const context = this.devices.makeAudioContext();
    context.resume().catch(() => undefined);
    let transport: VoiceTransport;
    try {
      transport = await opening;
    } catch {
      context.close().catch(() => undefined);
      if (this.turn !== turn) return;
      this._phase.set('out');
      this._trouble.set('transport');
      return;
    }
    if (this.turn !== turn) {
      transport.close().catch(() => undefined);
      context.close().catch(() => undefined);
      return;
    }
    const stage = this.devices.makeRoomStage(context);
    const session: Session = {
      transport,
      context,
      stage,
      mixer: this.devices.makeMixer(context, stage.input),
      gate: new VoiceActivityGate(),
      heard: new Map(),
      receiving: new Map(),
      microphone: null,
      seat: '',
      queue: Promise.resolve(),
      stopTicking: null,
      unlisten: [],
    };
    this.session = session;
    void stage.apply(voiceRoomChainOf(untracked(this.roomSpace)));
    transport.onRenewed = () => this.renew(session);
    if (mayVoiceSpeak(cursor.role)) {
      await this.inTurn(session, async () => {
        if (await this.openMicrophone(session)) await this.sendMicrophone(session);
      });
    }
    if (this.session !== session) return;
    this._microphoneOn.set(session.microphone !== null);
    this.writeSeat(session, voiceSeatOnJoining(cursor.role, session.microphone !== null));
    this.writeSpeaking(this.settingsService.settings().speakAs);
    session.unlisten.push(
      this.objectChange.onObjectChangedForAlias([PeerCursor.aliasName], () => this.follow()),
      this.objectChange.objectRemoved$.subscribe((event) => {
        if (event.aliasName === PeerCursor.aliasName) this.follow();
      })
    );
    session.stopTicking = this.devices.startTicking(TICK_MS, () => this.tick());
    this._phase.set('in');
    this.noteRoom(currentRoom());
    this.follow();
  }

  /** Leaves the call the room server's admin took away, telling the reader so where they were in it. */
  private withdraw(): void {
    if (this._phase() === 'out') return;
    void this.leave();
    this.snackbar.show(this.t('voice.withdrawn'));
  }

  /**
   * Leaves the call, letting the microphone and every voice go, and forgets the room's call and what
   * went wrong in it.
   */
  async leave(): Promise<void> {
    this.noteRoom('');
    this._trouble.set(null);
    await this.end();
  }

  /** Ends this seat's part in the call, keeping the room noted for the page loaded after this one. */
  private async end(): Promise<void> {
    const session = this.session;
    this.session = null;
    this.turn++;
    this._phase.set('out');
    this._microphoneOn.set(false);
    this._pushing.set(false);
    this._deafened.set(false);
    this._sending.set(false);
    this._ownMeter.set(0);
    this._speaking.set(new Set());
    this._hearingSelf.set(false);
    const cursor = PeerCursor.myCursor;
    if (cursor?.voice) cursor.voice = '';
    if (cursor?.voiceTrack) cursor.voiceTrack = '';
    if (cursor?.voiceCharacter) cursor.voiceCharacter = '';
    if (!session) return;
    session.stopTicking?.();
    for (const unlisten of session.unlisten) unlisten();
    this.closeMicrophone(session);
    session.mixer.dispose();
    session.stage.dispose();
    await session.transport.close().catch(() => undefined);
    await session.context.close().catch(() => undefined);
  }

  /**
   * Turns the microphone on or off, asking the browser for it the first time it is turned on. A seat
   * whose role does not let it speak, or one out of the call, keeps it off.
   */
  async setMicrophoneOn(on: boolean): Promise<void> {
    const session = this.session;
    const cursor = PeerCursor.myCursor;
    if (!session || this._phase() !== 'in' || !cursor || !mayVoiceSpeak(cursor.role)) return;
    await this.inTurn(session, async () => {
      if (on && !session.microphone && (await this.openMicrophone(session))) await this.sendMicrophone(session);
    });
    if (this.session !== session || !mayVoiceSpeak(cursor.role)) return;
    const microphoneOn = on && session.microphone !== null;
    this._microphoneOn.set(microphoneOn);
    this.writeSeat(session, microphoneOn ? 'on' : 'off');
    this.applySending(session);
  }

  /** Holds or lets go of the key or button to talk, which sends the voice only in that way of talking. */
  setPushing(pushing: boolean): void {
    this._pushing.set(pushing);
    if (this.session) this.applySending(this.session);
  }

  /** Hears none of the others, or all of them again. */
  setDeafened(deafened: boolean): void {
    this._deafened.set(deafened);
    this.session?.mixer.setDeafened(deafened);
  }

  /**
   * Lets this reader hear their own voice as it goes out, or stops it. Out of the call the microphone
   * is opened for that alone, and let go as it stops or the call is joined, the voice heard on going
   * on in the call.
   */
  async setHearingSelf(hearing: boolean): Promise<void> {
    if (this._hearingSelf() === hearing) return;
    this._hearingSelf.set(hearing);
    const session = this.session;
    if (session) {
      await this.inTurn(session, async () => {
        await session.microphone?.outlet.hear(this._hearingSelf());
      });
      return;
    }
    if (this._phase() !== 'out') return;
    if (hearing) await this.startRehearsal();
    else this.stopRehearsal();
  }

  /** Changes the way of talking: whenever the voice is heard, or while the key or button is held. */
  setTalkMode(talkMode: VoiceTalkMode): void {
    this.settingsService.update((settings) => ({ ...settings, talkMode }));
    if (this.session) this.applySending(this.session);
  }

  /** Changes the line on the meter a voice has to rise above to go out while it is detected. */
  setThreshold(threshold: number): void {
    this.settingsService.update((settings) => ({ ...settings, threshold: Math.min(100, Math.max(0, threshold)) }));
  }

  /** Changes the key held to talk, as a `KeyboardEvent.code`. */
  setPushKey(pushKey: string): void {
    this.settingsService.update((settings) => ({ ...settings, pushKey }));
  }

  /** Changes under which name the transcription writes this reader's lines, and tells the room where in the call. */
  setSpeakAs(speakAs: VoiceSpeakAs): void {
    this.settingsService.update((settings) => ({ ...settings, speakAs }));
  }

  /** Changes the microphone or its cleaning, taking the new one in place of the old while in the call. */
  async setMicrophoneSettings(change: Partial<VoiceMicrophoneSettings>): Promise<void> {
    this.settingsService.update((settings) => ({ ...settings, ...change }));
    const session = this.session;
    if (!session) {
      if (this._hearingSelf() && this._phase() === 'out') {
        this.stopRehearsal();
        await this.startRehearsal();
      }
      return;
    }
    await this.inTurn(session, async () => {
      if (session.microphone && (await this.openMicrophone(session))) await this.sendMicrophone(session);
    });
    if (this.session === session) this.applySending(session);
  }

  /**
   * Calls back on every tick of the call, once who is speaking has been read anew, until the stop
   * handed back is called. The ticks keep time where the page's own timers are held back, as in a
   * tab out of sight.
   */
  onTick(listener: () => void): () => void {
    this.tickListeners.add(listener);
    return () => this.tickListeners.delete(listener);
  }

  /** Where the voices of the call can be taken from just now; null while this reader is not in it. */
  sources(): VoiceCallSources | null {
    const session = this.session;
    if (!session || this._phase() !== 'in') return null;
    const cursor = PeerCursor.myCursor;
    const microphone = session.microphone;
    return {
      context: session.context,
      own: microphone && cursor ? { peerId: cursor.peerId, track: microphone.outlet.track } : null,
      heardOf: (peerId) => session.mixer.sourceOf(peerId),
    };
  }

  /** Changes how loud a person sounds to this reader, in percent, remembered by their user id. */
  setPersonVolume(userId: string, volume: number): void {
    this.settingsService.update((settings) => withVoicePerson(settings, userId, { volume }));
    this.applyGain(userId);
  }

  /** Mutes or unmutes a person for this reader alone, remembered by their user id. */
  setPersonMuted(userId: string, muted: boolean): void {
    this.settingsService.update((settings) => withVoicePerson(settings, userId, { muted }));
    this.applyGain(userId);
  }

  private inTurn(session: Session, work: () => Promise<void>): Promise<void> {
    const next = session.queue.then(work, work);
    session.queue = next.catch(() => undefined);
    return next;
  }

  /** Asks the browser for the microphone, in place of any held before. Whether one was had. */
  private async openMicrophone(session: Session): Promise<boolean> {
    const settings = this.settingsService.settings();
    let stream: MediaStream;
    try {
      stream = await this.devices.openMicrophone({
        deviceId: settings.microphone,
        echoCancellation: settings.echoCancellation,
        noiseSuppression: settings.noiseSuppression,
        autoGainControl: settings.autoGainControl,
      });
    } catch (error) {
      if (this.session === session) this._trouble.set(error instanceof MicrophoneError ? error.trouble : 'failed');
      return false;
    }
    const track = stream.getAudioTracks()[0];
    if (this.session !== session || !track) {
      stopStream(stream);
      if (this.session === session) this._trouble.set('missing');
      return false;
    }
    const source = session.context.createMediaStreamSource(stream);
    const analyser = session.context.createAnalyser();
    analyser.fftSize = ANALYSER_SIZE;
    source.connect(analyser);
    const outlet = this.devices.makeOutlet(session.context, source, track, session.stage.input);
    await outlet.apply(voiceChainOf(untracked(this.choice.voice)));
    if (this.session !== session) {
      outlet.dispose();
      source.disconnect();
      stopStream(stream);
      return false;
    }
    if (this._hearingSelf()) void outlet.hear(true);
    this.closeMicrophone(session);
    session.microphone = { stream, track, outlet, source, analyser, samples: new Float32Array(ANALYSER_SIZE) };
    this._microphoneTap.set({ context: session.context, source });
    track.addEventListener('ended', () => this.onMicrophoneEnded(session, track));
    this._trouble.set(null);
    return true;
  }

  private async sendMicrophone(session: Session): Promise<void> {
    const microphone = session.microphone;
    if (!microphone) return;
    try {
      const trackRef = await session.transport.send(microphone.outlet.track);
      const cursor = PeerCursor.myCursor;
      if (this.session === session && cursor && cursor.voiceTrack !== trackRef) cursor.voiceTrack = trackRef;
    } catch {
      if (this.session === session) this._trouble.set('transport');
    }
  }

  private closeMicrophone(session: Session): void {
    const microphone = session.microphone;
    session.microphone = null;
    if (!microphone) return;
    this._microphoneTap.set(null);
    microphone.outlet.dispose();
    microphone.source.disconnect();
    stopStream(microphone.stream);
  }

  /** A microphone unplugged or taken by the system ends its track: the seat goes on with it off. */
  private onMicrophoneEnded(session: Session, track: MediaStreamTrack): void {
    if (this.session !== session || session.microphone?.track !== track) return;
    this.closeMicrophone(session);
    this._microphoneOn.set(false);
    this._trouble.set('missing');
    if (session.seat === 'on') this.writeSeat(session, 'off');
    this.applySending(session);
  }

  private tick(): void {
    const session = this.session;
    const cursor = PeerCursor.myCursor;
    if (!session || !cursor) return;
    const now = this.devices.now();
    const microphone = session.microphone;
    let meter = 0;
    if (microphone) {
      microphone.analyser.getFloatTimeDomainData(microphone.samples);
      meter = meterOf(rmsOf(microphone.samples));
    }
    session.gate.update(meter, this.settingsService.settings().threshold, now);
    this.applySending(session);
    const speaking = new Set<string>();
    if (this._sending() && session.gate.open) speaking.add(cursor.peerId);
    for (const peerId of session.mixer.keys) {
      let gate = session.heard.get(peerId);
      if (!gate) {
        gate = new VoiceActivityGate(HEARD_HANGOVER_MS);
        session.heard.set(peerId, gate);
      }
      if (gate.update(session.mixer.meterOf(peerId), HEARD_THRESHOLD, now)) speaking.add(peerId);
    }
    this._ownMeter.set(Math.round(meter));
    this._speaking.set(speaking);
    for (const listener of [...this.tickListeners]) listener();
  }

  /** Turns the track on or off as the microphone, the way of talking and the voice heard say. */
  private applySending(session: Session): void {
    const microphone = session.microphone;
    const talkMode = this.settingsService.settings().talkMode;
    const sending =
      microphone !== null && this._microphoneOn() && (talkMode === 'push' ? this._pushing() : session.gate.open);
    microphone?.outlet.setSending(sending);
    this._sending.set(sending);
  }

  /** Does the voice chosen to the voice going out, sending its track anew where that changes it. */
  private applyVoice(): void {
    const session = this.session;
    if (session) {
      void this.inTurn(session, async () => {
        const microphone = session.microphone;
        if (!microphone) return;
        const changed = await microphone.outlet.apply(voiceChainOf(untracked(this.choice.voice)));
        if (changed && this.session === session && session.microphone === microphone)
          await this.sendMicrophone(session);
      });
    }
    void this.rehearsal?.outlet.apply(voiceChainOf(untracked(this.choice.voice)));
  }

  /** Has every voice heard ring in the space the GM chose, in the call and in the rehearsal alike. */
  private applyRoomSpace(): void {
    const plan = voiceRoomChainOf(untracked(this.roomSpace));
    void this.session?.stage.apply(plan);
    void this.rehearsal?.stage.apply(plan);
  }

  /** Opens the microphone out of the call for this reader to hear their own voice as it would go out. */
  private async startRehearsal(): Promise<void> {
    if (this.rehearsal || this.session) return;
    const turn = ++this.rehearsalTurn;
    const settings = this.settingsService.settings();
    const context = this.devices.makeAudioContext();
    context.resume().catch(() => undefined);
    let stream: MediaStream;
    try {
      stream = await this.devices.openMicrophone({
        deviceId: settings.microphone,
        echoCancellation: settings.echoCancellation,
        noiseSuppression: settings.noiseSuppression,
        autoGainControl: settings.autoGainControl,
      });
    } catch (error) {
      context.close().catch(() => undefined);
      if (turn === this.rehearsalTurn) this.failRehearsal(error instanceof MicrophoneError ? error.trouble : 'failed');
      return;
    }
    const track = stream.getAudioTracks()[0];
    if (turn !== this.rehearsalTurn || this.session || !track) {
      stopStream(stream);
      context.close().catch(() => undefined);
      if (turn === this.rehearsalTurn && !this.session) this.failRehearsal('missing');
      return;
    }
    const source = context.createMediaStreamSource(stream);
    const stage = this.devices.makeRoomStage(context);
    void stage.apply(voiceRoomChainOf(untracked(this.roomSpace)));
    const outlet = this.devices.makeOutlet(context, source, track, stage.input);
    const rehearsal: Rehearsal = { context, stage, stream, source, outlet };
    this.rehearsal = rehearsal;
    this._trouble.set(null);
    track.addEventListener('ended', () => {
      if (this.rehearsal === rehearsal) this.failRehearsal('missing');
    });
    await outlet.apply(voiceChainOf(untracked(this.choice.voice)));
    if (this.rehearsal === rehearsal) await outlet.hear(true);
  }

  private failRehearsal(trouble: VoiceCallTrouble): void {
    this.stopRehearsal();
    this._hearingSelf.set(false);
    this._trouble.set(trouble);
  }

  /** Lets go of the microphone opened out of the call, or of any on its way. */
  private stopRehearsal(): void {
    this.rehearsalTurn++;
    const rehearsal = this.rehearsal;
    this.rehearsal = null;
    if (!rehearsal) return;
    rehearsal.outlet.dispose();
    rehearsal.stage.dispose();
    rehearsal.source.disconnect();
    stopStream(rehearsal.stream);
    rehearsal.context.close().catch(() => undefined);
  }

  /** Follows the seats: this one's role, and the voices of the others to take in or let go. */
  private follow(): void {
    const session = this.session;
    const cursor = PeerCursor.myCursor;
    if (!session || !cursor || this._phase() !== 'in') return;
    this.followOwnRole(session, cursor);
    const wanted = new Map<string, PeerCursor>();
    for (const other of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      if (other === cursor || !other.peerId) continue;
      const seat = voiceSeatOf(other.voice);
      if (seat === 'on' || seat === 'off') wanted.set(other.peerId, other);
    }
    for (const peerId of [...session.receiving.keys()]) {
      if (!wanted.has(peerId)) this.stopReceiving(session, peerId);
    }
    for (const [peerId, other] of wanted) {
      const trackRef = other.voiceTrack;
      if (session.receiving.get(peerId) === trackRef) continue;
      if (session.receiving.has(peerId)) this.stopReceiving(session, peerId);
      session.receiving.set(peerId, trackRef);
      void this.receive(session, peerId, trackRef, other.userId);
    }
  }

  private followOwnRole(session: Session, cursor: PeerCursor): void {
    const next = voiceSeatOnRole(session.seat, cursor.role);
    if (next === 'listen' && session.seat !== 'listen') {
      this._microphoneOn.set(false);
      this._pushing.set(false);
      void this.inTurn(session, async () => {
        this.closeMicrophone(session);
        this.applySending(session);
        await session.transport.stopSending().catch(() => undefined);
        if (this.session === session && cursor.voiceTrack) cursor.voiceTrack = '';
      });
    }
    if (next !== session.seat || cursor.voice !== next) this.writeSeat(session, next);
  }

  /** The link the voices went by was made anew: sends the track again and takes every voice in again. */
  private renew(session: Session): void {
    if (this.session !== session) return;
    for (const peerId of [...session.receiving.keys()]) {
      session.mixer.remove(peerId);
      session.heard.delete(peerId);
    }
    session.receiving.clear();
    void this.inTurn(session, () => this.sendMicrophone(session));
    this.follow();
  }

  private async receive(session: Session, peerId: string, trackRef: string, userId: string): Promise<void> {
    let stream: MediaStream | null;
    try {
      stream = await session.transport.receive(peerId, trackRef);
    } catch {
      stream = null;
    }
    if (this.session !== session || session.receiving.get(peerId) !== trackRef) return;
    if (!stream) {
      session.receiving.delete(peerId);
      return;
    }
    session.mixer.add(peerId, stream, this.gainOf(userId));
  }

  private stopReceiving(session: Session, peerId: string): void {
    session.receiving.delete(peerId);
    session.heard.delete(peerId);
    session.mixer.remove(peerId);
    session.transport.stopReceiving(peerId).catch(() => undefined);
  }

  private noteRoom(room: string): void {
    this.room.set(currentRoom());
    this.notedRoom.set(room);
    writeVoiceCallRoom(room);
  }

  private writeSeat(session: Session, seat: VoiceSeat): void {
    session.seat = seat;
    const cursor = PeerCursor.myCursor;
    if (cursor && cursor.voice !== seat) cursor.voice = seat;
  }

  /**
   * Writes on this seat whom it speaks as in the call: the character the chat speaks as, whose piece
   * is ringed as it speaks, and the name the transcription writes its lines under.
   */
  private writeSpeaking(speakAs: VoiceSpeakAs): void {
    const cursor = PeerCursor.myCursor;
    if (!cursor) return;
    const character = this.chatSpeaker.current()?.identifier ?? '';
    const named = voiceSpeakAsOnSeat(speakAs, character);
    if (cursor.voiceCharacter !== character) cursor.voiceCharacter = character;
    if (cursor.voiceSpeakAs !== named) cursor.voiceSpeakAs = named;
  }

  private gainOf(userId: string): number {
    return voiceGainOf(voicePersonOf(this.settingsService.settings(), userId));
  }

  private applyGain(userId: string): void {
    const session = this.session;
    if (!session) return;
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      if (cursor.userId === userId && session.mixer.has(cursor.peerId))
        session.mixer.setGain(cursor.peerId, this.gainOf(userId));
    }
  }
}

/** The room this seat is in, by the key a room server gives it or else its id; empty in none. */
function currentRoom(): string {
  const context = getPeerContext();
  return context?.isRoom ? (getRoomKey() ?? context.roomId) : '';
}

function sameMembers(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const member of a) if (!b.has(member)) return false;
  return true;
}
