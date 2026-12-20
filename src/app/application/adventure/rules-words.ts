import { creatureTypeKey } from '@axe/application/adventure/creature-types.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast, SpellScaled } from '@axe/domain/rules5e/blows';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { type HouseName, isHouseName } from '@axe/domain/rules5e/house-names';
import { magicItemOf, potionOf } from '@axe/domain/rules5e/magic-items';
import type {
  Ability,
  AttackAction,
  BoonGiven,
  ConditionGiven,
  ConditionName,
  Creature,
  CreatureAction,
  DamageKind,
  DamageRoll,
  EffectArea,
  HitEffect,
  RulesEdition,
  RulesNames,
  SaveAsked,
  Spell,
  SpellKnown,
  SpellsAction,
  WayOut,
} from '@axe/domain/rules5e/rules-data';
import { moreDice } from '@axe/domain/rules5e/rules-dice';
import { snareCalled, type SnareKind } from '@axe/domain/rules5e/snares';

const GROUP = 'feature.dungeonRun.rules';
/** The words for how often something may be done, by what a short rest brings back of it. */
const PER = { all: 'perRest', one: 'perRestOne', none: 'perDay' } as const;

/** The words for what a boon adds to blows: to the next one only, to those from near, or to all with a weapon. */
function hitsKeyOf({ once, hitsBy }: BoonGiven): string {
  if (once) return hitsBy ? 'hitsOnce' : 'hitsOnceAny';
  return hitsBy ? 'hitsNear' : 'hits';
}

/**
 * The words the rules of an adventure are told in: the names of the books in the language the screen is
 * in where there are any, in English where there are not, and short lines of what an action does.
 *
 * A name a book prints is never made up here. Where the names of a language lack one it stays as the
 * book has it, so a monster or a spell added to the data shows up with its own name.
 */
export class RulesWords {
  constructor(
    private readonly t: TranslateFn,
    private readonly names: RulesNames | null,
    private readonly spellNamed: (id: string) => Pick<Spell, 'id' | 'name'> | undefined = () => undefined
  ) {}

  /** The name of a monster, or of one of the ready adventurers. */
  creature({ id, name }: Pick<Creature, 'id' | 'name'>): string {
    return this.names?.monsters[id] ?? name;
  }

  /** The name of something a creature does, or of something magic it does it with. */
  action(name: string): string {
    if (isHouseName(name)) return this.house(name);
    return magicItemOf(name) ? this.item(name) : (this.names?.actions[name] ?? name);
  }

  /**
   * The name of something magic by what it goes by, with its bonus and with what tells it from others of
   * the name, as `Longsword +1`.
   */
  item(id: string): string {
    const item = magicItemOf(id);
    if (!item) return id;
    const of = this.toldBy(id);
    const name = this.names?.items[item.base] ?? item.name;
    if (item.sort === 'scroll') return this.t(`${GROUP}.item.scroll`, { name, of });
    if (item.base === 'weapon') return this.t(`${GROUP}.item.plus`, { name: of, plus: item.plus });
    if (item.plus > 0) return this.t(`${GROUP}.item.plus`, { name, plus: item.plus });
    return of === '' ? name : this.t(`${GROUP}.item.of`, { name, of });
  }

  /** What something magic does, in a line. */
  itemDoes(id: string): string {
    const item = magicItemOf(id);
    if (!item) return '';
    if (item.sort === 'potion') {
      const drunk = potionOf(item);
      if (drunk.kind === 'heal') return this.line(drunk);
    }
    return this.t(`${GROUP}.itemDoes.${item.base}`, { of: this.toldBy(id), plus: item.plus });
  }

  /** What tells something magic from others of the name: a kind of harm, a blow or a spell. */
  private toldBy(id: string): string {
    const { of = '', toldBy } = magicItemOf(id) ?? {};
    if (toldBy === 'harm') return this.damage(of as DamageKind);
    if (toldBy === 'spell') return this.spell(of);
    return toldBy === 'blow' ? (this.names?.actions[of] ?? of) : '';
  }

