import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { writeRulesKey } from '@axe/domain/adventure/rules-key';
import { castOf, keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import {
  aboard,
  cellDraggedTo,
  comesRiding,
  mountPieceOf,
  putOnMount,
  seatAnew,
  settleSeats,
  standOnMount,
  takeOffMount,
} from '@axe/domain/adventure/run-riding';
import { GameCharacter } from '@axe/domain/character/game-character';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { markForScenes } from '@axe/domain/scene/scene-cast';
import { dummy, rulesShelf } from '@axe/testing/rules5e-fights';

const PX = 50;
const COLS = 20;

describe('the pieces of those riding', () => {
  const ground = openGround(COLS, COLS);
  const store = ObjectStore.instance;
  const shelf = rulesShelf('5.1');
  const rules = {
    creatureOf: (key: object) =>
      'monster' in key && key.monster !== 'dummy' ? shelf.monster(`${key.monster}`) : dummy(),
    spellOf: shelf.spellOf,
  };

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function piece(name: string, col: number, row: number, monster = 'dummy', size = 1): GameCharacter {
    const made = GameCharacter.create(name, size, '');
    made.location = { name: 'table', x: col * PX, y: row * PX };
    made.rulesKey = writeRulesKey({ edition: '5.1', monster });
    return made;
  }

  const read = (run: DungeonRun): RunCast[] =>
    castOf(run, store.getObjects<GameCharacter>(GameCharacter), ground.grid, rules);

  /** A rider and a horse of the party apart on the board, with a squire, and whatever is done to them first. */
  function party(horse = 'warhorse') {
    const rider = piece('騎手', 3, 4);
    const squire = piece('従者', 3, 8);
    const mount = piece('馬', 8, 4, horse, 2);
    const run = new DungeonRun('run');
    run.edition = '5.1';
    run.heroes = JSON.stringify(markForScenes([rider, squire, mount], store.getObjects<GameCharacter>(GameCharacter)));
    run.initialize();
    const fighterOf = (cast: readonly RunCast[], one: GameCharacter) => cast.find((each) => each.piece === one)!;
    return { run, rider, squire, mount, fighterOf };
  }

  it('have one ride whom its piece was put on by hand, leading it from in front, and be where that is', () => {
    const { run, rider, mount, fighterOf } = party();
    mount.mountable = '1';
    rider.ridingOn = mount.identifier;

    const cast = read(run);
    const [on, under] = [fighterOf(cast, rider), fighterOf(cast, mount)];

    expect(on.fighter.riding).toMatchObject({ on: mount.sceneKey, leads: true });
    expect([on.fighter.at, on.fighter.span]).toEqual([under.fighter.at, 2]);
    expect(mountPieceOf(cast, on)).toBe(under);
    expect(aboard(cast, under)).toEqual([on]);
    keepFighters(
      run,
      cast.map(({ fighter }) => fighter)
    );
    expect(fighterOf(read(run), rider).fighter.riding).toMatchObject({ leads: true });
  });

  it('have the first of two who sit in front lead, and nobody one that was never trained to be led', () => {
    const { run, rider, squire, mount, fighterOf } = party();
    for (const one of [rider, squire]) putOnMount(one, mount, true);
    const leads = () => {
      const cast = read(run);
      return [rider, squire].map((one) => fighterOf(cast, one).fighter.riding?.leads);
    };
    expect(leads()).toEqual([true, undefined]);
    mount.rulesKey = writeRulesKey({ edition: '5.1', monster: 'griffon' });
    expect(leads()).toEqual([undefined, undefined]);
    expect(fighterOf(read(run), rider).fighter.riding).toBeDefined();
  });

  it('have nobody ride a mount of the other side, one that is a mount no more, or whom it is only a part of', () => {
    const { run, rider, squire, mount, fighterOf } = party();
    putOnMount(rider, mount, true);
    const rides = (): boolean => fighterOf(read(run), rider).fighter.riding !== undefined;
    expect(rides()).toBe(true);

    rider.rideSeat = 'part';
    expect(rides()).toBe(false);
    seatAnew([rider, squire], PX);
    expect(rider.ridingOn).toBe(mount.identifier);
    rider.rideSeat = '';

    mount.mountable = '';
    expect(rides()).toBe(false);
    mount.mountable = '1';

    const pieces = store.getObjects<GameCharacter>(GameCharacter);
    run.heroes = JSON.stringify(markForScenes([rider, squire], pieces));
    const [mark] = markForScenes([mount], pieces);
    run.bands = JSON.stringify([{ id: 'b', room: 0, mood: 'awake', boss: false, pieces: [mark], roused: false }]);
    expect(fighterOf(read(run), mount).fighter.side).toBe('foes');
    expect(rides()).toBe(false);
  });

  it('have one borne along lead nobody, nor whoever sits behind the one who does', () => {
    const { run, rider, squire, mount, fighterOf } = party();
    putOnMount(rider, mount, false);
    expect(fighterOf(read(run), rider).fighter.riding?.leads).toBeUndefined();

    putOnMount(rider, mount, true);
    squire.ridingOn = mount.identifier;
    squire.rideSeat = 'passenger';
    const cast = read(run);
    expect([rider, squire].map((one) => fighterOf(cast, one).fighter.riding?.leads)).toEqual([true, undefined]);
  });

  it('have nobody ride what bears no rider, nor a mount its piece was taken off by hand', () => {
    const { run, rider, mount, fighterOf } = party('ogre');
    putOnMount(rider, mount, true);
    expect(fighterOf(read(run), rider).fighter.riding).toBeUndefined();

    mount.rulesKey = writeRulesKey({ edition: '5.1', monster: 'warhorse' });
    const cast = read(run);
    expect(fighterOf(cast, rider).fighter.riding).toBeDefined();
    keepFighters(
      run,
      cast.map(({ fighter }) => fighter)
    );
    rider.ridingOn = '';
    expect(fighterOf(read(run), rider).fighter.riding).toBeUndefined();
  });

  it('are put on a mount that is one for as long as it is ridden, but for somebody’s own, which stays one', () => {
    const { run, rider, squire, mount } = party();
    putOnMount(rider, mount, true);
    putOnMount(squire, mount, false);
    expect([mount.mountable, rider.rideSeat, squire.rideSeat]).toEqual(['1', '', 'cargo']);
    mount.posZ = 30;

    const cast = read(run);
    takeOffMount(cast, cast[0]);
    expect([rider.ridingOn, rider.posZ, mount.mountable]).toEqual(['', 30, '1']);
    takeOffMount(cast, cast[1]);
    expect([squire.ridingOn, squire.rideSeat, mount.mountable]).toEqual(['', '', '']);

    mount.rulesKey = writeRulesKey({ edition: '5.1', own: true });
    putOnMount(rider, mount, true);
    takeOffMount(cast, cast[0]);
    expect(mount.mountable).toBe('1');
  });

  it('stand in the middle of the mount, whose cell one dragged off its back is dragged by', () => {
    const { rider, mount } = party();
    standOnMount({ piece: rider }, mount, PX);
    expect([rider.location.x, rider.location.y]).toEqual([8.5 * PX, 4.5 * PX]);
    expect(cellDraggedTo(ground.grid, { piece: rider }, mount)).toBe(4 * COLS + 8);
    rider.location = { ...rider.location, x: rider.location.x + 3 * PX, y: rider.location.y - PX };
    expect(cellDraggedTo(ground.grid, { piece: rider }, mount)).toBe(3 * COLS + 11);
  });

  it('sit in front only while they lead, and leave the back of a mount once they are gone from the board', () => {
    const { run, rider, squire, mount, fighterOf } = party();
    putOnMount(rider, mount, true);
    const cast = read(run);
    const battle = { fighters: cast.map(({ fighter }) => fighter) };
    const on = fighterOf(cast, rider);

    on.fighter.riding = { ...on.fighter.riding!, leads: undefined };
    settleSeats(cast, battle);
    expect(rider.rideSeat).toBe('cargo');
    on.fighter.riding = { ...on.fighter.riding!, leads: true };
    settleSeats(cast, battle);
    expect(rider.rideSeat).toBe('');

    on.fighter.riding = undefined;
    settleSeats(cast, battle);
    expect(rider.ridingOn).toBe(mount.identifier);
    on.fighter.gone = true;
    settleSeats(cast, battle);
    expect([rider.ridingOn, squire.ridingOn, mount.mountable]).toEqual(['', '', '']);
  });

  it('come to another floor on the backs of those who come along, and on foot without them', () => {
    const { rider, squire, mount } = party();
    putOnMount(rider, mount, true);
    expect([rider, squire, mount].map((one) => comesRiding(one, [rider, squire, mount]))).toEqual([true, false, false]);
    expect(comesRiding(rider, [rider, squire])).toBe(false);

    mount.location = { ...mount.location, x: 0, y: 0 };
    seatAnew([rider, squire, mount], PX);
    expect([rider.location.x, rider.ridingOn]).toEqual([PX / 2, mount.identifier]);
    seatAnew([rider, squire], PX);
    expect(rider.ridingOn).toBe('');
    seatAnew([squire, mount], PX);
    expect(mount.mountable).toBe('');
    mount.mountable = '1';
    mount.rulesKey = writeRulesKey({ edition: '5.1', own: true });
    seatAnew([squire, mount], PX);
    expect(mount.mountable).toBe('1');
  });
});
