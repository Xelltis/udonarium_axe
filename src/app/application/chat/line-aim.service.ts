import { inject, Injectable, InjectionToken } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PartyService } from '@axe/application/party/party.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { AimRefusal, AimSet, drawAimPick, GatheredAim } from '@axe/domain/chat/aim-set';
import { aimMarksOfLine } from '@axe/domain/chat/character-macro';

/** The pieces a line aimed at targets goes to, or what is said in its place where it goes to none. */
export interface LineAim {
  /** In the order the line goes to them, a piece drawn more than once standing as often. */
  readonly targets: readonly GameCharacter[];
  /** What is said in place of the line where `targets` is empty; empty where it is not. */
  readonly refusal: string;
}

const MARKED: AimSet = { kind: 'marked' };

/** What a line's draw is made with: a number from 0 up to 1, as `Math.random` answers. */
export const LINE_AIM_RANDOM = new InjectionToken<() => number>('LINE_AIM_RANDOM', {
  providedIn: 'root',
  factory: () => Math.random,
});

/**
 * Tells whom a line aimed at targets goes to, by the set its marks name and the draw they ask for
 * (see `readAimMarks`), for every path a line is sent or checked by.
 */
@Injectable({ providedIn: 'root' })
export class LineAimService {
  private readonly pieceTargets = inject(PieceTargetService);
  private readonly parties = inject(PartyService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly random = inject(LINE_AIM_RANDOM);

  /**
   * The pieces a line goes to: those its set gathers (see {@link gather}), or as many of them as its
   * draw asks for, drawn by lot here, on the seat that sends it. `marked` stands for the pieces
   * marked on the table where given, as a remote controller's own picks do. A line whose marks
   * cannot be read as one way to aim it, or whose set gathers nobody, goes to none, and what is said
   * in its place tells why.
   */
  aim(line: string, speaker: GameCharacter | null, marked?: readonly GameCharacter[]): LineAim {
    const marks = aimMarksOfLine(line, speaker);
    const set = marks.set ?? MARKED;
    if (marks.problem) return { targets: [], refusal: this.refusalText(marks.problem, set) };
    const gathered = this.gather(set, speaker, marked);
    if (gathered.refusal) return { targets: [], refusal: this.refusalText(gathered.refusal, set) };
    const targets = marks.pick ? drawAimPick(gathered.pieces, marks.pick, this.random) : gathered.pieces;
    return { targets, refusal: '' };
  }

  /**
   * The pieces a set gathers, in the order of the table: those marked on the table, or `marked`
   * where given; and of the pieces this seat may aim at (see `PieceTargetService.aimable`), every
   * one, those on the speaker's side (see `PieceTargetService.sameSideAs`), or those in the party
   * of the name. Read where signals are followed, it is read again as any of them changes.
   */
  gather(set: AimSet, speaker: GameCharacter | null, marked?: readonly GameCharacter[]): GatheredAim {
    switch (set.kind) {
      case 'marked':
        return gathered(marked ?? this.pieceTargets.onTable(), 'none');
      case 'all':
        return gathered(this.pieceTargets.aimable(), 'noneOnTable');
      case 'camp': {
        if (!speaker) return { pieces: [], refusal: 'noSpeakerPiece' };
        const side = this.pieceTargets.sameSideAs(speaker);
        return side ? gathered(side, 'noneOnSide') : { pieces: [], refusal: 'speakerOnNoSide' };
      }
      case 'party': {
        const party = this.parties.parties().find((candidate) => candidate.name.trim() === set.name);
        const members = party
          ? this.pieceTargets.aimable().filter((piece) => piece.partyIdentifier === party.identifier)
          : [];
        return gathered(members, 'noneInParty');
      }
    }
  }

  /** What is said in place of a line that goes to none of its targets, telling why. */
  refusalText(refusal: AimRefusal, set: AimSet): string {
    return this.t(`feature.chat.aim.${refusal}`, { name: set.kind === 'party' ? set.name : '' });
  }
}

function gathered(pieces: readonly GameCharacter[], refusal: AimRefusal): GatheredAim {
  return pieces.length > 0 ? { pieces, refusal: null } : { pieces, refusal };
}