  /** The name of what a creature always has about it. */
  trait(name: string): string {
    return this.names?.traits[name] ?? (magicItemOf(name) ? this.item(name) : name);
  }

  /** What is told of one of the ready adventurers, or of something it has or does, by the English of it. */
  told(text: string): string {
    return this.names?.told?.[text] ?? text;
  }

  /**
   * The name of a spell by its id. One only a thing casts goes by the name of the thing, and one only a
   * calling casts by the name of what the calling does.
   */
  spell(id: string): string {
    const known = this.names?.spells[id];
    if (known) return known;
    if (magicItemOf(id)) return this.item(id);
    const name = this.spellNamed(id)?.name;
    return name ? (this.names?.actions[name] ?? name) : id;
  }

  /**
   * The name of whatever a fight tells something came of: a spell or something magic by what it goes by, an
   * action or a trait by its English name.
   */
  doing(name: string): string {
    if (this.spellNamed(name)) return this.spell(name);
    if (magicItemOf(name)) return this.item(name);
    const snare = snareCalled(name);
    if (snare) return this.snare(snare);
    if (isHouseName(name)) return this.house(name);
    return this.names?.actions[name] ?? this.trait(name);
  }

  /** The name of what no book has one for. */
  private house(name: HouseName): string {
    return this.t(`${GROUP}.house.${name}`);
  }

  /** The name of a kind of trap. */
  snare(kind: SnareKind): string {
    return this.t(`${GROUP}.snare.${kind}`);
  }

  /**
   * The same words for a line said to the room: the names as this screen has them, and the rest packed,
   * for each reader to have it in their own language.
   */
  said(): RulesWords {
    return new RulesWords(encodeI18nMessage, this.names, this.spellNamed);
  }

  ability(ability: Ability): string {
    return this.t(`${GROUP}.ability.${ability}`);
  }

  skill(skill: string): string {
    return this.t(`${GROUP}.skill.${skill}`);
  }

  damage(kind: DamageKind): string {
    return this.t(`${GROUP}.damage.${kind}`);
  }

  creatureType(type: CreatureType): string {
    return this.t(creatureTypeKey(type));
  }

  condition(name: ConditionName): string {
    return this.t(`${GROUP}.condition.${name}`);
  }

  /** The badge of one who keeps a spell going by concentrating. */
  holding(spell: string): string {
    return this.t(`${GROUP}.holding`, { spell: this.doing(spell) });
  }

  /** The badge of one who goes unseen, and what that came to. */
  hiding(total: number): { name: string; info: string } {
    return { name: this.t(`${GROUP}.hiding`), info: this.t(`${GROUP}.hidingAt`, { total }) };
  }

  /** What it does to foes to be struck first by a party they had not noticed, as an edition has it. */
  ambushed(edition: RulesEdition): string {
    return this.t(`${GROUP}.ambushed.${edition === '5.1' ? 'still' : 'slow'}`);
  }

