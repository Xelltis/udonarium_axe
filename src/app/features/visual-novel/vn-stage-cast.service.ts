import { Injectable, signal } from '@angular/core';

/** Somebody standing on novel mode's stage: the name they go by, and the picture they stand as. */
export interface VnCastMember {
  readonly name: string;
  readonly url: string;
}

/**
 * Who stands on novel mode's stage now, for its settings to offer the size of each: told by the stage,
 * which works it out only for the overlay that draws it.
 */
@Injectable({ providedIn: 'root' })
export class VnStageCastService {
  private readonly told = signal<readonly VnCastMember[]>([]);
  readonly cast = this.told.asReadonly();

  /** Tells who stands on the stage, those of one name once; nobody once the stage is put away. */
  tell(cast: readonly VnCastMember[]): void {
    const byName = new Map(cast.map((member) => [member.name, member]));
    this.told.set([...byName.values()]);
  }
}
