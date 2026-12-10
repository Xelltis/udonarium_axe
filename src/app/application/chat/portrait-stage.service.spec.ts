import { TestBed } from '@angular/core/testing';
import { PortraitStageService } from '@axe/application/chat/portrait-stage.service';

describe('PortraitStageService', () => {
  let stage: PortraitStageService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    stage = TestBed.inject(PortraitStageService);
  });

  it('stands nothing until a docked chat stands its portraits', () => {
    expect(stage.staged()).toBe(false);
    expect(stage.tabs()).toEqual([]);
  });

  it('stands each tab once, in the order the chats were docked, and moves a chat to the tab it shows now', () => {
    const left = {};
    const top = {};
    stage.stand(left, { tab: 'main', hovered: false });
    stage.stand(top, { tab: 'sub', hovered: false });
    stage.stand({}, { tab: 'main', hovered: false });
    expect(stage.tabs()).toEqual(['main', 'sub']);
    stage.stand(top, { tab: 'main', hovered: false });
    expect(stage.tabs()).toEqual(['main']);
  });

  it('tells whether the pointer is over a docked chat showing the tab', () => {
    const left = {};
    stage.stand(left, { tab: 'main', hovered: false });
    stage.stand({}, { tab: 'sub', hovered: true });
    expect(stage.hovered('main')).toBe(false);
    expect(stage.hovered('sub')).toBe(true);
    stage.stand(left, { tab: 'main', hovered: true });
    expect(stage.hovered('main')).toBe(true);
  });

  it('takes a chat’s portraits off as it floats again or goes, and leaves the rest', () => {
    const left = {};
    const top = {};
    stage.stand(left, { tab: 'main', hovered: false });
    stage.stand(top, { tab: 'sub', hovered: false });
    stage.leave(left);
    expect(stage.tabs()).toEqual(['sub']);
    stage.leave(left);
    stage.leave(top);
    expect(stage.staged()).toBe(false);
  });

  it('tells nothing new where a chat stands as it stood', () => {
    const chat = {};
    stage.stand(chat, { tab: 'main', hovered: false });
    const tabs = stage.tabs();
    stage.stand(chat, { tab: 'main', hovered: false });
    expect(stage.tabs()).toBe(tabs);
  });
});
