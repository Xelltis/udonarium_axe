import { type ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import {
  buildTurnBarFaceMenu,
  buildTurnBarRoundMenu,
  buildTurnBarSideMenu,
  type FaceMenuDoes,
  type FaceTurn,
  type RoundSettings,
  type RoundSettingWrites,
} from '@axe/features/widgets/turn-bar/turn-bar-context-menu';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const t = createSyncTranslate('ja');

function names(actions: readonly ContextMenuAction[] | undefined): string[] {
  return (actions ?? []).map((action) => action.name).filter((name) => name);
}

describe('buildTurnBarSideMenu', () => {
  const free = { first: true, earlier: true, later: true };

  it('puts the side first, one place earlier or later, and opens the round settings', () => {
    expect(
      names(
        buildTurnBarSideMenu(
          free,
          () => undefined,
          () => undefined,
          t
        )
      )
    ).toEqual(['先攻にする', '1つ先へ', '1つ後へ', '部屋設定の戦闘を開く']);
  });

  it('moves the side the way pressed', () => {
    const moved: string[] = [];
    for (const action of buildTurnBarSideMenu(
      free,
      (way) => moved.push(way),
      () => undefined,
      t
    ))
      action.action?.();

    expect(moved).toEqual(['first', 'earlier', 'later']);
  });

  it('cannot press a way the side cannot go', () => {
    const last = buildTurnBarSideMenu(
      { first: true, earlier: true, later: false },
      () => undefined,
      () => undefined,
      t
    );

    expect(last.map((action) => action.enabled)).toEqual([true, true, false, true, undefined]);
  });

  it('opens the round settings', () => {
    const open = vi.fn();
    buildTurnBarSideMenu(free, () => undefined, open, t).at(-1)!.action!();

    expect(open).toHaveBeenCalledOnce();
  });
});

describe('buildTurnBarRoundMenu', () => {
  function writes(): RoundSettingWrites & { readonly done: string[] } {
    const done: string[] = [];
    return {
      done,
      mode: (mode) => done.push(`mode:${mode}`),
      phaseMode: (mode) => done.push(`phase:${mode}`),
      skipsUnassigned: (skips) => done.push(`skip:${skips}`),
      openRoundSettings: () => done.push('open'),
    };
  }
  const bySides: RoundSettings = { mode: 'faction', phaseMode: 'free', skipsUnassigned: false };

  it('offers how the round is taken alone where it goes one piece at a time', () => {
    const menu = buildTurnBarRoundMenu({ ...bySides, mode: 'initiative' }, writes(), t);

    expect(names(menu)).toEqual(['進行のしかた', '部屋設定の戦闘を開く']);
    expect(names(menu[0].subActions)).toEqual(['◉ 1 体ずつ（並び順どおり）', '○ 陣営ごと（フェイズ制）']);
  });

  it('offers how a side moves and whether pieces on no party sit out, taken side by side', () => {
    const menu = buildTurnBarRoundMenu(bySides, writes(), t);

    expect(names(menu)).toEqual([
      '進行のしかた',
      'フェイズ内の順番',
      '☐ パーティに入っていないコマは行動しない',
      '部屋設定の戦闘を開く',
    ]);
    expect(names(menu[0].subActions)).toEqual(['○ 1 体ずつ（並び順どおり）', '◉ 陣営ごと（フェイズ制）']);
    expect(names(menu[1].subActions)).toEqual(['◉ 自由（誰から動いてもよい）', '○ 並び順どおり']);
  });

  it('writes what is chosen', () => {
    const to = writes();
    const menu = buildTurnBarRoundMenu({ ...bySides, skipsUnassigned: true }, to, t);
    menu[0].subActions![0].action!();
    menu[1].subActions![1].action!();
    menu[2].action!();
    menu.at(-1)!.action!();

    expect(to.done).toEqual(['mode:initiative', 'phase:initiative', 'skip:false', 'open']);
    expect(menu[2].name).toBe('☑ パーティに入っていないコマは行動しない');
  });
});

describe('buildTurnBarFaceMenu', () => {
  const waiting: FaceTurn = {
    inRound: true,
    isNow: false,
    isActed: false,
    isHeld: false,
    mayActOut: true,
    mayUnact: false,
    mayHold: true,
    mayInterrupt: false,
  };
  const piece: ContextMenuAction[] = [
    { name: 'ターゲット', action: () => undefined },
    ContextMenuSeparator,
    { name: '詳細を表示', action: () => undefined },
  ];

  function does(done: string[] = [], mayChange = true): FaceMenuDoes {
    return {
      setCurrent: () => done.push('setCurrent'),
      actOut: () => done.push('actOut'),
      unact: () => done.push('unact'),
      hold: () => done.push('hold'),
      interrupt: () => done.push('interrupt'),
      openRoundSettings: mayChange ? () => done.push('openRoundSettings') : undefined,
    };
  }

  const pressable = (actions: readonly ContextMenuAction[]) =>
    actions.filter((action) => action.name && action.enabled !== false).map((action) => action.name);

  it('gives the turn, has the piece act out or wait and opens the round settings, then lists what the piece offers', () => {
    const menu = buildTurnBarFaceMenu(waiting, does(), t, piece);

    expect(names(menu)).toEqual([
      'この手番にする',
      '行動済みにする',
      '待機させる',
      '部屋設定の戦闘を開く',
      'ターゲット',
      '詳細を表示',
    ]);
    expect(menu[4]).toBe(ContextMenuSeparator);
    expect(menu.slice(5)).toEqual(piece);
    expect(pressable(menu)).toEqual(names(menu));
  });

  it('does what each entry says', () => {
    const done: string[] = [];
    const acting = buildTurnBarFaceMenu(waiting, does(done), t);
    const after = buildTurnBarFaceMenu({ ...waiting, isActed: true, isHeld: true }, does(done), t);
    for (const action of [...acting, ...after.slice(1, 3)]) action.action?.();

    expect(done).toEqual(['setCurrent', 'actOut', 'hold', 'openRoundSettings', 'unact', 'interrupt']);
  });

  it('marks a piece that has had its turn as not having had it, and has one waiting step in', () => {
    const menu = buildTurnBarFaceMenu(
      { ...waiting, isActed: true, isHeld: true, mayActOut: false, mayUnact: true, mayHold: false, mayInterrupt: true },
      does(),
      t
    );

    expect(names(menu).slice(0, 3)).toEqual(['この手番にする', '行動済みを外す', '割り込む']);
    expect(pressable(menu).slice(0, 3)).toEqual(['この手番にする', '行動済みを外す', '割り込む']);
  });

  it('has the piece up act out rather than be marked as not having acted, and cannot give it the turn it has', () => {
    const menu = buildTurnBarFaceMenu({ ...waiting, isNow: true, isActed: true }, does(), t);

    expect(names(menu).slice(0, 2)).toEqual(['この手番にする', '行動済みにする']);
    expect(pressable(menu)).not.toContain('この手番にする');
  });

  it('shows what cannot be done but cannot press it', () => {
    const menu = buildTurnBarFaceMenu({ ...waiting, mayActOut: false, mayHold: false }, does(), t);

    expect(pressable(menu)).toEqual(['この手番にする', '部屋設定の戦闘を開く']);
    const unacting = buildTurnBarFaceMenu({ ...waiting, isActed: true, isHeld: true }, does(), t);
    expect(pressable(unacting)).toEqual(['この手番にする', '部屋設定の戦闘を開く']);
  });

  it('offers neither acting out nor waiting outside a round, but the turn all the same', () => {
    expect(names(buildTurnBarFaceMenu({ ...waiting, inRound: false }, does(), t))).toEqual([
      'この手番にする',
      '部屋設定の戦闘を開く',
    ]);
  });

  it('offers a reader who may not take the turn for the piece the settings where they may change them, and what the piece offers', () => {
    expect(names(buildTurnBarFaceMenu(null, does(), t, piece))).toEqual([
      '部屋設定の戦闘を開く',
      'ターゲット',
      '詳細を表示',
    ]);
    expect(buildTurnBarFaceMenu(null, does([], false), t, piece)).toEqual(piece);
    expect(buildTurnBarFaceMenu(waiting, does(), t).at(-1)?.name).toBe('部屋設定の戦闘を開く');
  });
});
