import { TestBed } from '@angular/core/testing';
import { AwayService } from '@axe/application/ui/away.service';
import { UnseenTitleService } from '@axe/application/ui/unseen-title.service';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

/** A page as the browser tells of it: whether it is on the screen, and whether the keys go to it. */
class PageStub extends EventTarget {
  hidden = false;
  focused = true;
  readonly defaultView = new EventTarget();

  hasFocus(): boolean {
    return this.focused;
  }

  leave(): void {
    this.focused = false;
    this.defaultView.dispatchEvent(new Event('blur'));
  }

  comeBack(): void {
    this.focused = true;
    this.defaultView.dispatchEvent(new Event('focus'));
  }
}

describe('AwayService', () => {
  let page: PageStub;

  beforeEach(() => {
    page = new PageStub();
    AttachedDocuments.reset(page as unknown as Document);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    AttachedDocuments.reset(document);
  });

  it('tells the reader is away as another application or another tab is in front, and as they come back', () => {
    const away = TestBed.inject(AwayService).away;
    expect(away()).toBe(false);

    page.leave();
    expect(away()).toBe(true);
    page.comeBack();
    expect(away()).toBe(false);

    page.hidden = true;
    page.dispatchEvent(new Event('visibilitychange'));
    expect(away()).toBe(true);
  });

  it('does not take the reader for away while they look at a panel in a window of its own', () => {
    const away = TestBed.inject(AwayService).away;
    const panel = new PageStub();
    AttachedDocuments.attach(panel as unknown as Document);

    page.leave();
    expect(away()).toBe(false);

    panel.leave();
    expect(away()).toBe(true);
  });

  it('counts what came meanwhile in the title, and takes the count off as the reader comes back', () => {
    const plain = document.title;
    document.title = 'Udonarium Axe';
    try {
      const title = TestBed.inject(UnseenTitleService);
      title.note();
      TestBed.tick();
      expect(document.title).toBe('Udonarium Axe');

      page.leave();
      title.note();
      title.note();
      TestBed.tick();
      expect(document.title).toBe('(2) Udonarium Axe');

      page.comeBack();
      TestBed.tick();
      expect(document.title).toBe('Udonarium Axe');
    } finally {
      document.title = plain;
    }
  });
});
