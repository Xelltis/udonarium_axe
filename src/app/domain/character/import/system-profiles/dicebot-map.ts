const CHARASHEET_DICEBOT: Record<string, string> = {
  coc: 'Cthulhu',
  coc7: 'Cthulhu7th',
  ara2: 'Arianrhod',
  dx3: 'DoubleCross',
  elysion: 'Elysion',
  gracre: 'GranCrest',
  gorder: 'GardenOrder',
  mk: 'MeikyuKingdom',
  swordworld2: 'SwordWorld2.0',
  swordworld: 'SwordWorld',
  nechro: 'Nechronica',
  nw3: 'NightWizard3rd',
  parabla: 'ParasiteBlood',
  ryutama: 'Ryutama',
  sengen: 'Sengensyou',
  utakaze: 'Utakaze',
  gobusla: 'GoblinSlayer',
  aeng: 'AssaultEngine',
  kmgkr: 'Kamigakari',
  araguild: 'Arianrhod',
  gracreland: 'GranCrest',
  ryutamad: 'Ryutama',
  utakazecal: 'Utakaze',
};

const APPSPOT_DICEBOT: Record<string, string> = {
  dx3: 'DoubleCross',
  shinobigami: 'ShinobiGami',
  insane: 'Insane',
  helltv: 'KillDeathBusiness',
  hm: 'HuntersMoon',
  blcr: 'BloodCrusade',
  bloodmoon: 'BloodMoon',
  stratoshout: 'StratoShout',
  cardranker: 'CardRanker',
  ddd: 'DarkDaysDrive',
  yy: 'YankeeYogSothoth',
  mglg: 'MagicaLogia',
  kancolle: 'KanColle',
  stellar: 'StellarKnights',
  bbt: 'BeastBindTrinity',
  starrydolls: 'StarryDolls',
  satasupe: 'Satasupe',
  '2s': 'FutariSousa',
  ainecadette: 'Ainecadette',
  al2: 'Alshard',
  amadeus: 'Amadeus',
  animaanimus: 'AnimaAnimus',
  avandner: 'Avandner',
  bakenokawa: 'Bakenokawa',
  begidol: 'BeginningIdol',
  blmythos: 'BlindMythos',
  boa: 'BladeOfArcana',
  boa3: 'BladeOfArcana',
  boare: 'BladeOfArcana',
  colossalhunter: 'ColossalHunter',
  demonspike: 'DemonSpike',
  divinecharger: 'DivineCharger',
  dlh: 'DeadlineHeroes',
  dracurouge: 'Dracurouge',
  gehenna: 'GehennaAn',
  juin: 'JuinKansen',
  krcry: 'KurayamiCrying',
  lostrecord: 'LostRecord',
  lostroyal: 'LostRoyal',
  mgr: 'MetallicGuardian',
  mnt: 'MonotoneMuseum',
  mura: 'NanimonaiMura',
  neginegi: 'NegikureNegimaki',
  nuekagami: 'Nuekagami',
  owh: 'OneWayHeroics',
  pkboo: 'Peekaboo',
  shuumatsukikou: 'ShuumatsuKikou',
  skynauts: 'Skynauts',
  skynauts2: 'SkynautsBouken',
  steampunk: 'SteamPunkers',
  tenka: 'TenkaRyouran',
  tensaigunshi: 'TensaiGunshiNiNaro',
  tgs: 'TwilightGunsmoke',
  tiw: 'KemonoNoMori',
  tnd: 'TokyoNova',
  tnx: 'TokyoNova',
  unsung: 'UnsungDuet',
  yu_myo_kishi: 'YuMyoKishi',
};

const YTSHEET_DICEBOT: Record<string, string> = {
  ar2e: 'Arianrhod',
  dx3rd: 'DoubleCross',
  gc: 'GranCrest',
  gs: 'GoblinSlayer',
  kiz: 'KizunaBullet',
  ms: 'MamonoScramble',
  'sw2.0': 'SwordWorld2.0',
  'sw2.5': 'SwordWorld2.5',
  vc: 'VisionConnect',
};

/**
 * The dice bot id for an archive system token, ignoring case and surrounding spaces. Empty for a
 * token with no known dice bot.
 */
export function resolveCharasheetDicebot(game: string): string {
  return CHARASHEET_DICEBOT[game.trim().toLowerCase()] ?? '';
}

/**
 * The dice bot id for a warehouse system slug, ignoring case and surrounding spaces. Empty for a
 * slug with no known dice bot.
 */
export function resolveAppspotDicebot(system: string): string {
  return APPSPOT_DICEBOT[system.trim().toLowerCase()] ?? '';
}

/**
 * The dice bot id for a system of the sheet service, by its place in the service's addresses. Empty for one
 * with no known dice bot.
 */
export function resolveYtsheetDicebot(system: string): string {
  return YTSHEET_DICEBOT[system.trim().toLowerCase()] ?? '';
}
