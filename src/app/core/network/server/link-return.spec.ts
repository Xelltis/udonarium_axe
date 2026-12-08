import { LinkReturn } from '@axe/core/network/server/link-return';

describe('LinkReturn', () => {
  let linkReturn: LinkReturn;
  let visibility: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    linkReturn = new LinkReturn();
    visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  });

  afterEach(() => {
    linkReturn.end();
    visibility.mockRestore();
  });

  it.each(['online', 'pageshow'])('calls back when the window hears %s', (type) => {
    const back = vi.fn();
    linkReturn.start(back);

    window.dispatchEvent(new Event(type));

    expect(back).toHaveBeenCalledTimes(1);
  });

  it('calls back when the page is shown again, and not when it is hidden', () => {
    const back = vi.fn();
    linkReturn.start(back);

    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(back).not.toHaveBeenCalled();

    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('hears nothing once ended', () => {
    const back = vi.fn();
    linkReturn.start(back);

    linkReturn.end();
    window.dispatchEvent(new Event('online'));
    window.dispatchEvent(new Event('pageshow'));
    document.dispatchEvent(new Event('visibilitychange'));

    expect(back).not.toHaveBeenCalled();
  });

  it('hears each sign once, however often it is started', () => {
    const back = vi.fn();
    linkReturn.start(back);
    linkReturn.start(back);

    window.dispatchEvent(new Event('online'));

    expect(back).toHaveBeenCalledTimes(1);
  });
});
