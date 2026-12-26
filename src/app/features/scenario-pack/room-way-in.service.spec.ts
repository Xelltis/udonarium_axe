import { TestBed } from '@angular/core/testing';
import { ModalService } from '@axe/application/ui/modal.service';
import { ReloadCheck, type RoomWayIn } from '@axe/domain/peer/reload-check';
import { RoomWayInService } from '@axe/features/scenario-pack/room-way-in.service';
import { RoomWayInDialogComponent } from '@axe/features/scenario-pack/room-way-in-dialog.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('asking what becomes of a saved room', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [RoomWayInDialogComponent], providers: [...TEST_PROVIDERS] });
  });

  afterEach(() => vi.restoreAllMocks());

  it('answers with the way chosen, and with leaving it alone where the box is closed', async () => {
    const open = vi.spyOn(TestBed.inject(ModalService), 'openLazy').mockResolvedValue('pick');
    const service = TestBed.inject(RoomWayInService);

    expect(await service.ask()).toBe('pick');
    open.mockResolvedValue(null as never);
    expect(await service.ask()).toBe('leave');
  });

  it('offers the three ways, and hands on the one pressed', () => {
    const answered = vi.spyOn(TestBed.inject(ModalService), 'resolve').mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(RoomWayInDialogComponent);
    fixture.detectChanges();
    const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));

    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      '部屋を入れ替える',
      '選んで足す',
      'キャンセル',
    ]);
    buttons[1].click();
    expect(answered).toHaveBeenCalledWith('pick');
  });

  describe('the check of a load', () => {
    async function load(online: boolean, way: RoomWayIn) {
      const check = new ReloadCheck('ReloadCheck');
      const asked = vi.fn(() => Promise.resolve(way));
      check.askWayIn = asked;
      check.reloadCheckStart(online);
      return { answer: await check.wayIn(), goesOn: check.isLoadOk(), asked: asked.mock.calls.length };
    }

    it('goes on in the room’s place only on the word of it, and asks nothing outside a room', async () => {
      expect(await load(true, 'replace')).toEqual({ answer: 'replace', goesOn: true, asked: 1 });
      expect(await load(true, 'pick')).toEqual({ answer: 'pick', goesOn: false, asked: 1 });
      expect(await load(true, 'leave')).toEqual({ answer: 'leave', goesOn: false, asked: 1 });
      expect(await load(false, 'pick')).toEqual({ answer: 'replace', goesOn: true, asked: 0 });
    });

    it('lets nothing in for a seat that may bring in no room', async () => {
      const check = new ReloadCheck('ReloadCheck');
      const told = vi.fn();
      check.seat = { mayBringIn: () => false, tellRefused: told };
      check.askWayIn = () => Promise.resolve('replace');
      check.reloadCheckStart(true);

      expect(await check.wayIn()).toBe('leave');
      expect(told).toHaveBeenCalledTimes(1);
    });
  });
});
