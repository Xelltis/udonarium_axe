import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { switchesOf, switchOf } from '@axe/domain/tabletop/board-switch/board-switch';
import { defaultSwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('BoardSwitchService', () => {
  const master = signal(true);
  let switches: BoardSwitchService;

  beforeEach(() => {
    master.set(true);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(RolePermissionService, { useValue: { isGameMaster: () => master() } });
    switches = TestBed.inject(BoardSwitchService);
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.pieceOverlay);
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    TestBed.resetTestingModule();
  });

  it('hangs a switch under a piece for the master, and finds it there the next time', () => {
    const piece = GameCharacter.create('村人', 1, '');

    const made = switches.ensure(piece);

    expect(made).not.toBeNull();
    expect(switchOf(piece)).toBe(made);
    expect(switches.ensure(piece)).toBe(made);
  });

  it('hangs one switch on each face of a block, apart from the one on the whole of it', () => {
    const wall = Terrain.create('壁', 1, 1, 2, '', '');

    const north = switches.ensure(wall, 'n');
    const top = switches.ensure(wall, 'top');

    expect(north?.faceName).toBe('n');
    expect(switches.ensure(wall, 'n')).toBe(north);
    expect(switchOf(wall)).toBeNull();
    expect(switchesOf(wall)).toEqual([north, top]);
  });

  it('puts the switch on the whole of a block before those on its faces, which an older version presses first', () => {
    const wall = Terrain.create('壁', 1, 1, 2, '', '');
    const north = switches.ensure(wall, 'n');

    const whole = switches.ensure(wall);

    expect(switchesOf(wall)).toEqual([whole, north]);
  });

  it('makes no switch for a player, nor under what may carry none', () => {
    const table = new GameTable();
    table.initialize();
    expect(switches.ensure(table)).toBeNull();

    master.set(false);
    expect(switches.ensure(Terrain.create('壁', 1, 1, 1, '', ''))).toBeNull();
  });

  it('names a switch by its label, telling the master alone whether one going on and off by turns is on', () => {
    const lever = switches.ensure(Terrain.create('レバー', 1, 1, 1, '', ''))!;
    lever.write({ ...defaultSwitchDefinition(), label: ' 跳ね橋 ', flow: 'toggle' });
    const t = TestBed.inject(TRANSLATE_FN);
    const withState = (state: 'on' | 'off') =>
      t('feature.boardSwitch.withState', { label: '跳ね橋', state: t(`feature.boardSwitch.state.${state}`) });

    expect(switches.labelOf(lever)).toBe(withState('off'));
    lever.on = true;
    expect(switches.labelOf(lever)).toBe(withState('on'));
    master.set(false);
    expect(switches.labelOf(lever)).toBe('跳ね橋');
    lever.write({ ...lever.def, label: '' });
    expect(switches.labelOf(lever)).toBe(t('feature.boardSwitch.unlabeled'));
  });

  it('stops a switch working and lets it work again for the master alone', () => {
    const held = switches.ensure(Terrain.create('扉', 1, 1, 1, '', ''))!;

    switches.setDisabled(held, true);
    expect(held.isDisabled).toBe(true);
    master.set(false);
    switches.setDisabled(held, false);
    expect(held.isDisabled).toBe(true);
    master.set(true);
    switches.setDisabled(held, false);
    expect(held.isDisabled).toBe(false);
  });

  it('takes one switch off and leaves the others where they are', () => {
    const wall = Terrain.create('壁', 1, 1, 2, '', '');
    const whole = switches.ensure(wall)!;
    const north = switches.ensure(wall, 'n')!;

    switches.remove(north);

    expect(switchesOf(wall)).toEqual([whole]);
  });

  it('sets a pressed switch again, and hides the ground a press gave away once more', () => {
    const ground = new TableTrigger();
    ground.initialize();
    const held = switches.ensure(ground)!;
    held.spent = true;
    ground.found = true;

    switches.reset(held);

    expect(held.spent).toBe(false);
    expect(ground.found).toBe(false);
  });

  it('changes nothing for a player', () => {
    const wall = Terrain.create('壁', 1, 1, 2, '', '');
    const held = switches.ensure(wall)!;
    held.spent = true;
    master.set(false);

    switches.reset(held);
    switches.remove(held);

    expect(held.spent).toBe(true);
    expect(switchOf(wall)).toBe(held);
  });

  it('marks what carries a switch for the master until the master hides the marks, and never for a player', () => {
    const overlay = TestBed.inject(PieceOverlayPreferenceService);
    expect(switches.marksShown()).toBe(true);

    overlay.toggleSwitchMarks();
    expect(switches.marksShown()).toBe(false);

    overlay.toggleSwitchMarks();
    master.set(false);
    expect(switches.marksShown()).toBe(false);
  });
});
