import { ComponentFixture, TestBed } from '@angular/core/testing';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { StatusAilmentPanelComponent } from '@axe/features/status-ailment/status-ailment-panel/status-ailment-panel.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('StatusAilmentPanelComponent', () => {
  let fixture: ComponentFixture<StatusAilmentPanelComponent>;
  let component: StatusAilmentPanelComponent;
  let service: StatusAilmentService;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [StatusAilmentPanelComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    service = TestBed.inject(StatusAilmentService);
    service.save([]);
    fixture = TestBed.createComponent(StatusAilmentPanelComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    fixture?.destroy();
    service.save([]);
    StatusAilmentCatalog.forget();
  });

  it('takes a state and shows it', () => {
    component.newName.set('毒');
    component.add();
    fixture.detectChanges();

    expect(service.ailments().map((entry) => entry.name)).toEqual(['毒']);
    expect(fixture.nativeElement.textContent).toContain('毒');
  });

  it('clears the box once the state is on the list', () => {
    component.newName.set('毒');
    component.add();

    expect(component.newName()).toBe('');
  });

  it('keeps the box filled when the name is already taken', () => {
    service.add('毒');
    component.newName.set('毒');

    component.add();

    expect(component.newName()).toBe('毒');
    expect(service.ailments()).toHaveLength(1);
  });

  it('adds no state under a name it could not read back, and says why under the box', () => {
    component.newName.set('毒:強');
    fixture.detectChanges();

    component.add();
    fixture.detectChanges();

    expect(service.ailments()).toEqual([]);
    expect(component.newName()).toBe('毒:強');
    const said = fixture.nativeElement.querySelector('[data-testid="status-ailment-name-refused"]');
    expect(said?.textContent).toContain('コロン');
  });

  it('keeps a mark with a space in it from the state, and says why beside it', () => {
    service.add('毒');

    component.setIcon(service.ailments()[0], '☠ ☠');
    fixture.detectChanges();

    expect(service.ailments()[0].icon).toBe('');
    expect(fixture.nativeElement.querySelector('[data-testid="status-ailment-change-refused"]')).toBeTruthy();

    component.setIcon(service.ailments()[0], '☠');
    fixture.detectChanges();
    expect(service.ailments()[0].icon).toBe('☠');
    expect(fixture.nativeElement.querySelector('[data-testid="status-ailment-change-refused"]')).toBeNull();
  });

  it('dresses a state the way it is set', () => {
    service.add('毒');

    component.setColor(service.ailments()[0], 'green');
    component.setIcon(service.ailments()[0], '☠');
    component.setEffect(service.ailments()[0], '毎ラウンド HP-1');

    expect(service.ailments()[0]).toMatchObject({ color: 'green', icon: '☠', effect: '毎ラウンド HP-1' });
  });

  it('starts a held state counting down once it is given rounds', () => {
    service.add('加護');

    component.setRounds(service.ailments()[0], '3');

    expect(service.ailments()[0]).toMatchObject({ rounds: 3, timing: 'roundEnd' });
  });

  it('leaves a moment it does not know alone', () => {
    service.add('毒');

    component.setTiming(service.ailments()[0], 'いつか');

    expect(service.ailments()[0].timing).toBe('none');
  });

  it('moves one along the order and takes one away once told to', async () => {
    service.add('毒');
    service.add('麻痺');

    component.move('麻痺', -1);
    expect(service.ailments().map((entry) => entry.name)).toEqual(['麻痺', '毒']);

    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'askToDelete').mockResolvedValue(false);
    await component.remove('麻痺');
    expect(ask).toHaveBeenCalledWith('麻痺');
    expect(service.ailments().map((entry) => entry.name)).toEqual(['麻痺', '毒']);

    ask.mockResolvedValue(true);
    await component.remove('麻痺');
    expect(service.ailments().map((entry) => entry.name)).toEqual(['毒']);
  });

  describe('the kind each state is registered as', () => {
    const choice = (name: string) =>
      fixture.nativeElement.querySelector(`[data-testid="ailment-kind-${name}"]`) as HTMLSelectElement;
    const pick = async (name: string, label: string) => {
      const select = choice(name);
      select.selectedIndex = [...select.options].findIndex((option) => option.textContent?.trim() === label);
      select.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      await fixture.whenStable();
    };

    it('starts as a debuff, and is chosen row by row on the panel', async () => {
      service.add('加護');
      service.add('毒');
      fixture.detectChanges();
      await fixture.whenStable();
      expect(choice('加護').selectedOptions[0].textContent?.trim()).toBe('デバフ');

      await pick('加護', 'バフ');

      expect(service.ailments().map((entry) => [entry.name, entry.kind])).toEqual([
        ['加護', 'buff'],
        ['毒', undefined],
      ]);
      expect(StatusAilmentCatalog.instance.value).toBe('加護 kind:buff\n毒');
      expect(choice('加護').selectedOptions[0].textContent?.trim()).toBe('バフ');

      await pick('加護', 'デバフ');
      expect(StatusAilmentCatalog.instance.value).toBe('加護\n毒');
    });

    it('leaves a kind it does not know alone', () => {
      service.add('加護');

      component.setKind(service.ailments()[0], 'curse');

      expect(service.ailments()[0]).not.toHaveProperty('kind');
    });

    it('offers no choice to one who cannot edit the table, nor takes one from them', () => {
      service.add('加護');
      vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(false);
      fixture.detectChanges();

      component.setKind(service.ailments()[0], 'buff');

      expect(choice('加護')).toBeNull();
      expect(service.ailments()[0]).not.toHaveProperty('kind');
      vi.restoreAllMocks();
    });
  });

  describe('the mark it wears', () => {
    afterEach(() => vi.restoreAllMocks());

    it('takes a picture in place of the mark', async () => {
      service.add('毒');
      vi.spyOn(TestBed.inject(ModalService), 'open').mockResolvedValue('image-1');

      component.chooseIconImage(service.ailments()[0]);
      await Promise.resolve();

      expect(service.ailments()[0].icon).toBe('image-1');
    });

    it('draws the picture where the mark would go', () => {
      vi.spyOn(ImageStorage.instance, 'get').mockImplementation((identifier: string) =>
        identifier === 'image-1' ? ({ identifier, url: 'blob:poison' } as ImageFile) : null
      );
      service.save([{ ...newStatusAilment('毒'), icon: 'image-1' }]);
      fixture.detectChanges();

      expect(component.iconUrlOf(service.ailments()[0])).toBe('blob:poison');
      expect(fixture.nativeElement.querySelector('img')).toBeTruthy();
    });

    it('leaves an emoji as it is', () => {
      vi.spyOn(ImageStorage.instance, 'get').mockReturnValue(null);
      service.save([{ ...newStatusAilment('毒'), icon: '☠️' }]);
      fixture.detectChanges();

      expect(component.iconUrlOf(service.ailments()[0])).toBe('');
      expect(fixture.nativeElement.textContent).toContain('☠️');
    });
  });

  describe('the choice to play the effect of a state as it is put on', () => {
    const box = () =>
      fixture.nativeElement.querySelector('[data-testid="status-ailment-plant-effect"]') as HTMLInputElement;

    afterEach(() => {
      StatusAilmentCatalog.instance.playsEffectOnPlant = false;
    });

    it('starts unticked, and asks the room as it is ticked', () => {
      fixture.detectChanges();
      expect(box().checked).toBe(false);

      box().checked = true;
      box().dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(service.playsEffectOnPlant()).toBe(true);
      expect(box().checked).toBe(true);
    });

    it('shows what the room asked and cannot be changed by one who cannot edit the table', () => {
      service.setPlaysEffectOnPlant(true);
      vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(false);
      fixture.detectChanges();

      expect(box().checked).toBe(true);
      expect(box().disabled).toBe(true);
      component.setPlaysEffectOnPlant(false);
      expect(service.playsEffectOnPlant()).toBe(true);
    });
  });

  describe('the look each state shows on a picture', () => {
    const select = (name: string) =>
      fixture.nativeElement.querySelector(`[data-testid="ailment-look-${name}"]`) as HTMLSelectElement;
    const shown = (name: string) => {
      const box = select(name);
      return box.options[box.selectedIndex]?.textContent?.trim() ?? '';
    };

    it("offers every state the picture effects name, marks the one a room starts the state with, and shows the state's own", async () => {
      service.save([{ ...newStatusAilment('毒'), look: 'blink:flash/green' }, newStatusAilment('呪い')]);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(select('毒').options).toHaveLength(1 + 18);
      expect(shown('毒')).toBe('毒（既定）');
      expect(shown('呪い')).toBe('なし');
      const marked = [...select('呪い').options].filter((option) => option.textContent?.includes('（既定）'));
      expect(marked).toEqual([]);
    });

    it('gives a state the look chosen, and takes it away for none', () => {
      service.add('呪い');

      component.setLook(service.ailments()[0], 'color:silhouette/black');
      expect(service.ailments()[0].look).toBe('color:silhouette/black');

      component.setLook(service.ailments()[0], '');
      expect(service.ailments()[0].look ?? '').toBe('');
    });

    it('offers a look none of the states names as one of its own, and keeps what a later version wrote of it', async () => {
      service.save([{ ...newStatusAilment('呪い'), look: 'color:invert aura:spin' }]);
      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.hasOwnLook(service.ailments()[0])).toBe(true);
      expect(shown('呪い')).toBe('そのほかの組み合わせ');

      component.setLook(service.ailments()[0], 'color:mono');
      expect(service.ailments()[0].look).toBe('color:mono aura:spin');
    });

    it('lets nobody who cannot edit the table change it', () => {
      service.save([{ ...newStatusAilment('毒'), look: 'blink:flash/green' }]);
      vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(false);

      component.setLook(service.ailments()[0], 'color:mono');

      expect(service.ailments()[0].look).toBe('blink:flash/green');
    });
  });

  it('lets nobody who cannot edit the table change the list', async () => {
    service.add('毒');
    vi.spyOn(TestBed.inject(RolePermissionService), 'canEditTabletop').mockReturnValue(false);
    fixture.detectChanges();

    component.newName.set('麻痺');
    component.add();
    await component.remove('毒');
    component.setColor(service.ailments()[0], 'red');

    expect(service.ailments().map((entry) => entry.name)).toEqual(['毒']);
    expect(service.ailments()[0].color).toBe('');
  });
});
