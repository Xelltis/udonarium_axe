import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FacePictureDirective } from '@axe/ui/directives/face-picture.directive';

@Component({
  imports: [FacePictureDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<img appFacePicture alt="" />`,
})
class HostComponent {}

describe('FacePictureDirective', () => {
  let fixture: ComponentFixture<HostComponent>;
  let picture: HTMLImageElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    picture = fixture.nativeElement.querySelector('img');
  });

  function loaded(naturalWidth: number, naturalHeight: number): void {
    Object.defineProperties(picture, {
      naturalWidth: { value: naturalWidth, configurable: true },
      naturalHeight: { value: naturalHeight, configurable: true },
    });
    picture.dispatchEvent(new Event('load'));
    fixture.detectChanges();
  }

  it('draws near to the head of a whole figure, and any other picture from its middle', () => {
    loaded(400, 800);
    expect([picture.style.transform, picture.style.transformOrigin]).toEqual(['scale(1.7)', '50% 4%']);
    expect(picture.style.objectPosition).toBe('50% 4%');
    loaded(400, 400);
    expect([picture.style.transform, picture.style.objectPosition]).toEqual(['none', '50% 50%']);
  });

  it('leaves one that has not come, or holds nothing, as it is', () => {
    expect(picture.style.transform).toBe('none');
    loaded(0, 0);
    expect(picture.style.transform).toBe('none');
  });
});
