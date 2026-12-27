import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { DockedToolHeadComponent } from '@axe/ui/components/docked-tool-head/docked-tool-head.component';

/** The head of a tool that says what it shows in a row, as a clock says the time. */
@Component({
  selector: 'test-brief-holder',
  template: `<ng-template #time><span data-testid="own-time">1日目 朝</span></ng-template>
    <docked-tool-head
      icon="schedule"
      text="時計"
      [brief]="time"
      [folded]="folded()"
      [across]="across()"
      (fold)="presses = presses + 1"
    />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DockedToolHeadComponent],
})
class BriefHolderComponent {
  readonly folded = signal(true);
  readonly across = signal(false);
  presses = 0;
}

/** A panel's head holding what the panel draws there, as the tabs of a chat, folded as told. */
@Component({
  selector: 'test-head-holder',
  template: `<ng-template #tabs><span data-testid="own-tabs">メイン</span></ng-template>
    <docked-tool-head icon="forum" text="チャット" [content]="tabs" [folded]="folded()" [card]="folded()" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DockedToolHeadComponent],
})
class HeadHolderComponent {
  readonly folded = signal(false);
}

describe('DockedToolHeadComponent', () => {
  let fixture: ComponentFixture<DockedToolHeadComponent>;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [DockedToolHeadComponent], providers: [...TEST_PROVIDERS] });
    fixture = TestBed.createComponent(DockedToolHeadComponent);
    fixture.componentRef.setInput('icon', 'schedule');
    fixture.componentRef.setInput('label', 'app.fab.clock');
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  function host(): HTMLElement {
    return fixture.nativeElement;
  }

  function button(testId: 'docked-tool-fold' | 'docked-tool-menu' | 'panel-close'): HTMLButtonElement {
    return host().querySelector(`[data-testid="${testId}"]`)!;
  }

  it('names the tool beside its mark, and its buttons for it', () => {
    expect(host().querySelector('[data-testid="docked-tool-head-name"]')!.textContent!.trim()).toBe('時計');
    expect(host().querySelector('.material-icons')!.textContent).toBe('schedule');
    expect(button('docked-tool-fold').getAttribute('aria-label')).toBe('時計を畳む');
    expect(button('docked-tool-fold').getAttribute('aria-expanded')).toBe('true');
    expect(button('docked-tool-menu').getAttribute('aria-label')).toBe('時計のメニュー');
    expect(button('docked-tool-menu').getAttribute('aria-haspopup')).toBe('menu');
  });

  it('offers to unfold the tool while it is folded', () => {
    fixture.componentRef.setInput('folded', true);
    fixture.detectChanges();

    expect(button('docked-tool-fold').getAttribute('aria-label')).toBe('時計を広げる');
    expect(button('docked-tool-fold').getAttribute('aria-expanded')).toBe('false');
    expect(button('docked-tool-fold').textContent).toContain('expand_more');
  });

  it('says what a tool folded in a column shows in place of its name, and unfolds it from its mark', () => {
    const holder = TestBed.createComponent(BriefHolderComponent);
    const root = holder.nativeElement as HTMLElement;
    const time = () => root.querySelector('[data-testid="own-time"]');
    const name = () => root.querySelector('[data-testid="docked-tool-head-name"]')!.classList.contains('hidden');
    holder.detectChanges();
    expect([time() !== null, name()]).toEqual([true, true]);

    const mark = root.querySelector<HTMLElement>('[data-testid="docked-tool-head-title"]')!;
    expect(mark.getAttribute('aria-label')).toBe('時計を広げる');
    mark.click();
    expect(holder.componentInstance.presses).toBe(1);

    holder.componentInstance.across.set(true);
    holder.detectChanges();
    expect([time(), name()]).toEqual([null, false]);

    holder.componentInstance.across.set(false);
    holder.componentInstance.folded.set(false);
    holder.detectChanges();
    expect(time()).toBeNull();
  });

  it('asks for the fold as its button is pressed', () => {
    let asked = 0;
    fixture.componentInstance.fold.subscribe(() => asked++);

    button('docked-tool-fold').click();

    expect(asked).toBe(1);
  });

  it('hangs what opens from its menu button at the foot of that button, pressed by a pointer or a key', () => {
    const points: { x: number; y: number }[] = [];
    fixture.componentInstance.menu.subscribe((point) => points.push(point));
    vi.spyOn(button('docked-tool-menu'), 'getBoundingClientRect').mockReturnValue(new DOMRect(1400, 12, 22, 22));

    button('docked-tool-menu').click();

    expect(points).toEqual([{ x: 1400, y: 34 }]);
  });

  it('stands over the tool in a column, with a line above it unless it is the first, and at its left in a band', () => {
    expect(host().classList).toContain('h-[30px]');
    expect(host().className).not.toContain('before:');

    fixture.componentRef.setInput('first', false);
    fixture.detectChanges();

    expect(host().className).toContain('before:h-px');

    fixture.componentRef.setInput('across', true);
    fixture.detectChanges();

    expect(host().classList).toContain('w-[124px]');
    expect(host().className).toContain('before:w-px');
  });

  it('draws no button to close it, as a tool is hidden from its menu', () => {
    expect(button('panel-close')).toBeNull();
  });

  it('names a panel as its menu does, without the aside the menu goes on to say', () => {
    fixture.componentRef.setInput('label', 'app.fab.objectList');
    fixture.detectChanges();

    expect(host().querySelector('[data-testid="docked-tool-head-name"]')!.textContent!.trim()).toBe('オブジェクト一覧');
  });

  it('names one no key names by what it is called, written out', () => {
    fixture.componentRef.setInput('text', 'ゴブリン');
    fixture.detectChanges();

    expect(host().querySelector('[data-testid="docked-tool-head-name"]')!.textContent!.trim()).toBe('ゴブリン');
    expect(button('docked-tool-fold').getAttribute('aria-label')).toBe('ゴブリンを畳む');
  });

  it('closes a panel from its head, and leaves the fold out while it may not be folded', () => {
    let closed = 0;
    fixture.componentRef.setInput('text', 'チャット');
    fixture.componentRef.setInput('closes', true);
    fixture.componentRef.setInput('foldable', false);
    fixture.detectChanges();
    fixture.componentInstance.closePressed.subscribe(() => closed++);

    expect(button('docked-tool-fold')).toBeNull();
    expect(button('panel-close').getAttribute('aria-label')).toBe('チャットを閉じる');
    button('panel-close').click();
    expect(closed).toBe(1);
  });

  it("draws a panel's own buttons for how it shows what it holds before its fold, the one in use marked", () => {
    const pressed: string[] = [];
    fixture.componentRef.setInput('controls', [
      { icon: 'view_list', label: '一覧', active: true, press: () => pressed.push('list') },
      { icon: 'grid_view', label: '格子', active: false, press: () => pressed.push('grid') },
    ]);
    fixture.detectChanges();

    const buttons = [...host().querySelectorAll('button')];
    expect(buttons.map((one) => one.getAttribute('aria-label'))).toEqual([
      '一覧',
      '格子',
      '時計を畳む',
      '時計のメニュー',
    ]);
    expect(buttons[0].getAttribute('aria-pressed')).toBe('true');
    buttons[1].click();
    expect(pressed).toEqual(['grid']);
  });

  it('draws a panel folded in a band as a card of its mark, name and buttons, without its own buttons', () => {
    fixture.componentRef.setInput('text', 'チャット');
    fixture.componentRef.setInput('closes', true);
    fixture.componentRef.setInput('folded', true);
    fixture.componentRef.setInput('card', true);
    fixture.componentRef.setInput('controls', [{ icon: 'search', label: '検索', active: false, press: () => {} }]);
    fixture.detectChanges();

    expect(host().classList).toContain('inset-1');
    expect(host().classList).toContain('rounded-[8px]');
    expect(host().classList).not.toContain('h-[30px]');
    expect([...host().querySelectorAll('button')].map((one) => one.getAttribute('aria-label'))).toEqual([
      'チャットを広げる',
      'チャットのメニュー',
      'チャットを閉じる',
    ]);
  });

  it('unfolds what is folded as its name is pressed, and asks nothing of one open', () => {
    let asked = 0;
    fixture.componentInstance.fold.subscribe(() => asked++);
    const title = () => host().querySelector<HTMLElement>('[data-testid="docked-tool-head-title"]')!;

    title().click();
    expect(asked).toBe(0);

    fixture.componentRef.setInput('folded', true);
    fixture.detectChanges();
    title().click();

    expect(asked).toBe(1);
    expect(title().classList).toContain('cursor-pointer');
  });

  it('counts what has not been seen after the name, and draws no count for none', () => {
    const badge = () => host().querySelector('[data-testid="docked-tool-head-badge"]');
    expect(badge()).toBeNull();

    fixture.componentRef.setInput('badge', 3);
    fixture.detectChanges();

    expect(badge()!.textContent!.trim()).toBe('3');
  });

  it('draws what a panel puts in its head between its name and its buttons, and none in the card it is folded to', () => {
    const holder = TestBed.createComponent(HeadHolderComponent);
    holder.detectChanges();
    const own = () => (holder.nativeElement as HTMLElement).querySelector('[data-testid="own-tabs"]');

    expect(own()!.closest('[data-testid="docked-tool-head-content"]')).not.toBeNull();

    holder.componentInstance.folded.set(true);
    holder.detectChanges();

    expect(own()).toBeNull();
  });

  it('lets a name in a band run to two lines, and cuts one in a column short', () => {
    const name = () => host().querySelector('[data-testid="docked-tool-head-name"]')!;
    expect(name().classList).toContain('truncate');

    fixture.componentRef.setInput('across', true);
    fixture.detectChanges();

    expect(name().classList).toContain('line-clamp-2');
  });
});
