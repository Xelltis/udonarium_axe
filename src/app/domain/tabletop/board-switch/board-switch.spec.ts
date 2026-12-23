import { TestBed } from '@angular/core/testing';
import { ObjectFactory } from '@axe/core/sync/object-factory';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import {
  BoardSwitch,
  faceSwitchOf,
  resetSwitch,
  spendSwitch,
  switchesOf,
  switchHasGoFor,
  switchOf,
  switchPressedOn,
  switchWasPressed,
} from '@axe/domain/tabletop/board-switch/board-switch';
import { defaultSwitchDefinition, newSwitchAction } from '@axe/domain/tabletop/board-switch/switch-definition';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { savedAttributes } from '@axe/testing/saved-attributes';

describe('BoardSwitch', () => {
  beforeEach(() => TestBed.configureTestingModule({}));

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  function switchOn(terrain: Terrain, face = ''): BoardSwitch {
    const made = new BoardSwitch();
    made.initialize();
    made.face = face;
    terrain.appendChild(made);
    return made;
  }

  it('is known to the object factory, so a saved switch is read back as one', () => {
    const made = ObjectFactory.instance.create('board-switch');

    expect(made).toBeInstanceOf(BoardSwitch);
    made?.destroy();
  });

  it('hangs under the block it belongs to, and is found there', () => {
    const terrain = Terrain.create('宝箱', 1, 1, 1, '', '');
    expect(terrain.boardSwitch).toBeNull();

    const made = switchOn(terrain);

    expect(switchOf(terrain)).toBe(made);
    expect(terrain.boardSwitch).toBe(made);
  });

  it('writes what it does and what has happened to it into the saved room', () => {
    const made = new BoardSwitch();
    made.initialize();
    made.write({ ...defaultSwitchDefinition(), label: 'lever' });

    const xml = ObjectSerializer.instance.toXml(made);

    expect(xml).toContain('<board-switch');
    expect(xml).toContain('definition="');
    expect(xml).toContain('lever');
    expect(xml).toContain('spentRound="-1"');
  });

  it('reads a switch saved with nothing on it as one that does nothing and was never pressed', () => {
    const made = new BoardSwitch();
    made.initialize();

    made.parseAttributes(savedAttributes({}));

    expect(made.def).toEqual(defaultSwitchDefinition());
    expect(made.spent).toBeFalsy();
    expect(made.retired).toBeFalsy();
    expect(made.lastRound).toBe(-1);
  });

  it('reads an empty round as never pressed rather than pressed in the first round', () => {
    const made = new BoardSwitch();
    made.initialize();

    made.parseAttributes(savedAttributes({ spentRound: '' }));
    expect(made.lastRound).toBe(-1);

    made.parseAttributes(savedAttributes({ spentRound: '3' }));
    expect(made.lastRound).toBe(3);
  });

  it('reads an update from a peer that hands over none of its settings as a switch that does nothing', () => {
    const made = new BoardSwitch();
    made.initialize();
    made.write({ ...defaultSwitchDefinition(), label: 'lever' });
    const context = made.toContext();

    made.apply({ ...context, syncData: { ...context.syncData, attributes: {} }, majorVersion: made.majorVersion + 1 });

    expect(made.def).toEqual(defaultSwitchDefinition());
    expect(made.lastRound).toBe(-1);
  });

  it('leaves the switch where it is when an older peer hands over the block it hangs under', () => {
    const terrain = Terrain.create('宝箱', 1, 1, 1, '', '');
    const before = terrain.toContext();
    const made = switchOn(terrain);
    made.write({ ...defaultSwitchDefinition(), label: 'open' });

    terrain.apply({ ...before, majorVersion: terrain.majorVersion + 1 });

    expect(terrain.boardSwitch).toBe(made);
    expect(made.def.label).toBe('open');
  });

  it('carries what a newer version wrote through a press written by this one', () => {
    const made = new BoardSwitch();
    made.initialize();
    const newer = JSON.stringify({ v: 2, label: 'lever', range: 2, actions: [{ kind: 'weather', strength: 3 }] });
    made.definition = newer;

    made.spentRound = 4;
    made.spentBy = 'hero';

    expect(made.definition).toBe(newer);
  });

  it('writes nothing where what it does has not changed, so an idle panel sends nothing', () => {
    const made = new BoardSwitch();
    made.initialize();
    made.write({ ...defaultSwitchDefinition(), actions: [{ ...newSwitchAction('say'), text: 'hi' }] });
    const version = made.majorVersion;

    made.write(made.def);

    expect(made.majorVersion).toBe(version);
  });

  describe('the faces it sits on', () => {
    it('finds the switch on the whole block apart from those on its faces, whichever was hung first', () => {
      const terrain = Terrain.create('壁', 1, 1, 1, '', '');
      const north = switchOn(terrain, 'n');
      const whole = switchOn(terrain);
      const top = switchOn(terrain, 'top');

      expect(switchesOf(terrain)).toEqual([north, whole, top]);
      expect(switchOf(terrain)).toBe(whole);
      expect(terrain.boardSwitch).toBe(whole);
      expect(faceSwitchOf(terrain, 'n')).toBe(north);
      expect(faceSwitchOf(terrain, 'top')).toBe(top);
      expect(faceSwitchOf(terrain, 'e')).toBeNull();
    });

    it('has no switch on the whole block where only its faces carry one', () => {
      const terrain = Terrain.create('壁', 1, 1, 1, '', '');
      terrain.isLocked = true;
      const side = switchOn(terrain, 'h2');

      expect(switchOf(terrain)).toBeNull();
      expect(terrain.pressedSwitchOn()).toBeNull();
      expect(terrain.pressedSwitchOn('h2')).toBe(side);
      expect(terrain.isPressable).toBe(true);
      expect(switchesOf(null)).toEqual([]);
    });

    it('presses the switch on the face pressed, else the one on the whole block, and none put away', () => {
      const terrain = Terrain.create('壁', 1, 1, 1, '', '');
      terrain.isLocked = true;
      const whole = switchOn(terrain);
      const north = switchOn(terrain, 'n');

      expect(switchPressedOn(terrain, 'n')).toBe(north);
      expect(switchPressedOn(terrain, 'e')).toBe(whole);
      expect(switchPressedOn(terrain, '')).toBe(whole);
      north.retired = true;
      expect(switchPressedOn(terrain, 'n')).toBe(whole);
      whole.retired = true;
      expect(switchPressedOn(terrain, 'n')).toBeNull();
      expect(terrain.isPressable).toBe(false);
      expect(terrain.hasSwitch).toBe(true);
    });

    it('presses past a switch that does nothing but listen, as past one put away', () => {
      const terrain = Terrain.create('壁', 1, 1, 1, '', '');
      terrain.isLocked = true;
      const whole = switchOn(terrain);
      whole.write({ ...defaultSwitchDefinition(), actions: [newSwitchAction('say')], when: ['heard'] });

      expect(switchPressedOn(terrain, '')).toBeNull();
      expect(terrain.isPressable).toBe(false);
      whole.write({ ...whole.def, when: ['press', 'heard'] });
      expect(switchPressedOn(terrain, '')).toBe(whole);
      expect(terrain.isPressable).toBe(true);
    });

    it('presses nothing on a block not locked in place, which a press takes up instead', () => {
      const terrain = Terrain.create('壁', 1, 1, 1, '', '');
      switchOn(terrain);

      expect(terrain.pressedSwitchOn()).toBeNull();
      expect(terrain.isPressable).toBe(false);
    });

    it('reads a face this version does not know as the whole block', () => {
      const made = new BoardSwitch();
      made.initialize();

      made.parseAttributes(savedAttributes({ face: 'h9' }));
      expect(made.faceName).toBe('');

      made.parseAttributes(savedAttributes({ face: 'w' }));
      expect(made.faceName).toBe('w');
    });
  });

  describe('going on and off, and being stopped', () => {
    it('reads a switch saved before either as off and working', () => {
      const made = new BoardSwitch();
      made.initialize();

      made.parseAttributes(savedAttributes({}));

      expect(made.faceName).toBe('');
      expect(made.isOn).toBe(false);
      expect(made.isDisabled).toBe(false);
    });

    it('reads empty text, nought or false as off, rather than as on', () => {
      const made = new BoardSwitch();
      made.initialize();

      for (const written of ['', '0', 'false', ' FALSE ']) {
        made.on = written as unknown as boolean;
        made.disabled = written as unknown as boolean;
        expect(made.isOn, JSON.stringify(written)).toBe(false);
        expect(made.isDisabled, JSON.stringify(written)).toBe(false);
      }

      made.on = 'true' as unknown as boolean;
      made.disabled = 1 as unknown as boolean;
      expect(made.isOn).toBe(true);
      expect(made.isDisabled).toBe(true);
    });

    it('writes its face, whether it is on and whether it is stopped into the saved room, and reads them back', () => {
      const made = new BoardSwitch();
      made.initialize();
      made.face = 'e';
      made.on = true;
      made.disabled = true;

      const read = ObjectSerializer.instance.parseXml(ObjectSerializer.instance.toXml(made)) as BoardSwitch;

      expect(read).toBeInstanceOf(BoardSwitch);
      expect(read.faceName).toBe('e');
      expect(read.isOn).toBe(true);
      expect(read.isDisabled).toBe(true);
    });

    it('counts one a press left on as pressed, and sets it back off without starting it again', () => {
      const made = new BoardSwitch();
      made.initialize();
      made.on = true;
      made.disabled = true;
      expect(switchWasPressed(made)).toBe(true);

      resetSwitch(made);

      expect(made.isOn).toBe(false);
      expect(made.isDisabled).toBe(true);
      expect(switchWasPressed(made)).toBe(false);
    });
  });

  describe('counting its presses', () => {
    function counting(repeat: 'always' | 'once' | 'oncePerPiece' | 'oncePerRound'): BoardSwitch {
      const made = new BoardSwitch();
      made.initialize();
      made.write({ ...defaultSwitchDefinition(), repeat });
      return made;
    }

    it('goes any number of times where it is not counted', () => {
      const made = counting('always');
      spendSwitch(made, 'hero', 1);

      expect(switchHasGoFor(made, 'hero', 1)).toBe(true);
      expect(switchWasPressed(made)).toBe(false);
    });

    it('goes once for everybody, once for each presser, or once a round', () => {
      const once = counting('once');
      spendSwitch(once, 'hero', 1);
      expect(switchHasGoFor(once, 'rogue', 1)).toBe(false);

      const each = counting('oncePerPiece');
      spendSwitch(each, 'hero', 1);
      expect(switchHasGoFor(each, 'hero', 1)).toBe(false);
      expect(switchHasGoFor(each, 'rogue', 1)).toBe(true);

      const perRound = counting('oncePerRound');
      spendSwitch(perRound, 'hero', 2);
      expect(switchHasGoFor(perRound, 'rogue', 2)).toBe(false);
      expect(switchHasGoFor(perRound, 'rogue', 3)).toBe(true);
    });

    it('forgets every press when the master sets it again', () => {
      const made = counting('once');
      spendSwitch(made, 'hero', 1);
      expect(switchWasPressed(made)).toBe(true);

      resetSwitch(made);

      expect(switchWasPressed(made)).toBe(false);
      expect(switchHasGoFor(made, 'hero', 1)).toBe(true);
    });

    it('counts one a press put away as pressed, and sets it back out when set again', () => {
      const made = counting('always');
      made.retired = true;
      expect(switchWasPressed(made)).toBe(true);

      resetSwitch(made);

      expect(made.retired).toBe(false);
      expect(switchWasPressed(made)).toBe(false);
    });
  });

  it('reads a saved block that carries something this version has never heard of as the block it is', () => {
    const saved =
      '<terrain><data name="terrain"><data name="common"><data name="name">丘</data></data></data>' +
      '<board-switch-next definition="{}"></board-switch-next></terrain>';
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    const read = ObjectSerializer.instance.parseXml(saved);

    expect(read).toBeInstanceOf(Terrain);
    expect((read as Terrain).name).toBe('丘');
    expect((read as Terrain).boardSwitch).toBeNull();
    error.mockRestore();
  });
});
