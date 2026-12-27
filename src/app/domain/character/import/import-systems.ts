/**
 * The systems each service hosts, which is what the import panel and the manual show.
 * Every system comes in laid out and headed as its own page has it. A verified one also has its numbers known here:
 * what the piece spends, what it is rolled with, and the palette that rolls them where its dice are known.
 * The list is taken from the public pages of each service. They are proper names, and are not translated.
 */
export interface ImportSystem {
  /** The identifier the service uses for the system. Omitted where a service has none. */
  id?: string;
  name: string;
  /** A system whose resources, abilities and rolls are known here. */
  verified?: boolean;
}

/** The better-known services that put out the format of the other tool. They are named by what they produce rather than by system. */
export const CCFOLIA_SOURCE_SERVICES: ImportSystem[] = [
  { name: 'いあきゃら（クトゥルフ）' },
  { name: 'Charaeno（クトゥルフ 6/7版）' },
  { name: 'ゆとシート（各種）' },
  { name: 'TRPGスタジオ（各種）' },
  { name: 'CharaXiv（クトゥルフ・エモクロア）' },
  { name: 'その他「ココフォリア用コピー」対応サービス' },
];

/** The systems supported at the sheet archive. */
export const CHARASHEET_SYSTEMS: ImportSystem[] = [
  { id: 'cthulhu', name: 'クトゥルフ神話TRPG（6版）', verified: true },
  { id: 'coc7', name: '新クトゥルフ神話TRPG（7版）', verified: true },
  { id: 'swordworld2', name: 'ソード・ワールド2.0', verified: true },
  { id: 'swordworld', name: 'ソード・ワールド', verified: true },
  { id: 'dx3', name: 'ダブルクロス３', verified: true },
  { id: 'ara2', name: 'アリアンロッド2e', verified: true },
  { id: 'gracre', name: 'グランクレスト', verified: true },
  { id: 'araguild', name: 'アリアンロッド（ギルド）', verified: true },
  { id: 'gracreland', name: 'グランクレスト（国）', verified: true },
  { id: 'parabla', name: 'パラサイトブラッド', verified: true },
  { id: 'gobusla', name: 'ゴブスレTRPG', verified: true },
  { id: 'pugmire', name: 'パグマイア', verified: true },
  { id: 'gorder', name: 'ガーデンオーダー', verified: true },
  { id: 'nw3', name: 'ナイトウィザード３', verified: true },
  { id: 'konosuba', name: 'このすばTRPG', verified: true },
  { id: 'oct', name: 'オクトパストラベラーTRPG', verified: true },
  { id: 'mk', name: '迷宮キングダム', verified: true },
  { id: 'elysion', name: 'エリュシオン', verified: true },
  { id: 'nechro', name: '永い後日談のネクロニカ', verified: true },
  { id: 'yukoya', name: 'ゆうやけこやけ', verified: true },
  { id: 'dnd4', name: 'D&D4', verified: true },
  { id: 'aeng', name: 'アサルトエンジン', verified: true },
  { id: 'sengen', name: '千幻抄', verified: true },
  { id: 'ryutama', name: 'りゅうたま', verified: true },
  { id: 'ryutamad', name: 'りゅうたま（竜人）', verified: true },
  { id: 'horabre', name: 'ホライゾンブレイク', verified: true },
  { id: 'horabrevsp', name: 'ホライゾンブレイク（VSP）', verified: true },
  { id: 'nheaven', name: 'ナイトメアヘヴン', verified: true },
  { id: 'utakaze', name: 'ウタカゼ', verified: true },
  { id: 'utakazecal', name: 'ウタカゼ（キャラバン）', verified: true },
  { id: 'parats', name: 'パラノイア トラブルシューターズ', verified: true },
  { id: 'kmgkr', name: '神我狩', verified: true },
];

