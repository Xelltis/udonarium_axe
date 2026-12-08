import {
  featureOffered,
  isServerBehind,
  protocolVersionAfterMismatch,
  SERVER_FEATURE_VERSIONS,
  ServerFeature,
  serverSupports,
} from '@axe/core/network/server/protocol-versions';
import { PROTOCOL_VERSION, SPOKEN_PROTOCOL_VERSIONS } from '@axe/core/network/server/server-protocol';

const FEATURES = Object.keys(SERVER_FEATURE_VERSIONS) as ServerFeature[];

describe('the protocol versions this client speaks with a room server', () => {
  it('speaks the newest first, then only older ones, each once', () => {
    expect(SPOKEN_PROTOCOL_VERSIONS[0]).toBe(PROTOCOL_VERSION);
    for (let i = 1; i < SPOKEN_PROTOCOL_VERSIONS.length; i++) {
      expect(SPOKEN_PROTOCOL_VERSIONS[i]).toBeLessThan(SPOKEN_PROTOCOL_VERSIONS[i - 1]);
    }
  });

  describe('the version said after a refusal for protocol-mismatch', () => {
    const SPOKEN = [9, 8, 7];

    it('is the one the server names, where this client speaks it', () => {
      expect(protocolVersionAfterMismatch([9], 7, SPOKEN)).toBe(7);
      expect(protocolVersionAfterMismatch([9], 8, SPOKEN)).toBe(8);
    });

    it('is a newer one the server names, for a server brought up to date meanwhile', () => {
      expect(protocolVersionAfterMismatch([7], 9, SPOKEN)).toBe(9);
    });

    it('is none where the server names a version this client does not speak, older or newer', () => {
      expect(protocolVersionAfterMismatch([9], 6, SPOKEN)).toBeNull();
      expect(protocolVersionAfterMismatch([9], 10, SPOKEN)).toBeNull();
    });

    it('is never one already refused on the way in', () => {
      expect(protocolVersionAfterMismatch([9, 7], 9, SPOKEN)).toBeNull();
      expect(protocolVersionAfterMismatch([9, 7], 7, SPOKEN)).toBeNull();
    });

    it('goes down the versions spoken in turn where the server named none', () => {
      expect(protocolVersionAfterMismatch([9], null, SPOKEN)).toBe(8);
      expect(protocolVersionAfterMismatch([9, 8], null, SPOKEN)).toBe(7);
      expect(protocolVersionAfterMismatch([9, 8, 7], null, SPOKEN)).toBeNull();
    });

    it('tries the newest first where the server named none to one that came back in at an older version', () => {
      expect(protocolVersionAfterMismatch([7], null, SPOKEN)).toBe(9);
    });

    it('is none with nothing older spoken, as this client speaks now', () => {
      expect(protocolVersionAfterMismatch([PROTOCOL_VERSION], PROTOCOL_VERSION - 1, [PROTOCOL_VERSION])).toBeNull();
      expect(protocolVersionAfterMismatch([PROTOCOL_VERSION], null, [PROTOCOL_VERSION])).toBeNull();
    });
  });

  describe('the features a room server takes', () => {
    it('are every one with no room server, as among peers', () => {
      for (const feature of FEATURES) expect([feature, serverSupports(feature, null)]).toEqual([feature, true]);
    });

    it('are those whose version the server let the seat in at reaches', () => {
      for (const feature of FEATURES) {
        const needed = SERVER_FEATURE_VERSIONS[feature];
        expect([feature, serverSupports(feature, needed - 1)]).toEqual([feature, false]);
        expect([feature, serverSupports(feature, needed)]).toEqual([feature, true]);
        expect([feature, serverSupports(feature, needed + 1)]).toEqual([feature, true]);
      }
    });

    it('leave out the hands of characters and the face-up draw at version 7', () => {
      expect(SERVER_FEATURE_VERSIONS).toMatchObject({ handFaceUpDraw: 8, characterHands: 8 });
      expect(serverSupports('handFaceUpDraw', 7)).toBe(false);
      expect(serverSupports('characterHands', 7)).toBe(false);
    });

    it('leave out the stamps a guest puts on lines at version 7', () => {
      expect(SERVER_FEATURE_VERSIONS.guestReactions).toBe(8);
      expect(serverSupports('guestReactions', 7)).toBe(false);
    });

    it('leave out the limits a room puts on its players at version 7', () => {
      expect(SERVER_FEATURE_VERSIONS.playLimits).toBe(8);
      expect(serverSupports('playLimits', 7)).toBe(false);
    });
  });

  describe('the features offered in a deployment', () => {
    it('are every one among peers, whatever version is at hand', () => {
      for (const feature of FEATURES) {
        expect([feature, featureOffered(feature, 'skyway', null)]).toEqual([feature, true]);
        expect([feature, featureOffered(feature, 'skyway', 1)]).toEqual([feature, true]);
      }
    });

    it('are none on a room server before it has let the seat in, its version not known', () => {
      for (const feature of FEATURES)
        expect([feature, featureOffered(feature, 'server', null)]).toEqual([feature, false]);
    });

    it('are those its version reaches on a room server that let the seat in', () => {
      for (const feature of FEATURES) {
        const needed = SERVER_FEATURE_VERSIONS[feature];
        expect([feature, featureOffered(feature, 'server', needed - 1)]).toEqual([feature, false]);
        expect([feature, featureOffered(feature, 'server', needed)]).toEqual([feature, true]);
      }
    });
  });

  describe('a room server behind this client', () => {
    it('is one that let the seat in at a version older than the newest spoken', () => {
      expect(isServerBehind(7, 8)).toBe(true);
      expect(isServerBehind(8, 8)).toBe(false);
    });

    it('is none with no room server, and none at the version this client speaks now', () => {
      expect(isServerBehind(null)).toBe(false);
      expect(isServerBehind(PROTOCOL_VERSION)).toBe(false);
    });
  });
});
