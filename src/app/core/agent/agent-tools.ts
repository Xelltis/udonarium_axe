import type { AgentObjectSchema, AgentSchema } from '@axe/core/agent/agent-schema';

/**
 * What a tool needs of the seat it runs on: nothing but to be connected, leave to change the room,
 * or leave to change it and the seat of the game master.
 */
export type AgentAccess = 'read' | 'write' | 'gm';

/** A tool an AI can call on the table, as it is described to the AI and checked before it runs. */
export interface AgentToolDefinition {
  readonly name: string;
  /** A short name for people, as an MCP client lists it. */
  readonly title: string;
  /** What the tool does and returns, written for the AI that picks it. */
  readonly description: string;
  readonly access: AgentAccess;
  readonly input: AgentObjectSchema;
  /** Whether the tool takes something away that cannot be had back by calling another tool. */
  readonly destructive?: boolean;
  /**
   * For a tool that takes or gives a file of the person's own computer: the argument naming its path,
   * and whether the bridge reads that file and hands it to the tab as `file` (see {@link tabInputOf}),
   * or writes the `file` the tab answers with there. The bridge keeps both to a folder it was told.
   */
  readonly localFile?: { readonly arg: string; readonly mode: 'read' | 'write' };
  /**
   * Whether the tool keeps something in this browser for the person, as a snapshot of the room is kept,
   * changing nothing of the room but what this browser holds (an older snapshot let go to make room).
   */
  readonly keepsHere?: true;
  /** How long the bridge gives a call, for a tool that takes longer than most. */
  readonly timeoutMs?: number;
  /** Whether the tool reaches out to sites beyond the room and the person's computer. */
  readonly openWorld?: true;
  /**
   * Whether the tool only waits for something to happen before it answers, as the wait for what
   * happens in the room does: it is given as long as it asks to wait, and an AI calling it is waiting
   * rather than at work.
   */
  readonly waits?: true;
}

/**
 * The most a file the bridge and the tab hand each other may weigh, either way: a file the bridge reads
 * for a tool, and a room the tab saves for one. Sent as base64 in one message, it fits
 * {@link MAX_AGENT_MESSAGE_BYTES}, which the bridge takes.
 */
export const MAX_AGENT_FILE_BYTES = 96 * 1024 * 1024;

/** The most a message between the bridge and the tab may weigh: the largest file as base64, with room for the rest. */
export const MAX_AGENT_MESSAGE_BYTES = Math.ceil(MAX_AGENT_FILE_BYTES / 3) * 4 + 1024 * 1024;

/**
 * Whether a tool changes nothing at all, as an MCP client is told by its read-only hint and as a seat
 * letting its AI read the room only lets it run: one that only reads the room, writing no file to the
 * computer the bridge runs on and keeping nothing in this browser either. A tool that reads the room but
 * saves it to a file or keeps a snapshot of it changes what the person holds, and is asked for.
 */
export function isReadOnlyTool(tool: Pick<AgentToolDefinition, 'access' | 'localFile' | 'keepsHere'>): boolean {
  return tool.access === 'read' && tool.localFile?.mode !== 'write' && tool.keepsHere !== true;
}

/** A file as the bridge and the tab hand it to each other: its name, its media type and its bytes. */
export interface AgentFileContent {
  readonly name: string;
  readonly type: string;
  readonly base64: string;
}

/** The shape of the file the bridge hands a tool that reads one, in place of the path it was given. */
export const AGENT_FILE_SCHEMA: AgentObjectSchema = {
  type: 'object',
  description: 'A file read by the bridge from the path given. Leave it out; give the path.',
  properties: {
    name: { type: 'string', maxLength: 255 },
    type: { type: 'string', maxLength: 100 },
    base64: { type: 'string' },
  },
  required: ['name', 'type', 'base64'],
  additionalProperties: false,
};

/**
 * The input a tool's call reaches the tab with: as the AI gives it, and for a tool that reads a file
 * of the person's computer, the file the bridge read from the path as well.
 */
export function tabInputOf(tool: AgentToolDefinition): AgentObjectSchema {
  if (tool.localFile?.mode !== 'read') return tool.input;
  return { ...tool.input, properties: { ...tool.input.properties, file: AGENT_FILE_SCHEMA } };
}

const PIECE: AgentSchema = {
  type: 'string',
  description: 'A piece on the table: its id, or its name as this seat sees it.',
  minLength: 1,
};
const PIECES: AgentSchema = { type: 'array', items: PIECE, maxItems: 100 };
const COL: AgentSchema = {
  type: 'integer',
  description: 'Column of the square, counted from 1 at the west (left) edge of the table.',
  minimum: 1,
};
const ROW: AgentSchema = {
  type: 'integer',
  description: 'Row of the square, counted from 1 at the north (top) edge of the table.',
  minimum: 1,
};
const SQUARE: AgentSchema = {
  type: 'object',
  description: 'A square of the table.',
  properties: { col: COL, row: ROW },
  required: ['col', 'row'],
  additionalProperties: false,
};
const TAB: AgentSchema = {
  type: 'string',
  description: 'The chat tab, by name or id. Leave out for the tab this seat has open.',
};
const SPEAKER: AgentSchema = {
  type: 'string',
  description:
    'Who speaks: a piece whose sheet this seat may open (id or name), or "self" for the seat itself. Leave out for the seat.',
};

const KIND: AgentSchema = {
  type: 'string',
  description: 'The kind of thing, as describe_kinds names it.',
  minLength: 1,
};
const HOW_MUCH: AgentSchema = { type: 'string', enum: ['none', 'few', 'normal', 'many'] };
const OBJECT_ID: AgentSchema = { type: 'string', description: 'The thing: its id, or its name as this seat sees it.' };
const FIELDS: AgentSchema = {
  type: 'object',
  description: 'The fields to write, by name, each in the shape describe_kinds gives.',
  properties: {},
  additionalProperties: true,
};

