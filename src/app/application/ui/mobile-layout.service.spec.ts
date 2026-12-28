import { TestBed } from '@angular/core/testing';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { refuseLocalStorage } from '@axe/testing/refused-storage';

describe('MobileLayoutService', () => {
  afterEach(() => vi.restoreAllMocks());

  it('still takes the desktop layout where the browser refuses to keep the choice', () => {
    refuseLocalStorage();
    const service = TestBed.inject(MobileLayoutService);

    service.useDesktopLayout();
    TestBed.tick();

    expect(service.prefersDesktop()).toBe(true);
  });

  describe('raising the chat', () => {
    beforeEach(() => localStorage.removeItem(STORAGE_KEYS.mobileLayout));
    afterEach(() => localStorage.removeItem(STORAGE_KEYS.mobileLayout));

    it('leaves the table its least, and the reader’s own share for after it is lowered', () => {
      const service = TestBed.inject(MobileLayoutService);
      service.setTableRatio(0.6);

      service.raiseChat();
      TestBed.tick();
      expect(service.tableRatio()).toBeLessThan(0.6);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.mobileLayout)!).tableRatio).toBe(0.6);

      service.lowerChat();
      expect(service.tableRatio()).toBe(0.6);
    });

    it('is over once the reader drags the edge', () => {
      const service = TestBed.inject(MobileLayoutService);
      service.raiseChat();

      service.setTableRatio(0.55);

      expect(service.tableRatio()).toBe(0.55);
    });
  });
});
