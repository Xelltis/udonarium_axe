import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { PortraitShelf } from '@axe/domain/character/portrait-shelf';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { PortraitPickerComponent } from '@axe/ui/components/portrait-picker/portrait-picker.component';

/** Four portraits, the second one called 笑顔 and the last two in 戦闘. */
function shelf(folder = ''): PortraitShelf {
  const choices = ['', '笑顔', '', '怒り'].map((name, index) => ({
    index,
    name,
    url: `blob:${index}`,
    folder: index > 1 ? '戦闘' : '',
  }));
  return { choices, folders: ['戦闘'], folder };
}

describe('PortraitPickerComponent', () => {
  let component: PortraitPickerComponent;
  let fixture: ComponentFixture<PortraitPickerComponent>;
  let picked: number[];

  function show(selected: number, folder = ''): void {
    fixture.componentRef.setInput('shelf', shelf(folder));
    fixture.componentRef.setInput('selectedIndex', selected);
    fixture.detectChanges();
  }

  const arrows = () => {
    const [before, , after] = fixture.nativeElement.querySelectorAll('button') as NodeListOf<HTMLButtonElement>;
    return { before, after };
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PortraitPickerComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    fixture = TestBed.createComponent(PortraitPickerComponent);
    component = fixture.componentInstance;
    picked = [];
    component.picked.subscribe((index) => picked.push(index));
    show(0);
  });

  it('answers to the name the picture was given, and to its place in the row where it has none', () => {
    show(1);
    expect(component.label()).toBe('笑顔');

    show(2);
    expect(component.label()).toBe('3/4');
  });

  it('steps along the row, and stops at either end of it', () => {
    arrows().after.click();
    expect(picked).toEqual([1]);
    expect(arrows().before.disabled).toBe(true);

    show(3);
    expect(arrows().after.disabled).toBe(true);
    arrows().before.click();
    expect(picked).toEqual([1, 2]);
  });

  it('steps through the folder in use alone', () => {
    show(2, '戦闘');

    expect(arrows().before.disabled).toBe(true);
    arrows().after.click();
    expect(picked).toEqual([3]);
  });

  it('lists the portraits on a press of the name, over the face the strip is laid on', () => {
    const face = document.createElement('div');
    face.getBoundingClientRect = () => new DOMRect(500, 600, 80, 80);
    face.append(fixture.nativeElement);
    const popover: HTMLElement = fixture.nativeElement.querySelector('[popover]');
    popover.showPopover = () => undefined;
    popover.hidePopover = () => undefined;
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(700);

    component.toggle();
    fixture.detectChanges();

    expect(popover.querySelectorAll('[role="option"]')).toHaveLength(4);
    expect(Number.parseFloat(popover.style.top)).toBeLessThanOrEqual(594);
    popover.querySelectorAll<HTMLElement>('[role="option"]')[3].click();
    expect(picked).toEqual([3]);
    vi.restoreAllMocks();
  });
});
