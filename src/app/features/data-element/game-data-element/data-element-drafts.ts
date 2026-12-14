import { computed, inject, linkedSignal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { GameObject } from '@axe/core/sync/game-object';
import { debounce } from '@axe/core/util/debounce';
import { writeElementField } from '@axe/domain/character/alias-mate-follow';
import { allowsOverResource } from '@axe/domain/character/over-resource';
import { ResourceSliderRange, resourceSliderRange } from '@axe/domain/character/resource-slider';
import { DataElement } from '@axe/domain/data/data-element';
import { canStep, clampToBounds, stepValue } from '@axe/features/data-element/game-data-element/value-stepper';

/** How long after the last press of a ± its change is written, so a run of presses is one change. */
export const STEP_COMMIT_MS = 450;

/** How long after the last key typed into a row's boxes the change is written. */
const TYPING_COMMIT_MS = 66;

/** What a row's drafts are kept for. */
export interface DataElementDraftsHost {
  /** The element the row draws, read as a signal. */
  element(): DataElement;
  /** Whether values may not be changed just now. */
  isValueLocked(): boolean;
}

/**
 * What is typed into a row's boxes, its name, its value and its current value, kept as drafts that
 * follow the element and are written to it a moment after typing pauses or a run of ± presses ends;
 * and the bounds a number is kept within as it is typed, stepped or slid.
 *
 * Made where services can be injected, as the row's component makes its fields.
 */
export class DataElementDrafts {
  private readonly objectChange = inject(ObjectChangeService);

  private readonly soon = debounce(() => this.writeDrafts(), TYPING_COMMIT_MS);
  private readonly afterSteps = debounce(() => this.writeDrafts(), STEP_COMMIT_MS);
  /** Whether the drafts are being written now, when they are still held as a waiting write holds them. */
  private writing = false;

  constructor(private readonly host: DataElementDraftsHost) {}

  /** The element's name, value and current value as it holds them, read through its version. */
  readonly held = computed(() => {
    const element = this.host.element();
    this.objectChange.versionOf(element.identifier)();
    return { name: element.name, value: element.value, currentValue: element.currentValue };
  });

  /**
   * Whether the drafts in the row's boxes are kept as typed rather than following the element:
   * while a change typed into them waits to be written, the element still holds what was there.
   */
  private keepsDrafts(): boolean {
    return this.writing || this.soon.pending() || this.afterSteps.pending();
  }

  private readonly _name = linkedSignal<{ name: string }, string>({
    source: this.held,
    computation: (held, previous) => (previous && this.keepsDrafts() ? previous.value : held.name),
  });

  /** The name as typed, read through the element's version. */
  get name(): string {
    if (this.host.element()) this.objectChange.versionOf(this.host.element().identifier)();
    return this._name();
  }

  /** Types a name, written to the element once typing pauses. */
  set name(name: string) {
    this._name.set(name);
    this.writeSoon();
  }

  /** Whether the name as typed is one a sibling of the element already has. */
  readonly isDuplicateName = computed(() => {
    const element = this.host.element();
    this.objectChange.versionOf(element.identifier)();
    return this.isDuplicateElementName(this._name(), element);
  });

  private readonly _value = linkedSignal<{ value: number | string }, number | string>({
    source: this.held,
    computation: (held, previous) => (previous && this.keepsDrafts() ? previous.value : held.value),
  });

  /** The value as typed, which for a resource is its maximum. */
  get value(): number | string {
    return this._value();
  }

  /** Types a value, written to the element once typing pauses; nothing while values are locked. */
  set value(value: number | string) {
    if (this.host.isValueLocked()) return;
    this._value.set(value);
    this.writeSoon();
  }

  private readonly _currentValue = linkedSignal<{ currentValue: number | string }, number | string>({
    source: this.held,
    computation: (held, previous) => (previous && this.keepsDrafts() ? previous.value : held.currentValue),
  });

  /** The current value as typed, such as what is left of a resource or the effect chosen. */
  get currentValue(): number | string {
    return this._currentValue();
  }

  /** Types a current value, written to the element once typing pauses; nothing while values are locked. */
  set currentValue(currentValue: number | string) {
    if (this.host.isValueLocked()) return;
    this._currentValue.set(currentValue);
    this.writeSoon();
  }

  /**
   * The lowest a resource's current value may be typed as: its effective minimum, or empty for no
   * limit.
   */
  currentValueMinAttr(): string {
    return this.effectiveMinDisplay();
  }

  /**
   * The highest a resource's current value may be typed as: its maximum while that is a number, or
   * empty for no limit, as for a resource set to go over its maximum.
   */
  currentValueMaxAttr(): string {
    return this.goesOverMaximum() ? '' : this.maximumText();
  }

  /** Whether this resource's current value may go over its maximum. */
  private goesOverMaximum(): boolean {
    const element = this.host.element();
    this.objectChange.versionOf(element.identifier)();
    return allowsOverResource(element);
  }

  /** The resource's maximum as text while it is a number, or empty. */
  private maximumText(): string {
    const value = this._value();
    if (typeof value === 'number') return String(value);
    if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) return value;
    return '';
  }

  /**
   * The lowest the value box may be typed as: the element's effective minimum, or empty for no
   * limit.
   */
  valueMinAttr(): string {
    return this.effectiveMinDisplay();
  }

  /**
   * The highest the value box may be typed as: the element's effective maximum, or empty for no
   * limit.
   */
  valueMaxAttr(): string {
    return this.effectiveMaxDisplay();
  }

  /** The minimum in force once base and correction are added up, as text; empty when there is none. */
  effectiveMinDisplay(): string {
    const v = this.host.element()?.effectiveMin;
    return v == null ? '' : String(v);
  }

  /** The maximum in force once base and correction are added up, as text; empty when there is none. */
  effectiveMaxDisplay(): string {
    const v = this.host.element()?.effectiveMax;
    return v == null ? '' : String(v);
  }

  /**
   * Keeps the value within the element's effective minimum and maximum once its box loses focus.
   * Text that is not a number is left alone, and nothing happens while values are locked.
   */
  commitValueBounds(): void {
    if (this.host.isValueLocked()) return;
    const clamped = clampToBounds(this._value(), { min: this.valueMinAttr(), max: this.valueMaxAttr() });
    if (clamped !== this._value()) {
      this._value.set(clamped);
      this.writeSoon();
    }
  }

  /**
   * Keeps a resource's current value between its effective minimum and its maximum once the box
   * loses focus. Text that is not a number is left alone, and nothing happens while values are
   * locked.
   */
  commitCurrentValueBounds(): void {
    if (this.host.isValueLocked()) return;
    const clamped = clampToBounds(this._currentValue(), {
      min: this.currentValueMinAttr(),
      max: this.currentValueMaxAttr(),
    });
    if (clamped !== this._currentValue()) {
      this._currentValue.set(clamped);
      this.writeSoon();
    }
  }

  /** Whether a ± on a number would change it, so one against its bound is greyed out. */
  canStepValue(delta: number): boolean {
    return (
      !this.host.isValueLocked() &&
      canStep(this._value(), delta, { min: this.valueMinAttr(), max: this.valueMaxAttr() })
    );
  }

  /** Whether a ± on what is left of a resource would change it. */
  canStepCurrentValue(delta: number): boolean {
    return (
      !this.host.isValueLocked() &&
      canStep(this._currentValue(), delta, { min: this.currentValueMinAttr(), max: this.currentValueMaxAttr() })
    );
  }

  /**
   * Moves a number one step from its ± button.
   *
   * The change is written a moment after the last press, so a run of presses reaches the room, and
   * the piece, as one change rather than one for every press.
   */
  stepNumberValue(delta: number): void {
    if (this.host.isValueLocked()) return;
    const next = stepValue(this._value(), delta, { min: this.valueMinAttr(), max: this.valueMaxAttr() });
    if (next === null) return;
    this._value.set(next);
    this.writeAfterSteps();
  }

  /** Moves what is left of a resource one step from its ± button, written as one change after a run of presses. */
  stepCurrentValue(delta: number): void {
    if (this.host.isValueLocked()) return;
    const next = stepValue(this._currentValue(), delta, {
      min: this.currentValueMinAttr(),
      max: this.currentValueMaxAttr(),
    });
    if (next === null) return;
    this._currentValue.set(next);
    this.writeAfterSteps();
  }

  /**
   * The span the slider runs over, from the lowest the current value may be typed as up to the
   * maximum, even for a resource set to go over it; null with nothing to slide over.
   */
  resourceSliderSpan(): ResourceSliderRange | null {
    return resourceSliderRange(this.currentValueMinAttr(), this.maximumText());
  }

  /** Shows where the slider is being dragged to in the box beside it, before anything is written. */
  previewCurrentValue(value: number): void {
    if (this.host.isValueLocked()) return;
    this._currentValue.set(value);
  }

  /** Lets go of the writes still waiting, which the element never takes. */
  cancelWrites(): void {
    this.soon.cancel();
    this.afterSteps.cancel();
  }

  /** Writes the drafts, holding them as drafts until they are written. */
  private writeDrafts(): void {
    this.writing = true;
    try {
      this.write();
    } finally {
      this.writing = false;
    }
  }

  /** Writes the drafts to the element once typing pauses, in place of any write still waiting. */
  private writeSoon(): void {
    this.afterSteps.cancel();
    this.soon();
  }

  /** Writes the drafts once a run of ± presses ends, in place of any write still waiting. */
  private writeAfterSteps(): void {
    this.soon.cancel();
    this.afterSteps();
  }

  private write(): void {
    const element = this.host.element();
    const nextName = this.name.trim();
    if (element.name !== nextName) {
      if (this.isDuplicateElementName(nextName, element)) {
        this._name.set(element.name);
      } else {
        element.name = nextName;
      }
    }
    GameObject.batch(() => {
      if (element.currentValue !== this.currentValue) writeElementField(element, 'currentValue', this.currentValue);
      if (element.value !== this.value) writeElementField(element, 'value', this.value);
    });
  }

  private isDuplicateElementName(name: string, element: DataElement): boolean {
    const parentElement = element.parent instanceof DataElement ? element.parent : null;
    return !!parentElement && DataElement.hasSiblingName(parentElement, name, element.identifier);
  }
}
