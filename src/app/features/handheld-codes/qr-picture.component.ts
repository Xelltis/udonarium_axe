import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { qrCodeOf } from '@axe/core/util/qr-code';

/** How many squares of white a reader needs round a code to find it. */
const QUIET = 4;

/** An address as a QR code, dark on white whatever the theme is, as a camera is to read it. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'qr-picture',
  template: `
    @if (drawn(); as code) {
      <svg
        class="block size-full bg-white"
        role="img"
        shape-rendering="crispEdges"
        data-testid="qr-picture"
        [attr.viewBox]="code.box"
        [attr.aria-label]="label()"
      >
        <path fill="#000" [attr.d]="code.path" />
      </svg>
    }
  `,
  host: { class: 'block' },
})
export class QrPictureComponent {
  readonly words = input.required<string>();
  readonly label = input.required<string>();

  protected readonly drawn = computed(() => {
    const squares = qrCodeOf(this.words());
    if (!squares) return null;
    const width = squares.length + QUIET * 2;
    const path = squares.flatMap((row, y) =>
      row.flatMap((isDark, x) => (isDark ? [`M${x + QUIET} ${y + QUIET}h1v1h-1z`] : []))
    );
    return { box: `0 0 ${width} ${width}`, path: path.join('') };
  });
}
