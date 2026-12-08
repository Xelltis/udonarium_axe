import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { plantStatusAilment } from '@axe/domain/character/status-ailment-plant';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { PictureEffectPanelComponent } from '@axe/features/character/picture-effect-panel/picture-effect-panel.component';
import { expectClosesForAGuest } from '@axe/testing/closes-for-a-guest';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { EffectPictureComponent } from '@axe/ui/components/effect-picture/effect-picture.component';
import { onTestFinished } from 'vitest';

describe('PictureEffectPanelComponent', () => {
  let piece: GameCharacter;

  beforeEach(() => {
    PeerCursor.createMyCursor().role = PeerRole.Player;
    TestBed.configureTestingModule({ imports: [PictureEffectPanelComponent], providers: [...TEST_PROVIDERS] });
    piece = GameCharacter.create('見張り', 1, '');
  });

  afterEach(() => {
    for (const one of ObjectStore.instance.getObjects<GameCharacter>(GameCharacter)) one.destroy();
    ObjectStore.instance.clearDeleteHistory();
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  function build(of: GameCharacter = piece): ComponentFixture<PictureEffectPanelComponent> {
    const fixture = TestBed.createComponent(PictureEffectPanelComponent);
    fixture.componentInstance.pieceIdentifier.set(of.identifier);
    return fixture;
  }

  async function open(of: GameCharacter = piece): Promise<ComponentFixture<PictureEffectPanelComponent>> {
    const fixture = build(of);
    await fixture.whenStable();
    return fixture;
  }

  /** Waits for a change made to the piece from outside the panel to reach it. */
  async function settle(fixture: ComponentFixture<PictureEffectPanelComponent>): Promise<void> {
    TestBed.inject(ObjectChangeService).notifyChanged(piece.identifier);
    await fixture.whenStable();
  }

  /** The buttons of a part of the panel, each by what it says. */
  function buttonsOf(fixture: ComponentFixture<PictureEffectPanelComponent>, testId: string): HTMLButtonElement[] {
    const host = fixture.nativeElement as HTMLElement;
    return [...host.querySelectorAll<HTMLButtonElement>(`[data-testid="${testId}"] button`)];
  }

  function button(fixture: ComponentFixture<PictureEffectPanelComponent>, testId: string, says: string) {
    const found = buttonsOf(fixture, testId).find(
      (one) => one.textContent?.trim() === says || one.getAttribute('aria-label') === says
    );
    if (!found) throw new Error(`no button saying ${says} in ${testId}`);
    return found;
  }

  const pressed = (fixture: ComponentFixture<PictureEffectPanelComponent>, testId: string) =>
    buttonsOf(fixture, testId)
      .filter((one) => one.getAttribute('aria-pressed') === 'true')
      .map((one) => one.textContent?.trim() || one.getAttribute('aria-label'));

  it('shows the piece’s picture with the effects on it, moving as the table moves it', async () => {
    vi.spyOn(piece, 'imageFile', 'get').mockReturnValue({ url: 'blob:watch' } as ImageFile);
    piece.pictureEffects = 'color:tint/blue motion:sway';
    const fixture = await open();

    const preview = fixture.debugElement.query(By.directive(EffectPictureComponent))
      .componentInstance as EffectPictureComponent;
    expect(preview.src()).toBe('blob:watch');
    expect(preview.effects()).toBe('color:tint/blue motion:sway');
    expect(preview.moving()).toBe(true);
  });

  it('says so where the piece has no picture to show', async () => {
    const fixture = await open();

    expect(fixture.debugElement.query(By.directive(EffectPictureComponent))).toBeNull();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('コマに画像がありません');
  });

  it('shows each family with the kind of it the piece shows pressed, and none for a family it has none of', async () => {
    piece.pictureEffects = 'color:tint/blue motion:sway';
    const fixture = await open();

    expect(pressed(fixture, 'picture-effect-kinds-color')).toEqual(['色を重ねる']);
    expect(pressed(fixture, 'picture-effect-kinds-glow')).toEqual(['なし']);
    expect(pressed(fixture, 'picture-effect-kinds-motion')).toEqual(['揺れる']);
    expect(buttonsOf(fixture, 'picture-effect-kinds-motion').map((one) => one.textContent?.trim())).toEqual([
      'なし',
      '震える',
      '揺れる',
      '浮く',
      '脈打つ',
      'ふらつく',
      '弾む',
    ]);
  });

  it('marks the kind a state the piece wears shows in a family none is chosen of, with the state’s name, until one is', async () => {
    const sleep = { ...newStatusAilment('睡眠'), look: 'color:dark motion:sway' };
    StatusAilmentCatalog.instance.ailments = [sleep];
    StatusAilmentCatalog.instance.showsLooksOnPictures = true;
    onTestFinished(() => {
      StatusAilmentCatalog.instance.ailments = [];
      StatusAilmentCatalog.instance.showsLooksOnPictures = false;
      StatusAilmentCatalog.forget();
    });
    plantStatusAilment(piece, sleep);
    piece.pictureEffects = 'color:mono';
    const fixture = await open();
    const host = fixture.nativeElement as HTMLElement;
    const marked = (family: string) =>
      buttonsOf(fixture, `picture-effect-kinds-${family}`)
        .filter((one) => one.hasAttribute('data-from-state'))
        .map((one) => [one.textContent?.trim(), one.getAttribute('data-from-state')]);
    const told = (family: string) =>
      host.querySelector(`[data-testid="picture-effect-from-state-${family}"]`)?.textContent?.trim() ?? null;

    expect(marked('motion')).toEqual([['揺れる', '睡眠']]);
    expect(told('motion')).toBe('睡眠の見た目で表示中');
    expect(pressed(fixture, 'picture-effect-kinds-motion')).toEqual(['なし']);
    expect([marked('color'), told('color')]).toEqual([[], null]);

    button(fixture, 'picture-effect-kinds-motion', '浮く').click();
    await fixture.whenStable();

    expect([marked('motion'), told('motion')]).toEqual([[], null]);
    expect(pressed(fixture, 'picture-effect-kinds-motion')).toEqual(['浮く']);
  });

  it('lays a kind on the piece at once, in place of the one of its family, and takes a family off for none', async () => {
    piece.pictureEffects = 'color:tint/blue motion:sway';
    const fixture = await open();

    button(fixture, 'picture-effect-kinds-color', '白黒').click();
    expect(piece.pictureEffects).toBe('color:mono motion:sway');

    await settle(fixture);
    button(fixture, 'picture-effect-kinds-motion', 'なし').click();
    expect(piece.pictureEffects).toBe('color:mono');

    await settle(fixture);
    expect(pressed(fixture, 'picture-effect-kinds-color')).toEqual(['白黒']);
    expect(pressed(fixture, 'picture-effect-kinds-motion')).toEqual(['なし']);
  });

  it('keeps what a later version laid on the picture through a choice', async () => {
    piece.pictureEffects = 'aura:spin color:mono';
    const fixture = await open();

    button(fixture, 'picture-effect-kinds-motion', '揺れる').click();

    expect(piece.pictureEffects).toBe('color:mono motion:sway aura:spin');
  });

  it('starts from a state, which it shows pressed while the piece shows exactly it', async () => {
    const fixture = await open();

    button(fixture, 'picture-effect-presets', '燃焼').click();
    expect(piece.pictureEffects).toBe('color:tint/orange glow:orange motion:tremble');
    await settle(fixture);
    expect(pressed(fixture, 'picture-effect-presets')).toEqual(['燃焼']);

    button(fixture, 'picture-effect-kinds-motion', 'なし').click();
    await settle(fixture);
    expect(pressed(fixture, 'picture-effect-presets')).toEqual([]);
  });

  it('offers colours to an effect that takes one, by name and of the reader’s own, and none to one that takes none', async () => {
    piece.pictureEffects = 'color:tint motion:hop';
    const fixture = await open();
    const host = fixture.nativeElement as HTMLElement;
    const colours = (family: string) => host.querySelector(`[data-testid="picture-effect-colours-${family}"]`);

    expect(colours('motion')).toBeNull();
    expect(pressed(fixture, 'picture-effect-colours-color')).toEqual(['緑']);

    button(fixture, 'picture-effect-colours-color', '紫').click();
    expect(piece.pictureEffects).toBe('color:tint/purple motion:hop');

    await settle(fixture);
    const own = colours('color')!.querySelector<HTMLInputElement>('input[type="color"]')!;
    own.value = '#123456';
    own.dispatchEvent(new Event('change'));
    expect(piece.pictureEffects).toBe('color:tint/#123456 motion:hop');
  });

  it('takes every effect off, to be pressed only while the piece carries any', async () => {
    piece.pictureEffects = 'glow:pink motion:pulse';
    const fixture = await open();
    const clear = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
      '[data-testid="picture-effect-clear"]'
    )!;

    expect(clear.disabled).toBe(false);
    clear.click();
    expect(piece.pictureEffects).toBe('');
    await settle(fixture);
    expect(clear.disabled).toBe(true);
  });

  it('closes once its seat is made a guest, who may no longer change the effects', () => {
    expectClosesForAGuest(() => build());
  });

  it('closes once the piece is gone from the room', () => {
    build();
    const closed = vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => {});
    TestBed.tick();
    expect(closed).not.toHaveBeenCalled();

    piece.destroy();
    TestBed.tick();

    expect(closed).toHaveBeenCalled();
  });

  it('closes once the piece is made a part, which shows its body’s effects and has none of its own', () => {
    const body = GameCharacter.create('竜', 1, '');
    build();
    const closed = vi.spyOn(TestBed.inject(PanelService), 'close').mockImplementation(() => {});
    TestBed.tick();
    expect(closed).not.toHaveBeenCalled();

    piece.ridingOn = body.identifier;
    piece.rideSeat = 'part';
    TestBed.inject(ObjectChangeService).notifyChanged(piece.identifier);
    TestBed.tick();

    expect(closed).toHaveBeenCalled();
  });
});
