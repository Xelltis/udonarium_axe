import { buildPartContextMenu } from '@axe/features/character/game-character/part-context-menu';
import { createSyncTranslate } from '@axe/testing/transloco-testing';
import { describe, expect, it, vi } from 'vitest';

const t = createSyncTranslate('ja');

describe('buildPartContextMenu()', () => {
  it('offers to make a piece a part of each one it stands on', () => {
    const attach = vi.fn();
    const entries = buildPartContextMenu(
      {
        body: null,
        bodies: [
          { id: 'dragon', name: 'ドラゴン' },
          { id: 'golem', name: 'ゴーレム' },
        ],
      },
      { attach, detach: vi.fn() },
      t
    );

    expect(entries.map((entry) => entry.name)).toEqual(['ドラゴン の部位にする', 'ゴーレム の部位にする']);
    (entries[1] as { action: () => void }).action();
    expect(attach).toHaveBeenCalledWith('golem');
  });

  it('offers to take a part off its body, and nothing else', () => {
    const detach = vi.fn();
    const entries = buildPartContextMenu(
      { body: 'ドラゴン', bodies: [{ id: 'golem', name: 'ゴーレム' }] },
      { attach: vi.fn(), detach },
      t
    );

    expect(entries.map((entry) => entry.name)).toEqual(['ドラゴン の部位から外す']);
    (entries[0] as { action: () => void }).action();
    expect(detach).toHaveBeenCalled();
  });

  it('offers no taking off to a reader who may not change the table', () => {
    expect(buildPartContextMenu({ body: 'ドラゴン', bodies: [] }, { attach: vi.fn() }, t)).toEqual([]);
  });

  it('offers nothing for a piece standing on no other', () => {
    expect(buildPartContextMenu({ body: null, bodies: [] }, { attach: vi.fn(), detach: vi.fn() }, t)).toEqual([]);
  });

  it('leads with the panel the parts are set in, for a piece that may have parts and for a part of one alike', () => {
    const setUp = vi.fn();
    const callbacks = { attach: vi.fn(), detach: vi.fn(), setUp };
    const alone = buildPartContextMenu({ body: null, bodies: [{ id: 'golem', name: 'ゴーレム' }] }, callbacks, t);
    const part = buildPartContextMenu({ body: 'ドラゴン', bodies: [] }, callbacks, t);

    expect(alone.map((entry) => entry.name)).toEqual(['部位…', 'ゴーレム の部位にする']);
    expect(part.map((entry) => entry.name)).toEqual(['部位…', 'ドラゴン の部位から外す']);
    alone[0].action!();
    expect(setUp).toHaveBeenCalledOnce();
  });

  it('offers to work on how the parts look, to a part and to a body with parts, for whoever may change the table', () => {
    const editLook = vi.fn();
    const callbacks = { attach: vi.fn(), detach: vi.fn(), editLook };
    const names = (model: Parameters<typeof buildPartContextMenu>[0]) =>
      buildPartContextMenu(model, callbacks, t).map((entry) => entry.name);

    expect(names({ body: 'ドラゴン', bodies: [], canEditLook: true })).toEqual([
      'ドラゴン の部位から外す',
      '部位の見た目を編集',
    ]);
    expect(names({ body: null, bodies: [], hasParts: true, canEditLook: true })).toEqual(['部位の見た目を編集']);
    expect(names({ body: null, bodies: [], hasParts: false, canEditLook: true })).toEqual([]);
    expect(names({ body: 'ドラゴン', bodies: [], canEditLook: false })).toEqual(['ドラゴン の部位から外す']);
  });

  describe('how the parts take their turns', () => {
    const setPartTurns = vi.fn();
    const names = (model: Parameters<typeof buildPartContextMenu>[0]) =>
      buildPartContextMenu(model, { attach: vi.fn(), detach: vi.fn(), setPartTurns }, t).map((entry) => entry.name);

    it('offers both ways to a body and to its part alike, the one taken marked', () => {
      const together = { turns: 'together', heldBack: false } as const;

      expect(names({ body: null, bodies: [], hasParts: true, partTurns: together })).toEqual([
        '☑ 部位の手番: 本体と同時',
        '☐ 部位の手番: 部位ごと',
      ]);
      expect(names({ body: 'ドラゴン', bodies: [], partTurns: { turns: 'own', heldBack: false } })).toEqual([
        'ドラゴン の部位から外す',
        '☐ 部位の手番: 本体と同時',
        '☑ 部位の手番: 部位ごと',
      ]);
    });

    it('says the parts act with the body while somebody runs a version that knows nothing of their own turns', () => {
      expect(names({ body: null, bodies: [], hasParts: true, partTurns: { turns: 'own', heldBack: true } })).toEqual([
        '☐ 部位の手番: 本体と同時',
        '☑ 部位の手番: 部位ごと（古い版の人がいるため、本体と同時に動きます）',
      ]);
    });

    it('sets the way chosen', () => {
      const entries = buildPartContextMenu(
        { body: null, bodies: [], hasParts: true, partTurns: { turns: 'together', heldBack: false } },
        { attach: vi.fn(), setPartTurns },
        t
      );

      (entries[1] as { action: () => void }).action();

      expect(setPartTurns).toHaveBeenCalledWith('own');
    });

    it('offers neither to a piece with no parts, nor to a reader who may not set it', () => {
      expect(
        names({ body: null, bodies: [], hasParts: false, partTurns: { turns: 'together', heldBack: false } })
      ).toEqual([]);
      expect(names({ body: null, bodies: [], hasParts: true, partTurns: null })).toEqual([]);
    });
  });
});
