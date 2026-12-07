import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { injectPanelBodyFit } from '@axe/ui/components/ui-panel/panel-body';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
class LooseComponent {
  readonly fit = injectPanelBodyFit();
}

describe('injectPanelBodyFit', () => {
  it('reads a part drawn outside any panel as neither narrow nor low', async () => {
    await TestBed.configureTestingModule({
      imports: [LooseComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();

    const loose = TestBed.createComponent(LooseComponent).componentInstance;

    expect(loose.fit()).toEqual({ narrow: false, low: false });
  });
});
