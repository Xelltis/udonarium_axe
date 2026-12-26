import { PeerContext } from '@axe/core/network/peer-context';
import errors from '@axe/core/network/server/contract/errors.json';
import events from '@axe/core/network/server/contract/events.json';
import http from '@axe/core/network/server/contract/http.json';
import limits from '@axe/core/network/server/contract/limits.json';
import lww from '@axe/core/network/server/contract/lww.json';
import messages from '@axe/core/network/server/contract/messages.json';
import source from '@axe/core/network/server/contract/source.json';
import * as protocol from '@axe/core/network/server/server-protocol';
import {
  ACCOUNT_USER_ID_PREFIX,
  activeMessage,
  assetTokenRequest,
  authMessage,
  AUTHORITY_ONLY_EVENTS,
  AUTHORITY_PEER_ID,
  AuthorityEvent,
  ERROR_CODES,
  EXPEL_REJECT_REASONS,
  helloMessage,
  inviteRequest,
  isRollRejectReason,
  MAX_REPORT_REASON_LENGTH,
  PROTOCOL_VERSION,
  readAssetUploadPolicy,
  readIceServers,
  readReportResponse,
  readRoom,
  readRoomAssetList,
  readRoomList,
  readServerMessage,
  readUploadTicket,
  readVoiceRefusal,
  REPORT_TARGETS,
  ReportRequest,
  ReportTarget,
  RETRYABLE_ERROR_CODES,
  ROLE_REJECT_REASONS,
  ROLL_REJECT_REASONS,
  seenRequest,
  transcriptionRequest,
} from '@axe/core/network/server/server-protocol';
import { isNewerVersion } from '@axe/core/sync/object-version';
import * as MessagePack from '@axe/core/util/message-pack';

