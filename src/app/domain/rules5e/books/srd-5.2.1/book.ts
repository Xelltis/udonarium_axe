import { bookOf } from '@axe/domain/rules5e/books/rules-book';
import { ABERRATIONS } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/aberrations';
import { BEASTS } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/beasts';
import { CELESTIALS } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/celestials';
import { CONSTRUCTS } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/constructs';
import { DRAGONS } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/dragons';
import { ELEMENTALS } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/elementals';
import { FEY } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/fey';
import { FIENDS } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/fiends';
import { GIANTS } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/giants';
import { HUMANOIDS } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/humanoids';
import { MONSTROSITIES } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/monstrosities';
import { OOZES } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/oozes';
import { PLANTS } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/plants';
import { UNDEAD } from '@axe/domain/rules5e/books/srd-5.2.1/monsters/undead';
import { CANTRIPS } from '@axe/domain/rules5e/books/srd-5.2.1/spells/cantrips';
import { LEVEL_1 } from '@axe/domain/rules5e/books/srd-5.2.1/spells/level-1';
import { LEVEL_2 } from '@axe/domain/rules5e/books/srd-5.2.1/spells/level-2';
import { LEVEL_3 } from '@axe/domain/rules5e/books/srd-5.2.1/spells/level-3';
import { LEVEL_4 } from '@axe/domain/rules5e/books/srd-5.2.1/spells/level-4';
import { LEVEL_5 } from '@axe/domain/rules5e/books/srd-5.2.1/spells/level-5';
import { LEVEL_6 } from '@axe/domain/rules5e/books/srd-5.2.1/spells/level-6';
import { LEVEL_7 } from '@axe/domain/rules5e/books/srd-5.2.1/spells/level-7';
import { LEVEL_8 } from '@axe/domain/rules5e/books/srd-5.2.1/spells/level-8';
import { LEVEL_9 } from '@axe/domain/rules5e/books/srd-5.2.1/spells/level-9';

/** SRD 5.2.1: every creature and every spell of the book. */
export const SRD_5_2_1 = bookOf(
  [
    ABERRATIONS,
    BEASTS,
    CELESTIALS,
    CONSTRUCTS,
    DRAGONS,
    ELEMENTALS,
    FEY,
    FIENDS,
    GIANTS,
    HUMANOIDS,
    MONSTROSITIES,
    OOZES,
    PLANTS,
    UNDEAD,
  ],
  [CANTRIPS, LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5, LEVEL_6, LEVEL_7, LEVEL_8, LEVEL_9]
);
