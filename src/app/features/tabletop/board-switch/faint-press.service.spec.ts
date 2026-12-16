import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { FaintConcealedService } from '@axe/application/tabletop/faint-concealed.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { defaultSwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { type SwitchFace, WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { BlockFaceService } from '@axe/features/tabletop/board-switch/block-face.service';
import { BoardSwitchMenuService } from '@axe/features/tabletop/board-switch/board-switch-menu.service';
import { FaintPressService } from '@axe/features/tabletop/board-switch/faint-press.service';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function hang(host: GameCharacter | Terrain, face: SwitchFace = WHOLE_SWITCH_FACE): BoardSwitch {
  const target = new BoardSwitch();
  target.initialize();
  target.write({ ...defaultSwitchDefinition(), label: face || 'whole' });
  target.face = face;
  host.appendChild(target);
  return target;
}

function block(): Terrain {
  const made = new Terrain();
  made.initialize();
  return made;
}

/** A click on the page at a point, as the table hands one on. */
function clickAt(x: number, y: number): MouseEvent {
  return Object.defineProperties(new MouseEvent('click', { clientX: x, clientY: y }), {
    pageX: { value: x },
    pageY: { value: y },
  });
}

describe('FaintPressService', () => {
  const master = signal(true);
  const faint = new Set<string>();
  const switchEntry: ContextMenuAction = { name: 'a switch entry', action: () => {} };
  let press: ReturnType<typeof vi.fn>;
  let show: ReturnType<typeof vi.fn>;
  let open: ReturnType<typeof vi.fn>;
  let revealByHand: ReturnType<typeof vi.fn>;
  let entriesFor: ReturnType<typeof vi.fn>;
  let landsOn: SwitchFace;
  let presses: FaintPressService;

  beforeEach(() => {
    master.set(true);
    faint.clear();
    landsOn = WHOLE_SWITCH_FACE;
    press = vi.fn(async () => 'pressed');
    show = vi.fn();
    open = vi.fn();
    revealByHand = vi.fn(() => true);
    entriesFor = vi.fn(() => [switchEntry]);
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: TRANSLATE_FN, useValue: (key: string) => key }],
    });
    TestBed.overrideProvider(FaintConcealedService, {
      useValue: { isFaint: (identifier: string) => faint.has(identifier) },
    });
    TestBed.overrideProvider(BoardSwitchService, { useValue: { canEdit: master } });
    TestBed.overrideProvider(ConcealmentService, { useValue: { revealByHand } });
    TestBed.overrideProvider(BoardSwitchMenuService, { useValue: { entriesFor } });
    TestBed.overrideProvider(SwitchPressService, {
      useValue: { press, refusalWords: (refusal: string) => `refused.${refusal}` },
    });
    TestBed.overrideProvider(SwitchNoticeService, { useValue: { show } });
    TestBed.overrideProvider(BlockFaceService, {
      useValue: { faceAt: () => landsOn, faceAtPointer: () => landsOn },
    });
    TestBed.overrideProvider(ContextMenuService, { useValue: { open } });
    TestBed.overrideProvider(PointerDeviceService, {
      useValue: { isAllowedToOpenContextMenu: true, pointers: [{ x: 5, y: 6, z: 0 }] },
    });
    presses = TestBed.inject(FaintPressService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    TestBed.resetTestingModule();
  });

  it('hands the table nothing for a thing it does not draw faint, and no element for one it does', () => {
    const piece = GameCharacter.create('村人', 1, '');

    expect(presses.entryOf(piece.identifier)).toBeUndefined();
    faint.add(piece.identifier);
    expect(presses.entryOf(piece.identifier)?.element).toBeNull();
  });

  it('presses the switch on a piece drawn faint on a click', async () => {
    const piece = GameCharacter.create('村人', 1, '');
    const target = hang(piece);

    await presses.press(piece, clickAt(30, 40));

    expect(press).toHaveBeenCalledWith(target);
    expect(show).not.toHaveBeenCalled();
  });

  it('presses the switch on the face of a block drawn faint that a click lands on, else its whole one', async () => {
    const wall = block();
    const whole = hang(wall);
    const north = hang(wall, 'n');

    landsOn = 'n';
    await presses.press(wall, clickAt(30, 40));
    landsOn = 'e';
    await presses.press(wall, clickAt(30, 40));

    expect(press.mock.calls.map(([held]) => held)).toEqual([north, whole]);
  });

  it('says beside the pointer why a press was turned away', async () => {
    const piece = GameCharacter.create('村人', 1, '');
    hang(piece);
    press.mockResolvedValueOnce('tooFar');

    await presses.press(piece, clickAt(30, 40));

    expect(show).toHaveBeenCalledWith('refused.tooFar', 30, 40);
  });

  it('does nothing on a click on a thing drawn faint that carries no switch', async () => {
    const piece = GameCharacter.create('村人', 1, '');

    await presses.press(piece, clickAt(30, 40));

    expect(press).not.toHaveBeenCalled();
  });

  it('offers the master bringing the thing back first, then the entries of its switches', () => {
    const wall = block();
    landsOn = 'n';

    const entries = presses.entriesOf(wall);
    entries[0].action?.();

    expect(entries.map((entry) => entry.name)).toEqual(['feature.boardSwitch.menu.reveal', 'a switch entry']);
    expect(revealByHand).toHaveBeenCalledWith(wall);
    expect(entriesFor).toHaveBeenCalledWith(wall, { isDoor: false, face: 'n' });
  });

  it('offers an owner who is not the master the entries of its switches alone', () => {
    master.set(false);
    const piece = GameCharacter.create('村人', 1, '');

    expect(presses.entriesOf(piece).map((entry) => entry.name)).toEqual(['a switch entry']);
    expect(entriesFor).toHaveBeenCalledWith(piece, { isDoor: false });
  });

  it('opens the menu at the pointer on a right click, named after the thing', () => {
    const piece = GameCharacter.create('村人', 1, '');
    faint.add(piece.identifier);

    presses.entryOf(piece.identifier)?.openMenu();

    expect(open).toHaveBeenCalledWith({ x: 5, y: 6, z: 0 }, expect.any(Array), '村人');
  });

  it('opens no menu where there is nothing on it', () => {
    master.set(false);
    entriesFor.mockReturnValue([]);
    const piece = GameCharacter.create('村人', 1, '');
    faint.add(piece.identifier);

    presses.entryOf(piece.identifier)?.openMenu();

    expect(open).not.toHaveBeenCalled();
  });
});
