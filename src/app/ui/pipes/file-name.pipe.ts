import { Pipe, PipeTransform } from '@angular/core';
import { fileNameOf } from '@axe/core/util/file-name';

/** What a file is told by on the screen (see `fileNameOf`). */
@Pipe({ name: 'fileName', pure: true })
export class FileNamePipe implements PipeTransform {
  transform(name: string, address: string = ''): string {
    return fileNameOf(name, address);
  }
}
