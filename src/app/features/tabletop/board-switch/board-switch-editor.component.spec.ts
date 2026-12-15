import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { BoardSwitch } from '@axe/domain/tabletop/board-switch/board-switch';
import { BoardSwitchEditorComponent } from '@axe/features/tabletop/board-switch/board-switch-editor.component';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('BoardSwitchEditorComponent', () => {
  let fixture: ComponentFixture<BoardSwitchEditorComponent>;
  let target: BoardSwitch;

  function field<T extends HTMLElement>(testId: string): T {
    return fixture.nativeElement.querySelector(`[data-testid="${testId}"]`) as T;
  }

  function type(testId: string, value: string, event = 'input'): void {
    const element = field<HTMLInputElement>(testId);
    element.value = value;
    element.dispatchEvent(new Event(event, { bubbles: true }));
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [BoardSwitchEditorComponent], providers: [...TEST_PROVIDERS] });
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    target = new BoardSwitch();
    target.initialize();
    fixture = TestBed.createComponent(BoardSwitchEditorComponent);
    fixture.componentInstance.target.set(target);
    fixture.detectChanges();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it('keeps every change made in quick succession, before the room has heard of the first', () => {
    type('board-switch-label', '宝箱を開ける');
    type('board-switch-speaker', 'host', 'change');
    field<HTMLButtonElement>('switch-action-add').click();
    fixture.detectChanges();
    field<HTMLButtonElement>('switch-action-add-say').click();
    fixture.detectChanges();
    type('switch-action-text', 'ギィ…と蓋が開いた');

    expect(target.def).toMatchObject({
      label: '宝箱を開ける',
      speaker: 'host',
      actions: [{ kind: 'say', text: 'ギィ…と蓋が開いた' }],
    });
  });

  it('tries the switch from the panel without counting it, and says why it came to nothing', async () => {
    const press = vi.spyOn(TestBed.inject(SwitchPressService), 'press').mockResolvedValue('nothing');

    field<HTMLButtonElement>('board-switch-try').click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(press).toHaveBeenCalledWith(target, { trial: true });
    expect(field('board-switch-tried').textContent?.trim()).toBe('何もしないスイッチです');
  });

  it('stops the switch working from its box, and lets it work again', () => {
    const box = field<HTMLInputElement>('board-switch-enabled');
    expect(box.checked).toBe(true);

    box.checked = false;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(target.isDisabled).toBe(true);
    expect(field<HTMLInputElement>('board-switch-enabled').checked).toBe(false);

    box.checked = true;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
    expect(target.isDisabled).toBe(false);
  });

  it('says nothing after a try that did something, and asks for a moment after one tried too soon', async () => {
    const press = vi.spyOn(TestBed.inject(SwitchPressService), 'press').mockResolvedValue('busy');
    field<HTMLButtonElement>('board-switch-try').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(field('board-switch-tried').textContent?.trim()).toBe('少し待ってから押してください');

    press.mockResolvedValue('pressed');
    field<HTMLButtonElement>('board-switch-try').click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(field('board-switch-tried')).toBeNull();
  });

  it('tells the master that a room server keeps watchers off every switch', () => {
    const openRequirements = () => {
      field<HTMLButtonElement>('board-switch-requirements-toggle').click();
      fixture.detectChanges();
    };
    openRequirements();
    expect(field('board-switch-guests')).not.toBeNull();
    expect(field('board-switch-guests-on-server')).toBeNull();

    vi.spyOn(Network.instance, 'authorityPeerId', 'get').mockReturnValue('@authority');
    fixture = TestBed.createComponent(BoardSwitchEditorComponent);
    fixture.componentInstance.target.set(target);
    fixture.detectChanges();
    openRequirements();

    expect(field('board-switch-guests-on-server').textContent?.trim()).toBe(
      '部屋のサーバーでは、見学者はスイッチを押せません'
    );
  });

  it('shows a player nothing of what the switch does', () => {
    PeerCursor.myCursor.role = PeerRole.Player;
    fixture = TestBed.createComponent(BoardSwitchEditorComponent);
    fixture.componentInstance.target.set(target);
    fixture.detectChanges();

    expect(field('board-switch-editor')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('GM だけ');
  });

  it('writes when a switch on the whole of a thing goes off, and offers a switch on a face no moment but a press', () => {
    field<HTMLInputElement>('board-switch-when-stop').click();
    expect(target.def.when).toEqual(['press', 'stop']);

    const onFace = new BoardSwitch();
    onFace.initialize();
    onFace.face = 'n';
    fixture.componentInstance.target.set(onFace);
    fixture.detectChanges();

    expect(field('board-switch-when-stop')).toBeNull();
  });

  it('shows whether a switch going by turns is on or off now, as the room hears it change', async () => {
    target.write({ ...target.def, flow: 'toggle' });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(field('board-switch-state').textContent?.trim()).toBe('今の状態：切');

    target.on = true;
    await fixture.whenStable();
    fixture.detectChanges();

    expect(field('board-switch-state').textContent?.trim()).toBe('今の状態：入');
  });
});
