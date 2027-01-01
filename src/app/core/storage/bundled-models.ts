/**
 * The 3D models bundled with the app that the sample room's pieces and the adventurers of a dungeon are drawn as, each by the
 * SHA-256 of its bytes, which is what a piece names its model by. Every seat reads them from beside
 * its own page, so they are never traded between peers, put up to a room's server or saved with a
 * room.
 */
export const BUNDLED_PIECE_MODELS = {
  archer: '042c3c29c0a06d57320b124b7eee418ed0b6d8bb9fe3c85fd912ffb7670f9b33',
  barbarian: 'b4576b4bd85061c0f33a7f897598939a91d90b1c9e23de0b88838b751b800c9b',
  bard: '9734ac365bf94e55dc0f3950ff8567203e4d782c344e2aaf55659ba11925ea71',
  dragon: 'ecbf0a148d84f43031502689ca8f28df2159a5be1c376f697c0c6c930805d72a',
  druid: '3d637541782d809e5f898745cfedee43b458bfc5465a9da2694337d63433ce70',
  goblin: '97d3d57f20f20e5ef3c4993c5d68b5c4ad5fb594373567536bf459b7706daeca',
  golem: '1e60d58f3b80a89fa6f4f601d60b0a1470b54c4189cea5e08eaaf13a727ce69a',
  knight: '442259934e6edc4b52d1a3e57b1670e04439a6cfa8d3363bc6e3e9476bde46f1',
  monk: '12b2ec68838783f5e152f0dc7ca153db2e700402f911724a70f2d7108f401ff6',
  orc: '4c01bcef4e4672dd0bef0f119584f010f346f452509e3271dd781b9ad9414219',
  paladin: 'de66972ca945665e62a3487810e08819ed052f910401847b862c81c83f97670f',
  ranger: '13743a936995b4362beae82eec372eccfb22eb26689266088367d4f00410775c',
  sorcerer: '9eab0a5f0fd67c46572dcfb4de23f5ad120d9b25611e9fa703f5fb5d49bdbf21',
  thief: '605b0eb2b28c0654b57acda2d25a5fbf0b23d41a69b10a830853754857b8edc7',
  warlock: '6505b6e777ada24f94dca76bf3f7c3e53cf363becd6111f425775b9f2d9bc50a',
  warrior: 'e3b14996ade47c1c6a02da866e3528317c785f29283c66e5d1411ec9e6417f56',
  wizard: '683f7e41b37848e0fac919aef75c37881f986e4a739282087b5a298c60288650',
} as const;

export type BundledPieceModel = keyof typeof BUNDLED_PIECE_MODELS;

/**
 * The 3D models bundled with the app that light sources burning with a fire are drawn as, each by the
 * SHA-256 of its bytes and named as the picture it is made after. Every seat reads them from beside
 * its own page as it does the pieces' models, and nothing in a room names them.
 */
export const BUNDLED_LIGHT_MODELS = {
  light_brazier: 'f97e35006612003ff16928a1bdc1797aab49eeff73e337124bb533cbc126629b',
  light_campfire: '4c7575790b27d8986c282f8d6d3d3efb101a63a861702071bff652d409a76442',
  light_sconce: '63ec72d4dab66747b94168664af084f12759f7153b532459b26a3230e994859d',
  light_torch: '352a53eedfb7049b4ba4eabaa08dadaad592b7d20e0f4fee6c0c8efb69d300ff',
} as const;

export type BundledLightModel = keyof typeof BUNDLED_LIGHT_MODELS;

/** The name of a model every seat reads from beside its own page. */
export type BundledModelName = BundledPieceModel | BundledLightModel;

const BUNDLED_BY_IDENTIFIER: ReadonlyMap<string, BundledModelName> = new Map(
  Object.entries({ ...BUNDLED_PIECE_MODELS, ...BUNDLED_LIGHT_MODELS }).map(([name, identifier]) => [
    identifier,
    name as BundledModelName,
  ])
);

/** Whether a model is one bundled with the app, which every seat reads from beside its own page. */
export function isBundledModel(identifier: string): boolean {
  return BUNDLED_BY_IDENTIFIER.has(identifier);
}

/** The name of a bundled model, which its file is named by, or null for a model not bundled. */
export function bundledModelName(identifier: string): BundledModelName | null {
  return BUNDLED_BY_IDENTIFIER.get(identifier) ?? null;
}

/** Where the bytes of a model every seat reads for itself are served from, beside the page. */
export function bundledModelFileUrl(name: BundledModelName): string {
  return `assets/models/${name in BUNDLED_LIGHT_MODELS ? 'lights' : 'pieces'}/${name}.glb`;
}

/**
 * The 3D models bundled with the app that blocks are drawn as, read into the room's models by the
 * map editor and the map generator, each by the first `MAP_MODEL_KEY_LENGTH` digits of the SHA-256 of
 * its bytes: the bytes bundled now first, then those bundled before, which a room saved then still
 * holds. Unlike the pieces' models they are traded and kept as any other, but they are the app's
 * own, so the room cannot remove them. The digits kept, 64 bits of the hash, tell them from any model
 * brought in as surely as the whole hash would, and keep the list small enough to load with the page,
 * as does writing it as a line for each, its name and then its digits.
 */
