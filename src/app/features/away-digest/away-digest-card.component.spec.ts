import { TestBed } from '@angular/core/testing';
import { AwayDigestStateService } from '@axe/application/away/away-digest-state.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import type { AwayDigest } from '@axe/domain/away/away-digest';
import { AwayDigestCardComponent } from '@axe/features/away-digest/away-digest-card.component';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const DIGEST: AwayDigest = { since: 1000, lines: 12, rolls: 0, whispers: 2, firstLine: 'line-1', turn: null };

describe('AwayDigestCardComponent', () => {
  function shown(digest: AwayDigest) {
    TestBed.configureTestingModule({ imports: [AwayDigestCardComponent], providers: [...TEST_PROVIDERS] });
    const state = TestBed.inject(AwayDigestStateService);
    state.tell(digest);
    const fixture = TestBed.createComponent(AwayDigestCardComponent);
    fixture.detectChanges();
    const at = (id: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return { state, at };
  }

  it('says how much of what went on, leaving out what did not, and reads on from the first line missed', () => {
    const { state, at } = shown(DIGEST);
    expect(at('away-digest-lines')!.textContent).toContain('12');
    expect(at('away-digest-whispers')!.textContent).toContain('2');
    expect([at('away-digest-rolls'), at('away-digest-turn')]).toEqual([null, null]);
    const open = vi.spyOn(TestBed.inject(UiSignalService), 'requestChatOpen');
    const show = vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(() => {});
    at('away-digest-read')!.click();
    expect(open).toHaveBeenCalledWith('line-1');
    expect(show).toHaveBeenCalledWith('chatWindow');
    expect(state.digest()).toBeNull();
  });

  it('says from whom to whom the turn went, with nothing to read on from where nobody spoke', () => {
    const turn = { from: { at: 0, round: 1, turn: '三島' }, to: { round: 3, turn: '竜' } };
    const { at } = shown({ ...DIGEST, lines: 0, whispers: 0, firstLine: '', turn });
    expect(at('away-digest-turn')!.textContent!.replace(/\s+/g, '')).toContain('R1三島→R3竜');
    expect(at('away-digest-read')).toBeNull();
  });
});
