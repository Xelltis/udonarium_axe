import type { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import {
  buildTurnBarRoundMenu,
  buildTurnBarSideMenu,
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