const BUNDLED_MAP_MODELS: ReadonlyMap<string, readonly string[]> = new Map(
  `aged_alchemyTable 27e6403b1c30d96f
aged_altar c516967f309bebaf
aged_anvil f7e1f42a0363e7b8
aged_ballCart 3deb435a4085c484
aged_barrel 63211932e4bbac47
aged_barrel_open 168d2c320d763c29
aged_billiardTable 7ee771df93d0abd2
aged_blackboard a2d798fa077c594f
aged_bookPile 875fefe0382b9b0e
aged_bookshelf d00f24de3dec8aee
aged_bookshelf_open 2f8bff289f81b4fe
aged_bunkBed e054d54651444e31
aged_byobu 27094636a4979311
aged_candelabra 697c507e7ea77948
aged_canopyBed 86a5d2a13a47cdd4
aged_cauldron 446534c2f42be0df
aged_chairWood 739b82d79f3416da
aged_chandelier a35eb4aed52daa63
aged_chestWood 863ee5d6d6b4e88b
aged_coffin_open d674544c56959cb9
aged_crate 983f7bb4f3b557e7
aged_crate_open b50e03e8423d5514
aged_cupboard 2f0ce3d3160ba948
aged_flourSacks 9885ccc4616ecd8a
aged_forge 82212a0627dda438
aged_futon d5c296602ae5c99c
aged_gargoyle d56bf00163c233e5
aged_grandPiano 5388b1c27c2a5bd0
aged_grandStair f432500489bc7c66
aged_handWash c68141517dbddd7f
aged_highChair 4034985211a3a0ce
aged_holyFountain_open b69aea3ddb7741ce
aged_irori 5b5359deb2a83df5
aged_kamado bb4b587ebea1f5fb
aged_kitchenRange 289f23e17b2a4458
aged_landscapePicture 36fd7781451735d5
aged_lectern aa6f25b729be583d
aged_lever_open 11b1adce9cacb757
aged_longTable e55d4bea162d273f
aged_mineCart_open 481877379af58c71
aged_mirrorMantel 72f481620b5afc1d
aged_parlourPalm a2b300f8d14672e7
aged_pew c657de7cc8b745dd
aged_portico 7c1744a704256b6c
aged_potionShelf b914066bcd4e3192
aged_powderKeg_open fff3749ecc24fe21
aged_sarcophagus_open f9e56a74f44bb3b0
aged_schoolDesk a5fc2a23b2a8cbe5
aged_scienceTable 3bc6094f8b5a73cf
aged_shelfGoods 02e27e573b81f213
aged_shoeLockers c24926a5066b444a
aged_shrine_open bcc54554a6054c5f
aged_storageJars ea8c6600c99ea870
aged_storageJars_open cfa6bc1ce44996c8
aged_tableWood 0a049cfc1448d549
aged_tallClock f0c2d57b7cae1510
aged_tansu 7f1d01ebd9410066
aged_teacherDesk 4a4ddbd05e22c9e4
aged_tokonoma 50ebd1ba93e841d8
aged_treasureChest 5cb7b86ff4edbead
aged_treasureChest_open fcc6b600dc6dc864
aged_vaultingBox 0a6504f8b26a6690
aged_wardrobe a045f413a8df5453
aged_wardrobe_open 9522318d33692d5f
aged_weaponRack 2b311754ac40d692
aged_writingDesk 73bc4a09fe73d620
aged_zataku 024512ad2013b503
amakan_wall 6a0eeeeadd6125da
arcade_wall f3c4b3ce5f4e2cbc
bamboo_fence cc24c7cbce60b1f4
banner df66e10493d43e05
bench eb141564ea43cc1e
bridge_wood 938962d67f64737f
bush_leafy 57adea4a34f1eb95
bush_round 83e6524eba9466cd
bush_wide e83e7df71e2d81f1
cactus_saguaro 0086dd56f513b389
cactus_tall ccc52f260f0763d7
cafe_wall 3134f0828c02d270
cart 99fee1e59cdcc241
church_steeple a35f7d502e573264
clay_fence 6401e4455d872552
conv_wall b2eebe9a9f7219a4
crop_corn ca521c63eee15732
crop_rice 8559bdd1f0a4b674 59e81a5a0dbf5933
crop_vegetable 210e16416ce5c127
crop_wheat 5f8c42f157cafd09
door_arcade 4bd71705d1c032d6
door_auto ff04cd888c14f8b8
door_bamboo 185ac7f35dcc32d7
door_bookcase 3ff8de8ae3629d30
door_bulkhead c3f7f44caf33c26d
door_cabin c1657c6570293894
door_cafe a44a425f79bc1f42
door_classroom e939581d7cbbd110
door_classroom_ruin 4c8e391e222d58dc
door_fusuma cb038b4d5e888193
door_fusuma_ruin 3009e7d00d3cded8
door_horseshoe 3edd5385e7d1b15b
door_iris 1230e5fe2a2fc6fa
door_iron_grate a670a7f46be6ec01
door_izba 0e7d7ba02cd65a5c
door_lattice 69d855b13a18b284
door_mansion 63877ac49dcfc195
door_mansion_ruin e7342337169dacf7
door_mudlow 8a40ee188dc25fc4
door_parlour f1f1513481b4b50b
door_parlour_ruin 7c664eb633f85237
door_pressure d866ea806efafb40
door_saloon 03f9ac99dec33ea5
door_segment e060f68a2483d637
door_shop cb1b78eb824b43f8
door_shutter a9f7d680398e7d07
door_steel f7498b44a6de9e68
door_stone 957d9db6838ef034
door_theatre e54872947b772953
door_tower 58edb624fc59d313
door_ward d6f3b733bee48cf1
door_wicket e09229b64e39eefe
door_wood 7357a63d5bd04c4d
fountain 9c1e040c0955e73d
grove_quad f6442846631eb670
grove_quadAutumn 6e10b1f5405126d2
grove_quadBurnt c15e5c2e47293cb1
grove_quadDesert 6deb987fbea81808
grove_quadMarsh 073ffcb54f55a1b0
grove_quadSpring 8156c3aa20e162b8
grove_quadWinter abe11fb2bea90ef8
grove_single ec894f2d6bd73c54
grove_singleAutumn 565474e68b9dc1a2
grove_singleBurnt 70cb775caf2b8ee2
grove_singleDesert ca8a65ba2e462dc3
grove_singleMarsh ea6169690c43814f
grove_singleSpring d944389c92e4a9be
grove_singleWinter cd590905ca1c736d
hay 8442e6fc899f9a0b
hearth d24581996261d5df
hide_wall 6627da2bbcbd1fce
hospital_wall 79e6d4041a722d29
house_large 2804552c02b65210
house_long a97e473cad65b441
house_small 84e786bcceb881b0
inn_house bfb7d3778418cec3
izba_wall 548a67ea367df701
junk_drums e9abc514db950fae
junk_heap fe7916427ddd2dec
lamp_post a3f70c30878f9940
log_wall e5caf0febc34d1d3
mansion_ruin_wall e28c12e10ccfa5f4
mansion_wall d0eabaae108a9515
market_stall_cloth 9c783d18c105301e
market_stall_fruit 0a5e6ad48183c4ea
market_stall_pottery e79eaf2753e24ec1
mount_crag 7453b21bfa0f19b2
mount_cragDesert e96963aac588cf34
mount_cragSnow 016031e0e6c70ed2
mount_cragVolcano 61ab74ecd39cc3ad
mount_great 211d13a84ce9e693
mount_greatDesert 8ea203f70919cfc2
mount_greatSnow 582f471dd7bab816
mount_greatVolcano 12047d3156908e96
mount_high 1eed540da5c17c56
mount_highDesert 1fdddba678a9ebb3
mount_highSnow 0b5bbd11cfe5ac5a
mount_highVolcano 0b2aed8161a7f51b
mount_low b7eb589de8854774
mount_lowDesert f0de339f952c721e
mount_lowSnow 9a50a738793ebac7
mount_lowVolcano eb02f2de545e33d7
mud_wall b03cd683ae21a417
palisade_spikes a8218a75dfebf5f7
pier_wood 4ddb111060a56011
plank_wall 2f25069cdea1eded
planter 8f08a087bd68c4fc
plaster_ruin_wall 6bef1a6553039984
plaster_wall e9d9273d452a3941
prop_alchemyTable 10fbb0197971199f
prop_altar 24099f91fb6ea1ca
prop_anchor 0a7e2bd1c6c2ec9e
prop_andon e42f3a5596d305f5
prop_anvil 2e852a442b55e26b
prop_aquarium 8130c2f56f0c7d50
prop_arcadeCabinet 26a309dcfba62e4c
prop_archeryTarget c7b6a190ddd3acf7
prop_awningGreen a0ac3a61b5123f4e
prop_awningNavy 6ed3ccfb1404c1fe
prop_awningStripe 5cd4faed999cbc41
prop_backBar af7962968da24c2e
prop_ballCart 2d62653a055a9474
prop_ballista 8be19ffd47caae13
prop_bamboo 2f2a0c815796a95f
prop_bambooBed e4597e5570d14b50
prop_bambooFence bcc93945e7c37a79
prop_bambooLadder 8c3a25128c6f22b8
prop_bambooTable ca9be88bc0825c01
prop_banquetTable 4ae3c44005f1bc33
prop_barCounter 26adb5b834e2e6f4
prop_barrel 79fae36752b1620e
prop_barrelRack 367542234427296a
prop_barTable 374906e2d0a127f9
prop_basketballHoop 6488acef86eef8c4
prop_bed c67e0d20a32e91ff
prop_bedroll 0926f67cbfdbf443
prop_beehives 8f9e338cea8df2ea
prop_belfry 23d44bb8da3bf68c
prop_bellowsForge e90945efd0ffcebe
prop_bicycle 96a9b821e2e749bf
prop_billiardTable 4999a4cce1c2523a
prop_blackboard 47a87dbe20f9ae72
prop_blackTent 710e6a0fba088c69
prop_bloodSigil a9f9fc2364a763da
prop_bloodSplatter 77ef8d96244e4c4d
prop_blueCarpet 7cc65e88672f98af
prop_boatChocks 979e332532d124b0
prop_boneHeap 3c970ca6d3f1594f
prop_bookIsland 2a0184e4b070dd3d
prop_bookPile a53700a845c71238
prop_bookshelf 0b980ef41826ad9e
prop_bookWagon 6c3cc1d907cc31f3
prop_boothSofa bca0afe2772dff01
prop_bottleCooler 9479b2c219bf7605
prop_bowsprit 7e462fc5771a7372
prop_brassTray 8ce780812b53ff80
prop_breadOven e44bedac191a2ce0
prop_brickWeir 71f07578dbd3d65a
prop_brokenColumn f176a2cc7b2baa91
prop_bunkBed a1a88f63e651c994
prop_buriedColumns 6dc666816694dfe6
prop_byobu 1178044d0edc74da
prop_cableRun b32b3c63e31506db
prop_cage 0b620e3e9dd99d83
prop_campPot 3ebbef6d2f02ecb2
prop_candelabra 259db2527e2ac722
prop_candyCases f10f19275c7784aa
prop_cannon 36b9856d5133d08b
prop_canopyBed 5fee876a255c87f4
prop_capstan 04305510e5d187c1
prop_car 1bd4c3a80c1be9f7
prop_cargoPod d13cc5b00ec524a6
prop_cartRuts 023f6d4b99787e57
prop_cashMachine 5a74429cbef882d6
prop_catapult c7cd7aad89e63b74
prop_cauldron 3a7150043048d613
prop_chairWood 8262dd7f3bd15af9
prop_chandelier 4b7bfd597d0ca04c
prop_chartTable 8ce79374796040d8
prop_checkout d59c38a51f82e55c
prop_checkoutBack 598ec1d44d74bdb4
prop_chestWood 2716a61ab2a8fbba
prop_chilledCase cd56fa42ff2170b1
prop_chozuya 8c81d403ac3938cc
prop_clayOven 03a924e22d541b52
prop_clayStove 04a18cf04b297896
prop_clothShelf f49239b154e525d8
prop_cobweb e5858759072ae661
prop_coconutPalm b422b76bc3b73cc1
prop_coffeeBooth fd7854ad168941da
prop_coffeeCounter e46115766a471b11
prop_coffin 715048be01f7bb1c
prop_containerBlue ec2ecaf27fde52c8
prop_containerGreen 786872c816131ff0
prop_containerRed 4fd6234a063498d8
prop_controlConsole d37b59205b1a3ad3
prop_coolantSpill 588821fe0db25f73
prop_copier c4493eb06d75a7f4
prop_counter 58441d64235dfdd6
prop_courtLines bc07d3ee33d58a9c
prop_coveredWagon 3341775c6dd85030
prop_crate 94843a4d0f99b5f2
prop_crewBunks 7466051955cdb19d
prop_crosswalk c2ea72a779cbafe0
prop_cryoPod 9d4de793c743870d
prop_crystalCluster dc2dd16bdb8cf52a
prop_crystalPedestal 8be09add16ca89a6
prop_cupboard 6f21d4d19270fac3
prop_cupShelf ef5e19cb8996cf7b
prop_desk 3d5ab7d02146b931
prop_dishAntenna 185539e873c1e67d
prop_divan b46da2fdc30d1977
prop_drainPipe b5e1b20895f6c64d
prop_drawerWall f1d3d5544b8c7ee9
prop_drinkCooler c0538b22939a6150
prop_dripScreen 0721ff1a07318e31
prop_dryingSheets de7ae8da5ef9a11b
prop_dumpster 170e68a0724e2b51
prop_eggNest e70b35d9af8e8ebf
prop_energyCover bbcd6c4225f42bf7
prop_energyGate eb119103c3ef4aad
prop_executiveDesk 4400bde11089c724
prop_fallenCeiling ef289b1c8419342c
prop_fallenLeaves 10c3db775662ef2c
prop_fallenLog 4b96bf9371bb5fc4
prop_fallenPillar cc89b180393fbfaa
prop_fallenTiles 59f122972c8979a9
prop_fileCabinets af785f7939e0598f
prop_fireplace 3d13f52fd5e7df2a
prop_flagPlain 6162ce80d249b1fe
prop_flagSkull c168636bf66751d4
prop_floatingCrystal cca67c0fbec90af8
prop_floorCracks 446b1bae4180fe7f
prop_floorHatch d1403d2938c47f18
prop_floorHole e2dee720fa583366
prop_floorVent 44fdeabac285e978
prop_flourSacks a8afc83e3a0ff6b8
prop_foodStall 110d9c2218427eeb
prop_footprints e8de3d083a3a9177
prop_forge 05bb57c5f319d6f5
prop_fuelCanisters 1752bb689d44addd
prop_fuelSphere 6c3e9f33ef5ebf62
prop_furPelt d95291959599d62b
prop_futon 1fe9f755a7788cf7
prop_gallows 289ea1064e1eee0c
prop_gamingTable 091d679435445b6d
prop_gargoyle 5c606e572ec06efb
prop_generator 62124c0c0f009112
prop_giantMushrooms 2e4da1254cfa4d30
prop_glassFurnace 71f6a5e754dd1925
prop_glassShards 3b3f388860b0b004
prop_goodsGondola dd5887c06e642cb1
prop_goodsShelf bea164927f2c33af
prop_grandPiano d9352b599a036850
prop_grandStair 43f27b6a5e67f31b
prop_grating d5fd898de78c7561
prop_gravestone 87c9a320a5d49de7
prop_graveyardGate 50d6b10facd8a140
prop_greatBell bdb0387f4517275e
prop_greatTelescope f407fcd774f88f67
prop_guideLights 11c3ccfc36992a70
prop_haiden 8553e7f01cea7407
prop_hammock 1d5ca0dfe0f990cf
prop_handWash 0de6140cf9e33402
prop_hangingBaskets c83f9e32acd0eaba
prop_hangingChains a09d4b1946619979
prop_hangingMeat 80bde1204d091faa
prop_hangingSweets c8d4b155e8c41c47
prop_harp 0cfb5a535f0ae728
prop_hazardStripes 4bdc1f53b0d5a997
prop_helm 81b90fd8a579997d
prop_highChair e2d9dcf862f66b10
prop_holoTable 2daf236692325b9b
prop_holyFountain 7c579d9d91b8b7ac
prop_hopscotch a3fc97cac8abdfbc
prop_hospitalBed 261f8ca814d7645f
prop_hydroponics 5ccd1e83b71b9812
prop_ironBars 7dc0fdcd724d82e9
prop_ironBed 6e646f200adab324
prop_ironManhole 5b8cacbcdb9b0703
prop_irori e4bfb17ebd0f5d8f
prop_jerseyBarrier ff7c91707428abd7
prop_joinersBench 08ddc831971a183c
prop_jukebox 859a002111d50d0a
prop_kamado 6f078b4c3cfe8601
prop_kamakura 97ca37a52fb9500f
prop_kitchenCounter e38b076d0afc52dd
prop_kitchenRange e3199422b94b442c
prop_labBench 6899dd3fbe182b01
prop_ladder 9cd4ca4e197152b3
prop_ladderShelf a048b805faf901da
prop_landingPad a7f6827532696615
prop_landscapePicture ca7afe80ef249c85
prop_laundryLine 9b5a7bed4f04dc39
prop_leafDrift f682b956c4825522
prop_lectern a8272a3441fd6b3f
prop_lever fad8a29ec5ea98e8
prop_lighthouse ed765ac5da6b35c1
prop_lockers 2abb6500f804b88b
prop_longTable b055d9be198ee307
prop_loom dd32d62e6c602b29
prop_lowTable b0ba8cc404d68db2
prop_magazineRack af4445ed651b55fa
prop_magicCircle d44337cf65ed9cec
prop_manhole 5f6517481d52d714
prop_marbleColumn ae1d65cd73dff45d
prop_mast 7bec3107699c22b0
prop_mastFoot 85a070fd297e1d9b
prop_mastFurled 95b82f5868f25f69
prop_mastSails c2635ff104b0e082
prop_mausoleum 6c241ee4d27b90d3
prop_medicineCabinet 1ede45e127c57927
prop_mineCart ff54d18c50251283
prop_mirrorMantel d39875de892c9ebe
prop_modernRug c22e3ac52f25b9d6
prop_morgueDrawers 65306de2d8302b56
prop_mossPatch ac8502aa4815563f
prop_neonCocktail 7ffa490237d8d1ee
prop_neonDice d2237f6b42d07d46
prop_neonHeart 51686e9ef92d2c7c
prop_netsBarrels aa125f8cec99f032
prop_noticeBoard e4f6751bb895386e
prop_obelisk d975d2c516f59f11
prop_offertoryBox 45d96f92f4f8dff2
prop_officeChair 562374ec52190600
prop_officeDesk b47ba1b6d5e984e5
prop_oilDrums 2e1ada85e2269d8a
prop_oilStain 093cb185982145d2
prop_openTubs bd2d3ffe2e0269a5
prop_operatingTable 5ebc06255631c346
prop_oreVein 0c4471db4e27385e
prop_orrery 5d44b5f48daa1bcd
prop_outriggerBoat b1578ca76f906ee0
prop_palmRoof 5b55aea71fffaa7d
prop_paperbackShelf f4c742fc7a6186ae
prop_paperCounter 6e4c63d121d0645c
prop_parkingBay 2c51b24a4e18ec53
prop_parlourPalm d5d1dce4fc373ca1
prop_petals f6ea9663d3dc0f07
prop_pew 4352b4a78778c466
prop_piledDesks 3b1a2839662bac51
prop_pillory f51d6a33d961740e
prop_pilotSeat 99fc3aa0981e61e7
prop_pineIsland 82d537c75f57a91d
prop_pinRail fc50bddc9d7231a3
prop_pipe f1d2ea6821cc3df3
prop_pipeElbow 4049605446395e5a
prop_pipeEnd 5b1b01cb26fc79ed
prop_pipeOrgan 54f9a321dd10c4f8
prop_pipeValve 118ddc7472a9754e
prop_plankBridge c00befc752ffa023
prop_plant dd42a973a97d4b6a
prop_plateDresser 2b52180adc00ee18
prop_policeCar e4b53a201675c9b5
prop_porchSteps 500b979cadead88c
prop_portal f544d574e7f87b8d
prop_portico c6dcd749e2bb2f10
prop_potionShelf 1fc410e83c0737cd
prop_pottersWheel 561719b48b3a9cd0
prop_potteryKiln bf34ab1cfd458e5b
prop_potteryShelf 1f8bf397e0df6e25
prop_powderKeg 8308350fba3297da
prop_printingPress f90355dada19d225
prop_puddle 61dd3b2be4dfb60c
prop_reactorCore 6baed7d20ceace71
prop_receptionDesk 9033f8728a6bd692
prop_redCarpet 99227106537a379a
prop_refrigerator 2cde8a2f52c32050
prop_roadArrow 5d1ca6f8ea512266
prop_roadBarrier 06a8a309421c86e8
prop_robotArm 429160ee4de8482b
prop_ropeWell e8e5b97f738d7064
prop_rouletteTable 3f6f644bc1603bef
prop_roundTable 977c758fab7cf72a
prop_rover 75b8d04549ad914b
prop_rowboat 1fd7a54472582014
prop_rubble 8c90f620fb7f1f2d
prop_rugMedallion 3d03b51ba3b5b4c9
prop_rugStack c6fbfe2d9de1196e
prop_runestone fd815dd27bbb82d0
prop_rungShaft c3ac47594fd7f975
prop_safe f95bd17ea55cd4c9
prop_sailboat b8ecf45b65567bc5
prop_sampleCase bf7978be6957dfd0
prop_sandbags 1c1ee493fb79aba2
prop_sarcophagus 082fd49a13cd7715
prop_scaleCounter b8f78c684017d768
prop_scarecrow 75bdeaac4dae63c7
prop_scatteredPapers 813acd977aef3943
prop_schoolDesk 71c23f7b1214435f
prop_scienceTable a625c9a76f75ef90
prop_scorchMark a35a8764305ce7b9
prop_scrollRack 1012d31728b95b3d
prop_sentryGun 526290da43ccdccf
prop_serverRacks 8940f2eb7656f470
prop_shadeCloth c8a3441c6d895cb6
prop_shelfGoods 03533105a1ac3943
prop_shellsCoral d7bb7505b96822a9
prop_shipTerminal c0c3d6d818a52581
prop_shoeLockers 6546efb688ca8aba
prop_shopCounter cdbe800bf26d54d7
prop_shrine 9e6a038d8cc496aa
prop_shrouds 6f999b354b3b8c07
prop_shuttle 151f8b760aef6e40
prop_signpost 323b5d67eb8f06af
prop_skeleton 086654b988bd58de
prop_slackTub 90d908e07ccd0787
prop_sledge aeb9811338cd9bfd
prop_slide d7579b1971c0c76d
prop_slotMachine 68f2d947bad936ca
prop_sluiceGate 0cdfb4f1cf2675c7
prop_snowDrift 7374d672ba6b163a
prop_snowLamp 05c1263baae9c740
prop_snowman 51736ff9c6dfc89d
prop_soccerGoal 2b1430e7c6f69ae2
prop_sofa 87dafaa946203a58
prop_speaker 40b33a83f693d86f
prop_specimenTank f431ebf60217f4bc
prop_spinningWheel d5d4666d58bcedc2
prop_spiralStair 5398274852cc4c3c
prop_stalagmites 4f63c74f23803067
prop_steppingStones f50f683605ade5db
prop_stepStone 3d193ade6a85878e
prop_sternBench f6ecf74a879221ac
prop_sternLantern cd1a938d08bd8c22
prop_still 8ab161a6654c72d4
prop_stoneHeap 6b6b8a7df0ed9e11
prop_stoneLantern a4e03c46353615f1
prop_stonesLow 40c9945cd2ce1884
prop_stonesPair c9bdd4d9e9b21edb
prop_stonesThree 4a070014675517a6
prop_stool 190e0f3ebf610b52
prop_storageJars 6d7c30f0e6b73441
prop_strawLitter 395d3a839ddfa491
prop_streetLamp c4a75d61dcc0badb
prop_stump 94179bc404382bf5
prop_swing 13b901a7d8cb2607
prop_tableWood 9f24b294307386c9
prop_taiko b9a5af63924ab866
prop_tailorsTable efc9d39ad2eb46e1
prop_talismans cef505cafe20e6a2
prop_tallClock 85db451316f98682
prop_tansu ee54b7305cb5ce63
prop_tatamiCounter 27afff5973b3b05c
prop_tavernCounter f29d4ca50ad2b7d0
prop_taxi 7259d3a910bf6754
prop_teacherDesk 76cd8423bb9ab26b
prop_teaHouse b7fd4125a16fba7c
prop_telescope 52166920f636142a
prop_television 5f27109bd24130f3
prop_tent 7431e0db17d3ae0e
prop_theatreLamp 73de6dd4810c7c0c
prop_throne f7545b58066fe5e2
prop_throneSigil 58f6779fbf34c54c
prop_tileEaves 2aa0ef380230e39b
prop_tokonoma 9f2880981cee248f
prop_toppledShelf 5f704cc9875c3daf
prop_torii 8800ce6ca16a1d79
prop_tortureRack cc5b80891ca1b06c
prop_trafficCones c247bbdcca397192
prop_trafficLight 613c677aeb906bc3
prop_trainingDummy f1ff90be4a1da5a7
prop_transporter ec966414b96cf60a
prop_trashBags ddcce331fa641622
prop_treasureChest 9581af9778e3383a
prop_treasurePile f45dc148e6529a26
prop_trilithon 8c6d20bec65b1e49
prop_trough 100a17d10eaee387
prop_tsukubai 01f0e671a9f81395
prop_typeCase 52312014e518fb22
prop_tyreMarks 43917feda7dd8fe5
prop_vaultingBox 0279bef45c3d0635
prop_vegetableCrates e548766d8b38252d
prop_vendingMachine 494ab8cc03207664
prop_waitingBench 1038ac37e3d17700
prop_wallBench 7f49be6efe606d79
prop_wallIvy 74d9e5aa4e5ece8d
prop_wardrobe bb8ab05e9ef8b71e
prop_warTable 142f7521936ae0ca
prop_washingMachine 72dbec44bd01dfc7
prop_waterBasin e627ee750f43e338
prop_waterJars bbcbbd37b917246f
prop_weaponRack cf1c1b01ebba415a
prop_wheelchair 36a731f142cae438
prop_whiteboard d287f8bed0d354ae
prop_whiteStove b769411388ed8fca
prop_woodenGraves 7bfab6589166e860
prop_woodpile ed5552ed2600bb95
prop_woodRack 06e94b494a7a3339
prop_workLight 8f84606e0f4b3325
prop_writingDesk 82f66be91c7693ae
prop_zataku 86aa5d3736b86a6d
rail_fence 734df47cb01c814c
rock_angular 1f994c6bd7eb9d52
rock_boulder 0ef7bb538fb64053
rock_outcrop 9d6a5242d6fbc109
rock_slab b94d872185f78a58
roof_antenna 10d59257f716be54
roof_billboard c33fdf4efb6c1c30
roof_billboardCoffee 144d533b6a204616
roof_chiller 0d2fed1cef0e143a
roof_cistern e8400738f4c8e383
roof_garden 44f3597402cc53ec
roof_helipad 586895d17c91c7cb
roof_hologram a67304a2cfee12d3
roof_plant 3ae15f5c46a2bdb0 c0daf83bbb426839
roof_solar 882e80a27a247735
roof_stair b7324b7f271544ec
roof_tank 91f1ae4fd82e2cd1
school_ruin_wall 90cfdf8083ede762
school_wall c61b382294129dcb
ship_baluster_wall 4553d105499fc45a
ship_rail_wall 40021ae83edfd43a
ship_wall 8f64c0da28933964
shoji_wall ddda752789f7a1ce
shop_front 59f3c0878494ed76
shop_wall 4ee46d52d22b63ae
sign_bakery fc2abaa9d160dc84
sign_inn 6fc6cb23805b6a12
sign_shop 9988dafc35ca18e4
sign_smithy 8cadb9095345f42e
sign_tavern 7b6074078e139834
span_concrete fb0a6b8c9a759307
span_ice 6bde8368d5ac6598
span_masonry d995ad2014de1ec2
span_plating d38615cff796c421
span_rampart 88d8ff645fd37147
span_rock 51e1ae904c287ae2
span_timber 6b3d79ae852142b6
stone_room_wall 59545a82a355865c db9235a1afc8eb5c
stone_stairsDown 5d9024820d99b167
stone_stairsUp a12bb33691d3726b
stone_tower_round 1751b22affb4b6b8
stone_tower_square 7388c41bcbd11882
stone_wall_battlement 7e67d1be78c8ebfe
timber_frame_wall 6bf55d2ee59501d2
totem 414d72ef3c5b3438
tower_parapet 152883f17efbd683
tower_wall b3e3c837db6750be
town_brick b3ba78a333a50b5a 346d040d65ff92ff
town_brownstone eeac16511e36291c 60946554f3c8065b
town_concrete cb0dfa8d3c88b52e c94fa87b00a69a8e
town_mansion d8d5b1edd5ca9071
town_office ba71911f0bf750b1 dfb14b725d894745
town_roundGlass f70e9d04710f71df
town_sfGlass f4ac66a6b9d76985 71207d73daaabc81
town_sfNeon d7ab4fc799d461bc
town_sfPanel bf965ee8b583c266 a4a98661f4f41d8d
town_shack 7f8aaf169bf68103 d6b7593e403311bb
town_stone 010ad28465e13a85
town_tile 7a5d233e59a21b79
tree_beech d60c8177cfa04423 5c2d9096576ef285
tree_beechAutumn 32854d8fb27ec4e5
tree_birch d72bdc3adad4db6b c6d2a279e3019c9d
tree_birchAutumn 380d13af3daef4ca
tree_birchBare 6f11385b8649eb46
tree_cherry cb88745076ac2fc6
tree_dead 0c99282573227281 16a615c0186f4dc0
tree_fir ec12480fbde83569 81183054e1369cfb
tree_giant 34834b6f1ee59a84
tree_ginkgo a8d00c3980049536
tree_mangrove adf802769ab288b1
tree_maple 25572a67fb5c6338
tree_oak 142698ad0def2e97 e6a8e88c6abfcbb7 e50260f6012f4f72 d7fd8773674928c5
tree_oakAutumn 30f9c2c88f62c051
tree_oakBare 88f319f7612a3e60
tree_pine 5d6ac821664f4ecd 78cc9c5ca4f5ebfd
tree_poplar 6a2062ea1dc73873 a7c233506cbd6647
tree_snowFir cf7426c5d7ca47a9
tree_snowSpruce 1cbe3a206fc4b0b4
tree_spruce 0ed811a8b30d0403 7bb5107fff26bbfe
tree_willow f82b83ff8c9e7f2f 8315de8904f0f76b
wall_abandonedBuilding 9f48128e17952ec9
wall_abyssKeep b61db310194c335c
wall_cathedral edf53cc96617fb5b
wall_cavern 9ba3f009b5202f65
wall_containerWarehouse 77b4fc6d1d348bbd
wall_crypt 070e102091d512ee
wall_iceCave baa05a2a31982fd4
wall_illegalBar 0dd204aa7fb1da60
wall_lavaMine 7b675a5399fb70ec
wall_neonBar 5e917f6059481e5c
wall_ossuary b6959f2cc28e8649
wall_ruins 0ebb49c2bc642d79
wall_sandTomb a6e14a978265be8d
wall_sewer 3014394dfbc7d784
wall_starship 602ca00e1dfd7571
wall_stoneDungeon 9f12ef6d9ba28db0
watchtower_wood a9c6e0e09e84467a c14fadb4be9596d1
watermill c2861bc1a6e12113
well cc10f1eb64ae1dfa
windmill 2d90d2865085490e`
    .split('\n')
    .map((line) => line.split(' '))
    .map(([name, ...identifiers]) => [name, identifiers])
);

