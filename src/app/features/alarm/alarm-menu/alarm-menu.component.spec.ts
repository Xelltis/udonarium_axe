import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AlarmService } from '@axe/application/alarm/alarm.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Network } from '@axe/core/network/network';
import { Alarm } from '@axe/domain/alarm/alarm';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { AlarmMenuComponent } from '@axe/features/alarm/alarm-menu/alarm-menu.component';
import { expectClosesForAGuest } from '@axe/testing/closes-for-a-guest';
import { expectPanelDragRecovery, PanelDragTestHostComponent } from '@axe/testing/panel-drag-recovery';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('AlarmMenuComponent', () => {
  let component: AlarmMenuComponent;
  let fixture: ComponentFixture<AlarmMenuComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [AlarmMenuComponent, PanelDragTestHostComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    PeerCursor.createMyCursor();
    fixture = TestBed.createComponent(AlarmMenuComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('lets the panel take the pointer again once the drag ends', async () => {
    await expectPanelDragRecovery(AlarmMenuComponent, {
      beforeOpen: () => {
        PeerCursor.createMyCursor();
      },
    });
  });

  it('sets no alarm for a guest, among peers as on a room server', () => {
    const alarm = { makeAlarm: vi.fn(), startAlarm: vi.fn() };
    vi.spyOn(TestBed.inject(AlarmService), 'alarm', 'get').mockReturnValue(alarm as unknown as Alarm);
    const said = vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemMessageAsLastSpeaker');
    const original = PeerCursor.myCursor;
    PeerCursor.myCursor = { peerId: 'my-peer-id', role: PeerRole.Guest } as unknown as PeerCursor;
    const told = vi.spyOn(TestBed.inject(SnackbarService), 'show');
    try {
      component.send();
      vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
      component.send();

      expect(alarm.makeAlarm).not.toHaveBeenCalled();
      expect(said).not.toHaveBeenCalled();
      expect(told).toHaveBeenCalledWith('見学はアラームをセットできません');
    } finally {
      PeerCursor.myCursor = original;
      vi.restoreAllMocks();
    }
  });

  it('closes once its seat is made a guest', () => {
    expectClosesForAGuest(() => TestBed.createComponent(AlarmMenuComponent));
  });

  describe('selectedList', () => {
    it('returns who is picked', () => {
      component['checkedPeers'].set(['peer-1']);
      component.includSelf = false;
      const list = component.selectedList();
      expect(list).toContain('peer-1');
      expect(list.length).toBe(1);
    });
  });

  describe('the form in a room of one', () => {
    let t: (key: string) => string;

    beforeEach(async () => {
      PeerCursor.createMyCursor();
      t = TestBed.inject(TRANSLATE_FN);
      fixture.detectChanges();
      await fixture.whenStable();
    });

    function field(name: string): HTMLInputElement {
      return (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
    }

    function setButton(): HTMLButtonElement {
      return [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((button) =>
        button.textContent?.includes(t('feature.alarm.set'))
      )!;
    }

    it('writes the title typed into its field', () => {
      const title = field('alarmTitle');
      title.value = '戦闘ラウンド';
      title.dispatchEvent(new Event('input'));

      expect(component.alarmTitle).toBe('戦闘ラウンド');
    });

    it('offers the boxes for the sound, the pop-up and including oneself, all ticked to start with', () => {
      expect(['isSound', 'isPopUp', 'includSelf'].map((name) => field(name)?.checked)).toEqual([true, true, true]);
    });

    it('leaves nobody to alert, and the set button off, once including oneself is unticked', async () => {
      expect(setButton().disabled).toBe(false);

      field('includSelf').click();
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.includSelf).toBe(false);
      expect(setButton().disabled).toBe(true);
    });

    it('says nobody else is in the room', () => {
      expect((fixture.nativeElement as HTMLElement).textContent).toContain(t('feature.alarm.emptyPeers'));
    });
  });

  describe('changeAlarmTime', () => {
    it('clamps a negative value to nothing', () => {
      component.alarmTime = -10;
      component.changeAlarmTime();
      expect(component.alarmTime).toBe(0);
    });

    it('clamps anything past an hour to an hour', () => {
      component.alarmTime = 9999;
      component.changeAlarmTime();
      expect(component.alarmTime).toBe(3600);
    });

    it('is written in minutes and seconds, seconds past a minute going over into the minutes', async () => {
      const root = fixture.nativeElement as HTMLElement;
      const box = (name: string) => root.querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
      const write = async (name: string, value: string) => {
        box(name).value = value;
        box(name).dispatchEvent(new Event('input'));
        box(name).dispatchEvent(new Event('blur'));
        fixture.changeDetectorRef.markForCheck();
        await fixture.whenStable();
      };
      component.alarmTime = 60;
      fixture.detectChanges();
      await fixture.whenStable();

      await write('alarmMinutes', '5');
      expect(component.alarmTime).toBe(300);

      await write('alarmTime', '90');
      expect(component.alarmTime).toBe(390);
      expect([box('alarmMinutes').value, box('alarmTime').value]).toEqual(['6', '30']);

      await write('alarmMinutes', '');
      expect(component.alarmTime).toBe(30);
    });
  });
});
