import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HotbarCarryService, type HotbarTaker } from '@axe/application/hotbar/hotbar-carry.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { type PaletteRow, paletteRowsOf } from '@axe/domain/chat/palette-rows';
import { PaletteLineCarryDirective } from '@axe/features/chat/chat-palette/palette-line-carry.directive';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

@Component({
  template: `<button [paletteLineCarry]="row" [paletteLineCarry.piece]="piece" (click)="pressed = pressed + 1">
    命中
  </button>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PaletteLineCarryDirective],
})
class LineComponent {
  row: PaletteRow = paletteRowsOf(['2d6+7 命中'])[0];
  piece: GameCharacter | null = null;
  pressed = 0;
}

describe('PaletteLineCarryDirective', () => {
  let fixture: ComponentFixture<LineComponent>;
  let piece: GameCharacter;
  let taker: { [name in keyof HotbarTaker]: ReturnType<typeof vi.fn<HotbarTaker[name]>> };

  const line = () => (fixture.nativeElement as HTMLElement).querySelector('button')!;
  const point = (type: string, x: number, more: PointerEventInit = {}) =>
    line().dispatchEvent(new PointerEvent(type, { button: 0, clientX: x, clientY: 0, pointerType: 'mouse', ...more }));

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [LineComponent], providers: [...TEST_PROVIDERS] });
    vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(true);
    taker = { over: vi.fn(), drop: vi.fn(() => true), done: vi.fn() };
    TestBed.inject(HotbarCarryService).standBy(taker);
    piece = GameCharacter.create('レオン', 1, '');
    fixture = TestBed.createComponent(LineComponent);
    fixture.componentInstance.piece = piece;
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    piece.destroy();
    vi.restoreAllMocks();
  });

  it('carries a line pulled off to the bar, said as its piece, and presses nothing as it is let go of', () => {
    point('pointerdown', 0);
    point('pointermove', 40);
    point('pointermove', 90);
    point('pointerup', 90);
    line().click();

    const [carried, x] = taker.over.mock.calls[1];
    expect([carried.name, carried.draft.value, carried.draft.characterIdentifier, x]).toEqual([
      '命中',
      '2d6+7 命中',
      piece.identifier,
      90,
    ]);
    expect(taker.drop).toHaveBeenCalledOnce();
    expect(fixture.componentInstance.pressed).toBe(0);

    point('pointerdown', 0);
    point('pointerup', 0);
    line().click();
    expect(fixture.componentInstance.pressed).toBe(1);
  });

  it('leaves a press that hardly moves, and a finger, which scrolls the list, to the line', () => {
    point('pointerdown', 0);
    point('pointermove', 1);
    point('pointerup', 1);
    point('pointerdown', 0, { pointerType: 'touch' });
    point('pointermove', 90, { pointerType: 'touch' });

    expect(taker.over).not.toHaveBeenCalled();
  });

  it('gives up what is carried on Escape, which goes no further, and as the browser takes the pointer', () => {
    const heard = vi.fn();
    document.body.addEventListener('keydown', heard);
    point('pointerdown', 0);
    point('pointermove', 40);
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(escape);
    document.body.removeEventListener('keydown', heard);
    point('pointerup', 90);

    expect(escape.defaultPrevented).toBe(true);
    expect(heard).not.toHaveBeenCalled();
    expect(taker.drop).not.toHaveBeenCalled();

    point('pointerdown', 0);
    point('pointermove', 40);
    point('pointercancel', 40);
    expect(taker.done).toHaveBeenCalledTimes(2);
  });

  it('takes hold of no line the bar has no use for, nor for a reader who may not change the table', () => {
    fixture.destroy();
    fixture = TestBed.createComponent(LineComponent);
    fixture.componentInstance.row = paletteRowsOf(['◆武器'])[0];
    fixture.detectChanges();
    point('pointerdown', 0);
    point('pointermove', 40);
    expect(taker.over).not.toHaveBeenCalled();

    vi.mocked(TestBed.inject(RolePermissionService).canEditTabletop).mockReturnValue(false);
    fixture.destroy();
    fixture = TestBed.createComponent(LineComponent);
    fixture.detectChanges();
    point('pointerdown', 0);
    point('pointermove', 40);
    expect(taker.over).not.toHaveBeenCalled();
  });
});