/** How many of the first digits of a bundled map model's identifier it is told by. */
const MAP_MODEL_KEY_LENGTH = 16;

/** What a model's identifier is looked up by among the bundled map models: its first digits, where it is a whole hash. */
function mapModelKeyOf(identifier: string): string | null {
  return /^[0-9a-f]{64}$/.test(identifier) ? identifier.slice(0, MAP_MODEL_KEY_LENGTH) : null;
}

const BUNDLED_MAP_NAMES: ReadonlyMap<string, string> = new Map(
  [...BUNDLED_MAP_MODELS].flatMap(([name, identifiers]) => identifiers.map((identifier) => [identifier, name] as const))
);

/** Whether a model is one of those bundled with the app that blocks are drawn as, now or before, by its identifier. */
export function isBundledMapModel(identifier: string): boolean {
  const key = mapModelKeyOf(identifier);
  return key !== null && BUNDLED_MAP_NAMES.has(key);
}

/** The name of a bundled model blocks are drawn as, which its file is named by, or null for any other. */
export function bundledMapModelName(identifier: string): string | null {
  const key = mapModelKeyOf(identifier);
  return key === null ? null : (BUNDLED_MAP_NAMES.get(key) ?? null);
}

/**
 * The first digits of the identifiers of the bundled models blocks are drawn as, as bundled now, by
 * name, as their files are named.
 */
export function bundledMapModels(): Readonly<Record<string, string>> {
  return Object.fromEntries([...BUNDLED_MAP_MODELS].map(([name, [now]]) => [name, now]));
}

/**
 * Whether a model is the app's own, bundled for pieces, for lights or for blocks, which the room can neither
 * remove nor take out of its store.
 */
export function isAppModel(identifier: string): boolean {
  return isBundledModel(identifier) || isBundledMapModel(identifier);
}

/**
 * Whether a model is the app's own, told by the identifier a room holds it under or by the name its file has, by which
 * one is drawn before any room holds it, as what is set out on a map being made is.
 */
export function isAppModelTold(by: string): boolean {
  return isAppModel(by) || BUNDLED_MAP_MODELS.has(by);
}
