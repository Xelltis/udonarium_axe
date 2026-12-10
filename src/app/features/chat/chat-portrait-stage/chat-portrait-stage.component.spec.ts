import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { PortraitStageService } from '@axe/application/chat/portrait-stage.service';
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
});
