import { readFileSync } from 'node:fs';

import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  FIRST_STEP_SEATS,
  FIRST_STEPS,
  firstStepKey,
  FirstStepSeat,
  firstStepSeatOf,
  firstStepTextKey,
} from '@axe/domain/ui/first-steps';
import { isMenuCommandOffered, menuCommandOf } from '@axe/domain/ui/menu-command';
import { APP_LANGUAGES } from '@axe/testing/app-words';
import { seatOf } from '@axe/testing/menu-seat';

const ROLE_OF: Readonly<Record<FirstStepSeat, PeerRole>> = {
  gameMaster: PeerRole.GameMaster,
  player: PeerRole.Player,
  guest: PeerRole.Guest,
};

describe('the first steps of each seat', () => {
  it('are a handful for each seat, each step under a name of its own', () => {
    for (const seat of FIRST_STEP_SEATS) {
      const ids = FIRST_STEPS[seat].map((step) => step.id);

      expect(ids.length, seat).toBeGreaterThanOrEqual(3);
      expect(ids.length, seat).toBeLessThanOrEqual(5);
      expect(new Set(ids).size, seat).toBe(ids.length);
    }
  });

  it('lead only to commands that exist and that the seat is offered', () => {
    for (const seat of FIRST_STEP_SEATS) {
      for (const step of FIRST_STEPS[seat]) {
        if (!step.command) continue;
        const command = menuCommandOf(step.command);

        expect(command, `${seat}: ${step.id}`).not.toBeNull();
        expect(isMenuCommandOffered(command!, seatOf(ROLE_OF[seat])), `${seat}: ${step.id}`).toBe(true);
      }
    }
  });

  it('send a guest, who may place nothing, to no tile of the dock', () => {
    expect(FIRST_STEPS.guest.filter((step) => step.dock !== null)).toEqual([]);
  });

  it('are the game master’s for a game master, a player’s for a player, and a guest’s for anybody else', () => {
    expect(firstStepSeatOf(PeerRole.GameMaster)).toBe('gameMaster');
    expect(firstStepSeatOf(PeerRole.Player)).toBe('player');
    expect(firstStepSeatOf(PeerRole.Guest)).toBe('guest');
  });

  it('are noted as done apart, the same id of two seats being two steps', () => {
    expect(firstStepKey('player', 'name')).not.toBe(firstStepKey('guest', 'name'));
  });

  it.each(APP_LANGUAGES)(
    'each have a title and what to do written in %s, and nothing is written for no step',
    (language) => {
      const written = JSON.parse(readFileSync(`src/assets/i18n/${language}.json`, 'utf8')).feature.featureGuide.steps;

      for (const seat of FIRST_STEP_SEATS) {
        expect(Object.keys(written[seat]).sort(), seat).toEqual(FIRST_STEPS[seat].map((step) => step.id).sort());
        for (const step of FIRST_STEPS[seat]) {
          expect(written[seat][step.id].title.length, firstStepTextKey(seat, step.id, 'title')).toBeGreaterThan(0);
          expect(written[seat][step.id].body.length, firstStepTextKey(seat, step.id, 'body')).toBeGreaterThan(0);
        }
      }
    }
  );
});
