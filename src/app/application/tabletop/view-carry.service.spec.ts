import { TestBed } from '@angular/core/testing';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { GroundBrushService } from '@axe/application/tabletop/ground-brush.service';
import { HeldPieceService } from '@axe/application/tabletop/held-piece.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { ThirdPersonService } from '@axe/application/tabletop/third-person.service';
import { ViewCarryService } from '@axe/application/tabletop/view-carry.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { GameCharacter } from '@axe/domain/character/game-character';
import { CONCEALED_LOCATION } from '@axe/domain/tabletop/board-switch/concealed-place';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('ViewCarryService', () => {
  let carry: ViewCarryService;
  let pieces: GameCharacter[];

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockReturnValue(true);
    carry = TestBed.inject(ViewCarryService);
    pieces = [];
  });

  afterEach(() => {
    setNetworkIsolated(false);
    TestBed.inject(GroundBrushService).active.set(false);
    for (const piece of pieces) piece.destroy();
    vi.restoreAllMocks();
  });

  function pieceAt(place = 'table'): GameCharacter {
    const piece = GameCharacter.create('コマ', 1, '');
    piece.setLocation(place);
    pieces.push(piece);
    return piece;
  }

  it('carries the view to a piece on the table the reader can see', () => {
    const piece = pieceAt();

    expect(carry.pieceToCarryTo(piece.identifier)).toBe(piece);
    expect(carry.mayCarryOff()).toBe(true);
  });

  it('carries it to no piece the reader cannot see, none off the table or put out of sight, and nothing unknown', () => {
    const hidden = pieceAt();
    vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation((piece) => piece !== hidden);

    expect(carry.pieceToCarryTo(hidden.identifier)).toBeNull();
    expect(carry.pieceToCarryTo(pieceAt('common').identifier)).toBeNull();
    expect(carry.pieceToCarryTo(pieceAt(CONCEALED_LOCATION).identifier)).toBeNull();
    expect(carry.pieceToCarryTo('no-such-piece')).toBeNull();
  });

  it('carries it nowhere while a recording is played back here or the screen is an overlay for streaming', () => {
    const piece = pieceAt();

    setNetworkIsolated(true);
    expect(carry.pieceToCarryTo(piece.identifier)).toBeNull();
    expect(carry.mayCarryOff()).toBe(false);
    setNetworkIsolated(false);
    vi.spyOn(TestBed.inject(OverlayModeService), 'active').mockReturnValue(true);
    expect(carry.pieceToCarryTo(piece.identifier)).toBeNull();
    expect(carry.mayCarryOff()).toBe(false);
  });

  it('carries it nowhere while the reader is in the middle of something on the table', () => {
    const piece = pieceAt();
    const busyWith: (() => void)[] = [
      () => vi.spyOn(TestBed.inject(HeldPieceService), 'held').mockReturnValue({} as never),
      () => vi.spyOn(TestBed.inject(MovePlannerService), 'isPlanning').mockReturnValue(true),
      () => vi.spyOn(TestBed.inject(EffectTargetingService), 'isPicking').mockReturnValue(true),
      () => TestBed.inject(GroundBrushService).active.set(true),
      () => vi.spyOn(TestBed.inject(FirstPersonService), 'showing').mockReturnValue(true),
      () => vi.spyOn(TestBed.inject(ThirdPersonService), 'following').mockReturnValue(true),
    ];

    for (const [index, begin] of busyWith.entries()) {
      begin();
      expect(carry.pieceToCarryTo(piece.identifier), `busy ${index}`).toBeNull();
      expect(carry.mayCarryOff(), `busy ${index}`).toBe(false);
      vi.restoreAllMocks();
      vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockReturnValue(true);
      TestBed.inject(GroundBrushService).active.set(false);
      expect(carry.pieceToCarryTo(piece.identifier), `free after ${index}`).toBe(piece);
      expect(carry.mayCarryOff(), `free after ${index}`).toBe(true);
    }
  });
});
