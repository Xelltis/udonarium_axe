import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import {
  ChatPalettePaneComponent,
  type PaletteLinePicked,
} from '@axe/features/chat/chat-palette/chat-palette-pane.component';
import { PaletteDesk } from '@axe/features/chat/chat-palette/palette-desk';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatPalettePaneComponent', () => {
  let fixture: ComponentFixture<ChatPalettePaneComponent>;
  let component: ChatPalettePaneComponent;
  let desk: PaletteDesk;
  let measure: (width: number) => void;
  const made: GameCharacter[] = [];

  const root = () => fixture.nativeElement as HTMLElement;
  const all = <T extends HTMLElement>(selector: string) => [...root().querySelectorAll<T>(selector)];
  const pieces = () => all<HTMLButtonElement>('[data-testid="palette-piece"]');
  const names = () => all('[data-testid="palette-line-name"]').map((name) => name.textContent);

  function piece(name: string, palette: string): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    character.chatPalette!.setPalette(palette);
    made.push(character);
    return character;
  }

  beforeEach(() => {
    const told: ((entries: unknown[]) => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(tell: (entries: unknown[]) => void) {
          told.push(tell);
        }
        observe(): void {}
        disconnect(): void {}
      }
    );
    PeerCursor.createMyCursor();
    TestBed.configureTestingModule({ imports: [ChatPalettePaneComponent], providers: [...TEST_PROVIDERS] });
    desk = TestBed.runInInjectionContext(() => new PaletteDesk());
    fixture = TestBed.createComponent(ChatPalettePaneComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('desk', desk);
    measure = (width) => {
      told[0]([{ contentRect: { width, height: 400 } }]);
      fixture.detectChanges();
    };
  });

  afterEach(() => {
    fixture.destroy();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const character of made.splice(0)) ObjectStore.instance.remove(character);
  });

  it('shows the palette turned to, and turns to another from its face', () => {
    const goblin = piece('ゴブリン', '2d6+3 棍棒');
    const golem = piece('ゴーレム', '2d6+6 岩の拳');
    for (const one of [goblin, golem]) desk.open(one.identifier);
    measure(760);
    expect(component.shown()).toEqual([golem]);

    pieces()[0].click();
    fixture.detectChanges();

    expect(component.shown()).toEqual([goblin]);
    expect(pieces().map((face) => face.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
    expect(root().querySelector('[data-line="0"]')!.textContent).toBe('2d6+3 棍棒');
  });

  it('tells of a line pressed with the piece in whose palette it stands, whichever it is turned to', () => {
    const goblin = piece('ゴブリン', '2d6 攻撃');
    const golem = piece('ゴーレム', '2d6 攻撃');
    for (const one of [goblin, golem]) desk.open(one.identifier);
    desk.sideBySide.set(true);
    measure(760);
    const picked: PaletteLinePicked[] = [];
    component.picked.subscribe((line) => picked.push(line));

    for (const line of all('[data-line="0"]')) line.click();

    expect(picked.map(({ piece: owner, row }) => [owner, row.text])).toEqual([
      [goblin, '2d6 攻撃'],
      [golem, '2d6 攻撃'],
    ]);
  });

  it('stands as many palettes side by side as the pane has room for, each under its name', () => {
    for (const name of ['ゴブリン', 'ゴーレム', '騎士']) desk.open(piece(name, '2d6+3 攻撃').identifier);
    desk.sideBySide.set(true);
    measure(760);
    expect(component.shown()).toHaveLength(3);
    expect(all('[data-testid="palette-piece-name"]').map((name) => name.textContent!.trim())).toEqual([
      'ゴブリン',
      'ゴーレム',
      '騎士',
    ]);

    measure(500);
    expect(component.shown()).toHaveLength(2);
    measure(260);
    expect(component.shown()).toHaveLength(1);
  });

  it('shows the name of a line before its command where the list is narrow, filled in, and the line as written where not', () => {
    const knight = piece('騎士', '//威力=7\n2d6+{威力} 精密射撃 命中\n「行くぞ」');
    desk.open(knight.identifier);
    measure(264);
    expect(names()).toEqual(['精密射撃 命中']);
    expect(root().querySelector('[data-line="1"]')!.textContent).toContain('2d6+7');
    expect(root().querySelector('[data-line="1"]')!.getAttribute('title')).toBe('2d6+{威力} 精密射撃 命中');
    expect(root().querySelector('[data-line="2"]')!.textContent).toBe('「行くぞ」');

    measure(760);
    expect(names()).toEqual([]);
    expect(root().querySelector('[data-line="1"]')!.textContent).toBe('2d6+{威力} 精密射撃 命中');
  });

  it('gives a palette being written the pane to itself, and the others their places back after', () => {
    const goblin = piece('ゴブリン', '2d6 攻撃');
    const golem = piece('ゴーレム', '2d6 攻撃');
    for (const one of [goblin, golem]) desk.open(one.identifier);
    desk.sideBySide.set(true);
    measure(760);
    const told: boolean[] = [];
    component.editing.subscribe((editing) => told.push(editing));

    all<HTMLButtonElement>('[data-action="edit-palette"]')[0].click();
    fixture.detectChanges();
    expect(component.shown()).toEqual([goblin]);

    all<HTMLButtonElement>('[data-action="edit-palette"]')[0].click();
    fixture.detectChanges();
    expect(component.shown()).toEqual([goblin, golem]);
    expect(told).toEqual([true, false]);
  });

  it('marks the piece whose turn it is', () => {
    const goblin = piece('ゴブリン', '2d6 攻撃');
    const golem = piece('ゴーレム', '2d6 攻撃');
    for (const one of [goblin, golem]) desk.open(one.identifier);
    vi.spyOn(TestBed.inject(TurnOrderService), 'currentIdentifier', 'get').mockReturnValue(goblin.identifier);
    measure(760);

    expect(pieces().map((face) => face.querySelector('[data-testid="palette-piece-on-turn"]') !== null)).toEqual([
      true,
      false,
    ]);
  });

  it('says how to get a palette out while none is', () => {
    measure(264);

    expect(root().querySelector('ui-empty-state')).not.toBeNull();
    expect(pieces()).toEqual([]);
  });
});
