import { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TableSurfaceService } from '@axe/application/tabletop/table-surface.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { targetArrowGeometry } from '@axe/domain/card/target-arrow';
import { GameCharacter } from '@axe/domain/character/game-character';
import { EffectPreset } from '@axe/domain/effect/effect-preset';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { surfaceFrame } from '@axe/domain/tabletop/surface-space';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { EngagementZone } from '@axe/domain/tabletop/zone/engagement-zone';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { layUpperFloor } from '@axe/testing/upper-storey';
import type { MockInstance } from 'vitest';

describe('EffectTargetingService', () => {
  let service: EffectTargetingService;
  let selection: SelectionSignalService;
  let preset: EffectPreset;
  let characters: GameCharacter[];

  function makeCharacter(name: string, x: number): GameCharacter {
    const character = GameCharacter.create(name, 1, '');
    character.location.x = x;
    character.location.y = 0;
    return character;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    service = TestBed.inject(EffectTargetingService);
    selection = TestBed.inject(SelectionSignalService);

    preset = new EffectPreset();
    preset.targeting = 'multi';
    preset.maxTargets = 3;
    ObjectStore.instance.add(preset, false);

    characters = [makeCharacter('あ', 0), makeCharacter('い', 200), makeCharacter('う', 400), makeCharacter('え', 600)];
  });

  afterEach(() => {
    ObjectStore.instance.remove(preset);
    for (const character of characters) ObjectStore.instance.remove(character);
  });

  it('collects the targets in the order they were chosen', () => {
    service.begin(preset);
    service.pick(characters[1].identifier);
    service.pick(characters[0].identifier);

    expect(service.picks()).toEqual([characters[1].identifier, characters[0].identifier]);
    expect(service.marks().map((mark) => mark.order)).toEqual([1, 2]);
  });

  it('marks each piece picked where it stands, as the page reads it on a wall too', () => {
    vi.spyOn(TestBed.inject(PiecePlaceService), 'standingCentreOf').mockReturnValue({ x: 975, y: 975, z: 450 });
    service.begin(preset);
    service.pick(characters[1].identifier);

    expect(service.marks()).toEqual([{ identifier: characters[1].identifier, order: 1, x: 975, y: 975, z: 450 }]);
  });

  it('numbers a part picked with its body on its row alone, and marks one picked without its body on the table', () => {
    const [, , body, part] = characters;
    part.ridingOn = body.identifier;
    part.rideSeat = 'part';
    const objectChange = TestBed.inject(ObjectChangeService);
    objectChange.notifyChanged(part.identifier);

    service.begin(preset);
    service.pick(part.identifier);
    expect(service.marks().map((mark) => mark.identifier)).toEqual([part.identifier]);

    service.pick(body.identifier);
    expect([...service.pickOrder()]).toEqual([
      [part.identifier, 1],
      [body.identifier, 2],
    ]);
    expect(service.marks().map((mark) => [mark.identifier, mark.order])).toEqual([[body.identifier, 2]]);
  });

  it('copies the chosen targets onto the piece', () => {
    service.begin(preset);
    service.pick(characters[1].identifier);

    // so that once the choosing is done, the chat shorthand reaches the same targets
    expect(characters[1].targeted).toBe(true);
    expect(characters[0].targeted).toBe(false);
  });

  it('drops a target chosen a second time', () => {
    service.begin(preset);
    service.pick(characters[0].identifier);
    service.pick(characters[1].identifier);
    service.pick(characters[0].identifier);

    expect(service.picks()).toEqual([characters[1].identifier]);
    expect(characters[0].targeted).toBe(false);
  });

  it('casts nothing on filling the limit, and casts once on the confirm that follows', () => {
    const fired = vi.spyOn(TestBed.inject(EffectCastService), 'fire');
    service.begin(preset);
    service.pick(characters[0].identifier);
    service.pick(characters[1].identifier);
    service.pick(characters[2].identifier);

    expect(fired).not.toHaveBeenCalled();
    expect(service.isPicking()).toBe(true);
    expect(service.picks()).toHaveLength(service.limit());

    const cast = service.confirm();

    expect(fired).toHaveBeenCalledTimes(1);
    expect(cast?.targets.map((target) => target.identifier)).toEqual([
      characters[0].identifier,
      characters[1].identifier,
      characters[2].identifier,
    ]);
    expect(service.isPicking()).toBe(false);
    vi.restoreAllMocks();
  });

  it('casts nothing on the one piece a single-target effect takes being pressed', () => {
    const fired = vi.spyOn(TestBed.inject(EffectCastService), 'fire');
    preset.targeting = 'single';
    service.begin(preset);

    selection.selectObject(characters[0].identifier, characters[0].aliasName);
    TestBed.tick();

    expect(service.picks()).toEqual([characters[0].identifier]);
    expect(service.isPicking()).toBe(true);
    expect(fired).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('leaves the pieces cast at marked as aimed at once the cast ends the picking', () => {
    service.begin(preset);
    service.pick(characters[0].identifier);
    service.confirm();

    expect(service.isPicking()).toBe(false);
    expect(characters[0].targeted).toBe(true);
  });

  it('inherits the targets already named and puts them back when cancelled', () => {
    characters[3].targeted = true;

    service.begin(preset);
    expect(service.picks()).toEqual([characters[3].identifier]);

    service.pick(characters[0].identifier);
    expect(characters[3].targeted).toBe(true);

    service.cancel();

    expect(service.isPicking()).toBe(false);
    expect(characters[3].targeted).toBe(true);
    expect(characters[0].targeted).toBe(false);
  });

  it('remembers the selected piece as the shooter', () => {
    selection.selectObject(characters[3].identifier, characters[3].aliasName);
    service.begin(preset);
    // Choosing moves the selection onto the targets, but the shooter stays as it was at the start.
    service.pick(characters[0].identifier);
    selection.selectObject(characters[0].identifier, characters[0].aliasName);
    const cast = service.confirm();

    expect(cast?.casterIdentifier).toBe(characters[3].identifier);
    expect(cast?.origin).not.toBeNull();
  });

  describe('pieces aimed at by a key, a range or a list while held ready', () => {
    it('takes them as the picks, in their order and as many as the effect takes, the caster kept out', () => {
      service.begin(preset);
      service.setCaster(characters[0].identifier);

      service.pickOnly(characters.map((character) => character.identifier));

      expect(service.picks()).toEqual(characters.slice(1).map((character) => character.identifier));
      expect(characters.map((character) => character.targeted)).toEqual([false, true, true, true]);
    });

    it('takes a piece aimed at as a press would: as the caster while one is waited for, else as a target', () => {
      service.begin(preset);
      service.changeCaster();

      service.press(characters[1].identifier);
      service.press(characters[2].identifier);

      expect([service.casterIdentifier(), service.picks()]).toEqual([
        characters[1].identifier,
        [characters[2].identifier],
      ]);
    });

    it('centres an area on the first of them, and takes the area away with none', () => {
      preset.areaRadius = 5;
      preset.maxTargets = 5;
      service.begin(preset);

      service.pickOnly([characters[1].identifier, characters[3].identifier]);
      expect([service.epicenter(), service.picks()]).toEqual([
        characters[1].identifier,
        [characters[1].identifier, characters[0].identifier, characters[2].identifier],
      ]);

      service.pickOnly([]);
      expect([service.epicenter(), service.picks()]).toEqual(['', []]);
    });
  });

  describe('the caster', () => {
    it('stays the piece selected at the start however many targets are pressed', () => {
      selection.selectObject(characters[3].identifier, characters[3].aliasName);
      TestBed.tick();
      service.begin(preset);

      for (const target of [characters[0], characters[1]]) {
        selection.selectObject(target.identifier, target.aliasName);
        TestBed.tick();
      }

      expect(service.casterIdentifier()).toBe(characters[3].identifier);
      expect(service.casterMark()?.identifier).toBe(characters[3].identifier);
      expect(service.picks()).toEqual([characters[0].identifier, characters[1].identifier]);
    });

    it('rings the caster and draws the links from where it stands, as the page reads it on a wall too', () => {
      const stood = (piece: GameCharacter) =>
        piece === characters[3] ? { x: 975, y: 975, z: 450 } : { x: 125, y: 25, z: 0 };
      vi.spyOn(TestBed.inject(PiecePlaceService), 'standingCentreOf').mockImplementation((piece) =>
        stood(piece as GameCharacter)
      );
      selection.selectObject(characters[3].identifier, characters[3].aliasName);
      TestBed.tick();
      service.begin(preset);
      service.pick(characters[0].identifier);

      expect(service.casterMark()).toEqual({ identifier: characters[3].identifier, x: 975, y: 975, z: 450 });
      expect(service.links()).toEqual([
        {
          identifier: characters[0].identifier,
          ...targetArrowGeometry({ x: 975, y: 975, z: 450 }, { x: 125, y: 25, z: 0 })!,
        },
      ]);
    });

    it('tells which piece an effect chosen now would be cast from', () => {
      expect(service.upcomingCasterIdentifier()).toBe('');

      selection.selectObject(characters[2].identifier, characters[2].aliasName);

      expect(service.upcomingCasterIdentifier()).toBe(characters[2].identifier);
    });

    it('becomes the next piece pressed once asked to change, which is not picked as a target', () => {
      selection.selectObject(characters[3].identifier, characters[3].aliasName);
      TestBed.tick();
      service.begin(preset);
      service.pick(characters[0].identifier);

      service.changeCaster();
      expect(service.isChangingCaster()).toBe(true);
      selection.selectObject(characters[1].identifier, characters[1].aliasName);
      TestBed.tick();

      expect(service.casterIdentifier()).toBe(characters[1].identifier);
      expect(service.isChangingCaster()).toBe(false);
      expect(service.picks()).toEqual([characters[0].identifier]);
      expect(characters[1].targeted).toBe(false);

      selection.selectObject(characters[2].identifier, characters[2].aliasName);
      TestBed.tick();
      expect(service.casterIdentifier()).toBe(characters[1].identifier);
      expect(service.picks()).toEqual([characters[0].identifier, characters[2].identifier]);
    });

    it('is taken out of the picks when it was a target', () => {
      service.begin(preset);
      service.pick(characters[0].identifier);
      service.pick(characters[1].identifier);

      service.changeCaster();
      selection.selectObject(characters[0].identifier, characters[0].aliasName);
      TestBed.tick();

      expect(service.casterIdentifier()).toBe(characters[0].identifier);
      expect(service.picks()).toEqual([characters[1].identifier]);
      expect(characters[0].targeted).toBe(false);
      expect(service.confirm()?.casterIdentifier).toBe(characters[0].identifier);
    });

    it('is not picked by a press on it, the cast still going out from it', () => {
      selection.selectObject(characters[3].identifier, characters[3].aliasName);
      TestBed.tick();
      service.begin(preset);
      service.pick(characters[0].identifier);

      selection.selectObject(characters[3].identifier, characters[3].aliasName);
      TestBed.tick();

      expect(service.picks()).toEqual([characters[0].identifier]);
      expect(characters[3].targeted).toBe(false);
      const cast = service.confirm();
      expect(cast?.casterIdentifier).toBe(characters[3].identifier);
      expect(cast?.targets.map((target) => target.identifier)).toEqual([characters[0].identifier]);
    });

    it('is no caster at the start where the selected piece is among those already aimed at', () => {
      characters[3].targeted = true;
      selection.selectObject(characters[3].identifier, characters[3].aliasName);
      TestBed.tick();

      service.begin(preset);

      expect(service.casterIdentifier()).toBe('');
      expect(service.picks()).toEqual([characters[3].identifier]);
      const cast = service.confirm();
      expect(cast?.casterIdentifier).toBe('');
      expect(cast?.targets.map((target) => target.identifier)).toEqual([characters[3].identifier]);
    });

    it('can be picked again once it is the caster no longer', () => {
      selection.selectObject(characters[3].identifier, characters[3].aliasName);
      TestBed.tick();
      service.begin(preset);

      service.setCaster('');
      service.pick(characters[3].identifier);

      expect(service.picks()).toEqual([characters[3].identifier]);
    });

    it('becomes the piece already selected when that piece is pressed again while a change is waited for', () => {
      service.begin(preset);
      selection.selectObject(characters[1].identifier, characters[1].aliasName);
      TestBed.tick();
      expect(service.picks()).toEqual([characters[1].identifier]);

      service.changeCaster();
      selection.pressObject(characters[1].identifier, characters[1].aliasName);
      TestBed.tick();

      expect(service.casterIdentifier()).toBe(characters[1].identifier);
      expect(service.isChangingCaster()).toBe(false);
      expect(service.picks()).toEqual([]);
    });

    it('can be set to none, which casts from nowhere', () => {
      selection.selectObject(characters[3].identifier, characters[3].aliasName);
      TestBed.tick();
      service.begin(preset);
      service.pick(characters[0].identifier);

      expect(service.setCaster('')).toBe(true);

      expect(service.casterIdentifier()).toBe('');
      expect(service.casterMark()).toBeNull();
      const cast = service.confirm();
      expect(cast?.casterIdentifier).toBe('');
      expect(cast?.origin).toBeNull();
    });

    it('stops waiting for a piece when the change is called off, the next press picking a target again', () => {
      service.begin(preset);
      service.changeCaster();
      service.changeCaster(false);

      selection.selectObject(characters[0].identifier, characters[0].aliasName);
      TestBed.tick();

      expect(service.casterIdentifier()).toBe('');
      expect(service.picks()).toEqual([characters[0].identifier]);
    });

    it('is left as it was by an identifier that names no piece, and by a change asked for while nothing is held ready', () => {
      service.changeCaster();
      expect(service.isChangingCaster()).toBe(false);
      expect(service.setCaster(characters[0].identifier)).toBe(false);

      selection.selectObject(characters[3].identifier, characters[3].aliasName);
      TestBed.tick();
      service.begin(preset);
      expect(service.setCaster('no-such-piece')).toBe(false);
      expect(service.casterIdentifier()).toBe(characters[3].identifier);
    });

    it('is not waited for any longer once the picking ends', () => {
      service.begin(preset);
      service.changeCaster();
      service.cancel();
      expect(service.isChangingCaster()).toBe(false);

      service.begin(preset);
      expect(service.isChangingCaster()).toBe(false);
    });
  });

  describe('an effect cast on oneself', () => {
    beforeEach(() => {
      preset.targeting = 'self';
    });

    it('is held ready with the caster picked, and cast only on the confirm', () => {
      const fired = vi.spyOn(TestBed.inject(EffectCastService), 'fire');
      selection.selectObject(characters[2].identifier, characters[2].aliasName);
      TestBed.tick();

      service.begin(preset);
      TestBed.tick();

      expect(service.isPicking()).toBe(true);
      expect(service.picks()).toEqual([characters[2].identifier]);
      expect(fired).not.toHaveBeenCalled();

      const cast = service.confirm();
      expect(cast?.targets.map((target) => target.identifier)).toEqual([characters[2].identifier]);
      vi.restoreAllMocks();
    });

    it('lets its caster be dropped and picked again by a press, and is cast on it', () => {
      selection.selectObject(characters[2].identifier, characters[2].aliasName);
      TestBed.tick();
      service.begin(preset);

      service.pick(characters[2].identifier);
      expect(service.picks()).toEqual([]);
      service.pick(characters[2].identifier);
      expect(service.picks()).toEqual([characters[2].identifier]);

      const cast = service.confirm();
      expect(cast?.targets.map((target) => target.identifier)).toEqual([characters[2].identifier]);
    });

    it('is cast at a piece already aimed at rather than at the caster', () => {
      characters[0].targeted = true;
      selection.selectObject(characters[2].identifier, characters[2].aliasName);
      TestBed.tick();

      service.begin(preset);

      expect(service.picks()).toEqual([characters[0].identifier]);
    });

    it('leaves the marks of aim as they were before it was held ready once cast', () => {
      characters[0].targeted = true;
      service.begin(preset);
      service.pick(characters[1].identifier);
      expect(characters[1].targeted).toBe(true);

      service.confirm();

      expect(characters.map((character) => character.targeted)).toEqual([true, false, false, false]);
    });

    it('picks nothing when no piece is selected or aimed at', () => {
      service.begin(preset);

      expect(service.picks()).toEqual([]);
      expect(service.confirm()).toBeNull();
    });
  });

  it('takes no piece kept from every aim, by a press or among pieces aimed at by a key, a range or a list', () => {
    characters[1].setUntargetable(true);
    service.begin(preset);

    expect(service.canPick(characters[1].identifier)).toBe(false);
    service.pick(characters[1].identifier);
    service.pickOnly([characters[1].identifier, characters[2].identifier]);

    expect(service.picks()).toEqual([characters[2].identifier]);
    expect([characters[1].targeted, characters[2].targeted]).toEqual([false, true]);
  });

  it('casts nothing for a seat made a guest while it aimed, calling the aiming off', () => {
    PeerCursor.createMyCursor();
    const fired = vi.spyOn(TestBed.inject(EffectCastService), 'fire');
    service.begin(preset);
    service.pick(characters[0].identifier);

    PeerCursor.myCursor.role = PeerRole.Guest;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    TestBed.tick();
    expect(service.isPicking()).toBe(false);

    service.begin(preset);
    service.pick(characters[0].identifier);
    expect(service.confirm()).toBeNull();
    expect(fired).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('casts nothing when confirmed with no target', () => {
    service.begin(preset);

    expect(service.confirm()).toBeNull();
  });

  it('cancels nothing when not choosing', () => {
    expect(service.cancel()).toBe(false);
  });

  describe('an area attack', () => {
    beforeEach(() => {
      preset.areaRadius = 5;
      preset.maxTargets = 5;
    });

    it('takes nothing of a storey over the centre or under it', () => {
      const table = new GameTable();
      table.gridSize = 50;
      table.initialize();
      TableSelecter.instance.viewTableIdentifier = table.identifier;
      layUpperFloor(table, { col: 0, row: 0, width: 20, height: 20 });
      characters[0].posZ = 100;
      const upstairs = makeCharacter('二階', 200);
      upstairs.posZ = 100;
      service.begin(preset);
      service.pick(characters[1].identifier);
      expect(service.picks()).toEqual([characters[1].identifier, characters[2].identifier]);
      service.cancel();
      service.begin(preset);
      service.pick(upstairs.identifier);
      expect(service.picks()).toEqual([upstairs.identifier, characters[0].identifier]);
      upstairs.destroy();
      table.destroy();
    });

    it('takes everything around the centre, nearest first', () => {
      // The pieces stand 200px apart and a cell is 50px, so a five-cell radius reaches both neighbours.
      service.begin(preset);
      service.pick(characters[1].identifier);

      expect(service.picks()).toEqual([characters[1].identifier, characters[0].identifier, characters[2].identifier]);
      expect(service.areaCenter()).toEqual({ x: 225, y: 25, z: 0 });
    });

    it('reaches a piece on a wall on the floor under its feet, not at its place on the wall read as a place on the floor', () => {
      const onWall = makeCharacter('壁', 0);
      const byTheWall = makeCharacter('壁際', 950);
      byTheWall.location.y = 975;
      const pieces = TestBed.inject(TablePiecesService);
      const footOf = pieces.footOf.bind(pieces);
      vi.spyOn(pieces, 'footOf').mockImplementation((one) =>
        one === onWall ? { surface: 'south-wall', x: 0, y: 0, height: 0 } : footOf(one)
      );
      const surfaceOf = pieces.surfaceOf.bind(pieces);
      vi.spyOn(pieces, 'surfaceOf').mockImplementation((one) => (one === onWall ? 'south-wall' : surfaceOf(one)));
      vi.spyOn(TestBed.inject(TableSurfaceService), 'frameOf').mockImplementation((surface) =>
        surface === 'south-wall'
          ? surfaceFrame('south-wall', { widthPx: 1000, depthPx: 1000, wallHeightPx: 500 })
          : null
      );
      try {
        service.begin(preset);
        service.pick(characters[0].identifier);
        expect(service.picks()).not.toContain(onWall.identifier);

        service.cancel();
        service.begin(preset);
        service.pick(byTheWall.identifier);
        expect(service.picks()).toContain(onWall.identifier);
      } finally {
        ObjectStore.instance.remove(onWall);
        ObjectStore.instance.remove(byTheWall);
      }
    });

    it('strikes a piece this reader cannot see without marking it, numbering the marks among those shown', () => {
      vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockImplementation(
        (character) => character !== characters[0]
      );
      service.begin(preset);
      service.pick(characters[1].identifier);

      expect(service.picks()).toContain(characters[0].identifier);
      expect(service.marks().map((mark) => [mark.identifier, mark.order])).toEqual([
        [characters[1].identifier, 1],
        [characters[2].identifier, 2],
      ]);
      // Nor marked as aimed at, which the chat's aimed lines and the next aim would read.
      expect(characters[0].targeted).toBe(false);
      expect(characters[1].targeted).toBe(true);
      service.cancel();
      characters[0].targeted = true;
      service.begin(preset);
      expect(service.picks()).not.toContain(characters[0].identifier);
      vi.restoreAllMocks();
    });

    it('puts back on cancel a piece aimed at before the picking that this reader can no longer see', () => {
      characters[0].targeted = true;
      vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockImplementation(
        (character) => character !== characters[0]
      );
      service.begin(preset);
      expect(service.picks()).not.toContain(characters[0].identifier);
      service.pick(characters[1].identifier);
      expect(characters[0].targeted).toBe(false);

      service.cancel();

      expect(characters[0].targeted).toBe(true);
      expect(characters[1].targeted).toBe(false);
      characters[0].targeted = false;
      vi.restoreAllMocks();
    });

    it('never takes in its caster, which keeps the cast going out from it', () => {
      selection.selectObject(characters[2].identifier, characters[2].aliasName);
      TestBed.tick();
      service.begin(preset);

      service.pick(characters[1].identifier);

      expect(service.picks()).toEqual([characters[1].identifier, characters[0].identifier]);
      expect(characters[2].targeted).toBe(false);
      expect(service.confirm()?.casterIdentifier).toBe(characters[2].identifier);
    });

    it('takes no centre from a press on its caster', () => {
      selection.selectObject(characters[2].identifier, characters[2].aliasName);
      TestBed.tick();
      service.begin(preset);
      service.pick(characters[0].identifier);

      service.pick(characters[2].identifier);

      expect(service.epicenter()).toBe(characters[0].identifier);
      expect(service.picks()).toEqual([characters[0].identifier, characters[1].identifier]);
    });

    it('does not cast on gathering a group', () => {
      service.begin(preset);

      // so the caster can see how far it reaches before committing
      service.pick(characters[1].identifier);
      expect(service.isPicking()).toBe(true);
    });

    it('reaches a piece in an engagement zone where it reaches the centre of the zone', () => {
      preset.areaRadius = 3;
      Config.instance.zoneEnabled = true;
      const table = new GameTable();
      table.width = 30;
      table.height = 30;
      table.gridSize = 50;
      table.initialize();
      const zone = new EngagementZone();
      zone.initialize();
      zone.centre = { x: 360, y: 25 };
      table.appendChild(zone);
      const near = makeCharacter('近', 335);
      const far = makeCharacter('遠', 475);
      far.isNpc = true;
      near.engagementZone = zone.identifier;
      far.engagementZone = zone.identifier;
      characters.push(near, far);

      service.begin(preset);
      service.pick(characters[1].identifier);

      expect(service.picks()).toContain(far.identifier);
      Config.instance.zoneEnabled = null;
      ObjectStore.instance.remove(zone);
      ObjectStore.instance.remove(table);
    });

    it('never reaches a piece taken out of the fight', () => {
      characters[0].offField = '1';
      service.begin(preset);
      service.pick(characters[1].identifier);

      expect(service.picks()).not.toContain(characters[0].identifier);
    });

    it('never reaches a piece kept from every aim, and takes no centre from a press on one', () => {
      characters[1].setUntargetable(true);
      service.begin(preset);

      service.pick(characters[1].identifier);
      expect([service.picks(), service.epicenter()]).toEqual([[], '']);

      service.pick(characters[2].identifier);
      expect(service.picks()).toEqual([characters[2].identifier, characters[3].identifier]);
    });

    it('moves the centre when chosen again', () => {
      service.begin(preset);
      service.pick(characters[1].identifier);
      service.pick(characters[3].identifier);

      expect(service.picks()[0]).toBe(characters[3].identifier);
      expect(service.picks()).not.toContain(characters[0].identifier);
    });

    describe('with the pointer over a piece', () => {
      let canHover: WritableSignal<boolean>;

      beforeEach(() => {
        canHover = (TestBed.inject(ViewportService) as unknown as { _canHover: WritableSignal<boolean> })._canHover;
        canHover.set(true);
      });

      afterEach(() => {
        for (const character of characters) service.hoverPiece(character.identifier, false);
        canHover.set(false);
      });

      it('marks what the area would take where each piece stands, as the page reads it on a wall too', () => {
        vi.spyOn(TestBed.inject(PiecePlaceService), 'standingCentreOf').mockReturnValue({ x: 975, y: 975, z: 450 });
        service.begin(preset);
        service.hoverPiece(characters[1].identifier, true);

        expect(service.areaProspect()?.marks.every((mark) => mark.x === 975 && mark.y === 975 && mark.z === 450)).toBe(
          true
        );
        expect(service.areaProspect()?.marks.length).toBeGreaterThan(0);
      });

      it('centres the area of a piece on a wall on the floor under its feet, on a block there, before the press as after it', () => {
        const onWall = makeCharacter('壁', 0);
        const pieces = TestBed.inject(TablePiecesService);
        const footOf = pieces.footOf.bind(pieces);
        vi.spyOn(pieces, 'footOf').mockImplementation((one) =>
          one === onWall ? { surface: 'south-wall', x: 0, y: 0, height: 0 } : footOf(one)
        );
        const surfaceOf = pieces.surfaceOf.bind(pieces);
        vi.spyOn(pieces, 'surfaceOf').mockImplementation((one) => (one === onWall ? 'south-wall' : surfaceOf(one)));
        vi.spyOn(TestBed.inject(TableSurfaceService), 'frameOf').mockImplementation((surface) =>
          surface === 'south-wall'
            ? surfaceFrame('south-wall', { widthPx: 1000, depthPx: 1000, wallHeightPx: 500 })
            : null
        );
        vi.spyOn(pieces, 'landingPxAt').mockImplementation((_x, _y, below) => Math.min(460, below));
        try {
          service.begin(preset);
          service.hoverPiece(onWall.identifier, true);
          expect(service.areaProspect()?.center).toEqual({ x: 975, y: 1000, z: 450 });

          service.pick(onWall.identifier);
          expect(service.areaCenter()).toEqual({ x: 975, y: 1000, z: 450 });
        } finally {
          service.hoverPiece(onWall.identifier, false);
          ObjectStore.instance.remove(onWall);
        }
      });

      it('shows before the centre is pressed how far it would reach and exactly the pieces the press takes', () => {
        service.begin(preset);
        expect(service.areaProspect()).toBeNull();

        service.hoverPiece(characters[1].identifier, true);

        const prospect = service.areaProspect();
        expect(prospect?.radius).toBe(service.areaRadius());
        expect(prospect?.center).toEqual({ x: 225, y: 25, z: 0 });
        expect(service.picks()).toEqual([]);
        expect(characters[1].targeted).toBe(false);

        service.pick(characters[1].identifier);

        expect(prospect?.marks.map((mark) => mark.identifier)).toEqual([...service.picks()]);
        // Pressed, the piece is the centre: its area is drawn as the settled one alone.
        expect(service.areaProspect()).toBeNull();
      });

      it('shows what a press on another piece would take once a centre is pressed, and nothing once the pointer leaves', () => {
        service.begin(preset);
        service.pick(characters[1].identifier);
        service.hoverPiece(characters[3].identifier, true);

        expect(service.areaProspect()?.marks.map((mark) => mark.identifier)).toEqual([
          characters[3].identifier,
          characters[2].identifier,
        ]);

        service.hoverPiece(characters[1].identifier, false);
        expect(service.areaProspect()).not.toBeNull();
        service.hoverPiece(characters[3].identifier, false);
        expect(service.areaProspect()).toBeNull();
      });

      it('rings no caster among the pieces a press would take, and shows nothing over the caster itself', () => {
        selection.selectObject(characters[2].identifier, characters[2].aliasName);
        TestBed.tick();
        service.begin(preset);

        service.hoverPiece(characters[1].identifier, true);
        expect(service.areaProspect()?.marks.map((mark) => mark.identifier)).toEqual([
          characters[1].identifier,
          characters[0].identifier,
        ]);

        service.hoverPiece(characters[2].identifier, true);
        expect(service.areaProspect()).toBeNull();

        service.setCaster('');
        expect(service.areaProspect()?.marks.map((mark) => mark.identifier)).toContain(characters[2].identifier);
      });

      it('follows a piece moved into reach while the pointer stays', () => {
        service.begin(preset);
        service.hoverPiece(characters[0].identifier, true);
        expect(service.areaProspect()?.marks.map((mark) => mark.identifier)).not.toContain(characters[3].identifier);

        characters[3].location.x = 100;
        TestBed.inject(ObjectChangeService).notifyChanged(characters[3].identifier);

        expect(service.areaProspect()?.marks.map((mark) => mark.identifier)).toContain(characters[3].identifier);
      });

      it('marks no piece this reader cannot see, though the press would strike it', () => {
        vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockImplementation(
          (character) => character !== characters[0]
        );
        service.begin(preset);
        service.hoverPiece(characters[1].identifier, true);

        expect(service.areaProspect()?.marks.map((mark) => mark.identifier)).toEqual([
          characters[1].identifier,
          characters[2].identifier,
        ]);
        vi.restoreAllMocks();
      });

      it('shows nothing for an effect with no area, while the next press names the caster, or where the pointer cannot hover', () => {
        service.begin(preset);
        service.hoverPiece(characters[1].identifier, true);
        expect(service.areaProspect()).not.toBeNull();

        service.changeCaster();
        expect(service.areaProspect()).toBeNull();
        service.changeCaster(false);

        canHover.set(false);
        expect(service.areaProspect()).toBeNull();
        canHover.set(true);

        service.cancel();
        expect(service.areaProspect()).toBeNull();
        preset.areaRadius = 0;
        service.begin(preset);
        expect(service.areaProspect()).toBeNull();
      });
    });
  });

  describe('cast from a piece by its slot, its menu or its sheet', () => {
    let fired: MockInstance<EffectCastService['fire']>;

    beforeEach(() => {
      fired = vi.spyOn(TestBed.inject(EffectCastService), 'fire');
      preset.targeting = 'single';
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('casts at once at the pieces aimed at, from the piece', () => {
      characters[1].targeted = true;

      const cast = service.castFrom(preset, characters[0]);

      expect(cast).not.toBe('held');
      expect(fired).toHaveBeenCalledTimes(1);
      expect(fired.mock.calls[0][1]).toEqual([characters[1]]);
      expect(fired.mock.calls[0][2]).toBe(characters[0]);
      expect(service.isPicking()).toBe(false);
    });

    it('holds an effect that needs somebody else ready with the piece as its caster when nobody is aimed at', () => {
      selection.selectObject(characters[3].identifier, characters[3].aliasName);

      expect(service.castFrom(preset, characters[0])).toBe('held');

      expect(fired).not.toHaveBeenCalled();
      expect(service.preset()).toBe(preset);
      expect(service.casterIdentifier()).toBe(characters[0].identifier);
      expect(service.picks()).toEqual([]);

      service.pick(characters[2].identifier);
      const cast = service.confirm();

      expect(fired).toHaveBeenCalledTimes(1);
      expect(cast?.casterIdentifier).toBe(characters[0].identifier);
      expect(cast?.targets.map((target) => target.identifier)).toEqual([characters[2].identifier]);
    });

    it('holds it ready when the piece itself is the only one aimed at, leaving the piece out of the targets', () => {
      characters[0].targeted = true;

      expect(service.castFrom(preset, characters[0])).toBe('held');

      expect(service.picks()).toEqual([]);
      expect(service.casterIdentifier()).toBe(characters[0].identifier);

      service.cancel();
      expect(characters[0].targeted).toBe(true);
    });

    it('casts an effect cast on oneself at once, on the piece', () => {
      preset.targeting = 'self';

      const cast = service.castFrom(preset, characters[0]);

      expect(cast).not.toBe('held');
      expect(fired.mock.calls[0][1]).toEqual([characters[0]]);
      expect(service.isPicking()).toBe(false);
    });

    it('casts nothing and holds nothing ready for a guest, whoever is aimed at and whatever the effect is cast on', () => {
      const cursor = PeerCursor.createMyCursor();
      cursor.role = PeerRole.Guest;

      expect(service.castFrom(preset, characters[0])).toBeNull();
      characters[1].targeted = true;
      expect(service.castFrom(preset, characters[0])).toBeNull();
      preset.targeting = 'self';
      expect(service.castFrom(preset, characters[0])).toBeNull();

      expect(fired).not.toHaveBeenCalled();
      expect(service.isPicking()).toBe(false);
      cursor.role = PeerRole.Player;
    });

    it('holds nothing ready for a piece that is not on the table', () => {
      const offTable = new GameCharacter();
      offTable.initialize();
      ObjectStore.instance.add(offTable, false);
      characters.push(offTable);
      vi.spyOn(offTable, 'isVisibleOnTable', 'get').mockReturnValue(false);

      expect(service.castFrom(preset, offTable)).not.toBe('held');
      expect(service.isPicking()).toBe(false);
    });
  });

  describe('telling of the cast a confirm made', () => {
    it('names the effect and the pieces shown picked, a new telling for each cast, and none for a cancel', () => {
      expect(service.lastConfirmed()).toBeNull();
      service.begin(preset);
      service.pick(characters[1].identifier);
      service.pick(characters[0].identifier);
      service.cancel();
      expect(service.lastConfirmed()).toBeNull();

      service.begin(preset);
      service.pick(characters[1].identifier);
      service.pick(characters[0].identifier);
      service.confirm();
      const first = service.lastConfirmed();
      expect(first).toEqual({ preset, shown: [characters[1].identifier, characters[0].identifier] });

      service.begin(preset);
      service.confirm();
      expect(service.lastConfirmed()).not.toBe(first);
      expect(service.lastConfirmed()?.preset).toBe(preset);
      expect(service.lastConfirmed()?.shown).toEqual([characters[0].identifier, characters[1].identifier]);
    });

    it('leaves out a piece cast at that this reader cannot see', () => {
      service.begin(preset);
      service.pick(characters[1].identifier);
      service.pick(characters[0].identifier);
      vi.spyOn(TestBed.inject(VisionService), 'isTokenVisible').mockImplementation(
        (character) => character !== characters[0]
      );
      TestBed.inject(ObjectChangeService).notifyChanged(characters[0].identifier);

      service.confirm();

      expect(service.lastConfirmed()?.shown).toEqual([characters[1].identifier]);
      vi.restoreAllMocks();
    });
  });
});