/** The systems supported at the sheet warehouse. */
export const APPSPOT_SYSTEMS: ImportSystem[] = [
  { id: 'dx3', name: 'ダブルクロス The 3rd Edition', verified: true },
  { id: 'shinobigami', name: 'シノビガミ', verified: true },
  { id: 'insane', name: 'インセイン', verified: true },
  { id: 'helltv', name: 'キルデスビジネス', verified: true },
  { id: 'hm', name: 'ハンターズ・ムーン', verified: true },
  { id: 'blcr', name: 'ブラッド・クルセイド', verified: true },
  { id: 'bloodmoon', name: 'ブラッドムーン', verified: true },
  { id: 'stratoshout', name: 'ストラトシャウト', verified: true },
  { id: 'cardranker', name: 'カードランカー', verified: true },
  { id: 'ddd', name: 'ダークデイズドライブ', verified: true },
  { id: 'yy', name: 'ヤンキー＆ヨグ＝ソトース', verified: true },
  { id: 'starrydolls', name: 'スタリィドール', verified: true },
  { id: 'stellar', name: '銀剣のステラナイツ', verified: true },
  { id: 'bbt', name: 'ビーストバインド トリニティ', verified: true },
  { id: 'mglg', name: 'マギカロギア', verified: true },
  { id: 'kancolle', name: '艦これRPG', verified: true },
  { id: 'pkboo', name: 'ピーカーブー' },
  { id: 'begidol', name: 'ビギニングアイドル' },
  { id: 'smbl', name: 'サムライブレイドTRPG', verified: true },
  { id: 'al2', name: 'アルシャードセイヴァー', verified: true },
  { id: 'tenka', name: '天下繚乱', verified: true },
  { id: 'tgs', name: 'トワイライトガンスモーク', verified: true },
  { id: 'mgr', name: 'メタリックガーディアン', verified: true },
  { id: 'mnt', name: 'モノトーンミュージアム', verified: true },
  { id: 'mar', name: 'マージナルヒーローズ', verified: true },
  { id: 'kenzen', name: '拳禅無双', verified: true },
  { id: 'lostroyal', name: 'ロストロイヤル', verified: true },
  { id: 'owh', name: '片道勇者TRPG' },
  { id: 'satasupe', name: 'サタスペ', verified: true },
  { id: 'amadeus', name: 'アマデウス', verified: true },
  { id: 'cocorod', name: 'ココロダンジョン', verified: true },
  { id: 'krcry', name: 'クラヤミクライン', verified: true },
  { id: 'tiw', name: '獸ノ森', verified: true },
  { id: '2s', name: 'フタリソウサ', verified: true },
  { id: 'lostrecord', name: 'ロストレコード', verified: true },
  { id: 'ainecadette', name: 'エネカデット', verified: true },
  { id: 'skynauts2', name: '歯車の塔の探空士（2）', verified: true },
  { id: 'bakenokawa', name: 'バケノカワ' },
  { id: 'demonspike', name: 'デモンスパイク', verified: true },
  { id: 'tensaigunshi', name: '天才軍師になろう' },
  { id: 'neginegi', name: 'ネジクレネジマキ', verified: true },
  { id: 'mura', name: 'なにもない村', verified: true },
  { id: 'bluebeatdown', name: 'ブルービートダウン' },
  { id: 'boa3', name: 'ブレイド・オブ・アルカナ 3rd', verified: true },
  { id: 'boare', name: 'ブレイド・オブ・アルカナ リインカーネーション', verified: true },
  { id: 'boa', name: 'ブレイド・オブ・アルカナ', verified: true },
  { id: 'tnd', name: 'トーキョーN◎VA The Detonation', verified: true },
  { id: 'tnx', name: 'トーキョーN◎VA THE AXLERATION', verified: true },
  { id: 'tnm', name: 'トーキョー・ナイトメア', verified: true },
  { id: 'animaanimus', name: 'アニマアニムス' },
  { id: 'lrq', name: 'ラストレクイエム', verified: true },
  { id: 'dgp', name: 'デスゲームパラダイス', verified: true },
  { id: 'gehenna', name: 'ゲヘナ アナスタシス', verified: true },
  { id: 'dracurouge', name: 'ドラクルージュ' },
  { id: 'colossalhunter', name: 'コロッサルハンター' },
  { id: 'nuekagami', name: '平安幻想夜話 鵺鏡' },
  { id: 'skynauts', name: '歯車の塔の探空士', verified: true },
  { id: 'avandner', name: '黒絢のアヴァンドナー' },
  { id: 'tsb2', name: 'TSB2.0RPG', verified: true },
  { id: 'dlh', name: 'デッドラインヒーローズ', verified: true },
  { id: 'blmythos', name: 'ブラインド・ミトスRPG' },
  { id: 'divinecharger', name: 'ディヴァインチャージャー' },
  { id: 'nerenai', name: 'ネバー・レイト・ナイターズ' },
  { id: 'bloodpath', name: 'ブラッドパス' },
  { id: 'steampunk', name: 'スチームパンカーズ' },
  { id: 'juin', name: '呪印感染', verified: true },
  { id: 'unsung', name: 'アンサング・デュエット' },
  { id: 'yu_myo_kishi', name: '幽冥鬼使' },
  { id: 'shuumatsukikou', name: '終末紀行RPG' },
  { id: 'ac6', name: 'ARMORED CORE VI（TRPG）' },
  { id: 'monobeast', name: 'モノビースト', verified: true },
];

/** One service, through a copy in the other tool's format. */
export const CHARAXIV_SYSTEMS: ImportSystem[] = [
  { name: 'クトゥルフ神話TRPG 第6版' },
  { name: '新クトゥルフ神話TRPG 第7版' },
  { name: 'エモクロアTRPG' },
];

/** The systems supported at the sheet service, by their place in its addresses. */
export const YTSHEET_SYSTEMS: ImportSystem[] = [
  { id: 'sw2.5', name: 'ソード・ワールド2.5', verified: true },
  { id: 'sw2.0', name: 'ソード・ワールド2.0', verified: true },
  { id: 'dx3rd', name: 'ダブルクロス The 3rd Edition', verified: true },
  { id: 'ar2e', name: 'アリアンロッドRPG 2E', verified: true },
  { id: 'gs', name: 'ゴブリンスレイヤーTRPG', verified: true },
  { id: 'gc', name: 'グランクレストRPG', verified: true },
  { id: 'vc', name: 'ヴィジョンコネクト', verified: true },
  { id: 'ms', name: 'マモノスクランブル', verified: true },
  { id: 'blp', name: 'ブラッドパス', verified: true },
  { id: 'kiz', name: 'キズナバレット' },
];
