import { TestBed } from '@angular/core/testing';
import { ReloadCheck } from '@axe/domain/peer/reload-check';

describe('ReloadCheck', () => {
  let reloadCheck: ReloadCheck;

  beforeEach(() => {
    TestBed.configureTestingModule({});

    reloadCheck = new ReloadCheck('ReloadCheck');
    (reloadCheck as unknown as Record<string, () => void>).createDataElements();
    reloadCheck.initialize();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('reloadCheckStart()', () => {
    it('allows the reload without asking while it is online', () => {
      reloadCheck.reloadCheckStart(true);
      expect(reloadCheck.isLoadOk()).toBe(true);
    });

    it('allows it, having asked, while it is offline', () => {
      reloadCheck.reloadCheckStart(false);
      expect(reloadCheck.isLoadOk()).toBe(true);
    });
  });

  describe('reset()', () => {
    it('leaves nothing answered once a load ends, an agreed load included, so room data read after asks again', () => {
      const confirm = vi.fn().mockReturnValue(false);
      window.confirm = confirm;
      reloadCheck.agreeInAdvance();

      reloadCheck.reset();

      expect([reloadCheck.answerWithheldCheck(), reloadCheck.answerCheck()]).toEqual([false, false]);
      expect(confirm).toHaveBeenCalledOnce();
    });
  });

  describe('agreeInAdvance()', () => {
    it('asks neither question again for a load the person agreed to before it began', () => {
      reloadCheck.reloadCheckStart(true);
      const confirm = vi.fn().mockReturnValue(false);
      window.confirm = confirm;

      reloadCheck.agreeInAdvance();

      expect([reloadCheck.answerWithheldCheck(), reloadCheck.answerCheck(), reloadCheck.isLoadOk()]).toEqual([
        true,
        true,
        true,
      ]);
      expect(confirm).not.toHaveBeenCalled();
    });
  });

  describe('answerWithheldCheck()', () => {
    it('asks once for a load, in a room or out of one, and stops the rest of it when declined', () => {
      reloadCheck.reloadCheckStart(false);
      const confirm = vi.fn().mockReturnValue(false);
      window.confirm = confirm;

      expect(reloadCheck.answerWithheldCheck()).toBe(false);
      expect(reloadCheck.answerWithheldCheck()).toBe(false);

      expect(confirm).toHaveBeenCalledTimes(1);
      expect(reloadCheck.isLoadOk()).toBe(false);
    });

    it('asks nothing more in a room once it is declined, the overwrite of the chat beside it included', () => {
      reloadCheck.reloadCheckStart(true);
      const confirm = vi.fn().mockReturnValue(false);
      window.confirm = confirm;

      reloadCheck.answerWithheldCheck();
      confirm.mockReturnValue(true);

      expect(reloadCheck.answerCheck()).toBe(false);
      expect(confirm).toHaveBeenCalledTimes(1);
    });

    it('asks afresh for the next load', () => {
      reloadCheck.reloadCheckStart(true);
      window.confirm = vi.fn().mockReturnValue(false);
      reloadCheck.answerWithheldCheck();
      reloadCheck.reloadCheckStart(true);
      window.confirm = vi.fn().mockReturnValue(true);

      expect(reloadCheck.answerWithheldCheck()).toBe(true);
    });
  });

  describe('answerCheck()', () => {
    it('allows it without asking offline', () => {
      reloadCheck.reloadCheckStart(false);
      expect(reloadCheck.answerCheck()).toBe(true);
    });

    it('asks first online', () => {
      reloadCheck.reloadCheckStart(true);
      window.confirm = vi.fn().mockReturnValue(true);
      expect(reloadCheck.answerCheck()).toBe(true);
      expect(window.confirm).toHaveBeenCalledOnce();
    });

    it('refuses it when the question is dismissed', () => {
      reloadCheck.reloadCheckStart(true);
      window.confirm = vi.fn().mockReturnValue(false);
      expect(reloadCheck.answerCheck()).toBe(false);
    });

    it('asks only once', () => {
      reloadCheck.reloadCheckStart(true);
      window.confirm = vi.fn().mockReturnValue(true);
      reloadCheck.answerCheck();
      reloadCheck.answerCheck();
      expect(window.confirm).toHaveBeenCalledOnce();
    });
  });

  describe('isLoadOk()', () => {
    it('is true to begin with', () => {
      expect(reloadCheck.isLoadOk()).toBe(true);
    });
  });

  describe('a seat the room keeps from bringing room data in', () => {
    /** Keeps the seat from room data, and notes each time it is told so. */
    function keepSeatOut(): { told: number } {
      const seat = { told: 0 };
      reloadCheck.seat = { mayBringIn: () => false, tellRefused: () => seat.told++ };
      return seat;
    }

    it.each([
      ['in a room', (check: ReloadCheck) => check.reloadCheckStart(true)],
      ['out of one', (check: ReloadCheck) => check.reloadCheckStart(false)],
      ['for a load agreed in advance', (check: ReloadCheck) => check.agreeInAdvance()],
    ])('refuses every question %s without asking, ends the load and tells the seat once', (_name, start) => {
      const seat = keepSeatOut();
      const confirm = vi.fn().mockReturnValue(true);
      window.confirm = confirm;
      start(reloadCheck);

      expect([
        reloadCheck.answerWithheldCheck(),
        reloadCheck.answerCheck(),
        reloadCheck.mayTakeRoomOwn(),
        reloadCheck.isLoadOk(),
      ]).toEqual([false, false, false, false]);
      expect(confirm).not.toHaveBeenCalled();
      expect(seat.told).toBe(1);
    });

    it.each([
      [
        'the overwrite of the room, the one question a room saved whole asks',
        (check: ReloadCheck) => check.answerCheck(),
      ],
      ['the question of a room saved withheld in part', (check: ReloadCheck) => check.answerWithheldCheck()],
    ])('refuses %s, asked alone, and ends the load', (_name, ask) => {
      keepSeatOut();
      window.confirm = vi.fn().mockReturnValue(true);
      reloadCheck.reloadCheckStart(true);

      expect([ask(reloadCheck), reloadCheck.isLoadOk()]).toEqual([false, false]);
      expect(window.confirm).not.toHaveBeenCalled();
    });

    it('refuses what is kept as the room’s own beside a room and lets the rest of the load go on', () => {
      const seat = keepSeatOut();
      reloadCheck.reloadCheckStart(true);

      expect([reloadCheck.mayTakeRoomOwn(), reloadCheck.mayTakeRoomOwn(), reloadCheck.isLoadOk()]).toEqual([
        false,
        false,
        true,
      ]);
      expect(seat.told).toBe(1);
    });

    it('tells the seat again on the next load', () => {
      const seat = keepSeatOut();
      reloadCheck.reloadCheckStart(true);
      reloadCheck.answerCheck();
      reloadCheck.reset();
      reloadCheck.reloadCheckStart(true);
      reloadCheck.answerCheck();

      expect(seat.told).toBe(2);
    });

    it('takes what is kept as the room’s own for a seat that may, until the load is declined', () => {
      reloadCheck.seat = { mayBringIn: () => true, tellRefused: () => undefined };
      reloadCheck.reloadCheckStart(true);
      window.confirm = vi.fn().mockReturnValue(false);

      const before = reloadCheck.mayTakeRoomOwn();
      reloadCheck.answerCheck();

      expect([before, reloadCheck.mayTakeRoomOwn()]).toEqual([true, false]);
    });
  });
});
