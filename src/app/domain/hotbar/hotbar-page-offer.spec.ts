import { Hotbar } from '@axe/domain/hotbar/hotbar';
import { emptyHotbarSlotDraft, HotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import {
  hotbarPageFill,
  hotbarPageOfferOf,
  landHotbarPageOffer,
  OFFERED_SLOT_LIMITS,
  OfferedActor,
  readHotbarPageOffer,
} from '@axe/domain/hotbar/hotbar-page-offer';
import { HotbarPayload } from '@axe/domain/hotbar/hotbar-payload';
import { HOTBAR_SLOTS_PER_PAGE } from '@axe/domain/hotbar/hotbar-size';
import { HotbarSlot } from '@axe/domain/hotbar/hotbar-slot';
import { HotbarSlotKind } from '@axe/domain/hotbar/hotbar-slot-kind';

describe('a page of a hotbar handed round the chat', () => {
  let hotbar: Hotbar;

  function draft(kind: HotbarSlotKind, value: string, extra: Partial<HotbarSlotDraft> = {}): HotbarSlotDraft {
    return { ...emptyHotbarSlotDraft(kind), value, ...extra };
  }

  function stepsOf(payload: HotbarPayload) {
    return payload.kind === 'group' ? payload.steps.map(({ page, slotIndex }) => ({ page, slotIndex })) : null;
  }

  /** A page as a reader would read it from a line: written, carried as JSON and read back. */
  function carried(
    page: number,
    actorOf: (slot: HotbarSlot) => OfferedActor | null = () => null
  ): ReturnType<typeof readHotbarPageOffer> {
    return readHotbarPageOffer(JSON.parse(JSON.stringify(hotbarPageOfferOf(hotbar, page, actorOf))));
  }

  beforeEach(() => {
    hotbar = new Hotbar();
    hotbar.initialize();
  });

  describe('handing a page round', () => {
    it('carries every slot of the page, by its place, and no slot of another page', () => {
      hotbar.put(1, 4, draft('chat', '2d6', { label: '攻撃', icon: 'bolt', color: '#ff0000' }));
      hotbar.put(1, 0, draft('effect', '爆炎'));
      hotbar.put(2, 0, draft('chat', 'not on the page'));

      const offer = carried(1)!;

      expect(offer.page).toBe(1);
      expect(offer.slots.map((slot) => [slot.slotIndex, slot.draft.kind, slot.draft.value])).toEqual([
        [0, 'effect', '爆炎'],
        [4, 'chat', '2d6'],
      ]);
      expect(offer.slots[1].draft).toMatchObject({ label: '攻撃', icon: 'bolt', color: '#ff0000' });
      expect(offer.refused).toEqual([]);
    });

    it('is nothing for an empty page', () => {
      hotbar.put(0, 0, draft('chat', 'elsewhere'));

      expect(hotbarPageOfferOf(hotbar, 3, () => null)).toBeNull();
    });

    it('carries who a slot acts as only as it is given, and nobody where it is given none', () => {
      hotbar.put(0, 0, draft('chat', 'named', { characterIdentifier: 'goblin', characterName: '本当の名前' }));
      hotbar.put(0, 1, draft('chat', 'shown', { characterIdentifier: 'hero', characterName: '古い名前' }));

      const offer = carried(0, (slot) =>
        slot.characterIdentifier === 'hero' ? { characterIdentifier: 'hero', characterName: '勇者' } : null
      )!;

      expect(JSON.stringify(hotbarPageOfferOf(hotbar, 0, () => null))).not.toContain('本当の名前');
      expect(offer.slots.map((slot) => [slot.draft.characterIdentifier, slot.draft.characterName])).toEqual([
        ['', ''],
        ['hero', '勇者'],
      ]);
    });

    it('keeps the steps of a group that name a slot of the page, wherever it was moved to, and drops the rest', () => {
      const moved = hotbar.put(0, 1, draft('chat', 'moved here'))!;
      hotbar.put(3, 0, draft('chat', 'on another page'));
      const elsewhere = hotbar.slotAt(3, 0)!;
      hotbar.put(0, 9, {
        ...emptyHotbarSlotDraft('group'),
        payload: {
          kind: 'group',
          steps: [
            { page: 0, slotIndex: 7, slotIdentifier: moved.identifier, delayMs: 0 },
            { page: 3, slotIndex: 0, slotIdentifier: elsewhere.identifier, delayMs: 500 },
          ],
        },
      });

      const group = carried(0)!.slots.find((slot) => slot.slotIndex === 9)!;

      expect(stepsOf(group.draft.payload)).toEqual([{ page: 0, slotIndex: 1 }]);
    });
  });

  describe('reading a page as anyone may have written it', () => {
    function slot(extra: Record<string, unknown> = {}) {
      return { slotIndex: 0, kind: 'chat', value: '1d6', ...extra };
    }

    it('is nothing where it holds no list of slots', () => {
      expect(readHotbarPageOffer(null)).toBeNull();
      expect(readHotbarPageOffer({ slots: 'all' })).toBeNull();
      expect(readHotbarPageOffer([])).toBeNull();
    });

    it('takes no slot of a kind this version does not know, rather than reading it as a line of chat', () => {
      const offer = readHotbarPageOffer({ slots: [slot({ kind: 'deleteRoom', value: ':HP=0' })] })!;

      expect(offer.slots).toEqual([]);
      expect(offer.refused).toEqual([{ slotIndex: 0, reason: 'unknownKind' }]);
    });

    it.each([
      ['no place', { slotIndex: undefined }, null],
      ['a place past the page', { slotIndex: HOTBAR_SLOTS_PER_PAGE }, null],
      ['a place that is no whole number', { slotIndex: 1.5 }, null],
      ['a value that is no text', { value: { html: '<b>' } }, 0],
      ['options that are no object', { payload: '{"mode":"cast"}' }, 0],
    ])('takes no slot with %s', (_, extra, slotIndex) => {
      const offer = readHotbarPageOffer({ slots: [slot(extra)] })!;

      expect(offer.slots).toEqual([]);
      expect(offer.refused).toEqual([{ slotIndex, reason: 'broken' }]);
    });

    it('takes no slot holding more than a slot may', () => {
      const offer = readHotbarPageOffer({
        slots: [
          slot({ value: 'x'.repeat(OFFERED_SLOT_LIMITS.value + 1) }),
          slot({ slotIndex: 1, label: 'x'.repeat(OFFERED_SLOT_LIMITS.text + 1) }),
          slot({ slotIndex: 2, payload: { name: 'x'.repeat(OFFERED_SLOT_LIMITS.payload) } }),
        ],
      })!;

      expect(offer.refused.map((refused) => refused.reason)).toEqual(['tooLarge', 'tooLarge', 'tooLarge']);
    });

    it('takes the first of two slots in one place', () => {
      const offer = readHotbarPageOffer({ slots: [slot({ value: 'first' }), slot({ value: 'second' })] })!;

      expect(offer.slots.map((held) => held.draft.value)).toEqual(['first']);
      expect(offer.refused).toEqual([{ slotIndex: 0, reason: 'twice' }]);
    });

    it('reads no more entries than a page has places, and says there were more', () => {
      const slots = Array.from({ length: 500 }, (_, at) => slot({ slotIndex: at % HOTBAR_SLOTS_PER_PAGE }));

      const offer = readHotbarPageOffer({ slots })!;

      expect(offer.slots).toHaveLength(HOTBAR_SLOTS_PER_PAGE);
      expect(offer.refused).toEqual([{ slotIndex: null, reason: 'overflow' }]);
    });

    it('reads the options of a slot as its kind has them, holding values to their bounds', () => {
      const offer = readHotbarPageOffer({
        slots: [slot({ kind: 'range', payload: { opacity: 900, pitch: -500, later: 'ignored' } })],
      })!;

      expect(offer.slots[0].draft.payload).toMatchObject({ kind: 'range', opacity: 100, pitch: -90 });
      expect(offer.slots[0].draft.payload).not.toHaveProperty('later');
    });

    it('reads a page it cannot place as no page, and still reads its slots', () => {
      expect(readHotbarPageOffer({ page: 99, slots: [slot()] })).toMatchObject({
        page: null,
        slots: [{ slotIndex: 0 }],
      });
    });
  });

  describe('landing a page on the bar', () => {
    it('points the steps of a group at the slots of the page it lands on, leaving out a step with no slot to run', () => {
      const offer = readHotbarPageOffer({
        page: 0,
        slots: [
          { slotIndex: 2, kind: 'chat', value: 'a' },
          { slotIndex: 3, kind: 'group', payload: { steps: [] } },
          {
            slotIndex: 5,
            kind: 'group',
            payload: {
              steps: [
                { page: 0, slotIndex: 2, slotIdentifier: 'theirs', delayMs: 0 },
                { page: 0, slotIndex: 3, delayMs: 0 },
                { page: 0, slotIndex: 8, delayMs: 0 },
              ],
            },
          },
        ],
      })!;

      const landed = landHotbarPageOffer(offer, 4, () => true);
      const group = landed.find((slot) => slot.slotIndex === 5)!.draft.payload;

      expect(group).toEqual({ kind: 'group', steps: [{ page: 4, slotIndex: 2, slotIdentifier: '', delayMs: 0 }] });
    });

    it('keeps who a slot acts as only where the reader may, and has the rest act as whoever the reader speaks as', () => {
      const offer = readHotbarPageOffer({
        slots: [
          { slotIndex: 0, kind: 'chat', value: 'mine', characterIdentifier: 'mine', characterName: '自分' },
          { slotIndex: 1, kind: 'chat', value: 'theirs', characterIdentifier: 'theirs', characterName: '他人' },
        ],
      })!;

      const landed = landHotbarPageOffer(offer, 0, (held) => held.characterIdentifier === 'mine');

      expect(landed.map((slot) => [slot.draft.characterIdentifier, slot.draft.characterName])).toEqual([
        ['mine', '自分'],
        ['', ''],
      ]);
    });

    it('replaces the page it lands on alone, and can be put back as it stood', () => {
      hotbar.put(1, 0, draft('chat', 'kept on its page'));
      hotbar.put(2, 0, draft('chat', 'replaced'));
      hotbar.put(2, 6, draft('chat', 'replaced as well'));

      const put = hotbar.replacePage(2, [{ slotIndex: 3, draft: draft('effect', '氷雪') }]);

      expect(put).toBe(1);
      expect(hotbar.slotsOn(2).map((slot) => [slot.slotNo, slot.argument])).toEqual([[3, '氷雪']]);
      expect(hotbar.slotAt(1, 0)?.argument).toBe('kept on its page');
      expect(hotbar.hasDisplaced).toBe(true);

      hotbar.restoreDisplaced();

      expect(hotbar.slotsOn(2).map((slot) => [slot.slotNo, slot.argument])).toEqual([
        [0, 'replaced'],
        [6, 'replaced as well'],
      ]);
    });

    it('puts back what the reader built, not what an earlier page put there', () => {
      hotbar.put(0, 0, draft('chat', 'built'));
      hotbar.replacePage(0, [{ slotIndex: 0, draft: draft('chat', 'first taken') }]);
      hotbar.replacePage(0, [{ slotIndex: 0, draft: draft('chat', 'second taken') }]);

      hotbar.restoreDisplaced();

      expect(hotbar.slotAt(0, 0)?.argument).toBe('built');
    });

    it('tells how full each page is', () => {
      hotbar.put(0, 0, draft('chat', 'a'));
      hotbar.put(0, 1, draft('chat', 'b'));
      hotbar.put(3, 9, draft('chat', 'c'));

      expect(hotbarPageFill(hotbar)).toEqual([2, 0, 0, 1, 0]);
      expect(hotbarPageFill(null)).toEqual([0, 0, 0, 0, 0]);
    });
  });
});
