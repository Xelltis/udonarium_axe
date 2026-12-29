import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement, DataElementType } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { HandheldJoinService } from '@axe/features/handheld/handheld-join.service';
import { HandheldPiecesComponent } from '@axe/features/handheld/handheld-pieces/handheld-pieces.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HandheldPiecesComponent', () => {
  const isInTouch = signal(true);

  function pieceOf(owner: string, name: string, hp: number): { piece: GameCharacter; element: DataElement } {
    const piece = GameCharacter.create(name, 1, '');
    piece.owner = owner;
    const element = DataElement.create('気力', 20, {
      type: DataElementType.NUMBER_RESOURCE,
      currentValue: String(hp),
    });
    piece.detailDataElement!.appendChild(element);
    return { piece, element };
  }

  beforeEach(() => {
    isInTouch.set(true);
    TestBed.configureTestingModule({
      imports: [HandheldPiecesComponent],
      providers: [...TEST_PROVIDERS, { provide: HandheldJoinService, useValue: { isInTouch } }],
    });
    PeerCursor.createMyCursor().userId = 'me';
  });

  const drawn = () => {
    const fixture = TestBed.createComponent(HandheldPiecesComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const row = () => root.querySelector('[data-name="気力"]')!;
    return {
      root,
      now: () => row().querySelector('[data-testid="handheld-now"]')!.textContent,
      press: (id: string) => {
        (row().querySelector(`[data-testid="${id}"]`) ?? root.querySelector(`[data-testid="${id}"]`))!.dispatchEvent(
          new Event('click')
        );
        fixture.detectChanges();
      },
    };
  };

  it('shows the pieces of whoever holds it and no others, and changes a number by as much as was chosen', () => {
    pieceOf('somebody else', 'ノアのコマ', 5);
    const { element } = pieceOf('me', '三島', 12);
    const { root, now, press } = drawn();
    expect(root.querySelector('[data-testid="handheld-piece"]')!.textContent).toContain('三島');
    expect(root.querySelector('[data-testid="handheld-piece-choice"]')).toBeNull();
    press('handheld-less');
    expect([now(), Number(element.currentValue)]).toEqual(['11', 11]);
    press('handheld-step-5');
    press('handheld-more');
    expect(now()).toBe('16');
  });

  it('shows a number as it was pressed while it is out of touch, and leaves the piece alone', () => {
    const { element } = pieceOf('me', '三島', 12);
    isInTouch.set(false);
    const { now, press } = drawn();
    press('handheld-less');
    expect([now(), Number(element.currentValue)]).toEqual(['11', 12]);
  });

  it('shows what the parts of a piece live by under the piece, each by the name of its part', () => {
    const { piece } = pieceOf('me', '竜', 12);
    const { piece: head } = pieceOf('', '頭', 7);
    vi.spyOn(TestBed.inject(PieceLinksService), 'followedPartsOf').mockImplementation((body) =>
      body === piece ? [head] : []
    );
    const names = [...drawn().root.querySelectorAll('[data-testid="handheld-number"]')].map((row) =>
      row.getAttribute('data-name')
    );
    expect(names).toEqual(expect.arrayContaining(['気力', '頭 気力']));
  });

  it('says so where nobody has given them a piece', () => {
    expect(ObjectStore.instance.getObjects(GameCharacter)).toEqual([]);
    expect(drawn().root.querySelector('[data-testid="handheld-no-piece"]')).not.toBeNull();
  });
});
