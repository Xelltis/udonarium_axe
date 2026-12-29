import { FaultKeepingErrorHandler } from '@axe/application/logging/fault-keeping-error-handler';
import { forgetFaults, keptFaults } from '@axe/core/logging/fault-log';

describe('FaultKeepingErrorHandler', () => {
  afterEach(() => forgetFaults());

  it('keeps what Angular caught and still writes it to the console', () => {
    forgetFaults();
    const written = vi.spyOn(console, 'error').mockImplementation(() => {});
    const thrown = new TypeError('no piece to draw');
    new FaultKeepingErrorHandler().handleError(thrown);

    expect(keptFaults().map((fault) => fault.text)[0]).toMatch(/^\[Angular\] TypeError: no piece to draw/);
    expect(written).toHaveBeenCalledWith(expect.anything(), thrown);
    written.mockRestore();
  });
});
