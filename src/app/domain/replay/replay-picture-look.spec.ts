import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pictureLookOf } from '@axe/domain/character/picture-look-of';
import { newStatusAilment, type StatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { plantStatusAilment } from '@axe/domain/character/status-ailment-plant';
import { DataElement } from '@axe/domain/data/data-element';
import { replayBoardOf } from '@axe/domain/replay/replay-board-index';
import { buildReplayBoardScene } from '@axe/domain/replay/replay-board-view';
import { replayObjectSnapshotsOf } from '@axe/domain/replay/replay-keyframe';
import { replayPictureLookOf, replayStatusAilmentLookList } from '@axe/domain/replay/replay-picture-look';
import { GameTable } from '@axe/domain/tabletop/game-table';

describe('the effects a recorded figure’s picture shows', () => {
  const BURNING = 'color:tint/orange glow:orange motion:tremble';
  const poison: StatusAilment = { ...newStatusAilment('毒'), look: 'blink:flash/green' };
  const fear: StatusAilment = { ...newStatusAilment('恐怖'), look: 'color:dark motion:tremble' };
  const sleep: StatusAilment = { ...newStatusAilment('睡眠'), look: 'color:mono motion:sway' };
  const made: GameCharacter[] = [];

  beforeEach(() => {
    StatusAilmentCatalog.instance.ailments = [poison, fear, sleep];
    StatusAilmentCatalog.instance.showsLooksOnPictures = true;
  });

  afterEach(() => {
    for (const piece of made.splice(0)) piece.destroy();
    StatusAilmentCatalog.instance.ailments = [];
    StatusAilmentCatalog.instance.showsLooksOnPictures = false;
    ObjectStore.instance.clearDeleteHistory();
  });

  function piece(identifier: string, effects = '', ...states: StatusAilment[]): GameCharacter {
    const one = new GameCharacter(identifier);
    one.initialize();
    one.createDataElements();
    one.pictureEffects = effects;
    for (const state of states) plantStatusAilment(one, state);
    made.push(one);
    return one;
  }

  /** What the recording would read of a piece, the room as it stands now being its board. */
  function recorded(one: GameCharacter): string {
    const board = replayBoardOf(replayObjectSnapshotsOf(ObjectStore.instance.getObjects()));
    return replayPictureLookOf(board.get(one.identifier)!, board, replayStatusAilmentLookList(board));
  }

  it('is what the table shows, of the effects laid by hand and of the states worn, family by family', () => {
    const sleeper = piece('rec-look-sleeper', 'color:sepia', sleep, fear, poison);
    const scared = piece('rec-look-scared', '', fear);
    const bare = piece('rec-look-bare');
    const burning = piece('rec-look-burning', ` ${BURNING} `);

    for (const one of [sleeper, scared, bare, burning]) expect(recorded(one)).toBe(pictureLookOf(one));
    expect(recorded(sleeper)).toBe('color:sepia motion:tremble blink:flash/green');
    expect(recorded(bare)).toBe('');
  });

  it('shows nothing of a state taken off, as the table does', () => {
    const poisoned = piece('rec-look-poisoned', '', poison);
    poisoned.buffs.delete('毒');

    expect(recorded(poisoned)).toBe('');
    expect(recorded(poisoned)).toBe(pictureLookOf(poisoned));
  });

  it('shows none of the states while the room does not ask for them, and still the effects laid by hand', () => {
    const scared = piece('rec-look-unasked', 'glow:white', fear);
    StatusAilmentCatalog.instance.showsLooksOnPictures = false;

    expect(recorded(scared)).toBe('glow:white');
    expect(recorded(scared)).toBe(pictureLookOf(scared));
  });

  it('shows none of the states on a piece that hides its buffs', () => {
    const hiding = piece('rec-look-hiding', 'glow:white', poison, fear);
    hiding.hideBuff = true;

    expect(recorded(hiding)).toBe('glow:white');
    expect(recorded(hiding)).toBe(pictureLookOf(hiding));
  });

  it("shows a part its body's, and none of its own", () => {
    const body = piece('rec-look-body', '', fear);
    const part = piece('rec-look-arm', 'color:mono', poison);
    part.ridingOn = body.identifier;
    part.rideSeat = 'part';

    expect(recorded(part)).toBe('color:dark motion:tremble');
    expect(recorded(part)).toBe(pictureLookOf(part));
  });

  it('reads a buff left beside the place buffs are kept, as the table finds one', () => {
    const stray = piece('rec-look-stray');
    stray.addBuffDataElement();
    stray.buffDataElement!.appendChild(
      DataElement.create('恐怖', 3, { type: 'numberResource', currentValue: 3 }, 'rec-look-stray-fear')
    );

    expect(stray.buffs.find('恐怖')).not.toBeNull();
    expect(recorded(stray)).toBe('color:dark motion:tremble');
    expect(recorded(stray)).toBe(pictureLookOf(stray));
  });

  it('is none for a recording made before pictures had effects, and for a room keeping no list of states', () => {
    const board = replayBoardOf([
      { identifier: 'old', aliasName: 'character', syncData: { attributes: { name: 'old' } } },
    ]);

    expect(replayStatusAilmentLookList(board)).toBeNull();
    expect(replayPictureLookOf(board.get('old')!, board, null)).toBe('');
  });

  it('is laid on the figure the recorded board stands', () => {
    const table = new GameTable('rec-look-table');
    table.initialize();
    try {
      const scared = piece('rec-look-on-table', 'glow:white', fear);
      scared.setLocation('table');

      const scene = buildReplayBoardScene(replayObjectSnapshotsOf(ObjectStore.instance.getObjects()))!;

      expect(scene.pieces.find((one) => one.identifier === scared.identifier)?.pictureEffects).toBe(
        'color:dark glow:white motion:tremble'
      );
    } finally {
      table.destroy();
    }
  });
});
