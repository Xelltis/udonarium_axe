import { hotbarDeedName, hotbarDeedNote, type HotbarSlotDeed } from '@axe/application/hotbar/hotbar-slot-name';
import { encodeRangeShapeField } from '@axe/domain/data/range-shape-field';
import { defaultHotbarPayload, type HotbarPayload } from '@axe/domain/hotbar/hotbar-payload';
import { HOTBAR_SLOT_KINDS, type HotbarSlotKind } from '@axe/domain/hotbar/hotbar-slot-kind';

describe('what a slot of the hotbar is called by what it does', () => {
  const t = (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key);
  const deed = (kind: HotbarSlotKind, payload: Partial<HotbarPayload> = {}, argument = '', label = '') =>
    ({ kind, argument, label, payload: { ...defaultHotbarPayload(kind), ...payload } }) as HotbarSlotDeed;

  it('names a slot that points at nothing with a name by its deed, as the turn it gives or the panel it opens', () => {
    expect(hotbarDeedName(deed('turn', { action: 'prev' } as Partial<HotbarPayload>), t)).toBe(
      'feature.hotbar.deed.turn.prev'
    );
    expect(hotbarDeedName(deed('panel', { panel: 'sheet' } as Partial<HotbarPayload>), t)).toBe(
      'feature.hotbar.panelName.sheet'
    );
    expect(hotbarDeedName(deed('focus'), t)).toBe('feature.hotbar.deed.focus');
  });

  it('names a range by the name it was given, or else by its shape, and never by how it is written down', () => {
    expect(hotbarDeedName(deed('range', { name: '炎の壁' } as Partial<HotbarPayload>, 'CIRCLE'), t)).toBe('炎の壁');
    expect(hotbarDeedName(deed('range', {}, 'CIRCLE'), t)).toBe('feature.tabletop.action.rangeShapeCircle');
    const drawn = (name: string) => {
      const shape = { name, cellPattern: '1', gridType: 'square', gridColor: '', rangeColor: '', isRotatable: true };
      return encodeRangeShapeField({ ...shape, gridType: 'square' });
    };
    expect(hotbarDeedName(deed('range', {}, drawn('十字')), t)).toBe('十字');
    expect(hotbarDeedName(deed('range', {}, drawn('')), t)).toBe('feature.hotbar.note.range');
  });

  it('leaves what is called by what it holds to that', () => {
    for (const kind of ['chat', 'effect', 'sound', 'cutIn', 'scene', 'menu', 'prefill'] as const) {
      expect(hotbarDeedName(deed(kind), t), kind).toBe('');
    }
  });

  it('says what a line rolls beside its name, how many a group runs, and what sort of thing any other is', () => {
    expect(hotbarDeedNote(deed('chat', {}, '2d6+8 命中'), t)).toBe('2d6+8');
    expect(hotbarDeedNote(deed('group', { steps: [{}, {}] } as Partial<HotbarPayload>), t)).toBe(
      'feature.hotbar.note.group {"count":2}'
    );
    for (const kind of HOTBAR_SLOT_KINDS) {
      if (kind !== 'chat') expect(hotbarDeedNote(deed(kind), t), kind).toContain(`feature.hotbar.note.${kind}`);
    }
  });
});
