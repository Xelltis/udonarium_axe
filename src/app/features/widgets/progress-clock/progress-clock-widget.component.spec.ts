import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { ProgressClockWidgetComponent } from '@axe/features/widgets/progress-clock/progress-clock-widget.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ProgressClockWidgetComponent', () => {
  let fixture: ComponentFixture<ProgressClockWidgetComponent>;
  let clocks: ProgressClockService;
  const isSmall = signal(false);

  const all = <T extends HTMLElement>(testId: string) =>
    Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<T>(`[data-testid="${testId}"]`));
  const press = (testId: string) => {
    all(testId)[0].click();
    fixture.detectChanges();
  };

  function open(role: PeerRole = PeerRole.GameMaster): void {
    PeerCursor.myCursor.role = role;
    TestBed.inject(ObjectChangeService).notifyChanged(PeerCursor.myCursor.identifier);
    fixture = TestBed.createComponent(ProgressClockWidgetComponent);
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    isSmall.set(false);
    TestBed.configureTestingModule({
      imports: [ProgressClockWidgetComponent],
      providers: [...TEST_PROVIDERS],
    });
    vi.spyOn(TestBed.inject(MobileLayoutService), 'isActive').mockImplementation(() => isSmall());
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(null);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    clocks = TestBed.inject(ProgressClockService);
  });

  afterEach(() => {
    fixture?.destroy();
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('fills a segment on a press and empties one on a right-click, and says when it is full', () => {
    clocks.add('警備', 2);
    open();
    const face = all<HTMLButtonElement>('progress-clock')[0];
    expect(face.querySelectorAll('path')).toHaveLength(2);

    press('progress-clock');
    expect(face.textContent).toContain('1 / 2');
    press('progress-clock');
    expect(face.dataset['full']).toBe('');
    expect(face.textContent).toContain('埋まりました');

    const back = new MouseEvent('contextmenu', { cancelable: true, bubbles: true });
    face.dispatchEvent(back);
    fixture.detectChanges();
    expect(back.defaultPrevented).toBe(true);
    expect(face.textContent).toContain('1 / 2');
  });

  it('shows a player the clocks without the means to set them up, and lets them move only one open to them', () => {
    clocks.add('警備', 4);
    clocks.set(clocks.add('儀式', 4)!, { openToPlayers: true });
    open(PeerRole.Player);

    expect(all('progress-clocks-setting')).toEqual([]);
    expect(all<HTMLButtonElement>('progress-clock').map((face) => face.disabled)).toEqual([true, false]);
  });

  it('opens on making the first clock, and makes it with the segments chosen', () => {
    open();
    expect(all('progress-clock-new')).toHaveLength(1);
    const name = all('progress-clock-new')[0].querySelector<HTMLInputElement>('input')!;
    name.value = '警備が来る';
    name.dispatchEvent(new Event('input'));
    const eight = Array.from(all('progress-clock-new')[0].querySelectorAll('button')).find(
      (button) => button.textContent!.trim() === '8'
    )!;
    eight.click();

    press('progress-clock-add');

    expect(clocks.clocks().map((clock) => [clock.name, clock.size])).toEqual([['警備が来る', 8]]);
    expect(all('progress-clock-setting')).toHaveLength(1);

    press('progress-clocks-setting');
    expect(all('progress-clock')).toHaveLength(1);
  });

  it('sets a clock up and takes it away for the game master', async () => {
    clocks.add('警備', 4);
    open();
    press('progress-clocks-setting');

    const write = (testId: string, value: string) => {
      const field = all<HTMLInputElement>(testId)[0];
      field.value = value;
      field.dispatchEvent(new Event('change'));
      fixture.detectChanges();
    };
    write('progress-clock-name', '警備隊');
    write('progress-clock-segments', '10');
    press('progress-clock-master-only');
    const [clock] = clocks.clocks();
    expect([clock.name, clock.size, clock.masterOnly]).toEqual(['警備隊', 10, true]);

    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'askToDelete').mockResolvedValue(false);
    press('progress-clock-remove');
    await fixture.whenStable();
    expect(ask).toHaveBeenCalledWith('警備隊');
    expect(clocks.clocks()).toEqual([clock]);

    ask.mockResolvedValue(true);
    press('progress-clock-remove');
    await fixture.whenStable();
    expect(clocks.clocks()).toEqual([]);
  });

  it('stands folded on a small screen until it is opened, and folds again on closing', () => {
    clocks.add('警備', 4);
    isSmall.set(true);
    open();
    expect(all('progress-clocks')).toEqual([]);

    press('progress-clocks-folded');
    expect(all('progress-clock')).toHaveLength(1);

    press('progress-clocks-close');
    expect(all('progress-clocks-folded')).toHaveLength(1);
  });

  it('is put away by its close button on a wide screen', () => {
    clocks.add('警備', 4);
    open();

    press('progress-clocks-close');

    expect(clocks.isShown()).toBe(false);
  });
});
