import { TestBed } from '@angular/core/testing';
import { PieceQuickActionsPort, PieceQuickActionsService } from '@axe/application/tabletop/piece-quick-actions.service';
import { GameCharacter } from '@axe/domain/character/game-character';

describe('PieceQuickActionsService', () => {
  let service: PieceQuickActionsService;
  let piece: GameCharacter;
  const at = { x: 1, y: 2, z: 0 };

  function port(): PieceQuickActionsPort & { run: ReturnType<typeof vi.fn<PieceQuickActionsPort['run']>> } {
    return { offered: () => ['detail', 'target'], run: vi.fn<PieceQuickActionsPort['run']>() };
  }

  beforeEach(() => {
    service = TestBed.inject(PieceQuickActionsService);
    piece = GameCharacter.create('勇者', 1, '');
  });

  afterEach(() => piece.destroy());

  it('offers nothing, and does nothing, while nobody owns the pieces’ menu', () => {
    expect(service.offered(piece)).toEqual([]);
    expect(() => service.run(piece, 'detail', at)).not.toThrow();
  });

  it('asks the owner of the menu what is offered, and has it do what is picked', () => {
    const owner = port();
    service.provide(owner);

    expect(service.offered(piece)).toEqual(['detail', 'target']);
    service.run(piece, 'target', at);

    expect(owner.run).toHaveBeenCalledWith(piece, 'target', at);
  });

  it('goes back to offering nothing once the owner is taken back, unless another has come since', () => {
    const first = port();
    const second = port();
    const takeBackFirst = service.provide(first);
    service.provide(second);

    takeBackFirst();
    service.run(piece, 'detail', at);
    expect(second.run).toHaveBeenCalledOnce();

    service.provide(first)();
    expect(service.offered(piece)).toEqual([]);
  });
});
