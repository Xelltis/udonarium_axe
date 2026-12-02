import {
  resolveAppspotDicebot,
  resolveCharasheetDicebot,
} from '@axe/domain/character/import/system-profiles/dicebot-map';
import { BCDICE_GAME_SYSTEM_IMPORTERS } from '@axe/domain/dice/bcdice/bcdice-importers.generated';

describe('resolveCharasheetDicebot', () => {
  it('maps each edition onto its dice bot', () => {
    expect(resolveCharasheetDicebot('coc')).toBe('Cthulhu');
    expect(resolveCharasheetDicebot('coc7')).toBe('Cthulhu7th');
  });

  it('forgives case and surrounding spaces', () => {
    expect(resolveCharasheetDicebot(' COC ')).toBe('Cthulhu');
  });

  it('returns nothing for a system it does not support', () => {
    expect(resolveCharasheetDicebot('arianrhod')).toBe('');
    expect(resolveCharasheetDicebot('')).toBe('');
  });

  it('names a dice bot the library carries for a system read by a profile of its own', () => {
    expect(resolveCharasheetDicebot('kmgkr')).toBe('Kamigakari');
    expect(BCDICE_GAME_SYSTEM_IMPORTERS[resolveCharasheetDicebot('kmgkr')]).toBeDefined();
  });
});

describe('resolveAppspotDicebot', () => {
  it('names a dice bot the library carries for a system read by a profile of its own', () => {
    expect(resolveAppspotDicebot('satasupe')).toBe('Satasupe');
    expect(BCDICE_GAME_SYSTEM_IMPORTERS[resolveAppspotDicebot('satasupe')]).toBeDefined();
  });
});
