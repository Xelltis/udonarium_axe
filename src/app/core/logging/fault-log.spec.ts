import {
  forgetFaults,
  keptFaults,
  MAX_FAULT_LENGTH,
  MAX_FAULTS,
  noteFault,
  watchUncaughtFaults,
} from '@axe/core/logging/fault-log';
import { Logger, LogLevel } from '@axe/core/logging/logger';

describe('the faults a page keeps', () => {
  beforeEach(() => forgetFaults());
  afterEach(() => forgetFaults());

  it('keeps what the logger warns and tells of, even where the console is told nothing', () => {
    expect(Logger.getLevel()).toBe(LogLevel.NONE);
    Logger.info('only for the console');
    Logger.warn('[Chat] slow');
    Logger.error('[Room] could not open', new TypeError('no room'));

    expect(keptFaults().map((fault) => fault.level)).toEqual(['warn', 'error']);
    expect(keptFaults()[0].text).toBe('[Chat] slow');
    expect(keptFaults()[1].text).toMatch(/^\[Room\] could not open TypeError: no room/);
  });

  it('keeps the newest of them and lets the oldest go', () => {
    for (let at = 0; at < MAX_FAULTS + 5; at++) noteFault('warn', `fault ${at}`, [], at);

    expect(keptFaults()).toHaveLength(MAX_FAULTS);
    expect(keptFaults()[0].text).toBe('fault 5');
  });

  it('says of a thing handed along only what kind it is, not what it holds', () => {
    class Piece {
      name = 'アキラの馬';
    }
    noteFault('warn', 'could not move', [new Piece(), { password: 'secret' }, null]);

    expect(keptFaults()[0].text).toBe('could not move [Piece] [Object]');
  });

  it('cuts off words that run on', () => {
    noteFault('error', 'x'.repeat(MAX_FAULT_LENGTH * 2));

    expect(keptFaults()[0].text).toHaveLength(MAX_FAULT_LENGTH);
  });

  it('keeps what nothing caught, until it is told to stop', () => {
    const page = new EventTarget() as unknown as Window;
    const stop = watchUncaughtFaults(page);
    const thrown = Object.assign(new Event('error'), { message: 'boom', error: new RangeError('too far') });
    const refused = Object.assign(new Event('unhandledrejection'), { reason: new Error('nobody waited') });
    page.dispatchEvent(thrown);
    page.dispatchEvent(refused);
    page.dispatchEvent(Object.assign(new Event('error'), { message: 'Script error.', error: null }));
    stop();
    page.dispatchEvent(thrown);

    expect(keptFaults()).toHaveLength(3);
    expect(keptFaults()[2].text).toBe('Script error.');
    expect(keptFaults()[0].text).toMatch(/^Uncaught RangeError: too far/);
    expect(keptFaults()[1].text).toMatch(/^Unhandled rejection: Error: nobody waited/);
  });
});