function input(properties: Record<string, AgentSchema>, required: readonly string[] = []): AgentObjectSchema {
  return { type: 'object', properties, required, additionalProperties: false };
}

/**
 * Every tool an AI can call on the table, in the order they are listed to it: reading the room,
 * speaking and rolling in chat, moving pieces and changing their sheets, and the game master's tools.
 */
export const AGENT_TOOLS: readonly AgentToolDefinition[] = [
  {
    name: 'get_room',
    title: 'Look at the room',
    access: 'read',
    description:
      'Describe the room as this seat sees it: the seat (name, role, and whether the AI may change things), ' +
      'the tables and the one in view (grid kind, size in squares, and the length of a square with its unit, ' +
      'null where the room counts in squares), ' +
      'the round and whose turn it is, the chat tabs and the dice system, safety_lines where the table drew any ' +
      '(what never to bring up, "avoid", or only to hint at, "veil"; keep to them and never ask who wrote one), and events_cursor: pass it to the first ' +
      'wait_for_events to miss nothing from now on. Call this first.',
    input: input({}),
  },
  {
    name: 'list_pieces',
    title: 'List the pieces',
    access: 'read',
    description:
      'List the pieces on the table in view that this seat can see: id, name, square (col, row), altitude, size, ' +
      'owner, whether it is an NPC, its resources (current and maximum), its buffs and whether it is targeted. ' +
      'A game master also sees the pieces hidden from players, marked as hidden.',
    input: input({
      name: { type: 'string', description: 'Only the pieces whose name holds this text.' },
    }),
  },
  {
    name: 'get_piece',
    title: 'Read a piece',
    access: 'read',
    description:
      "Read one piece in full: its sheet as a tree of named values, its buffs, its chat palette (the piece's " +
      'own dice commands and lines, which are worth using when it acts), its pictures: the names given to ' +
      'them in order, empty for one with none, and which it shows on the table, counted from 1, and the effects ' +
      'laid on its picture (picture_effects, as set_piece_effects takes them), with picture_effects_shown where ' +
      'the states it wears add theirs, and whether this seat may move it or write to it (may_change), as the ' +
      'room may keep a player to their own pieces.',
    input: input({ piece: PIECE }, ['piece']),
  },
  {
    name: 'get_turn_order',
    title: 'Read the turn order',
    access: 'read',
    description:
      'The order the pieces take their turns in, whose turn it is, the round, and which pieces have acted or are holding.',
    input: input({}),
  },
  {
    name: 'read_chat',
    title: 'Read the chat',
    access: 'read',
    description:
      'Read the lines of a chat tab, newest last: speaker, the seat that said it, whom a whisper is to, text, dice ' +
      'results with their detail, time, and whether an AI sent it (by_ai). Lines this seat may not read are left out.',
    input: input({
      tab: TAB,
      limit: { type: 'integer', description: 'How many lines, 50 if left out.', minimum: 1, maximum: 200 },
      before: { type: 'string', description: 'Only the lines before the line with this id, to read further back.' },
    }),
  },
  {
    name: 'check_chat',
    title: 'Check chat lines before sending',
    access: 'read',
    description:
      'Check a chat line, or the lines of a chat palette, against the chat syntax and the room before it is sent, ' +
      'as the chat box marks what it finds. Nothing is said, rolled or changed, and nobody is shown this seat typing. ' +
      'It is checked as said by `as` in `tab`, which are refused as send_chat refuses them. Returns ok (false where ' +
      'something will not work), the findings (from and to count characters from 0, the text they cover, its ' +
      'severity error, warning or info, a code, and the message in the language of this seat), what each ' +
      '{reference} would be filled in with, and the cut-ins a line would start.',
    input: input(
      {
        text: { type: 'string', minLength: 1, maxLength: 20000 },
        as: SPEAKER,
        tab: TAB,
        palette: {
          type: 'boolean',
          description:
            'Check the text as the lines of a chat palette, each sent on its own and a reference nothing answers emptied out, rather than as one chat line.',
        },
      },
      ['text']
    ),
  },
  {
    name: 'list_assets',
    title: 'List what can be used',
    access: 'read',
    description:
      'List the things of one kind the room has, by name and id, to use with the other tools: effects, music (bgm), ' +
      "ambient sounds, sound effects, cut-ins, images, scenes, scenario texts (on the game master's seat only), " +
      'tables, ranges on the table in view, or the dice systems.',
    input: input(
      {
        kind: {
          type: 'string',
          enum: [
            'effects',
            'bgm',
            'ambient',
            'sound_effects',
            'cut_ins',
            'images',
            'scenes',
            'scenario_texts',
            'tables',
            'ranges',
            'dice_systems',
          ],
        },
        name: { type: 'string', description: 'Only the things whose name holds this text.' },
        limit: { type: 'integer', description: 'How many, 100 if left out.', minimum: 1, maximum: 500 },
      },
      ['kind']
    ),
  },
  {
    name: 'read_scenario_text',
    title: 'Read a scenario text',
    access: 'read',
    description:
      "Read one of the game master's scenario texts (see list_assets) before it is said: its title, folder and the " +
      "passage as written, in the chat syntax. Only on the game master's seat.",
    input: input({ text: { type: 'string', description: 'The scenario text, by name or id.', minLength: 1 } }, [
      'text',
    ]),
  },
  {
    name: 'wait_for_events',
    title: 'Wait for what happens',
    access: 'read',
    waits: true,
    description:
      'Wait for things to happen in the room and return them: chat lines (dice results included), turns and rounds ' +
      'changing, pieces coming, going and moving (a move comes once, at the square it ended on), the table in view ' +
      'switching, seats joining and leaving, the link of a seat that plays dropping (seat_link_trouble, with reason ' +
      'away for a seat out of the room a minute, or unstable for one in and out of it often) and coming back ' +
      '(seat_link_back), and the role of this seat changing (seat_role_changed, with the role it now has and the one ' +
      'it had). To carry on from where the last call left off, pass the `cursor` it ' +
      'returned as `after` (at first, the `events_cursor` get_room returned); without `after` it starts from now. ' +
      'Give `tabs` to be told chat lines from those tabs alone; everything else is told whatever the tabs. It ' +
      'returns as soon as anything it tells happens, or empty once the time is up. Call it again and again to ' +
      'follow the session.',
    input: input({
      after: {
        type: 'string',
        description: 'The `cursor` the last call returned, or the `events_cursor` from get_room.',
      },
      tabs: {
        type: 'array',
        description: 'The chat tabs to be told lines from, by name or id. Leave out for every tab this seat may read.',
        items: { type: 'string', minLength: 1 },
        minItems: 1,
        maxItems: 50,
      },
      timeout_seconds: {
        type: 'integer',
        description: 'How long to wait at most, 25 seconds if left out.',
        minimum: 1,
        maximum: 50,
      },
    }),
  },
  {
    name: 'list_music',
    title: 'List the music',
    access: 'read',
    description:
      'List what plays now, every track that can be played as music (with its tag, the playlists that hold it, and its length, tempo and loudness where known), the playlists, and for the game master the scenes that put music on.',
    input: input({}),
  },
  {
    name: 'list_room_snapshots',
    title: 'List the room snapshots',
    access: 'read',
    description:
      'List the snapshots of the room this browser keeps (taken as play goes on, or by save_room_snapshot), newest first, by number, time and room name. load_room puts one back.',
    input: input({}),
  },
  {
    name: 'save_room',
    title: 'Save the room to a file',
    access: 'read',
    localFile: { arg: 'path', mode: 'write' },
    timeoutMs: 120_000,
    description:
      'Save the room as the save button does, into a zip file at a path on the computer the bridge runs on, inside the folder the bridge was started with. With everything, every picture and sound this browser holds goes in, named by anything or not. A file already there is not written over.',
    input: input(
      {
        path: { type: 'string', description: "Where to write the zip, under the bridge's folder.", minLength: 1 },
        everything: { type: 'boolean', description: 'Also put in every picture and sound this browser holds.' },
      },
      ['path']
    ),
  },
  {
    name: 'save_room_snapshot',
    title: 'Take a room snapshot',
    access: 'read',
    keepsHere: true,
    description: 'Keep a snapshot of the room in this browser now, as the room archive panel does. Answers its number.',
    input: input({}),
  },
  {
    name: 'describe_kinds',
    title: 'Describe the kinds of things',
    access: 'read',
    description:
      'Describe every kind of thing in the room the generic tools reach (or the one named): its fields with their shapes and who may write each, whether one can be made or taken away and by whom, and the actions that can be done to one with their args. Read it before using list_objects, get_object, create_object, change_object, remove_object or act_on_object on a kind.',
    input: input({ kind: { type: 'string', description: 'The kind to describe. Leave out for every kind.' } }),
  },
  {
    name: 'list_objects',
    title: 'List the things of a kind',
    access: 'read',
    description:
      'List the things of a kind this seat can see, by id and name: the kind as describe_kinds names it, optionally only those whose name holds some words.',
    input: input(
      {
        kind: KIND,
        name: { type: 'string', description: 'Only things whose name holds these words.' },
        limit: { type: 'integer', minimum: 1, maximum: 500 },
      },
      ['kind']
    ),
  },
  {
    name: 'get_object',
    title: 'Read a thing',
    access: 'read',
    description:
      'Read a thing of a kind: its id, name and every field this seat is shown. A field kept from this seat is left out. For a kind with only one thing, the id may be left out.',
    input: input({ kind: KIND, id: OBJECT_ID }, ['kind']),
  },
  {
    name: 'send_chat',
    title: 'Say something in chat',
    access: 'write',
    description:
      'Send a chat line exactly as if it were typed into the chat box: dice commands roll, `:HP-3` changes a ' +
      'resource, `&name` adds a buff, `t:` aims at the targets, turn commands move the turn, `《effect》` fires an ' +
      'effect. A turn command goes on a line of its own. Read the axe://guide/chat-syntax resource for the whole ' +
      'syntax. Returns the line and any dice result; a result slower than 3 seconds comes in wait_for_events.',
    input: input(
      {
        text: { type: 'string', minLength: 1, maxLength: 2000 },
        as: SPEAKER,
        tab: TAB,
        to: {
          type: 'string',
          description:
            'Whisper to one seat only: that seat’s name, or the name of a piece it owns. A piece of this seat’s own is refused.',
          minLength: 1,
        },
      },
      ['text']
    ),
  },
  {
    name: 'roll_dice',
    title: 'Roll dice',
    access: 'write',
    description:
      'Roll a dice command of the dice system in use (for example `2d6+3`, `CC<=60`) and return the result. ' +
      'The roll is shown in chat like any other roll; a secret roll is seen only by the seat that rolled it. ' +
      'A command the dice system does not read as a roll is refused before anything is said.',
    input: input(
      {
        command: { type: 'string', minLength: 1, maxLength: 500 },
        as: SPEAKER,
        tab: TAB,
        secret: { type: 'boolean', description: 'Roll in secret.' },
      },
      ['command']
    ),
  },
  {
    name: 'move_piece',
    title: 'Move a piece',
    access: 'write',
    description:
      'Move a piece to a square, landing on the ground or what stands there as a drag would. Returns where it ended.',
    input: input(
      {
        piece: PIECE,
        col: COL,
        row: ROW,
        altitude: { type: 'number', description: 'How high above what it stands on, in squares.' },
      },
      ['piece', 'col', 'row']
    ),
  },
  {
    name: 'change_resource',
    title: 'Change a resource',
    access: 'write',
    description:
      'Raise, lower or set a resource of a piece (HP, MP and so on). Give either `by` or `to`. The change is written ' +
      'to chat as the controller writes it. Returns the value before and after. Refused for a piece whose sheet ' +
      'this seat may not open.',
    input: input(
      {
        piece: PIECE,
        name: { type: 'string', description: 'The name of the resource on the sheet.', minLength: 1 },
        by: { type: 'number', description: 'How much to add; negative to take away.' },
        to: { type: 'number', description: 'The value to set it to.' },
        part: {
          type: 'string',
          enum: ['current', 'maximum'],
          description: 'Which part of the resource, the current value if left out.',
        },
      },
      ['piece', 'name']
    ),
  },
  {
    name: 'set_sheet_value',
    title: 'Write on a sheet',
    access: 'write',
    description:
      'Write a value into a named item of a piece’s sheet. Numbers are written as text. Refused for a piece whose sheet this seat may not open.',
    input: input(
      {
        piece: PIECE,
        name: { type: 'string', description: 'The name of the item on the sheet.', minLength: 1 },
        value: { type: 'string', maxLength: 10000 },
      },
      ['piece', 'name', 'value']
    ),
  },
  {
    name: 'set_piece_picture',
    title: 'Switch the picture a piece shows',
    access: 'write',
    description:
      'Have a piece show another of its pictures on the table, as the pictures on its sheet do, saying nothing in ' +
      'chat. Give either `number`, counted from 1 as `@2` at the end of a chat line counts them, or the `name` given ' +
      'to the picture. Or give `folder` alone: the piece takes that folder of its portraits into use, as when it ' +
      'changes its shape, so it speaks with those, a name after `@` is looked for among them first, and it shows the ' +
      'picture the folder has for it, if any. get_piece lists the pictures and the folders. Refused for a piece whose ' +
      'sheet this seat may not open.',
    input: input(
      {
        piece: PIECE,
        number: { type: 'integer', description: 'Which picture, counted from 1.', minimum: 1 },
        name: { type: 'string', description: 'The name given to the picture.', minLength: 1 },
        folder: { type: 'string', description: 'A folder of its portraits, by name; empty for all of them.' },
      },
      ['piece']
    ),
  },
  {
    name: 'set_piece_effects',
    title: "Change the effects on a piece's picture",
    access: 'write',
    description:
      'Lay effects on the picture a piece shows, or take them off, saying nothing in chat; the table, the chat ' +
      'icon and the stage show them. Give one of three. `preset`, a state shown by name, lays its effects in place ' +
      'of those laid before. `effects`, a code of words parted by spaces, one of each family at most, does the ' +
      'same: color:tint/<colour>, color:mono, color:sepia, color:silhouette/<colour>, color:dark, color:invert, ' +
      'glow:<colour>, fade:ghost, motion:tremble, motion:sway, motion:float, motion:pulse, motion:wobble, ' +
      'motion:hop, blink:blink, blink:flash/<colour>, blink:shine/<colour>, and <family>:none for a family with ' +
      'none. A colour is red, orange, yellow, green, blue, purple, pink, gray, white, black or #rrggbb, and may be ' +
      'left out with its slash. An empty `effects` takes every effect off. `name` is read as a chat line reads ' +
      '《look:name》: a state of the room’s list that has a look lays that look in place of those before, and so ' +
      'does a state or a code; a kind (tremble, or its name on the screen) changes its family alone; ' +
      '<family>:none (motion:none) takes that family off alone; none takes them all off. Refused for a name that ' +
      'names none of these or a state of the room with no look, for a code with a word it cannot read or two of ' +
      'one family, for a piece this seat may not change, and for a part, which shows its body’s. Returns the ' +
      'effects laid, and those shown.',
    input: input(
      {
        piece: PIECE,
        preset: {
          type: 'string',
          enum: [
            'poison',
            'bleeding',
            'burning',
            'paralysis',
            'sleep',
            'petrified',
            'confusion',
            'charm',
            'fear',
            'blind',
            'silence',
            'slow',
            'dying',
            'invisible',
            'excited',
            'floating',
            'unidentified',
            'blessed',
          ],
          description: 'A state the picture shows.',
        },
        effects: { type: 'string', maxLength: 200, description: 'A code of effects; empty takes them all off.' },
        name: {
          type: 'string',
          minLength: 1,
          maxLength: 200,
          description:
            'A state of the room’s list, a state, a kind, <family>:none or none, as 《look:name》 in chat reads it.',
        },
      },
      ['piece']
    ),
  },
  {
    name: 'add_buff',
    title: 'Add a buff',
    access: 'write',
    description:
      'Put a buff on a piece for some rounds, with a short note of what it does. Refused for a piece that keeps its buffs from this seat.',
    input: input(
      {
        piece: PIECE,
        name: { type: 'string', minLength: 1, maxLength: 100 },
        note: { type: 'string', maxLength: 500 },
        rounds: { type: 'integer', description: 'How many rounds it lasts, 3 if left out.', minimum: 0, maximum: 999 },
      },
      ['piece', 'name']
    ),
  },
  {
    name: 'remove_buff',
    title: 'Remove a buff',
    access: 'write',
    description: 'Take a buff off a piece. Refused for a piece that keeps its buffs from this seat.',
    input: input({ piece: PIECE, name: { type: 'string', minLength: 1 } }, ['piece', 'name']),
  },
  {
    name: 'set_targets',
    title: 'Choose the targets',
    access: 'write',
    description:
      'Make these pieces the targets of this seat, in place of any before; an empty list clears them. ' +
      '`t:` in chat and effects aim at the targets.',
    input: input({ pieces: PIECES }, ['pieces']),
  },
  {
    name: 'advance_turn',
    title: 'Move the turn',
    access: 'write',
    description:
      'Move the turn order on: to the next piece or back, to a given piece, to the next round or back, or start over. ' +
      'next_round moves on even where pieces have not acted yet: check get_turn_order first. Returns the turn order.',
    input: input(
      {
        action: {
          type: 'string',
          enum: ['next', 'previous', 'to_piece', 'next_round', 'previous_round', 'reset'],
        },
        piece: { ...PIECE, description: 'For to_piece: the piece whose turn it becomes.' },
      },
      ['action']
    ),
  },
  {
    name: 'set_turn_order',
    title: 'Put the turn order in order',
    access: 'write',
    description:
      'Put pieces of the turn order in the order given, in one go, by writing the sheet item the turn order is ' +
      "sorted by (the first step of the inventory's order, see summary-setting) on their sheets, as writing it in " +
      'the inventory does. The pieces given take the values they hold now where those already fall in the order ' +
      'given, and new whole numbers where not; the pieces left out keep their values and come after them. Where ' +
      'turns go side by side, each side keeps its place and its pieces go in the order given. Refused where the ' +
      'order goes by no sheet item. Returns what was written and the turn order.',
    input: input(
      {
        pieces: {
          type: 'array',
          description: 'The pieces, the first to act first.',
          items: PIECE,
          minItems: 1,
          maxItems: 100,
        },
      },
      ['pieces']
    ),
  },
  {
    name: 'create_piece',
    title: 'Put a new piece on the table',
    access: 'write',
    description:
      'Put a new piece on the table in view at a square, with a picture from the images (see list_assets) and ' +
      'values for its sheet. A piece a game master puts stands in plain view with its sheet kept to the game ' +
      'master, as by hand: to keep the piece itself from the players, set its stealth with change_object.',
    input: input(
      {
        name: { type: 'string', minLength: 1, maxLength: 100 },
        col: COL,
        row: ROW,
        image: { type: 'string', description: 'An image, by name or id.' },
        size: { type: 'number', description: 'How many squares wide, 1 if left out.', minimum: 0.5, maximum: 20 },
        npc: { type: 'boolean', description: 'Whether it is a non-player character.' },
        values: {
          type: 'array',
          description: 'Values to write on its sheet, by item name.',
          items: input({ name: { type: 'string', minLength: 1 }, value: { type: 'string' } }, ['name', 'value']),
          maxItems: 100,
        },
      },
      ['name', 'col', 'row']
    ),
  },
  {
    name: 'remove_piece',
    title: 'Take a piece off the table',
    access: 'write',
    destructive: true,
    description: 'Take a piece off the table into the shared inventory, from where it can be put back by hand.',
    input: input({ piece: PIECE }, ['piece']),
  },
  {
    name: 'create_object',
    title: 'Make a thing',
    access: 'write',
    description:
      'Make a thing of a kind that can be made (see describe_kinds): options says where and from what, as the kind describes them, and fields are written into it after. Answers the thing as get_object reads it.',
    input: input(
      {
        kind: KIND,
        options: {
          type: 'object',
          description: 'What making one takes, as describe_kinds lists it.',
          properties: {},
          additionalProperties: true,
        },
        fields: FIELDS,
      },
      ['kind']
    ),
  },
  {
    name: 'change_object',
    title: 'Change a thing',
    access: 'write',
    description:
      'Write fields of a thing of a kind: each field as describe_kinds gives its shape, written only by the seats it says. Every field is checked before any is written. Answers the thing as get_object reads it.',
    input: input({ kind: KIND, id: OBJECT_ID, fields: FIELDS }, ['kind', 'fields']),
  },
  {
    name: 'remove_object',
    title: 'Take a thing away',
    access: 'write',
    destructive: true,
    description:
      'Take a thing of a kind away, as the screen does, where the kind can be taken away (see describe_kinds).',
    input: input({ kind: KIND, id: OBJECT_ID }, ['kind', 'id']),
  },
  {
    name: 'act_on_object',
    title: 'Act on a thing',
    access: 'write',
    description:
      'Do one of the actions describe_kinds lists for a kind to a thing of it, as turning a card over or rolling a die, with the args that action takes. For a kind with only one thing, the id may be left out. An action describe_kinds marks whole_kind is done to the things of the kind as a whole, as laying many at once: give it no id.',
    input: input(
      {
        kind: KIND,
        id: OBJECT_ID,
        action: { type: 'string', description: 'The action, as describe_kinds names it.', minLength: 1 },
        args: {
          type: 'object',
          description: 'What the action takes, as describe_kinds lists it.',
          properties: {},
          additionalProperties: true,
        },
      },
      ['kind', 'action']
    ),
  },
  {
    name: 'fire_effect',
    title: 'Fire an effect',
    access: 'write',
    description:
      'Fire an effect from the effects (see list_assets) for everyone to see: at pieces, or at a square. ' +
      'A caster, if given, is where it starts from.',
    input: input(
      {
        effect: { type: 'string', description: 'The effect, by name or id.', minLength: 1 },
        targets: PIECES,
        at: SQUARE,
        caster: PIECE,
      },
      ['effect']
    ),
  },
  {
    name: 'play_sound',
    title: 'Play a sound',
    access: 'write',
    description:
      'Play music (bgm, in place of what plays), an ambient sound (alongside others) or a sound effect (once) for everyone.',
    input: input(
      {
        kind: { type: 'string', enum: ['bgm', 'ambient', 'sound_effect'] },
        sound: { type: 'string', description: 'The sound, by name or id.', minLength: 1 },
      },
      ['kind', 'sound']
    ),
  },
  {
    name: 'import_asset',
    title: 'Take in a picture, sound or model',
    access: 'write',
    localFile: { arg: 'path', mode: 'read' },
    timeoutMs: 120_000,
    description:
      'Take a picture, a sound or a 3D model (.glb) from a path on the computer the bridge runs on, inside the folder the bridge was started with, into the room, as dropping the file does, under the same limits (pictures 2 MB, sounds and models 10 MB, models 200,000 triangles). Never room data: a zip or an xml is refused. Answers the ids it was taken in under; tag them with change_object on image-tag, audio-tag or model-tag.',
    input: input({ path: { type: 'string', description: "The file, under the bridge's folder.", minLength: 1 } }, [
      'path',
    ]),
  },
  {
    name: 'import_character',
    title: 'Take in a character sheet',
    access: 'write',
    openWorld: true,
    timeoutMs: 60_000,
    description:
      "Make a piece from a character sheet, as the character import panel does: the address of a sheet on a site it knows (the sheet is read from that site), or the sheet's JSON pasted as text. The piece is placed on the table owned by this seat. Answers the piece made and what of the sheet could not be read.",
    input: input({
      url: { type: 'string', description: 'The address of the sheet.', maxLength: 2000 },
      text: { type: 'string', description: "The sheet's JSON, pasted.", maxLength: 2_000_000 },
    }),
  },
  {
    name: 'load_room',
    title: 'Load a room',
    access: 'write',
    destructive: true,
    localFile: { arg: 'path', mode: 'read' },
    timeoutMs: 240_000,
    description:
      'Put a saved room in place of the one in play for everyone: a zip at a path on the computer the bridge runs on, inside the folder the bridge was started with, or a snapshot by its number (list_room_snapshots). The person at this seat is asked on their screen first and has a minute to answer; nothing is loaded unless they agree.',
    input: input({
      path: { type: 'string', description: "The zip, under the bridge's folder." },
      snapshot: { type: 'integer', description: 'The number of a snapshot this browser keeps.', minimum: 0 },
    }),
  },
  {
    name: 'play_music',
    title: 'Put music on',
    access: 'write',
    description:
      'Put on the room\'s music for everyone: a track or a playlist by name or id, or whatever suits a mood written in a few words (as "battle tense" or "静か 夜"), matched against the tracks\' names and tags, the playlists\' names and, for the game master, the names and folders of the scenes that put music on. A playlist found by as many words as a track is chosen before it. Answers what was put on, the words that found it and the other candidates. Name the music the room holds after the moods it suits for mood to find it.',
    input: input({
      track: { type: 'string', description: 'A track, by name or id.' },
      playlist: { type: 'string', description: 'A playlist, by name or id.' },
      mood: { type: 'string', description: 'A mood in a few words, parted by spaces or commas.' },
    }),
  },
  {
    name: 'stop_sound',
    title: 'Stop a sound',
    access: 'write',
    description: 'Stop the music, an ambient sound (or all of them), or everything.',
    input: input(
      {
        kind: { type: 'string', enum: ['bgm', 'ambient', 'all'] },
        sound: { type: 'string', description: 'For ambient: the one to stop. Leave out to stop them all.' },
      },
      ['kind']
    ),
  },
  {
    name: 'play_cut_in',
    title: 'Show a cut-in',
    access: 'write',
    description: 'Show a cut-in (see list_assets) to everyone.',
    input: input({ cut_in: { type: 'string', description: 'The cut-in, by name or id.', minLength: 1 } }, ['cut_in']),
  },
  {
    name: 'stop_cut_in',
    title: 'Stop a cut-in',
    access: 'write',
    description: 'Stop a cut-in that is showing, or every cut-in if none is named.',
    input: input({ cut_in: { type: 'string', description: 'The cut-in, by name or id.' } }),
  },
  {
    name: 'switch_table',
    title: 'Switch the table',
    access: 'write',
    description:
      "Switch everyone to another table, starting the table's music and cut-in as the game master's switch does.",
    input: input({ table: { type: 'string', description: 'The table, by name or id.', minLength: 1 } }, ['table']),
  },
  {
    name: 'begin_dungeon',
    title: 'Go down a dungeon',
    access: 'write',
    timeoutMs: 180_000,
    description:
      "Begin an adventure down a dungeon, as the dungeon panel does: a floor is built as a table of its own, with its walls, lights, foes, treasure and traps, the party stands at the way in, and everyone is switched to it. From then on the foes notice the party, fight and take their turns by the rules of the SRD by themselves, and the party's turns are played by whoever plays each of them. Only a seat that may lead an adventure begins one: the game master's, or, with no game master in the room, any that may change the board. Refused while the room is on an adventure already; whoever leads it ends it from the dungeon panel. One is begun at a time. Answers the table, where it goes down, the seed and who goes.",
    input: input({
      zone: {
        type: 'string',
        enum: ['cathedral', 'catacombs', 'caverns', 'keep'],
        description:
          'Where it goes down: cathedral (floors 1 to 4), catacombs (5 to 8), caverns (9 to 12) or keep (13 to 16). Leave out for the one the floor lies in, or the cathedral.',
      },
      floor: {
        type: 'integer',
        description: 'The floor to begin on, the first being 1. Leave out for the first of the zone.',
        minimum: 1,
        maximum: 16,
      },
      grade: {
        type: 'string',
        enum: ['low', 'moderate', 'high'],
        description: 'How hard its fights are. Leave out for moderate.',
      },
      edition: { type: 'string', enum: ['5.2.1', '5.1'], description: 'The SRD it is played by. Leave out for 5.2.1.' },
      level: {
        type: 'integer',
        description: 'The level the ready adventurers begin at. Leave out for 1.',
        minimum: 1,
        maximum: 20,
      },
      fighters: { type: 'integer', minimum: 0, maximum: 6 },
      clerics: { type: 'integer', minimum: 0, maximum: 6 },
      rogues: { type: 'integer', minimum: 0, maximum: 6 },
      wizards: { type: 'integer', minimum: 0, maximum: 6 },
      barbarians: { type: 'integer', minimum: 0, maximum: 6 },
      bards: { type: 'integer', minimum: 0, maximum: 6 },
      druids: { type: 'integer', minimum: 0, maximum: 6 },
      monks: { type: 'integer', minimum: 0, maximum: 6 },
      paladins: { type: 'integer', minimum: 0, maximum: 6 },
      rangers: { type: 'integer', minimum: 0, maximum: 6 },
      sorcerers: { type: 'integer', minimum: 0, maximum: 6 },
      warlocks: {
        type: 'integer',
        description:
          'How many ready adventurers of each of the twelve kinds go down, six in all at the most with the characters brought. Leave all twelve out for a fighter, a cleric, a rogue and a wizard, or for none where characters are brought.',
        minimum: 0,
        maximum: 6,
      },
      characters: {
        type: 'array',
        items: { type: 'string', minLength: 1 },
        maxItems: 6,
        description:
          'Characters of the room to take down as well, by name or id: those this seat may handle, read off their sheets as the dungeon panel reads them. Each goes back where it stood, with the hit points it came out with, once the adventure is over.',
      },
      seed: { type: 'integer', minimum: 0, description: 'The same seed and choices make the same floors.' },
      rooms: { type: 'integer', minimum: 5, maximum: 20, description: 'How many rooms a floor has. Leave out for 16.' },
      traps: { type: 'integer', minimum: 0, maximum: 8, description: 'How many traps a floor has. Leave out for 4.' },
      treasure: { type: 'string', enum: ['little', 'plain', 'much'] },
      pace: {
        type: 'string',
        enum: ['plain', 'quick', 'instant'],
        description: 'How quickly what moves by itself is shown. Leave out for plain.',
      },
      master_explores: {
        type: 'boolean',
        description:
          'Whether the game master sees no more of the floors than the party does, as one of them. Leave out for yes.',
      },
      marches_together: {
        type: 'boolean',
        description: 'Whether the rest of the party goes along with the one who is moved. Leave out for yes.',
      },
      stops_at_notice: {
        type: 'boolean',
        description: 'Whether a piece is stopped where somebody first notices it. Leave out for yes.',
      },
      surprise: {
        type: 'boolean',
        description: 'Whether those who were not noticed catch the others off their guard. Leave out for yes.',
      },
      strikes_the_fallen: {
        type: 'boolean',
        description: 'Whether foes strike at one who is down while others still stand. Leave out for no.',
      },
      keeps_floors: { type: 'boolean', description: 'Whether the floors gone through are kept. Leave out for no.' },
      ailments: {
        type: 'boolean',
        description:
          'Whether there are sicknesses to catch about the floors, and demons without a body. Leave out for yes.',
      },
      madness: {
        type: 'boolean',
        description:
          'By the SRD 5.1: whether what drives the mind mad does so by its tables of madness. Leave out for no.',
      },
      dreads: {
        type: 'boolean',
        description:
          'By the SRD 5.2.1: whether there is what terrifies and what frays the mind about. Leave out for no.',
      },
      beasts_met: {
        type: 'boolean',
        description:
          'By the SRD 5.1: whether a druid turns only into ordinary beasts and those met on the way. Leave out for yes.',
      },
      supplies: {
        type: 'boolean',
        description: 'Whether the party needs something to eat and to drink every day. Leave out for yes.',
      },
      dry: {
        type: 'boolean',
        description:
          'Whether there is no water to fill a skin with but what stands or runs there to be seen. Leave out for no.',
      },
      climate: {
        type: 'string',
        enum: ['place', 'mild', 'cold', 'heat'],
        description:
          'How warm it is: place, as the place is of itself, mild, or an extreme cold or heat to stand up to. Leave out for place.',
      },
      altitude: {
        type: 'string',
        enum: ['low', 'high', 'highest'],
        description:
          'By the SRD 5.2.1: how high up it lies: low, high (ten thousand feet, where a march tires twice as fast) or highest (twenty thousand). Leave out for low.',
      },
      feats_beyond: {
        type: 'boolean',
        description:
          'By the SRD 5.2.1: whether those of the highest level gain a feat for what they live through beyond it. Leave out for no.',
      },
      foe_look: {
        type: 'string',
        enum: ['pictures', 'coins'],
        description:
          'What the foes are drawn as: each as the creature it is, or as the coin of its kind. Leave out for pictures.',
      },
      market: {
        type: 'string',
        enum: ['none', 'town', 'city', 'wondrous'],
        description:
          'By the SRD 5.2.1: how large the place is where the party trades in magic items, from no such trade at all. Leave out for town.',
      },
    }),
  },
  {
    name: 'generate_map',
    title: 'Make a map',
    access: 'gm',
    timeoutMs: 180_000,
    description:
      "Make a map as the map generator panel does, built as a table of its own: a dungeon of rooms and passages, open country, or a battlefield where towns, woods, hills, water and forts share one board, from an atmosphere, a size and a seed (the same seed makes the same map). An atmosphere it does not know is answered with the list of those it does. Everyone is switched to the new table unless switch_to is false. replace_previous takes away the map this seat's AI made last, once the new one is made; where everyone was looking at it, everyone is switched to the new one, switch_to false or not. One map is made at a time: a call while one is being made is refused. Answers the table, the seed and the master's notes on the map (rooms, hazards, what stands where, and of a battlefield where the two sides start).",
    input: input(
      {
        kind: { type: 'string', enum: ['dungeon', 'field', 'battlefield'] },
        atmosphere: {
          type: 'string',
          description:
            'The look and kind of place, as the generator names it (stoneDungeon, woodland, village...); for a battlefield, what it is put together from (in green country town, coast, river, fort, port, lake, plain, forest, valley, twinTowns, lakeTown, townAndFort, riverFort, coastFort; in snow snowPlain, snowTown, snowFort, frozenLake; in desert desert, oasis, canyon, desertFort; in marsh marsh, marshVillage, marshWood, marshFort; by a volcano volcano, volcanoTown, lavaFort, burntWood). Leave out for the one the panel starts on.',
        },
        rooms: { type: 'integer', description: 'For a dungeon: how many rooms.', minimum: 3, maximum: 20 },
        traps: { type: 'integer', description: 'For a dungeon: how many traps.', minimum: 0, maximum: 30 },
        size: {
          type: 'integer',
          description: 'For a field or a battlefield: how many cells across.',
          minimum: 20,
          maximum: 60,
        },
        density: {
          type: 'integer',
          description: 'For a field: how thickly it is grown or built, 0 to 100.',
          minimum: 0,
          maximum: 100,
        },
        relief: {
          type: 'integer',
          description: 'For a field, how high its ground rises, and for a battlefield, its mountains; in cells.',
          minimum: 0,
          maximum: 6,
        },
        season: {
          type: 'string',
          enum: ['', 'spring', 'summer', 'autumn', 'winter'],
          description: 'For a field, or a battlefield in green country.',
        },
        amounts: {
          type: 'object',
          description:
            'For a battlefield: the land it lies in and how much there is of each part, over what its atmosphere has. Leave out what stays as it is.',
          properties: {
            climate: { type: 'string', enum: ['green', 'snow', 'desert', 'marsh', 'volcano'] },
            towns: { type: 'integer', minimum: 0, maximum: 2 },
            forts: { type: 'integer', minimum: 0, maximum: 1 },
            forest: HOW_MUCH,
            mountain: HOW_MUCH,
            river: HOW_MUCH,
            lake: HOW_MUCH,
            coast: HOW_MUCH,
            harbour: { type: 'boolean', description: 'Only where there are a town and a coast.' },
          },
          additionalProperties: false,
        },
        town_style: {
          type: 'string',
          enum: ['tiled', 'modern', 'sf'],
          description: 'For a battlefield: how its towns are built. Leave out for tiled.',
        },
        side_zones: {
          type: 'boolean',
          description:
            'For a battlefield: whether where the two sides start is painted on the ground. Leave out for yes.',
        },
        slow_ground: {
          type: 'boolean',
          description:
            'For a battlefield: whether woods, hills and water cost more of a move to cross. Leave out for yes.',
        },
        flat: {
          type: 'boolean',
          description:
            'Whether the map is drawn whole into the picture of the floor and no terrain is built, for a light table. Its walls stop neither movement nor sight then. Leave out for no.',
        },
        climb: {
          type: 'string',
          enum: ['own', 'all', 'none'],
          description:
            'For a field or a battlefield: whether pieces get up on top of its houses, walls, trees and rocks. ' +
            'own goes by each thing, all lets them onto everything, none onto nothing. Leave out for own.',
        },
        grid: { type: 'string', enum: ['square', 'hex_vertical', 'hex_horizontal'] },
        seed: { type: 'integer', minimum: 0 },
        name: { type: 'string', description: "The name of the table. Leave out for the atmosphere's.", maxLength: 200 },
        fog: { type: 'boolean', description: 'Whether the table starts covered by the fog of war.' },
        party: {
          type: 'string',
          description: 'For a dungeon: the party whose pieces are stood at the way in, by name or id.',
        },
        replace_previous: { type: 'boolean', description: "Take away the map this seat's AI made last." },
        switch_to: { type: 'boolean', description: 'Switch everyone to the new table. Leave out for yes.' },
      },
      ['kind']
    ),
  },
  {
    name: 'apply_scene',
    title: 'Set a scene',
    access: 'gm',
    description:
      'Set a scene (see list_assets): it switches the table, its look, sounds, cut-in, clock and opening text as the scene was made.',
    input: input({ scene: { type: 'string', description: 'The scene, by name or id.', minLength: 1 } }, ['scene']),
  },
  {
    name: 'send_scenario_text',
    title: 'Send a scenario text',
    access: 'gm',
    description: 'Send one of the scenario texts (see list_assets) to chat as it was written.',
    input: input(
      { text: { type: 'string', description: 'The scenario text, by name or id.', minLength: 1 }, tab: TAB },
      ['text']
    ),
  },
  {
    name: 'place_range',
    title: 'Place a range',
    access: 'write',
    description:
      'Place a range on the table, flat or standing up as a solid, at a square or following a piece. Lengths are in ' +
      'squares. A column stands up any shape; a sphere needs a circle, a cone solid a cone, a beam a line. Returns its id.',
    input: input(
      {
        shape: {
          type: 'string',
          enum: ['circle', 'square', 'rhombus', 'triangle', 'pentagon', 'hexagon', 'line', 'cone'],
        },
        solid: { type: 'string', enum: ['flat', 'column', 'sphere', 'cone', 'beam'] },
        length: { type: 'number', minimum: 0.5, maximum: 100 },
        width: { type: 'number', description: 'For lines and cones.', minimum: 0.5, maximum: 100 },
        height: { type: 'number', description: 'For columns.', minimum: 0.1, maximum: 100 },
        at: SQUARE,
        follow: { ...PIECE, description: 'A piece the range follows about, starting where it stands.' },
        facing: { type: 'number', description: 'Which way it points, in degrees clockwise from north.' },
        pitch: { type: 'number', description: 'For cone and beam solids: degrees up, negative down.' },
        name: { type: 'string', maxLength: 100 },
        colour: { type: 'string', description: 'A CSS colour, such as #ff4040.' },
      },
      ['shape', 'length']
    ),
  },
  {
    name: 'remove_range',
    title: 'Remove a range',
    access: 'write',
    destructive: true,
    description: 'Remove a range from the table (see list_assets with kind ranges).',
    input: input({ range: { type: 'string', description: 'The range, by name or id.', minLength: 1 } }, ['range']),
  },
];

/**
 * A short fingerprint of every tool's definition, which the tab and the bridge compare as they meet,
 * so that a tool is never run on a definition the two do not share, even where the version of the
 * talk was left as it was.
 */
export function agentToolsDigest(tools: readonly AgentToolDefinition[] = AGENT_TOOLS): string {
  const text = JSON.stringify(tools);
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

/** A tool by its name, or null for a name no tool has. */
export function agentToolOf(name: string): AgentToolDefinition | null {
  return AGENT_TOOLS.find((tool) => tool.name === name) ?? null;
}
