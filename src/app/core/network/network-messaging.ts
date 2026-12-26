import { EventChannel } from '@axe/core/event/event-channel';
import { Logger } from '@axe/core/logging/logger';
import { Network } from '@axe/core/network/network';
import { isNetworkIsolated } from '@axe/core/network/network-isolation';
import { AUTHORITY_ONLY_EVENTS } from '@axe/core/network/server/server-protocol';

export interface EventContext<T = unknown> {
  sendFrom: string;
  eventName: string;
  data: T;
}

export interface NetworkMessage<T = unknown> {
  eventName: string;
  data: T;
  sendFrom: string;
  isSendFromSelf: boolean;
  /**
   * Whether this is a send of this device heard back from its own send queue, as every broadcast
   * is, rather than one from a peer or one dispatched here alone.
   */
  isEcho?: boolean;
}

export const networkMessage$ = new EventChannel<NetworkMessage>();

/**
 * Sends an event to one peer, or to the whole room when sendTo is omitted, with the next send.
 *
 * A broadcast also reaches this device's own networkMessage$. While the network is isolated the
 * event is dispatched locally only, and one addressed to another peer is dropped.
 */
export function networkSend(eventName: string, data: unknown, sendTo?: string): void {
  if (isNetworkIsolated()) {
    if (sendTo == null || sendTo === Network.peerId) localDispatch(eventName, data);
    return;
  }
  const context: EventContext = {
    eventName,
    data,
    sendFrom: Network.peerId,
  };
  Network.instance.send(context, sendTo);
}

/**
 * Broadcasts like networkSend, but only the latest message under the key goes out.
 *
 * A message under the same key that is still waiting in the queue is replaced; one that has
 * already been taken for sending is left alone, and this one follows it.
 */
export function networkSendLatest(eventName: string, data: unknown, key: string): void {
  if (isNetworkIsolated()) {
    localDispatch(eventName, data);
    return;
  }
  const context: EventContext = {
    eventName,
    data,
    sendFrom: Network.peerId,
  };
  Network.instance.send(context, undefined, key);
}

/**
 * Delivers an event on networkMessage$ on this device only, at once, and schedules a render tick.
 *
 * sendFrom defaults to this device, so listeners see the event as sent from self.
 */
export function localDispatch(eventName: string, data: unknown, sendFrom?: string): void {
  const from = sendFrom ?? Network.peerId;
  networkMessage$.emit({
    eventName,
    data,
    sendFrom: from,
    isSendFromSelf: from === Network.peerId,
  });
  scheduleAngularTick();
}

let _tickScheduled = false;
let _tick: (() => void) | null = null;

/** Sets the callback run once per microtask after messages arrive, so the zoneless app re-renders. */
export function setNetworkTick(tick: (() => void) | null): void {
  _tick = tick;
}

function scheduleAngularTick(): void {
  if (_tickScheduled || !_tick) return;
  _tickScheduled = true;
  queueMicrotask(() => {
    _tickScheduled = false;
    _tick?.();
  });
}

/**
 * The event a seat tells itself once the objects have first synced since its network opened: what
 * it asked its peers for has come in or been given up, or it has had nothing to ask for a while.
 * What is better left until the table is there, as asking for pictures and sounds is, waits for it.
 */
export const FIRST_SYNC_SETTLED = 'FIRST_SYNC_SETTLED';

/**
 * The event a seat tells itself when it could not get back into the lobby it was dropped from and
 * goes on trying: its room may meanwhile be missing from the list others see.
 */
export const LOBBY_ADRIFT = 'LOBBY_ADRIFT';

/**
 * The event a seat tells itself as a peer says that it keeps no link with this seat, with the peer it is as
 * its data: `{ peerId }`.
 */
export const LINK_REFUSED = 'LINK_REFUSED';

/**
 * The event a seat tells itself as the room server tells of the room's transcription, with the
 * `TranscriptionNews` as its data: the room server's word on it, and whether its admin took it away.
 */
export const TRANSCRIPTION_CHANGED = 'TRANSCRIPTION_CHANGED';

/**
 * The event a seat tells itself as the room server's admin takes the room's voice call away, or lets
 * it back, with whether it was taken away as its data; whether the room carries it now is read from
 * `Network.carriesVoice`.
 */
export const VOICE_CHANGED = 'VOICE_CHANGED';

/**
 * The events this device tells only itself, which no peer may send it. A peer's OPEN_NETWORK or
 * PEER_RECONNECT would pass for this device's own network; its UPDATE_FILE_RESOURE,
 * UPDATE_AUDIO_RESOURE or UPDATE_MODEL_RESOURE would hand in bytes under a picture's, sound's or
 * model's name that no transfer brought; its VN_MODE would turn this screen to novel mode; its
 * FIRST_SYNC_SETTLED would pass for this device's own objects having synced; its LOBBY_ADRIFT would
 * say this seat is out of the lobby when it is not; its LINK_REFUSED would speak for the other peers of the
 * room, and have this seat leave it; its SEAT_IDLE would show this seat as let out of its room;
 * its TRANSCRIPTION_CHANGED would tell of a transcription the room server never turned on or off; its
 * VOICE_CHANGED would take this seat out of a call the room server never stopped.
 */
