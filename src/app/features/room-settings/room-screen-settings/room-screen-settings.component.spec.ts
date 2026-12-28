import { TestBed } from '@angular/core/testing';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { RoomScreenSettingsComponent } from '@axe/features/room-settings/room-screen-settings/room-screen-settings.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('RoomScreenSettingsComponent', () => {
  it('sends a reader to the window this seat chooses its view in, where all of it is set', async () => {
    TestBed.configureTestingModule({
      imports: [RoomScreenSettingsComponent],
      providers: [...TEST_PROVIDERS],
    });
    const show = vi.spyOn(TestBed.inject(RoomPanelService), 'show').mockImplementation(() => {});
    const fixture = TestBed.createComponent(RoomScreenSettingsComponent);
    fixture.detectChanges();
    const card: HTMLElement = fixture.nativeElement;

    expect(card.querySelectorAll('input, select')).toHaveLength(0);
    card.querySelector<HTMLButtonElement>('[data-testid="room-settings-open-seat-view"]')!.click();
    expect(show).toHaveBeenCalledWith('tabletopDisplay');
  });
});
