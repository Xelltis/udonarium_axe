import type { RulesWords } from '@axe/application/adventure/rules-words';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import type { PieceWordTone } from '@axe/core/event/domain-events';
import type { Beat } from '@axe/domain/rules5e/battle';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import { snareCalled } from '@axe/domain/rules5e/snares';
import { isIllOmen, isOmen } from '@axe/domain/rules5e/wonders';

const GROUP = 'feature.dungeonRun.over';

/** A word shown over one of those in a fight for a moment. */
export interface WordOver {
  /** Over whom, by the mark it is known by in the fight. */
  readonly who: string;
  /** The word, as a message each screen puts into its own language. */
  readonly word: string;
  readonly tone: PieceWordTone;
}

/**
 * The word shown over somebody as something happens to them that no number tells of, such as a blow that
 * missed; null for what is seen well enough without.
 */
export function wordOver(beat: Beat, words: RulesWords): WordOver | null {
  switch (beat.is) {
    case 'attack':
      if (beat.hit && !beat.crit) return null;
      return { who: beat.target, word: say(beat.hit ? 'crit' : 'miss'), tone: beat.hit ? 'strong' : 'plain' };
    case 'save':
      if (magicItemOf(beat.name)?.sort === 'scroll') {
        return beat.made ? null : { who: beat.who, word: say('unread'), tone: 'bad' };
      }
      return beat.made ? { who: beat.who, word: say('saved'), tone: 'good' } : null;
    case 'hurt':
      return beat.amount < 1 ? { who: beat.who, word: say('unhurt'), tone: 'plain' } : omenOver(beat, words);
    case 'heal':
      return omenOver(beat, words);
    case 'condition':
      return beat.on ? { who: beat.who, word: words.condition(beat.condition), tone: 'bad' } : null;
    case 'boon':
      return beat.on ? omenOver(beat, words) : null;
    case 'deathSave':
      return beat.saved > 0 || beat.failed > 0
        ? { who: beat.who, word: say('deathSave', { saved: beat.saved, failed: beat.failed }), tone: 'plain' }
        : null;
    case 'sickness':
      if (beat.stage !== 'shows' && beat.stage !== 'worse') return null;
      return { who: beat.who, word: words.doing(beat.name), tone: 'bad' };
    case 'lured':
      return beat.on && !beat.goes ? { who: beat.who, word: say('lured'), tone: 'bad' } : null;
    case 'madness':
      return {
        who: beat.who,
        word: say(beat.face === undefined ? 'frayed' : 'mad', { what: words.madness(beat.of).name }),
        tone: 'bad',
      };
    case 'sprung':
      if (snareCalled(beat.name) === 'keg') return null;
      return { who: beat.who, word: say('sprung', { what: words.doing(beat.name) }), tone: 'bad' };
    case 'spotted':
      return { who: beat.who, word: say('spotted'), tone: 'good' };
    case 'madeOut':
      return { who: beat.who, word: say('madeOut'), tone: 'good' };
    case 'seenThrough':
      return { who: beat.who, word: say('seenThrough'), tone: 'good' };
    case 'disarm':
      if (beat.by && ['knock-over', 'hold-back', 'pry', 'unspring'].includes(beat.by)) return null;
      return { who: beat.who, word: say(beat.made ? 'disarmed' : 'botched'), tone: beat.made ? 'good' : 'bad' };
    case 'unlock':
      return { who: beat.who, word: say(beat.made ? 'unlocked' : 'lockHeld'), tone: beat.made ? 'good' : 'bad' };
    case 'picksPocket':
      return { who: beat.who, word: say(beat.made ? 'tookIt' : 'caughtAtIt'), tone: beat.made ? 'good' : 'bad' };
    case 'burst':
      return { who: beat.who, word: say(beat.made ? 'burst' : 'burstNot'), tone: beat.made ? 'good' : 'bad' };
    case 'hide':
      return { who: beat.who, word: say(beat.failed ? 'unhidden' : 'hidden'), tone: beat.failed ? 'bad' : 'plain' };
    default:
      return null;
  }
}

/** The word over whoever comes under an omen of a shrine, or null for what comes of anything else. */
function omenOver({ who, name }: { who: string; name: string }, words: RulesWords): WordOver | null {
  return isOmen(name) ? { who, word: words.doing(name), tone: isIllOmen(name) ? 'bad' : 'good' } : null;
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`${GROUP}.${key}`, params);
}
