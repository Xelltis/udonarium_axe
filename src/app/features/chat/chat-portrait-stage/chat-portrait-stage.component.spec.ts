import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PortraitStageService } from '@axe/application/chat/portrait-stage.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ChatPortraitImageComponent } from '@axe/features/chat/chat-portrait-img/chat-portrait-img.component';
import { ChatPortraitStageComponent } from '@axe/features/chat/chat-portrait-stage/chat-portrait-stage.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ChatPortraitStageComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [ChatPortraitStageComponent], providers: [...TEST_PROVIDERS] });
  });

  const stageOf = () => {
    const fixture = TestBed.createComponent(ChatPortraitStageComponent);
    fixture.detectChanges();
    return fixture;
  };

  it('stands nothing until a docked chat stands its portraits', () => {
    const fixture = stageOf();
    expect(fixture.nativeElement.querySelector('[data-testid="chat-portrait-stage"]')).toBeNull();
  });

  it('stands the portraits of each tab a docked chat shows once, on the stage, at the foot of the table', () => {
    const stage = TestBed.inject(PortraitStageService);
    stage.stand({}, { tab: 'MainTab', hovered: false });
    stage.stand({}, { tab: 'MainTab', hovered: true });
    stage.stand({}, { tab: 'SubTab', hovered: false });
    const fixture = stageOf();

    const stood = fixture.debugElement.queryAll(By.directive(ChatPortraitImageComponent));
    expect(stood.map((at) => (at.componentInstance as ChatPortraitImageComponent).chatTabidentifier())).toEqual([
      'MainTab',
      'SubTab',
    ]);
    expect(stood.every((at) => (at.componentInstance as ChatPortraitImageComponent).staged())).toBe(true);
    const box = fixture.nativeElement.querySelector('[data-testid="chat-portrait-stage"]') as HTMLElement;
    expect([...box.classList]).toEqual(expect.arrayContaining(['fixed', 'table-inset-x', 'table-bottom-0']));
    expect([...box.classList]).toContain('pointer-events-none');
  });

  it('stands clear of the column at the edge of the table, and in from there by a margin', () => {
    const dock = TestBed.inject(PanelDockService);
    vi.spyOn(dock, 'tableRange').mockReturnValue({
      left: 0,
      top: 0,
      right: 1500,
      bottom: 900,
      width: 1500,
      height: 900,
    });
    vi.spyOn(dock, 'screen').mockReturnValue({ width: 1800, height: 900 });
    const column = document.createElement('div');
    column.setAttribute('data-screen-edge', '');
    column.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 60, bottom: 900, width: 60, height: 900 }) as DOMRect;
    document.body.appendChild(column);
    try {
      TestBed.inject(PortraitStageService).stand({}, { tab: 'MainTab', hovered: false });
      const fixture = stageOf();
      TestBed.tick();
      fixture.detectChanges();

      const box = fixture.nativeElement.querySelector('[data-testid="chat-portrait-stage"]') as HTMLElement;
      expect([box.style.left, box.style.right]).toEqual(['118px', '358px']);
    } finally {
      column.remove();
    }
  });
});
