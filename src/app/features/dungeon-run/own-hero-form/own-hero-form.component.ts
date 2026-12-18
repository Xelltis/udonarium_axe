import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OwnHeroesService } from '@axe/application/adventure/own-heroes.service';
import { signed } from '@axe/application/adventure/rules-words';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { damageDiceOf, MOST_ARM_CELLS, MOST_ARMS, type OwnArm, ownArmOf } from '@axe/domain/adventure/own-arms';
import {
  armsOffered,
  freshArmOf,
  MOST_BLOWS,
  OWN_FIELDS,
  type OwnField,
  type OwnItem,
  ownItemsOf,
  type OwnNumbers,
  pickOwnItem,
  typeOwnNumber,
  writeOwnArms,
} from '@axe/domain/adventure/own-hero';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { ABILITIES, type Ability, DAMAGE_KINDS, type DamageKind, modifierOf } from '@axe/domain/rules5e/rules-data';
import { RunChoiceComponent } from '@axe/features/dungeon-run/run-choice/run-choice.component';
import { TranslocoModule } from '@jsverse/transloco';

/** What stands in a list for a number somebody writes, and for one nothing tells of. */
const TYPED = '#typed';
const UNTOLD = '#untold';

/** A number the character is played by, where it comes from, and what it might be read off in its stead. */
interface NumberRow {
  readonly field: OwnField;
  readonly value: number;
  /** The identifier of the item it is read off, {@link TYPED} or {@link UNTOLD}. */
  readonly from: string;
}

/** The items of one section of the sheet. */
interface ItemGroup {
  readonly section: string;
  readonly items: readonly OwnItem[];
}

let made = 0;

