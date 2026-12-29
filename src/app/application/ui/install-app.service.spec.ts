import { TestBed } from '@angular/core/testing';
import { InstallAppService } from '@axe/application/ui/install-app.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('InstallAppService', () => {
  const page = document.defaultView! as Window & { axeInstallPrompt?: Event | null };
  let standsAlone: boolean;

  beforeEach(() => {
    standsAlone = false;
    vi.spyOn(page, 'matchMedia').mockImplementation(() => ({ matches: standsAlone }) as MediaQueryList);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    delete page.axeInstallPrompt;
    vi.restoreAllMocks();
  });

  function service(): InstallAppService {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    return TestBed.inject(InstallAppService);
  }

  const offer = () => Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: vi.fn() });
  const on = (userAgent: string, maxTouchPoints = 0) => {
    vi.spyOn(page.navigator, 'userAgent', 'get').mockReturnValue(userAgent);
    vi.spyOn(page.navigator, 'maxTouchPoints', 'get').mockReturnValue(maxTouchPoints);
  };

  it('has no way until the browser offers one, and asks by it once', async () => {
    const install = service();
    expect(install.way()).toBeNull();
    const offered = offer();
    page.dispatchEvent(offered);
    expect(offered.defaultPrevented).toBe(true);
    expect(install.way()).toBe('asks');

    await install.ask();
    expect(offered.prompt).toHaveBeenCalledOnce();
    expect(install.way()).toBeNull();
  });

  it('takes up what the page was offered before the app was there', () => {
    page.axeInstallPrompt = offer();
    expect(service().way()).toBe('asks');
  });

  it('tells the steps on an iPhone and on an iPad, which says it is a Mac, but not on a Mac', () => {
    on('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)', 5);
    expect(service().way()).toBe('steps');
    TestBed.resetTestingModule();
    on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5);
    expect(service().way()).toBe('steps');
    TestBed.resetTestingModule();
    on('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0);
    expect(service().way()).toBeNull();
  });

  it('offers nothing where it is among the apps already, or has just been put there', () => {
    page.axeInstallPrompt = offer();
    standsAlone = true;
    expect(service().way()).toBeNull();
    TestBed.resetTestingModule();

    standsAlone = false;
    const install = service();
    page.dispatchEvent(new Event('appinstalled'));
    expect(install.way()).toBeNull();
  });
});
