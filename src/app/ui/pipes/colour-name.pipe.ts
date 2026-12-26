import { Pipe, PipeTransform } from '@angular/core';
import { colourNameOf } from '@axe/core/util/colour-name';

/** The translation key of the plain name of a `#rrggbb` colour, for a swatch with nothing else to be told by. */
@Pipe({ name: 'colourName', pure: true })
export class ColourNamePipe implements PipeTransform {
  transform(hex: string): string {
    return `common.colour.${colourNameOf(hex)}`;
  }
}