/**
 * What a character of somebody's own is played by in an adventure: which item of its sheet each number is
 * read off, or what is written in its stead, and the attacks it makes.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'own-hero-form',
  templateUrl: './own-hero-form.component.html',
  imports: [FormsModule, NgTemplateOutlet, RunChoiceComponent, TranslocoModule],
  host: { class: 'flex flex-col gap-2.5 text-[12.5px]', 'data-testid': 'own-hero-form' },
})
export class OwnHeroFormComponent {
  private readonly heroes = inject(OwnHeroesService);
  private readonly t = inject(TRANSLATE_FN);

  readonly piece = input.required<GameCharacter>();

  protected readonly id = `own-hero-${++made}`;
  protected readonly typed = TYPED;
  protected readonly untold = UNTOLD;
  protected readonly kinds = DAMAGE_KINDS;
  protected readonly mostArms = MOST_ARMS;
  protected readonly mostCells = MOST_ARM_CELLS;
  protected readonly blows = Array.from({ length: MOST_BLOWS }, (_, at) => ({ value: at + 1, label: `${at + 1}` }));

  protected readonly showsMore = signal(false);
  /** Which of the attacks has had damage written for it that is none. */
  protected readonly wrong = signal<number | null>(null);

  private readonly standing = computed(() => this.heroes.standing(this.piece()));
  protected readonly sheet = computed(() => this.standing().sheet);

  /** Where each number comes from: those asked about first, and the abilities and saves folded away. */
  private readonly rows = computed((): readonly NumberRow[] => {
    const { picks, numbers } = this.sheet();
    return OWN_FIELDS.map((field) => {
      const pick = picks.get(field);
      const from = !pick ? UNTOLD : 'typed' in pick ? TYPED : pick.item.identifier;
      return { field, value: valueOf(numbers, field), from };
    });
  });
  protected readonly first = computed(() => this.rows().filter(({ field }) => !field.includes(':')));
  protected readonly more = computed(() => this.rows().filter(({ field }) => field.includes(':')));

  /** What the numbers may be read off: for the hit points only what runs down. */
  private readonly items = computed(() => {
    this.standing();
    return { hp: groupedOf(ownItemsOf(this.piece(), 'hp')), rest: groupedOf(ownItemsOf(this.piece(), 'ac')) };
  });

  /** The attacks of the chat palette that are not among those the character makes. */
  protected readonly offered = computed(() => {
    const { arms } = this.sheet();
    return armsOffered(this.piece()).filter(({ name }) => !arms.some((arm) => arm.name === name));
  });

  protected groupsFor(field: OwnField): readonly ItemGroup[] {
    return field === 'hp' ? this.items().hp : this.items().rest;
  }

  protected labelOf(field: OwnField): string {
    const [what, ability] = field.split(':') as [string, Ability | undefined];
    if (!ability) return this.t(`feature.dungeonRun.own.field.${what}`);
    const name = this.t(`feature.dungeonRun.rules.ability.${ability}`);
    return what === 'score' ? name : this.t('feature.dungeonRun.sheet.saveWith', { ability: name });
  }

  /** A number as it is told of: what is added with its sign, an ability with what it adds, a walk in cells. */
  protected shown({ field, value }: NumberRow): string {
    if (field === 'speed') return this.t('feature.dungeonRun.own.cells', { count: value });
    if (field === 'initiative' || field === 'stealth' || field.startsWith('save:')) return signed(value);
    return field.startsWith('score:') ? `${value} (${signed(modifierOf(value))})` : `${value}`;
  }

  protected choose({ field, value }: NumberRow, from: string): void {
    if (from === TYPED) return this.write((piece) => typeOwnNumber(piece, field, value));
    const chosen = this.groupsFor(field)
      .flatMap(({ items }) => items)
      .find(({ item }) => item.identifier === from);
    if (chosen) this.write((piece) => pickOwnItem(piece, field, chosen.item));
  }

  /** Takes a number somebody wrote, and has the field show what became of it. */
  protected type(field: OwnField, event: Event): void {
    const box = event.target as HTMLInputElement;
    const value = Number(box.value);
    if (box.value.trim() !== '' && Number.isFinite(value)) this.write((piece) => typeOwnNumber(piece, field, value));
    box.value = `${valueOf(this.heroes.standing(this.piece()).sheet.numbers, field)}`;
  }

  /** Writes one thing of an attack over, leaving damage that cannot be rolled in the field, to be put right there. */
  protected editArm(at: number, key: 'name' | 'bonus' | 'damage' | 'cells', event: Event): void {
    const box = event.target as HTMLInputElement;
    const arm = this.sheet().arms[at];
    const isWrong = key === 'damage' && damageDiceOf(box.value) === null;
    this.wrong.set(isWrong ? at : null);
    if (isWrong) return;
    const written = key === 'bonus' || key === 'cells' ? Number(box.value) : box.value;
    const next = ownArmOf({ ...arm, [key]: written }) ?? arm;
    box.value = `${next[key]}`;
    this.putArm(at, next);
  }

  protected setKind(at: number, kind: DamageKind): void {
    this.putArm(at, { ...this.sheet().arms[at], kind });
  }

  protected dropArm(at: number): void {
    this.wrong.set(null);
    this.writeArms(this.sheet().arms.filter((_, index) => index !== at));
  }

  protected takeArm(arm: OwnArm | null): void {
    if (arm) this.writeArms([...this.sheet().arms, arm]);
  }

  protected addArm(): void {
    const { arms, numbers } = this.sheet();
    this.writeArms([...arms, freshArmOf(numbers, this.t('feature.dungeonRun.own.armNew'))]);
  }

  protected setBlows(blows: number): void {
    this.write((piece) => writeOwnArms(piece, { blows }));
  }

  private putArm(at: number, arm: OwnArm): void {
    this.writeArms(this.sheet().arms.map((one, index) => (index === at ? arm : one)));
  }

  private writeArms(arms: readonly OwnArm[]): void {
    this.write((piece) => writeOwnArms(piece, { arms }));
  }

  private write(change: (piece: GameCharacter) => void): void {
    this.heroes.change(this.piece(), () => change(this.piece()));
  }
}

function valueOf(numbers: OwnNumbers, field: OwnField): number {
  const [what, ability] = field.split(':') as [keyof OwnNumbers | 'score' | 'save', Ability | undefined];
  if (!ability) return numbers[what as 'hp'];
  return (what === 'score' ? numbers.scores : numbers.saves)[ABILITIES.indexOf(ability)];
}

function groupedOf(items: readonly OwnItem[]): ItemGroup[] {
  const groups = new Map<string, OwnItem[]>();
  for (const item of items) groups.set(item.section, [...(groups.get(item.section) ?? []), item]);
  return [...groups].map(([section, grouped]) => ({ section, items: grouped }));
}
