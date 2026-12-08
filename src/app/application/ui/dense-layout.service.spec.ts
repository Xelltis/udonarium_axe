import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DENSE_LAYOUT_ATTRIBUTE, DenseLayoutService } from '@axe/application/ui/dense-layout.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';

describe('DenseLayoutService', () => {
  const narrow = signal(false);

  function make(): DenseLayoutService {
    TestBed.configureTestingModule({ providers: [{ provide: ViewportService, useValue: { isCompact: narrow } }] });
    const service = TestBed.inject(DenseLayoutService);
    TestBed.tick();
    return service;
  }

  function marked(paper: Document = document): boolean {
    return paper.documentElement.hasAttribute(DENSE_LAYOUT_ATTRIBUTE);
  }

  function forget(): void {
    localStorage.removeItem(STORAGE_KEYS.denseLayout);
    document.documentElement.removeAttribute(DENSE_LAYOUT_ATTRIBUTE);
    AttachedDocuments.reset(document);
    narrow.set(false);
  }

  beforeEach(forget);

  afterEach(() => {
    TestBed.resetTestingModule();
    forget();
  });

  it('draws the layout as it has always been until this browser asks otherwise', () => {
    const service = make();

    expect(service.active()).toBe(false);
    expect(marked()).toBe(false);
  });

  it('marks the page and every window a panel was taken out into once asked, and takes the mark away again', () => {
    const service = make();
    const paper = document.implementation.createHTMLDocument('panel');

    service.set(true);
    TestBed.tick();
    AttachedDocuments.attach(paper);

    expect(marked()).toBe(true);
    expect(marked(paper)).toBe(true);

    service.toggle();
    TestBed.tick();

    expect(marked()).toBe(false);
    expect(marked(paper)).toBe(false);
  });

  it('keeps the choice in this browser for the next load, and nothing once it is turned off', () => {
    make().set(true);
    TestBed.resetTestingModule();

    const again = make();
    expect(again.chosen()).toBe(true);
    expect(marked()).toBe(true);

    again.set(false);
    expect(localStorage.getItem(STORAGE_KEYS.denseLayout)).toBeNull();
  });

  it('leaves a narrow screen as it always draws, and packs the wide screen closer once it is wide again', () => {
    const service = make();
    service.set(true);
    narrow.set(true);
    TestBed.tick();

    expect(service.active()).toBe(false);
    expect(marked()).toBe(false);

    narrow.set(false);
    TestBed.tick();

    expect(service.active()).toBe(true);
    expect(marked()).toBe(true);
  });
});
