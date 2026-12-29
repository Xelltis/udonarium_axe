import { inject, Injectable } from '@angular/core';
import { HandheldDeskService } from '@axe/application/handheld/handheld-desk.service';

/** Has the desk that lets phones in listen from the start, so that one coming back finds it after the page was loaded again. */
@Injectable({ providedIn: 'root' })
export class HandheldEventHandlerService {
  private readonly desk = inject(HandheldDeskService);
}