  /** What a boon or a bane does, as short as a badge has room for, or nothing where its name says it all. */
  boon(boon: BoonGiven): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.boon.${key}`, params);
    const speed = boon.speed ?? 0;
    return this.joined([
      boon.ac ? said('ac', { by: signed(boon.ac) }) : '',
      boon.rolls ? said('rolls', { by: boon.rolls }) : '',
      boon.weapon ? said('weapon', { by: signed(boon.weapon) }) : '',
      boon.hits ? said(hitsKeyOf(boon), { harm: this.more(boon.hits) }) : '',
      boon.marked ? said('marked', { harm: this.more(boon.marked) }) : '',
      speed !== 0 ? said('speed', { by: signed(Math.trunc(speed / FEET_A_CELL)) }) : '',
      boon.speedTimes === undefined
        ? ''
        : boon.speedTimes > 0
          ? said('speedTimes', { times: boon.speedTimes })
          : said('speedNone'),
      boon.attacksWell ? said('attacksWell') : '',
      boon.attacksBadly ? said('attacksBadly') : '',
      boon.easyToHit ? said(boon.laterTurns ? 'easyToHitLater' : boon.ownOnly ? 'easyToHitOwn' : 'easyToHit') : '',
      boon.hardToHit ? said('hardToHit') : '',
      boon.resists?.length
        ? said('resists', { kinds: boon.resists.map((kind) => this.damage(kind)).join(this.t(`${GROUP}.comma`)) })
        : '',
      boon.immune?.length
        ? said('immune', { kinds: boon.immune.map((kind) => this.damage(kind)).join(this.t(`${GROUP}.comma`)) })
        : '',
      boon.proofAgainst?.length
        ? said('proofAgainst', {
            conditions: boon.proofAgainst.map((one) => this.condition(one)).join(this.t(`${GROUP}.comma`)),
          })
        : '',
      boon.heartens === undefined
        ? ''
        : boon.heartens > 0
          ? said('heartens', { by: boon.heartens })
          : said('heartensByCaster'),
      boon.wardsDeath ? said('wardsDeath') : '',
      boon.addled ? said('addled') : '',
      boon.savesBadly?.length
        ? said('savesBadly', {
            abilities: boon.savesBadly.map((one) => this.ability(one)).join(this.t(`${GROUP}.comma`)),
          })
        : '',
      boon.actionEnds ? said('actionEnds') : '',
      boon.until === 'targetEnd' ? said('untilTargetEnd') : '',
    ]);
  }

  /** What is dealt more on a blow, but for what is only dealt to some kinds of creature. */
  private more(rolls: readonly DamageRoll[]): string {
    return rolls
      .filter(({ vs }) => !vs)
      .map((one) => this.harm(one))
      .join(this.t(`${GROUP}.comma`));
  }

  /** A roll of harm, as `1d6+2 piercing`; one whose kind is a choice names the first of them. */
  harm({ dice, type }: DamageRoll): string {
    if (type === 'same') return dice;
    const kind = Array.isArray(type) ? type[0] : type;
    return this.t(`${GROUP}.harm`, { dice, kind: this.damage(kind) });
  }

  /** How often something may be done, or nothing for what may be done every turn. */
  limit({
    recharge,
    perDay,
    shortRest,
    cost,
    pool,
  }: Pick<CreatureAction, 'recharge' | 'perDay' | 'shortRest' | 'cost' | 'pool'>): string {
    const said = (key: string, params: Record<string, unknown>) => this.t(`${GROUP}.limit.${key}`, params);
    return this.joined([
      pool === undefined ? '' : said('pool', { pool: this.action(pool) }),
      recharge === undefined ? '' : said('recharge', { least: recharge }),
      perDay === undefined ? '' : said(PER[shortRest ?? 'none'], { times: perDay }),
      cost === undefined || cost < 2 ? '' : said('cost', { cost }),
    ]);
  }

  /**
   * What an action does in one line, or nothing for one the rules tell only in words. A list of spells has
   * a line more for those that are cast at will, for those cast so many times a day, and for each level of slot.
   */
  line(action: CreatureAction): string {
    switch (action.kind) {
      case 'attack':
        return this.joined([...this.reach(action), ...this.effect(action.hit), ...this.save(action.then)]);
      case 'save':
        return this.joined(this.save(action));
      case 'multi':
        return this.joined(
          action.steps.map(({ times, of }) =>
            this.t(`${GROUP}.times`, { times, of: of.map((one) => this.action(one)).join(this.or) })
          )
        );
      case 'spells':
        return this.casts(action);
      case 'heal':
        return action.dice ? this.t(`${GROUP}.heals`, { dice: action.dice }) : '';
      default:
        return '';
    }
  }

  /**
   * What a spell does as somebody casts it, in one line: at the level it is cast at, and with the attack it
   * makes in the shape of any other.
   */
  casting({ spell, dc, plus }: SpellCast, size: SpellScaled, blow: AttackAction): string {
    const said = (key: string, params: Record<string, unknown> = {}) => this.t(`${GROUP}.casting.${key}`, params);
    const { fail, dice = '', rays, darts, tempHp } = size;
    const does = (): string[] => {
      switch (spell.kind) {
        case 'attack': {
          const line = this.line(blow);
          if (rays > 1) return [this.t(`${GROUP}.times`, { of: line, times: rays })];
          return [line, ...this.save(spell.burst && { ...spell.burst, dc })];
        }
        case 'save':
          return this.save({
            save: spell.save ?? 'dex',
            dc,
            area: spell.area,
            fail,
            half: spell.half,
            made: spell.made,
          });
        case 'sleep':
          return [spell.area ? this.area(spell.area) : '', said('sleeps', { dice })];
        case 'darts':
          return [said('darts', { count: darts, harm: (spell.damage ?? []).map((one) => this.harm(one)).join() })];
        case 'heal':
          return [this.t(`${GROUP}.heals`, { dice: spell.plusAbility ? moreDice(dice, `${plus}`) : dice })];
        case 'gives':
        case 'mark':
          return [this.gives({ ...spell.gives, ...(size.hits ? { hits: size.hits } : {}) }, tempHp)];
        case 'step':
          return [said('step', { feet: spell.distance })];
        case 'cure':
          return [said('cures', { what: (spell.conditions ?? []).map((one) => this.condition(one)).join(this.or) })];
        case 'raise':
          return [said('raises', { hp: spell.hp ?? 1 })];
        case 'steady':
          return [said('steadies')];
        case 'word':
          if (spell.hpAtMost === undefined) return this.effect(spell.fail);
          return spell.kills
            ? [said('kills', { hp: spell.hpAtMost })]
            : [said('word', { hp: spell.hpAtMost, what: this.joined(this.effect(spell.fail)) })];
        case 'summon':
          return [said('summons')];
        case 'shape':
          return [said('shapes')];
        default:
          return [];
      }
    };
    return this.joined([...does(), spell.concentration ? said('holds') : '']);
  }

  /** Everything a boon does, with what a badge has no room for. */
  private gives(boon: BoonGiven, more: number): string {
    const said = (key: string, by: unknown = '') => this.t(`${GROUP}.gives.${key}`, { by });
    const kinds = (boon.resistsOneOf ?? []).map((kind) => this.damage(kind)).join(this.t(`${GROUP}.comma`));
    return this.joined([
      boon.hp ? said('hp', boon.hp) : '',
      boon.tempHp ? said('tempHp', more > 0 ? moreDice(boon.tempHp, `${more}`) : boon.tempHp) : '',
      boon.acBase ? said('acBase', boon.acBase) : '',
      boon.acLeast ? said('acLeast', boon.acLeast) : '',
      this.boon(boon),
      boon.fly ? said('fly') : '',
      boon.dash ? said('dash') : '',
      boon.extraAttack ? said('extraAttack') : '',
      boon.images ? said('images', boon.images) : '',
      boon.sanctuary ? said('sanctuary') : '',
      ...(boon.conditions ?? []).map((one) => this.condition(one)),
      boon.burnsToucher ? said('burnsToucher', boon.burnsToucher) : '',
      kinds === '' ? '' : this.t(`${GROUP}.gives.resistsOneOf`, { kinds }),
      boon.wardedFrom ? said('wardedFrom') : '',
    ]);
  }

  private casts({ dc = 0, bonus = 0, spells, slots = {} }: SpellsAction): string {
    const kindOf = ({ perDay, slot }: SpellKnown): string => `${perDay ?? ''}/${slot ?? ''}`;
    const lines = [...new Set(spells.map(kindOf))].map((kind) => {
      const of = spells.filter((one) => kindOf(one) === kind);
      const [{ perDay, slot = 0 }] = of;
      const names = of.map(({ spell }) => this.spell(spell)).join(this.t(`${GROUP}.comma`));
      if (perDay) return this.t(`${GROUP}.castsPerDay`, { times: perDay, spells: names });
      if (slot) return this.t(`${GROUP}.castsOfSlot`, { level: slot, slots: slots[slot] ?? 0, spells: names });
      return this.t(`${GROUP}.castsAtWill`, { spells: names });
    });
    return [this.t(`${GROUP}.casts`, { dc, bonus: signed(bonus) }), ...lines].join('\n');
  }

  private reach({ to, bonus, reach, range }: AttackAction): string[] {
    const parts = [this.t(`${GROUP}.toHit`, { to: this.t(`${GROUP}.to.${to}`), bonus: signed(bonus) })];
    if (reach) parts.push(this.t(`${GROUP}.reach`, { feet: reach }));
    if (range) {
      const [near, far] = range;
      const isOne = near === far;
      parts.push(isOne ? this.t(`${GROUP}.rangeOne`, { feet: near }) : this.t(`${GROUP}.range`, { near, far }));
    }
    return parts;
  }

  private save(asked: SaveAsked | undefined): string[] {
    if (!asked) return [];
    const parts: string[] = [];
    if (asked.area) parts.push(this.area(asked.area));
    parts.push(
      asked.dc === undefined
        ? this.t(`${GROUP}.saveOf`, { ability: this.ability(asked.save) })
        : this.t(`${GROUP}.save`, { ability: this.ability(asked.save), dc: asked.dc })
    );
    const fails = this.effect(asked.fail);
    if (fails.length > 0) parts.push(this.t(`${GROUP}.fails`, { what: this.joined(fails) }));
    if (asked.half) parts.push(this.t(`${GROUP}.half`));
    const passes = this.effect(asked.made);
    if (passes.length > 0) parts.push(this.t(`${GROUP}.passes`, { what: this.joined(passes) }));
    return parts;
  }

  private area({ shape, size, width }: EffectArea): string {
    return this.t(`${GROUP}.area.${shape}`, { size, width: width ?? 5 });
  }

  private wayOut({ ability, dc, skill, knows }: WayOut): string {
    const check = skill
      ? this.t(`${GROUP}.skilled`, { ability: this.ability(ability), skill: this.skill(skill) })
      : this.ability(ability);
    const sure = (knows ?? []).map((id) => this.creature({ id, name: id.charAt(0).toUpperCase() + id.slice(1) }));
    const told = this.t(`${GROUP}.wayOut`, { check, dc });
    return sure.length > 0 ? told + this.t(`${GROUP}.wayOutSure`, { who: this.joined(sure) }) : told;
  }

  private effect(hit: HitEffect | undefined): string[] {
    const harm = (hit?.damage ?? []).filter((one) => !one.instead).map((one) => this.harm(one));
    const given = (hit?.conditions ?? []).map((one: ConditionGiven) => this.condition(one.is));
    const out = [
      ...(hit?.gone ? [this.t(`${GROUP}.takesOut`)] : []),
      ...(hit?.wayOut ? [this.wayOut(hit.wayOut)] : []),
      ...(hit?.sways ? [this.t(`${GROUP}.sways`)] : []),
    ];
    const told = hit?.gives
      ? this.joined([this.boon(hit.gives), ...(hit.gives.conditions ?? []).map((one) => this.condition(one))])
      : '';
    const laid = told === '' ? [] : [this.t(`${GROUP}.lays`, { what: told })];
    return [...(harm.length > 0 ? [harm.join(this.t(`${GROUP}.plus`))] : []), ...given, ...laid, ...out];
  }

  private get or(): string {
    return this.t(`${GROUP}.or`);
  }

  private joined(parts: readonly string[]): string {
    return parts.filter((part) => part !== '').join(this.t(`${GROUP}.comma`));
  }
}

/** A number with its sign, nought with a plus, as the books print a modifier. */
export function signed(value: number): string {
  return value < 0 ? `${value}` : `+${value}`;
}
