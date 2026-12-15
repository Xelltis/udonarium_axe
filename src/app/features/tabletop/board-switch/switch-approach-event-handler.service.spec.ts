import { TestBed } from '@angular/core/testing';
import { emitPieceStepped } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import {
  defaultSwitchDefinition,
  SwitchDefinition,
  SwitchMoment,
} from '@axe/domain/tabletop/board-switch/switch-definition';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { moveGridOf } from '@axe/domain/tabletop/move/move-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { SwitchApproachEventHandlerService } from '@axe/features/tabletop/board-switch/switch-approach-event-handler.service';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { vi } from 'vitest';

const GRID = 50;

describe('SwitchApproachEventHandlerService', () => {
  let table: GameTable;
  let presses: SwitchPressService;
  let pressed: { target: BoardSwitch; options: unknown }[];
  let told: string[];
  let walker: GameCharacter;

  function switchOn(host: GameCharacter | Terrain, when: SwitchMoment[], change: Partial<SwitchDefinition> = {}) {
    const made = new BoardSwitch();
    made.initialize();
    made.write({
      ...defaultSwitchDefinition(),
      when,
      actions: [{ kind: 'say', text: 'x', delayMs: 0, extra: {} }],
      ...change,
    });
    host.appendChild(made);
    return made;
  }

  /** A block standing on cells of the table, `width` across, with a switch under it. */
  function plateAt(col: number, row: number, when: SwitchMoment[], width = 1): BoardSwitch {
    const plate = Terrain.create('感圧板', width, 1, 1, '', '');
    plate.location = { name: 'table', x: col * GRID, y: row * GRID } as never;
    return switchOn(plate, when);
  }

  const cell = (col: number, row: number) => cellIndexOf(moveGridOf(table), col, row);

  /** Tells of a step a hand took the walker, and lets what it set going answer. */
  async function step(from: [number, number] | null, to: [number, number], ending: boolean): Promise<void> {
    emitPieceStepped({ piece: walker.identifier, from: from ? cell(...from) : -1, cell: cell(...to), ending });
    await new Promise((done) => setTimeout(done, 0));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    table = new GameTable();
    table.width = 12;
    table.height = 12;
    table.gridSize = GRID;
    table.initialize();
    TableSelecter.instance.viewTableIdentifier = table.identifier;
    presses = TestBed.inject(SwitchPressService);
    pressed = [];
    vi.spyOn(presses, 'press').mockImplementation(async (target, options) => {
      pressed.push({ target, options });
      return 'pressed';
    });
    told = [];
    vi.spyOn(TestBed.inject(SwitchNoticeService), 'showAtPointer').mockImplementation((text) => told.push(text));
    walker = GameCharacter.create('歩き手', 1, '');
    walker.location = { name: 'table', x: 0, y: 0 } as never;
    TestBed.inject(SwitchApproachEventHandlerService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('presses a switch as a walk ends on what it hangs over, as the piece moved, set off rather than pressed', async () => {
    const plate = plateAt(5, 5, ['press', 'stop']);

    await step([4, 5], [5, 5], false);
    expect(pressed).toEqual([]);

    await step([4, 5], [5, 5], true);
    expect(pressed).toEqual([{ target: plate, options: { presser: walker, approach: true } }]);
  });

  it('presses one that goes off as it is stepped on once, as the piece steps onto it from off it', async () => {
    const plate = plateAt(5, 5, ['enter'], 2);

    await step([3, 5], [4, 5], false);
    await step([4, 5], [5, 5], false);
    await step([5, 5], [6, 5], false);
    await step([6, 5], [7, 5], true);

    expect(pressed.map(({ target }) => target)).toEqual([plate]);
  });

  it('presses one that goes off as a walk ends beside it, eight ways round, but not on it or farther off', async () => {
    const plate = plateAt(5, 5, ['adjacent']);

    await step(null, [6, 6], true);
    await step(null, [5, 5], true);
    await step(null, [7, 5], true);

    expect(pressed.map(({ target }) => target)).toEqual([plate]);
  });

  it('leaves alone a switch only a press sets off, one on a face of a block, one put away and the piece’s own', async () => {
    plateAt(5, 5, ['press']);
    plateAt(5, 5, ['stop']).face = 'n';
    plateAt(5, 5, ['stop']).retired = true;
    walker.location = { name: 'table', x: 5 * GRID, y: 5 * GRID } as never;
    switchOn(walker, ['stop', 'enter', 'adjacent']);

    await step([4, 5], [5, 5], true);

    expect(pressed).toEqual([]);
  });

  it('presses the switch of ground that is pressed, on the table on view alone', async () => {
    const groundOn = (on: GameTable, moment: string) => {
      const ground = new TableTrigger();
      ground.initialize();
      ground.col = 5;
      ground.row = 5;
      ground.moment = moment;
      on.appendChild(ground);
      const made = new BoardSwitch();
      made.initialize();
      made.write({
        ...defaultSwitchDefinition(),
        when: ['stop'],
        actions: [{ kind: 'say', text: 'x', delayMs: 0, extra: {} }],
      });
      ground.appendChild(made);
      return made;
    };
    const elsewhere = new GameTable();
    elsewhere.initialize();
    const pressedGround = groundOn(table, 'press');
    groundOn(table, 'stop');
    groundOn(elsewhere, 'press');

    await step([4, 5], [5, 5], true);

    expect(pressed.map(({ target }) => target)).toEqual([pressedGround]);
  });

  it('presses nothing for a piece that is off the table', async () => {
    plateAt(5, 5, ['stop']);
    walker.location = { name: 'graveyard', x: 0, y: 0 } as never;

    await step([4, 5], [5, 5], true);

    expect(pressed).toEqual([]);
  });

  it('tells the words of what a switch asks for where that is not met, and nothing for any other refusal', async () => {
    const plate = plateAt(5, 5, ['stop']);
    plate.write({ ...plate.def, refusal: '鍵がかかっている' });
    vi.mocked(presses.press).mockResolvedValueOnce('unmet').mockResolvedValueOnce('spent');

    await step([4, 5], [5, 5], true);
    await step([4, 5], [5, 5], true);

    expect(told).toEqual(['鍵がかかっている']);
  });
});
