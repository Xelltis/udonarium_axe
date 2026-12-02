import {
  CHAT_OFFER_FORM,
  CHAT_OFFER_KINDS,
  chatOfferShown,
  MAX_CHAT_OFFER_LENGTH,
  mayHandRound,
  mayTakeOffer,
  readChatOffer,
  writeChatOffer,
} from '@axe/domain/chat/chat-offer';
import { ASSIGNABLE_PEER_ROLES, PeerRole } from '@axe/domain/peer/peer-role';

describe('a setting handed round the chat', () => {
  describe('who may hand it round and who may take it', () => {
    it('lets no guest hand any kind round', () => {
      for (const kind of CHAT_OFFER_KINDS) expect(mayHandRound(kind, PeerRole.Guest)).toBe(false);
    });

    it('lets a player and the game master hand every kind round', () => {
      for (const kind of CHAT_OFFER_KINDS) {
        expect(mayHandRound(kind, PeerRole.Player)).toBe(true);
        expect(mayHandRound(kind, PeerRole.GameMaster)).toBe(true);
      }
    });

    it('lets a guest take an arrangement of windows but not a page of a hotbar, which a guest has no bar for', () => {
      expect(mayTakeOffer('panelLayout', PeerRole.Guest)).toBe(true);
      expect(mayTakeOffer('hotbarPage', PeerRole.Guest)).toBe(false);
    });

    it('lets every other role take every kind', () => {
      for (const kind of CHAT_OFFER_KINDS) {
        for (const role of ASSIGNABLE_PEER_ROLES.filter((held) => held !== PeerRole.Guest)) {
          expect(mayTakeOffer(kind, role)).toBe(true);
        }
      }
    });
  });

  describe('the text a line carries', () => {
    it('reads back the kind and the body it was written with', () => {
      const text = writeChatOffer('hotbarPage', { page: 2, slots: [], later: 'kept' })!;

      expect(readChatOffer(text)).toEqual({
        ok: true,
        kind: 'hotbarPage',
        body: { page: 2, slots: [], later: 'kept' },
      });
    });

    it('is not written where it would be longer than a line may carry', () => {
      expect(writeChatOffer('hotbarPage', { text: 'x'.repeat(MAX_CHAT_OFFER_LENGTH) })).toBeNull();
    });

    it('is not read where it is longer than a line may carry, before anything is parsed', () => {
      const parse = vi.spyOn(JSON, 'parse');

      expect(readChatOffer(' '.repeat(MAX_CHAT_OFFER_LENGTH + 1))).toEqual({ ok: false, reason: 'tooLarge' });
      expect(parse).not.toHaveBeenCalled();
      parse.mockRestore();
    });

    it.each([
      ['not JSON', '{kind'],
      ['a list', '[]'],
      ['nothing', 'null'],
      ['an object with no form', JSON.stringify({ kind: 'hotbarPage', body: {} })],
      ['a form that is no whole number', JSON.stringify({ kind: 'hotbarPage', form: '1', body: {} })],
    ])('is unreadable where it is %s', (_, raw) => {
      expect(readChatOffer(raw)).toEqual({ ok: false, reason: 'unreadable' });
    });

    it('names a kind this version does not know as such', () => {
      expect(readChatOffer(JSON.stringify({ kind: 'macroBook', form: 1, body: {} }))).toEqual({
        ok: false,
        reason: 'unknownKind',
      });
    });

    it('is not read in a later form, whose meaning may have moved', () => {
      expect(readChatOffer(JSON.stringify({ kind: 'panelLayout', form: CHAT_OFFER_FORM + 1, body: {} }))).toEqual({
        ok: false,
        reason: 'laterForm',
      });
    });
  });

  describe('what a line offers the reader to look at', () => {
    const page = writeChatOffer('hotbarPage', { page: 0, slots: [] });
    const layout = writeChatOffer('panelLayout', { name: 'A', frames: [] });

    it('is nothing on a line that hands nothing round', () => {
      expect(chatOfferShown(undefined, 'pl', PeerRole.Player)).toBeNull();
      expect(chatOfferShown('', 'pl', PeerRole.Player)).toBeNull();
    });

    it('is the kind handed round, for a reader who may take it', () => {
      expect(chatOfferShown(page, 'pl', PeerRole.Player)).toBe('hotbarPage');
      expect(chatOfferShown(layout, 'gm', PeerRole.Guest)).toBe('panelLayout');
    });

    it('is nothing for a reader who may not take it', () => {
      expect(chatOfferShown(page, 'pl', PeerRole.Guest)).toBeNull();
    });

    it('is nothing on a line said by a guest, who may hand nothing round', () => {
      expect(chatOfferShown(layout, 'guest', PeerRole.Player)).toBeNull();
    });

    it('reads a line from a room that never recorded its speaker as a player said it', () => {
      expect(chatOfferShown(layout, '', PeerRole.Player)).toBe('panelLayout');
    });

    it('is unreadable for what cannot be read, so the reader is told why rather than shown nothing', () => {
      expect(chatOfferShown('{', 'pl', PeerRole.Player)).toBe('unreadable');
      expect(chatOfferShown(JSON.stringify({ kind: 'macroBook', form: 1 }), 'pl', PeerRole.Guest)).toBe('unreadable');
    });
  });
});
