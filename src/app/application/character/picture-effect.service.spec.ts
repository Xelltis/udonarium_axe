import { TestBed } from '@angular/core/testing';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PICTURE_EFFECT_PRESETS } from '@axe/domain/character/picture-effect';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { keepPlayersToOwnPieces, pieceHeldBy, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';

describe('PictureEffectService', () => {
  const originalCursor = PeerCursor.myCursor;
  let effects: PictureEffectService;

  function beSeat(role: PeerRole, userId = 'me'): void {
    PeerCursor.myCursor = { role, userId, identifier: 'seat' } as PeerCursor;
  }

  function pieceOwnedBy(owner: string, name = '見張り'): GameCharacter {
    const piece = GameCharacter.create(name, 1, '');
    piece.owner = owner;
    return piece;
  }

  beforeEach(() => {
    effects = TestBed.inject(PictureEffectService);
  });

  afterEach(() => {
    PeerCursor.myCursor = originalCursor;
    for (const piece of ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)) piece.destroy();
    ObjectStore.instance.clearDeleteHistory();
  });

  it('lets the game master lay a state on any piece, change it and take it off', () => {
    beSeat(PeerRole.GameMaster);
    const piece = pieceOwnedBy('someone');

    effects.applyPreset(piece, 'poison');
    expect(piece.pictureEffects).toBe('blink:flash/green');

    effects.applyPreset(piece, 'burning');
    expect(piece.pictureEffects).toBe('color:tint/orange glow:orange motion:tremble');

    effects.clear(piece);
    expect(piece.pictureEffects).toBe('');
  });

  it("lets a player change a piece of anybody's, their own and nobody's alike", () => {
    beSeat(PeerRole.Player, 'me');
    const pieces = [pieceOwnedBy('me'), pieceOwnedBy('someone'), pieceOwnedBy('')];

    for (const piece of pieces) effects.applyPreset(piece, 'sleep');

    expect(pieces.map((piece) => [effects.mayChange(piece), piece.pictureEffects])).toEqual([
      [true, 'color:dark motion:sway'],
      [true, 'color:dark motion:sway'],
      [true, 'color:dark motion:sway'],
    ]);
  });

  it('lets a guest do nothing, even to a piece in their name', () => {
    beSeat(PeerRole.GameMaster);
    const piece = pieceOwnedBy('me');
    effects.applyPreset(piece, 'charm');
    beSeat(PeerRole.Guest, 'me');

    expect(effects.mayChange(piece)).toBe(false);
    effects.applyPreset(piece, 'poison');
    effects.set(piece, 'color:mono');
    effects.clear(piece);
    expect(piece.pictureEffects).toBe('glow:pink motion:pulse');
  });

  it('lays nothing on a part, which shows its body’s', () => {
    beSeat(PeerRole.GameMaster);
    const body = pieceOwnedBy('', '竜');
    const head = pieceOwnedBy('', '頭');
    head.ridingOn = body.identifier;
    head.rideSeat = 'part';

    expect([effects.mayChange(body), effects.mayChange(head)]).toEqual([true, false]);
    effects.applyPreset(head, 'petrified');
    expect(head.pictureEffects).toBe('');
  });

  it('writes the effects as their code writes them, keeping what a later version laid on the piece', () => {
    beSeat(PeerRole.Player);
    const piece = pieceOwnedBy('me');
    piece.pictureEffects = 'aura:spin/red color:neon motion:hop';

    effects.set(piece, 'motion:sway  COLOR:MONO unknown:word');
    expect(piece.pictureEffects).toBe('color:mono motion:sway aura:spin/red');

    effects.clear(piece);
    expect(piece.pictureEffects).toBe('');
  });

  it('puts a kind in place of the one of its family, and takes a family off, keeping the others', () => {
    beSeat(PeerRole.Player);
    const piece = pieceOwnedBy('me');
    piece.pictureEffects = 'color:mono motion:sway aura:spin/red';

    effects.apply(piece, { kind: 'pick', effect: 'hop' });
    expect(piece.pictureEffects).toBe('color:mono motion:hop aura:spin/red');

    effects.apply(piece, { kind: 'drop', family: 'color' });
    expect(piece.pictureEffects).toBe('motion:hop aura:spin/red');

    beSeat(PeerRole.Guest);
    effects.apply(piece, { kind: 'drop', family: 'motion' });
    expect(piece.pictureEffects).toBe('motion:hop aura:spin/red');
  });

  it('sends nothing to the room where nothing changes', () => {
    beSeat(PeerRole.Player);
    const piece = pieceOwnedBy('me');
    effects.applyPreset(piece, 'blessed');
    const changes = piece.majorVersion;

    effects.applyPreset(piece, 'blessed');
    effects.set(piece, 'glow');
    expect(piece.majorVersion).toBe(changes);

    effects.apply(piece, { kind: 'pick', effect: 'glow' });
    effects.apply(piece, { kind: 'drop', family: 'motion' });
    expect(piece.majorVersion).toBe(changes);

    effects.clear(piece);
    const cleared = piece.majorVersion;
    effects.clear(piece);
    expect(piece.majorVersion).toBe(cleared);
  });

  it('shows the piece in each of the states by name', () => {
    beSeat(PeerRole.GameMaster);
    const piece = pieceOwnedBy('');

    for (const preset of PICTURE_EFFECT_PRESETS) {
      effects.applyPreset(piece, preset.id);
      expect(piece.pictureEffects, preset.id).toBe(preset.code);
    }
  });

  describe('changed by a line of chat aimed at the piece', () => {
    let seat: PeerCursor;

    afterEach(() => {
      keepPlayersToOwnPieces(false);
      seat.destroy();
    });

    it('changes another’s piece for a player the room keeps to their own pieces, which their own hand may not', () => {
      seat = sitAsPlayerInRoom('me');
      keepPlayersToOwnPieces(true);
      const theirs = pieceHeldBy('someone');

      expect([effects.mayChange(theirs), effects.mayChange(theirs, 'aimed')]).toEqual([false, true]);
      effects.set(theirs, 'color:mono');
      expect(theirs.pictureEffects).toBe('');

      effects.apply(theirs, { kind: 'lay', code: 'blink:flash/green' }, 'aimed');
      expect(theirs.pictureEffects).toBe('blink:flash/green');
      effects.apply(theirs, { kind: 'clear' }, 'aimed');
      expect(theirs.pictureEffects).toBe('');
    });

    it('changes nothing for a guest, nor on a part', () => {
      seat = sitAsPlayerInRoom('me');
      const body = pieceHeldBy('me', '竜');
      const head = pieceHeldBy('me', '頭');
      head.ridingOn = body.identifier;
      head.rideSeat = 'part';
      expect(effects.mayChange(head, 'aimed')).toBe(false);

      seat.role = PeerRole.Guest;
      effects.apply(body, { kind: 'lay', code: 'color:mono' }, 'aimed');
      expect(body.pictureEffects).toBe('');
    });
  });
});
