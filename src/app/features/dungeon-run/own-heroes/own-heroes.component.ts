import { NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OwnHeroesService, type OwnStanding } from '@axe/application/adventure/own-heroes.service';
import { signed } from '@axe/application/adventure/rules-words';
import { MOST_HEROES } from '@axe/application/adventure/run-draft';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { OwnHeroFormComponent } from '@axe/features/dungeon-run/own-hero-form/own-hero-form.component';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** How many there are to choose from before there is a field to find one by name. */
const MANY = 8;

/**
 * The characters of somebody's own that go down with the party: who they are and what they are played by,
 * and the rest of those who might come, to be had out of a list.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'own-heroes',
  templateUrl: './own-heroes.component.html',
  imports: [FormsModule, NgTemplateOutlet, OwnHeroFormComponent, SafePipe, TranslocoModule],
  host: { class: 'flex flex-col gap-1.5' },
})
export class OwnHeroesComponent {
  private readonly heroes = inject(OwnHeroesService);
  private readonly injector = inject(Injector);
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');

  /** Those who come, by their identifiers. */
  readonly own = input.required<readonly string[]>();
  readonly disabled = input(false);

  /** One who is to come along, or to stay behind after all. */
  readonly changed = output<{ readonly identifier: string; readonly comes: boolean }>();

  protected readonly signed = signed;
  protected readonly isChoosing = signal(false);
  protected readonly wanted = signal('');
  protected readonly opened = signal<string | null>(null);

  protected readonly brought = computed((): readonly OwnStanding[] =>
    this.own().flatMap((identifier) => {
      const piece = this.heroes.find(identifier);
      return piece ? [this.heroes.standing(piece)] : [];
    })
  );

  protected readonly isFull = computed(() => this.own().length >= MOST_HEROES);

  private readonly rest = computed(() => {
    const own = new Set(this.own());
    return this.heroes.all().filter(({ identifier }) => !own.has(identifier));
  });

  protected readonly hasMany = computed(() => this.rest().length > MANY);

  /** Those who might come along, of the name that is asked for. */
  protected readonly offered = computed(() => {
    const wanted = this.hasMany() ? this.wanted().trim().toLowerCase() : '';
    const me = PeerCursor.myCursor?.userId ?? '';
    return this.rest()
      .filter(({ name }) => name.toLowerCase().includes(wanted))
      .map((piece) => ({
        identifier: piece.identifier,
        name: piece.name,
        url: pictureOf(piece),
        isMine: me !== '' && piece.owner === me,
      }));
  });

  protected readonly pictureOf = pictureOf;

  /** Opens the list of those who might come, and brings it into sight, or folds it away again. */
  protected toggleChoosing(): void {
    this.isChoosing.set(!this.isChoosing());
    afterNextRender(() => this.list()?.nativeElement.scrollIntoView({ block: 'nearest' }), { injector: this.injector });
  }

  protected bring(identifier: string): void {
    this.changed.emit({ identifier, comes: true });
    this.isChoosing.set(false);
    this.wanted.set('');
  }

  protected leave(identifier: string): void {
    this.changed.emit({ identifier, comes: false });
  }

  protected toggle(identifier: string): void {
    this.opened.update((now) => (now === identifier ? null : identifier));
  }
}

function pictureOf(piece: GameCharacter): string {
  return piece.imageFile?.url ?? '';
}