export const LOCAL_ONLY_EVENTS: ReadonlySet<string> = new Set([
  'OPEN_NETWORK',
  'CLOSE_NETWORK',
  'CONNECT_PEER',
  'DISCONNECT_PEER',
  'PEER_RECONNECT',
  'NETWORK_ERROR',
  LOBBY_ADRIFT,
  LINK_REFUSED,
  'SERVER_ROLE_CHANGED',
  'SEAT_IDLE',
  TRANSCRIPTION_CHANGED,
  VOICE_CHANGED,
  'UPDATE_FILE_RESOURE',
  'UPDATE_AUDIO_RESOURE',
  'UPDATE_MODEL_RESOURE',
  'LOCAL_OBJECT_UPDATED',
  'VN_MODE',
  FIRST_SYNC_SETTLED,
]);

/** Whether an event is the room server's alone to send. */
function isAuthoritysAlone(eventName: string): boolean {
  return AUTHORITY_ONLY_EVENTS.includes(eventName);
}

/**
 * Delivers events received from the network on networkMessage$, each as a message from its sender.
 *
 * An event only the room server may send, whose word outranks any version, is dropped unless the
 * room server itself sent it: another seat, or any seat with SkyWay, could send one by that name.
 * An event this device only tells itself is dropped from anybody, and every event of a peer this seat keeps
 * no link with (`Network.refusesPeer`), handed on by another. With `own` set the events are
 * this device's own, handed back to it as they went out, and are its own though its peer has come
 * to be called otherwise since they were sent, as when its connection opens or gives up, and are
 * marked as heard back (`isEcho`).
 *
 * A listener that throws on an event is logged with the event's name. The other listeners still
 * hear that event, and the events after it are delivered in order.
 */
export function receiveEvents(events: EventContext[], own = false): void {
  for (const ctx of events) {
    if (LOCAL_ONLY_EVENTS.has(ctx.eventName)) {
      Logger.warn(
        '[NetworkMessaging]',
        `${ctx.eventName} from <${ctx.sendFrom}>, which only this device sends, dropped`
      );
      continue;
    }
    if (isAuthoritysAlone(ctx.eventName) && !isFromAuthority(ctx.sendFrom)) {
      Logger.warn('[NetworkMessaging]', `${ctx.eventName} from <${ctx.sendFrom}>, not the room server, dropped`);
      continue;
    }
    if (!own && Network.instance.refusesPeer(ctx.sendFrom)) continue;
    networkMessage$.emitEach(
      {
        eventName: ctx.eventName,
        data: ctx.data,
        sendFrom: ctx.sendFrom,
        isSendFromSelf: own || ctx.sendFrom === Network.peerId,
        isEcho: own,
      },
      (error) => Logger.error(`[NetworkMessaging] ${ctx.eventName} from <${ctx.sendFrom}> threw in a listener`, error)
    );
  }
  scheduleAngularTick();
}

function isFromAuthority(sendFrom: string): boolean {
  const authority = Network.authorityPeerId;
  return authority != null && sendFrom === authority;
}

let _initialized = false;

/**
 * Wires the network's connection callbacks to networkMessage$.
 *
 * Open, close, peer and error callbacks become local events such as CONNECT_PEER, and received
 * data becomes messages from its sender. Only the first call does anything.
 */
export function initializeNetworkMessaging(): void {
  if (_initialized) return;
  _initialized = true;

  const callback = Network.instance.callback;

  callback.onOpen = (peer) => {
    localDispatch('OPEN_NETWORK', { peerId: peer.peerId });
  };

  callback.onClose = (peer) => {
    localDispatch('CLOSE_NETWORK', { peerId: peer.peerId });
  };

  callback.onConnect = (peer) => {
    Logger.debug('[NetworkMessaging]', `<${peer.peerId}> connect <DataConnection>`);
    localDispatch('CONNECT_PEER', { peerId: peer.peerId });
  };

  callback.onDisconnect = (peer) => {
    Logger.debug('[NetworkMessaging]', `<${peer.peerId}> disconnect <DataConnection>`);
    localDispatch('DISCONNECT_PEER', { peerId: peer.peerId });
  };

  callback.onRefused = (peer) => {
    localDispatch(LINK_REFUSED, { peerId: peer.peerId });
  };

  callback.onRoleChange = (role) => {
    localDispatch('SERVER_ROLE_CHANGED', { role });
  };

  callback.onIdle = (state) => {
    localDispatch('SEAT_IDLE', { state });
  };

  callback.onLobbyAdrift = () => {
    localDispatch(LOBBY_ADRIFT, null);
  };

  callback.onTranscription = (news) => {
    localDispatch(TRANSCRIPTION_CHANGED, news);
  };

  callback.onVoiceChange = (withdrawn) => {
    localDispatch(VOICE_CHANGED, withdrawn);
  };

  callback.onReconnect = (peer, state) => {
    Logger.debug('[NetworkMessaging]', `<${peer.peerId}> reconnect <${state}>`);
    localDispatch('PEER_RECONNECT', { peerId: peer.peerId, state });
  };

  callback.onData = (_peer, data, own) => receiveEvents(data as EventContext[], own);

  callback.onError = (peer, errorType, errorMessage, errorObject) => {
    Logger.debug('[NetworkMessaging]', `<${peer.peerId}> ${errorMessage}`);
    localDispatch('NETWORK_ERROR', {
      peerId: peer.peerId,
      errorType,
      errorMessage,
      errorObject,
    });
  };
}
