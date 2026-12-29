import { TestBed } from '@angular/core/testing';
import { OfflineAppService } from '@axe/application/ui/offline-app.service';
import { BorrowedGlobals } from '@axe/testing/borrowed-globals';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('OfflineAppService', () => {
  const borrowed = new BorrowedGlobals();
  const page = document.defaultView!;
  const unregister = vi.fn(async () => true);
  const register = vi.fn();
  const deleted: string[] = [];
  let script: HTMLScriptElement;

  beforeEach(() => {
    unregister.mockClear();
    register.mockClear();
    deleted.length = 0;
    script = document.createElement('script');
    script.type = 'text/plain';
    script.setAttribute('src', 'main-AAAAAAAA.js');
    document.head.append(script);
    const workers = { register, getRegistration: async () => ({ unregister }), ready: Promise.resolve({}) };
    Object.defineProperty(page.navigator, 'serviceWorker', { configurable: true, value: workers });
    borrowed.lend('caches', {
      keys: async () => ['axe-app:main-AAAAAAAA.js', 'axe-app-notes', 'somebody else'],
      delete: async (name: string) => deleted.push(name),
    });
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
  });
  afterEach(() => {
    script.remove();
    Reflect.deleteProperty(page.navigator, 'serviceWorker');
    borrowed.giveBack();
  });

  it('lets go of what is held, and of nothing else, where whoever runs the site has it off', async () => {
    await TestBed.inject(OfflineAppService).follow(false);
    expect(unregister).toHaveBeenCalledOnce();
    expect(deleted).toEqual(['axe-app:main-AAAAAAAA.js', 'axe-app-notes']);
  });

  it('holds nothing while developing, where the files are other ones each time', async () => {
    await TestBed.inject(OfflineAppService).follow(true);
    expect(register).not.toHaveBeenCalled();
    expect(unregister).not.toHaveBeenCalled();
  });

  it('goes without in a browser that has no such thing', async () => {
    Reflect.deleteProperty(page.navigator, 'serviceWorker');
    await expect(TestBed.inject(OfflineAppService).follow(false)).resolves.toBeUndefined();
  });
});
