import {
  landsOnPiece,
  opensDetailOnDoubleClick,
  type PieceDoubleClick,
} from '@axe/features/character/game-character/piece-double-click';

describe('opensDetailOnDoubleClick()', () => {
  const plain: PieceDoubleClick = { pressedBy: 'mouse', withKey: false, onPiece: true, moved: false, picking: false };

  it('opens on a plain double click of a mouse or a pen on the piece itself', () => {
    expect(opensDetailOnDoubleClick(plain)).toBe(true);
    expect(opensDetailOnDoubleClick({ ...plain, pressedBy: 'pen' })).toBe(true);
  });

  it('does not open on a finger’s double tap, nor where no press was seen', () => {
    expect(opensDetailOnDoubleClick({ ...plain, pressedBy: 'touch' })).toBe(false);
    expect(opensDetailOnDoubleClick({ ...plain, pressedBy: '' })).toBe(false);
  });

  it('does not open with a key held, off the piece, after a drag, or while presses pick targets', () => {
    expect(opensDetailOnDoubleClick({ ...plain, withKey: true })).toBe(false);
    expect(opensDetailOnDoubleClick({ ...plain, onPiece: false })).toBe(false);
    expect(opensDetailOnDoubleClick({ ...plain, moved: true })).toBe(false);
    expect(opensDetailOnDoubleClick({ ...plain, picking: true })).toBe(false);
  });
});

describe('landsOnPiece()', () => {
  function pieceBox(): HTMLElement {
    const box = document.createElement('div');
    box.innerHTML = `
      <div data-part="pedestal">
        <div data-hud-box></div>
        <div class="rotate-grab" data-testid="ring"></div>
      </div>
      <img data-part="picture" alt="" />
      <div data-testid="label"><span data-testid="bar">HP</span><button type="button">buffs</button></div>
      <div data-hud-control><span data-testid="part-row">頭</span></div>`;
    return box;
  }

  const at = (box: HTMLElement, selector: string) => box.querySelector(selector)!;

  it('lands on the picture, the pedestal and the box the canvas hands a press to', () => {
    const box = pieceBox();

    expect(landsOnPiece(at(box, '[data-hud-box]'), box)).toBe(true);
    expect(landsOnPiece(at(box, '[data-part="picture"]'), box)).toBe(true);
    expect(landsOnPiece(box, box)).toBe(true);
  });

  it('does not land on a handle, a control or a label hung over the piece', () => {
    const box = pieceBox();

    expect(landsOnPiece(at(box, '[data-testid="ring"]'), box)).toBe(false);
    expect(landsOnPiece(at(box, 'button'), box)).toBe(false);
    expect(landsOnPiece(at(box, '[data-testid="part-row"]'), box)).toBe(false);
    expect(landsOnPiece(at(box, '[data-testid="bar"]'), box)).toBe(false);
  });

  it('does not land on anything outside the piece, nor with no piece drawn', () => {
    const box = pieceBox();
    const elsewhere = document.createElement('div');
    elsewhere.setAttribute('data-part', 'pedestal');

    expect(landsOnPiece(elsewhere, box)).toBe(false);
    expect(landsOnPiece(at(box, '[data-hud-box]'), null)).toBe(false);
    expect(landsOnPiece(null, box)).toBe(false);
  });
});
