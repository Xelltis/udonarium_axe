import { signal } from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { HandheldDeskService } from '@axe/application/handheld/handheld-desk.service';
import { Network } from '@axe/core/network/network';
import type { IPeerContext } from '@axe/core/network/peer-context';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { HandheldCodesComponent } from '@axe/features/handheld-codes/handheld-codes.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('HandheldCodesComponent', () => {
  let fixture: ComponentFixture<HandheldCodesComponent>;
  const isInHand = signal(false);
  const dealt = signal<unknown[]>([]);
  const desk = {
    isInHand,
    dealt,
    codeMinutes: 15,
    linkForScreen: vi.fn(() => 'https://axe.example/#hand?c=own'),
    linkForSeat: vi.fn(() => 'https://axe.example/#hand?c=seat'),
    putDown: vi.fn(),
  };

  function open(isRoom: boolean, role: PeerRole = PeerRole.Player): void {
    vi.spyOn(Network, 'peerContext', 'get').mockReturnValue({ isRoom } as IPeerContext);
    TestBed.configureTestingModule({
      imports: [HandheldCodesComponent],
      providers: [...TEST_PROVIDERS, { provide: HandheldDeskService, useValue: desk }],
    });
    PeerCursor.createMyCursor().role = role;
    fixture = TestBed.createComponent(HandheldCodesComponent);
    fixture.detectChanges();
  }
  beforeEach(() => {
    isInHand.set(false);
    dealt.set([]);
    vi.clearAllMocks();
  });
  afterEach(() => vi.restoreAllMocks());

  const at = <T extends HTMLElement>(id: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${id}"]`);
  const press = (id: string) => {
    at(id)!.click();
    fixture.detectChanges();
  };

  it('has nothing to be read outside a room', () => {
    open(false);
    expect(at('handheld-no-room')).not.toBeNull();
    expect(at('handheld-show')).toBeNull();
  });

  it('shows the code until a phone has read it, and lets go of the phone', () => {
    open(true);
    expect(at('handheld-deal-tab')).toBeNull();
    press('handheld-show');
    expect(at('qr-picture')).not.toBeNull();
    isInHand.set(true);
    fixture.detectChanges();
    expect(at('qr-picture')).toBeNull();
    expect(at('handheld-read')).not.toBeNull();

    fixture.destroy();
    fixture = TestBed.createComponent(HandheldCodesComponent);
    fixture.detectChanges();
    press('handheld-put-down');
    expect(desk.putDown).toHaveBeenCalled();
  });

  it('has a game master deal a seat out under a name and with its pieces', async () => {
    const piece = GameCharacter.create('三島', 1, '');
    open(true, PeerRole.GameMaster);
    press('handheld-deal-tab');
    expect(at<HTMLButtonElement>('handheld-deal')!.disabled).toBe(true);
    await fixture.whenStable();
    const name = at<HTMLInputElement>('handheld-deal-name')!;
    name.value = ' あかり ';
    name.dispatchEvent(new Event('input'));
    at('handheld-deal-piece')!.querySelector('input')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement).querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(desk.linkForSeat).toHaveBeenCalledWith('あかり', [piece.identifier]);
    expect(at('qr-picture')).not.toBeNull();
    dealt.set([{ code: 'c', name: 'あかり', pieces: [], isTaken: true, isHere: true }]);
    fixture.detectChanges();
    expect(at('handheld-read')).not.toBeNull();
    expect(at('handheld-dealt')!.textContent).toContain('あかり');
  });
});
