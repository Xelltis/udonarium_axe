import { TestBed } from '@angular/core/testing';
import {
  emitDiceRolled,
  emitLineSaid,
  emitMessageAdded,
  lineToHear$,
  LineToHearEvent,
} from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { ObjectStore } from '@axe/core/sync/object-store';
import { lazyLoadsSettled } from '@axe/core/util/lazy-loads';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { defaultSwitchDefinition, SwitchDefinition } from '@axe/domain/tabletop/board-switch/switch-definition';
import { newSwitchWord, noSwitchHeard } from '@axe/domain/tabletop/board-switch/switch-heard';
import { SwitchHeardEventHandlerService } from '@axe/features/tabletop/board-switch/switch-heard-event-handler.service';
import { SwitchHearingService } from '@axe/features/tabletop/board-switch/switch-hearing.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const NO_TRAIL = { chain: [], presser: '', seat: '' };

describe('SwitchHeardEventHandlerService', () => {
  let hearHere: ReturnType<typeof vi.fn>;
  let hearFor: ReturnType<typeof vi.fn>;

  function switchSaying(change: Partial<SwitchDefinition>): void {
    const made = new BoardSwitch();
    made.initialize();
    made.write({ ...defaultSwitchDefinition(), ...change });
  }

  async function settled(): Promise<void> {
    await lazyLoadsSettled();
    await new Promise((done) => setTimeout(done, 0));
  }

  beforeEach(() => {
    hearHere = vi.fn();
    hearFor = vi.fn(async () => undefined);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(SwitchHearingService, { useValue: { hearHere, hearFor } });
    TestBed.inject(SwitchHeardEventHandlerService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setNetworkIsolated(false);
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('hands on a line said here where some switch may hear it, and fetches nothing where none may', async () => {
    switchSaying({});
    emitLineSaid({ messageIdentifier: 'line-1', trail: null });
    await settled();
    expect(hearHere).not.toHaveBeenCalled();

    switchSaying({ when: ['heard'], heard: { ...noSwitchHeard(), words: [newSwitchWord('鍵')] } });
    emitLineSaid({ messageIdentifier: 'line-2', trail: null });
    await settled();
    expect(hearHere.mock.calls).toEqual([[{ line: 'line-2', rolled: '', trail: NO_TRAIL }]]);
  });

  it('hands on every line on a room server, which may keep a switch that listens from this seat', async () => {
    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');

    emitLineSaid({ messageIdentifier: 'line-1', trail: null });
    await settled();

    expect(hearHere).toHaveBeenCalledOnce();
  });

  it('hands on the answer to a roll with the switches that led to the line rolled', async () => {
    switchSaying({ when: ['heard'], heard: { ...noSwitchHeard(), words: [newSwitchWord('鍵')] } });
    const trail = { chain: ['bell'], presser: 'hero', seat: 'me' };

    emitLineSaid({ messageIdentifier: 'rolls', trail });
    emitDiceRolled({ sourceMessageIdentifier: 'rolls', resultMessageIdentifier: 'answer' });
    emitDiceRolled({ sourceMessageIdentifier: 'typed', resultMessageIdentifier: 'other' });
    await settled();

    expect(hearHere.mock.calls.slice(1)).toEqual([
      [{ line: 'answer', rolled: 'rolls', trail }],
      [{ line: 'other', rolled: 'typed', trail: NO_TRAIL }],
    ]);
  });

  it('hands on no line that comes in, and none while a recording plays', async () => {
    switchSaying({ when: ['heard'], heard: { ...noSwitchHeard(), words: [newSwitchWord('鍵')] } });

    emitMessageAdded({ tabIdentifier: 'tab', messageIdentifier: 'came' });
    setNetworkIsolated(true);
    emitLineSaid({ messageIdentifier: 'replayed', trail: null });
    emitDiceRolled({ sourceMessageIdentifier: 'replayed', resultMessageIdentifier: 'answer' });
    await settled();

    expect(hearHere).not.toHaveBeenCalled();
  });

  it('hands on what another seat asks to have heard', async () => {
    const asked: LineToHearEvent & { from: string } = { line: 'line-1', rolled: '', trail: NO_TRAIL, from: 'pl-peer' };

    lineToHear$.emit(asked);
    await settled();

    expect(hearFor).toHaveBeenCalledExactlyOnceWith(asked);
  });
});