describe('the room server protocol, held to the server’s fixtures', () => {
  it.each(['hello', 'helloWithPassword', 'helloLoggedIn'] as const)(
    'makes the peer id of %s from its user id as the server checks it',
    async (name) => {
      const { peerId, userId } = messages.client[name];

      const made = await PeerContext.createRoom(userId, 'XyZ', 'any room', '');

      expect(made.peerId.slice(0, 6)).toBe(peerId.slice(0, 6));
    }
  );

  it('speaks the version of the contract it was copied from', () => {
    expect(PROTOCOL_VERSION).toBe(source.protocolVersion);
  });

  it('knows the events only the server sends, and every reason it refuses with', () => {
    expect([...AUTHORITY_ONLY_EVENTS]).toEqual(events.authorityOnly);
    expect([...ROLE_REJECT_REASONS]).toEqual(events.roleRejectReasons);
    expect([...EXPEL_REJECT_REASONS]).toEqual(events.expelRejectReasons);
    expect([...ROLL_REJECT_REASONS]).toEqual(events.rollRejectReasons);
    expect(isRollRejectReason(events.rollRejected.reason)).toBe(true);
    expect(isRollRejectReason('lost')).toBe(false);
  });

  it('keeps the limits the server keeps', () => {
    const kept = protocol as unknown as Record<string, unknown>;
    for (const [name, value] of Object.entries(limits).filter(([key]) => key !== 'description')) {
      expect([name, kept[name]]).toEqual([name, value]);
    }
  });

  it('reads the room list and the asset list as the server answers them', () => {
    expect(readRoomList(http.roomList)).toEqual(http.roomList.rooms);
    expect(readRoom(http.room)).toEqual(http.room.room);
    expect(readRoom({ room: { ...http.room.room, members: '2' } })).toBeNull();
    expect(readRoom(http.roomList)).toBeNull();
    expect(readRoomAssetList(http.roomAssetList)).toEqual(http.roomAssetList.assets);
    expect(readRoomAssetList({ assets: [{ ...http.roomAssetList.assets[0], size: '1' }] })).toBeNull();
    expect(readRoomAssetList({ rooms: [] })).toBeNull();
    expect(readRoomAssetList(null)).toBeNull();
  });

  it('sends a report in the shape the server takes, and reads the id it answers with', () => {
    const sent: ReportRequest = {
      target: http.reportRequest.target as ReportTarget,
      assetId: http.reportRequest.assetId,
      reason: http.reportRequest.reason,
    };

    expect(sent).toEqual(http.reportRequest);
    expect(REPORT_TARGETS).toContain(sent.target);
    expect(sent.reason.length).toBeLessThanOrEqual(MAX_REPORT_REASON_LENGTH);
    expect(readReportResponse(http.reportResponse)).toEqual(http.reportResponse);
    expect(readReportResponse({ id: 3 })).toBeNull();
    expect(readReportResponse({ id: '' })).toBeNull();
    expect(readReportResponse(null)).toBeNull();
  });

  it('reads the role the room keeps, and a welcome or asset token without it, as for a seat not logged in', () => {
    const { keptRole: _kept, ...withoutKept } = messages.server.welcome;
    const { keptRole: _tokenKept, ...tokenWithoutKept } = messages.server.assetToken;

    expect(readServerMessage(messages.server.welcome)).toMatchObject({ keptRole: 'pl' });
    expect(readServerMessage(messages.server.assetToken)).toMatchObject({ keptRole: 'pl' });
    expect(readServerMessage(messages.server.assetTokenWatching)).toMatchObject({ role: 'guest', keptRole: 'pl' });
    expect(readServerMessage(withoutKept)).toEqual(withoutKept);
    expect(readServerMessage(tokenWithoutKept)).toEqual(tokenWithoutKept);
    expect(readServerMessage({ ...messages.server.welcome, keptRole: 'king' })).toBeNull();
    expect(readServerMessage({ ...messages.server.assetToken, keptRole: 'king' })).toBeNull();
  });

  it('reads an error with or without the protocol version the server speaks, but not with one that is no number', () => {
    const { protocolVersion: _version, ...withoutVersion } = messages.server.error;

    expect(readServerMessage(messages.server.error)).toEqual(messages.server.error);
    expect(readServerMessage(withoutVersion)).toEqual(withoutVersion);
    expect(readServerMessage({ ...messages.server.error, protocolVersion: '6' })).toBeNull();
  });

  it('reads how a server with a limit on its requests takes big pictures and sounds, and the ticket for one', () => {
    const { upload } = http.uploadTicket;

    expect(readServerMessage(messages.server.welcomeWithUpload)).toEqual(messages.server.welcomeWithUpload);
    expect(readAssetUploadPolicy(messages.server.welcomeWithUpload.assetUpload)).toEqual({
      maxPutBytes: 4_000_000,
      directUpload: true,
    });
    expect(readAssetUploadPolicy(undefined)).toBeNull();
    expect(readAssetUploadPolicy({ maxPutBytes: '4', directUpload: true })).toBeNull();
    expect(readUploadTicket(http.uploadTicket)).toEqual(http.uploadTicket);
    expect(readUploadTicket({ ...http.uploadTicket, upload: { ...upload, method: 'POST' } })).toBeNull();
    expect(readUploadTicket({ ...http.uploadTicket, upload: { ...upload, headers: { a: 1 } } })).toBeNull();
    expect(readUploadTicket({ ...http.uploadTicket, upload: { ...upload, expiresAt: '1' } })).toBeNull();
    expect(readUploadTicket({ ticket: 'x' })).toBeNull();
    expect(readUploadTicket(null)).toBeNull();
  });

  it('knows every reason the server closes for, and which of them are worth retrying', () => {
    expect([...ERROR_CODES].sort()).toEqual(errors.errors.map((error) => error.code).sort());
    expect([...RETRYABLE_ERROR_CODES].sort()).toEqual(
      errors.errors
        .filter((error) => error.retry)
        .map((error) => error.code)
        .sort()
    );
  });

  it('reads every error the server sends', () => {
    for (const error of errors.errors) {
      expect(readServerMessage(error.message)).toEqual(error.message);
    }
  });

  it('reads from a refusal for protocol-mismatch the version the server speaks, which a hello may be said at again', () => {
    const mismatch = errors.errors.find((error) => error.code === 'protocol-mismatch');

    expect(readServerMessage(mismatch?.message)).toEqual({
      type: 'error',
      code: 'protocol-mismatch',
      protocolVersion: expect.any(Number),
    });
  });

  it('says hello as the server expects: plain, with a password, and logged in with an invitation', () => {
    const { hello, helloWithPassword, helloLoggedIn } = messages.client;

    expect(helloMessage(hello.peerId, hello.userId)).toEqual(hello);
    expect(
      helloMessage(helloWithPassword.peerId, helloWithPassword.userId, { password: helloWithPassword.password })
    ).toEqual(helloWithPassword);
    expect(
      helloMessage(helloLoggedIn.peerId, helloLoggedIn.userId, {
        accessToken: helloLoggedIn.accessToken,
        invite: helloLoggedIn.invite,
      })
    ).toEqual(helloLoggedIn);
  });

  it('says how long the page went unused, and that it was used, as the server expects', () => {
    const { helloLeftAlone, active } = messages.client;

    expect(helloMessage(helloLeftAlone.peerId, helloLeftAlone.userId, { idleMs: helloLeftAlone.idleMs })).toEqual(
      helloLeftAlone
    );
    expect(helloMessage('p', 'u', { idleMs: -5 }).idleMs).toBe(0);
    expect(activeMessage()).toEqual(active);
  });

  it('leaves out of a hello whatever is empty', () => {
    expect(helloMessage('p', 'u', { password: '', accessToken: '', invite: '' })).toEqual({
      type: 'hello',
      protocolVersion: PROTOCOL_VERSION,
      peerId: 'p',
      userId: 'u',
    });
  });

  it('says hello at the version given, and at the newest when none is', () => {
    expect(helloMessage('p', 'u', { protocolVersion: PROTOCOL_VERSION - 1 }).protocolVersion).toBe(
      PROTOCOL_VERSION - 1
    );
    expect(helloMessage('p', 'u').protocolVersion).toBe(PROTOCOL_VERSION);
  });

  it('asks for an invitation as the server expects', () => {
    expect(inviteRequest(messages.client.inviteRequest.role as 'pl')).toEqual(messages.client.inviteRequest);
  });

  it('hands over a fresh access token as the server expects', () => {
    expect(authMessage(messages.client.auth.accessToken)).toEqual(messages.client.auth);
  });

  it('asks for a fresh asset token as the server expects', () => {
    expect(assetTokenRequest()).toEqual(messages.client.assetToken);
  });

  it('asks when the others were last heard from as the server expects, and reads the answer', () => {
    const { seen } = messages.server;
    const [member] = seen.members;

    expect(seenRequest()).toEqual(messages.client.seen);
    expect(readServerMessage(seen)).toEqual(seen);
    expect(readServerMessage({ ...seen, members: [] })).toEqual({ ...seen, members: [] });
    expect(readServerMessage({ ...seen, serverTime: '1' })).toBeNull();
    expect(readServerMessage({ ...seen, members: {} })).toBeNull();
    expect(readServerMessage({ ...seen, members: [{ ...member, heardAt: null }] })).toBeNull();
    expect(readServerMessage({ ...seen, members: [{ heardAt: member!.heardAt }] })).toBeNull();
  });

  it('reads no welcome without the asset token, and no asset token without its end', () => {
    const { assetToken: _token, ...welcome } = messages.server.welcome;
    const { expiresAt: _end, ...assetToken } = messages.server.assetToken;

    expect(readServerMessage(welcome)).toBeNull();
    expect(readServerMessage(assetToken)).toBeNull();
  });

  it('knows how the user id of somebody logged in begins', () => {
    expect(messages.client.helloLoggedIn.userId.startsWith(ACCOUNT_USER_ID_PREFIX)).toBe(true);
    expect(messages.server.join.member.userId.startsWith(ACCOUNT_USER_ID_PREFIX)).toBe(true);
  });

  it('names the events with the server as the server does', () => {
    expect(messages.client.roleRequest.events[0].eventName).toBe(AuthorityEvent.ROLE_REQUEST);
    expect(messages.server.authoritative.events[0].eventName).toBe(AuthorityEvent.AUTHORITATIVE);
    expect(messages.server.withdraw.events[0].eventName).toBe(AuthorityEvent.WITHDRAW);
  });

  it('reads every message the server sends, after a round trip through MessagePack', () => {
    for (const message of Object.values(messages.server)) {
      expect(readServerMessage(MessagePack.decode(MessagePack.encode(message)))).toEqual(message);
    }
  });

  it('turns the room’s transcription on and off as the server takes it, leaving out a tab not chosen', () => {
    expect(transcriptionRequest(true, 'VoiceTab', 'ja')).toEqual(messages.client.transcriptionOn);
    expect(transcriptionRequest(false)).toEqual(messages.client.transcriptionOff);
    expect(transcriptionRequest(true, '', 'ja')).toEqual({ type: 'transcription', on: true, language: 'ja' });
  });

  it('reads the ICE servers the voice routes answer with, and turns away anything else', () => {
    expect(readIceServers(http.voiceIceServers)).toEqual(http.voiceIceServers.iceServers);
    expect(readIceServers(http.voiceIceServersStunOnly)).toEqual(http.voiceIceServersStunOnly.iceServers);
    expect(readIceServers({ iceServers: [{ urls: 'stun:stun.example' }] })).toBeNull();
    expect(readIceServers({ iceServers: [{ urls: ['turn:turn.example'], credential: 1 }] })).toBeNull();
    expect(readIceServers(http.voiceRefusal)).toBeNull();
  });

  it('reads the code a voice route refused with, and nothing from an answer that is no refusal', () => {
    expect(readVoiceRefusal(http.voiceRefusal)).toBe('not-a-player');
    expect(readVoiceRefusal(http.speechRefusal)).toBe('transcription-off');
    expect(readVoiceRefusal(http.voiceSessionNew)).toBeNull();
    expect(readVoiceRefusal(null)).toBeNull();
  });

  it('turns away a voice call without its key, and a transcription it cannot read', () => {
    const { welcomeWithVoice, assetTokenWithVoice, transcription, voice } = messages.server;
    for (const value of [
      { ...welcomeWithVoice, voice: { expiresAt: 1 } },
      { ...voice, voice: { expiresAt: 1 } },
      { ...voice, voice: { ...voice.voice, transcription: { on: false, tab: 1, language: 'ja' } } },
      {
        ...welcomeWithVoice,
        voice: { ...welcomeWithVoice.voice, transcription: { on: 'yes', tab: '', language: 'ja' } },
      },
      { ...assetTokenWithVoice, voice: { token: 1, expiresAt: 1 } },
      { ...transcription, on: undefined },
      { ...transcription, tab: null },
      { ...transcription, stopped: 'tired' },
      { ...transcription, refused: 'no' },
    ]) {
      expect(readServerMessage(value)).toBeNull();
    }
  });

  it('names the authority as the server does', () => {
    expect(messages.server.welcome.authorityPeerId).toBe(AUTHORITY_PEER_ID);
  });

  it('turns away shapes no server message has', () => {
    const { welcome, join, invite } = messages.server;
    for (const value of [
      null,
      'hello',
      [],
      { type: 'bogus' },
      { type: 'leave' },
      { type: 'data', from: 'x' },
      { ...welcome, role: 'owner' },
      { ...join, member: { ...join.member, role: undefined } },
      { ...invite, role: 'owner' },
      { ...invite, invite: 1 },
    ]) {
      expect(readServerMessage(value)).toBeNull();
    }
  });

  it('reads a room list and turns away anything else', () => {
    const rooms = [{ roomKey: 'k'.repeat(32), roomId: 'Ab3', name: '卓', hasPassword: false, members: 2 }];

    expect(readRoomList({ rooms })).toEqual(rooms);
    expect(readRoomList({ rooms: [{ roomKey: 1 }] })).toBeNull();
    expect(readRoomList(null)).toBeNull();
  });

  it('reads the mark on a room its reader may delete, and turns away a mark that is not true or false', () => {
    const room = { roomKey: 'k'.repeat(32), roomId: 'Ab3', name: '卓', hasPassword: false, members: 2 };

    expect(readRoomList({ rooms: [{ ...room, deletable: true }] })).toEqual([{ ...room, deletable: true }]);
    expect(readRoomList({ rooms: [{ ...room, deletable: 'yes' }] })).toBeNull();
  });

  it('decides which copy of an object wins as the server does', () => {
    for (const testCase of lww.cases) {
      if (testCase.deleted) continue;
      const stored = testCase.stored;
      const accepted = stored === null || isNewerVersion(testCase.incoming, stored.majorVersion + stored.minorVersion);

      expect(accepted, testCase.name).toBe(testCase.verdict === 'accept');
    }
  });
});
