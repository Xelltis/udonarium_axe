/**
 * What an AI is told about the table beside the tools: a few lines when it connects, the way to run a
 * session through the tools, and the chat syntax the chat line understands.
 */

/** The address the chat syntax is read at, as an MCP resource. */
export const CHAT_SYNTAX_GUIDE_URI = 'axe://guide/chat-syntax';

/** The name of the prompt that sets an AI to run a session. */
export const RUN_SESSION_PROMPT_NAME = 'run_session';

/** The address the same guide is read at, as an MCP resource, for a client that cannot open prompts. */
export const RUN_SESSION_GUIDE_URI = 'axe://guide/run-session';

/** Told to an AI as it connects, before it calls anything. */
export const AGENT_INSTRUCTIONS = [
  'Udonarium Axe is a table for tabletop role-playing games, shared by the people in a room.',
  'These tools act through one seat in the room, with what that seat may see and do.',
  'Call get_room first. Then call wait_for_events again and again to follow what the players do,',
  'and answer with send_chat, roll_dice and the other tools. Squares are counted from 1, col to the east and row to the south.',
  `To run a session as the game master, read ${RUN_SESSION_GUIDE_URI}.`,
  `The chat syntax (dice, resources, buffs, turns, effects) is at ${CHAT_SYNTAX_GUIDE_URI}.`,
].join(' ');

/** The prompt that sets an AI to run a session as the game master. */
export const RUN_SESSION_PROMPT = `You are the game master of a tabletop role-playing session held on Udonarium Axe.
The tools act through the seat you are connected to.

1. Call get_room to see the seat, the tables, the round and the dice system, and keep its events_cursor. If the seat may only read, say so and stop.
2. Call list_pieces and get_turn_order to learn who is on the table. Read get_piece for a piece before it acts: its chat palette holds its own dice commands.
3. Read the recent chat with read_chat to catch up.
4. Then loop: call wait_for_events with events_cursor as after at first and then with the cursor it last returned, read
   what the players said and rolled, and answer. Give it tabs to be told the lines of the tabs you answer in alone.
   A line with by_ai is your own; seat tells which person said a line.
   - Speak with send_chat, as an NPC by passing its name in "as". Keep each line short, as people at a table speak.
   - Roll with roll_dice, or in a send_chat line with the rest of the syntax.
   - Apply damage and healing with change_resource or ":HP-5" in chat, conditions with add_buff.
   - Move NPCs with move_piece. Move the turn on with advance_turn when a turn is done.
   - As the game master, set the mood with play_sound, play_cut_in, fire_effect and apply_scene. For a short piece
     over the music that goes back to it after, act_on_object the jukebox's play_jingle.
   - In a card game, get_room lists the hands and their cards. Take, give, draw, show and play cards with the actions
     describe_kinds lists for card; the face of a card lying face down in another's hand is kept from you unless you
     are the game master.
5. Never decide what the players' characters do. Ask them, and wait for their answer with wait_for_events.
6. When wait_for_events tells seat_role_changed, the seat now holds another role. Do not ask about it: carry on with
   what the new role may do, and call get_room if you need to see whether the seat may still change the room.
7. Before you send a line whose syntax you are not sure of, or write lines into a chat palette, check them with
   check_chat: it tells what would not work and what each reference comes to, and sends nothing.
8. When wait_for_events tells seat_link_trouble, that person's link has dropped. Do not move on with anything that
   needs their turn or their decision: wait, and tell everyone in a word. Carry on when told seat_link_back.

The chat syntax is at ${CHAT_SYNTAX_GUIDE_URI}.`;

/** The chat syntax, as a send_chat line is read. */
export const CHAT_SYNTAX_GUIDE = `# Chat syntax of Udonarium Axe

A send_chat line is read as if it were typed into the chat box. Several commands can share one line.

## Dice
- A command of the dice system in use rolls: \`2d6+1\`, \`1d100<=50\`. get_room tells the system.
- \`S\` in front rolls in secret: \`S2d6\`.

## Resources
Change the speaker's sheet values by name.
- \`:HP-5\` lowers HP by 5, \`:HP+1d6\` raises it by a roll, \`:MP=10\` sets it, \`:状態>毒\` writes text.
- \`:HP-3:MP-1\` does both.
- \`:HP^+10\` changes the maximum.
- \`L\` at the end keeps within the bounds (\`:HP+99L\`), \`Z\` stops at 0 (\`:HP-99Z\`).
- \`t:\` in front applies to the targets instead of the speaker: \`t:HP-8\`. \`s:\` hides the result.
- \`[k10]\` inside an expression rolls a system command first: \`t:HP-([k10]+5)\`.

## Buffs
- \`&猛攻撃\` adds a buff; \`&猛攻撃/攻撃+2/3\` with a note and 3 rounds (3 if left out).
- \`&!猛攻撃/命中/+/2/3\` raises 命中 by 2 for 3 rounds and puts it back after.
- \`&猛攻撃-\` removes it. \`&R+\` / \`&R-\` shifts every buff's rounds.
- \`t&\` in front applies to the targets.

## Turns (a line of their own)
- \`&T\` starts the speaker's turn, \`&TE\` ends the turn and passes it on, \`&TW\` holds, \`&TI\` steps in.
- \`&RS\` starts a round, \`&RB\` goes back a round, \`&RR\` starts over.
- Through send_chat a turn command is a line of its own. To move to the next round, use advance_turn: \`&RN\` may
  ask the person at the seat to confirm first.

## Values
- \`{name}\` is replaced by the speaker's sheet value or palette variable: \`2d6+{武器ボーナス}\`.
- \`{HP^}\` reads a maximum. \`t{防護}\` reads the target's value.

## Targets
- \`t:\` standing alone as a word sends the line once for each target, its name after each result: \`2d6+8 魔法 t:\`.
- \`t:範囲\` (or \`t:area\`) in its place rolls the line once for all the targets at once. Where \`t{name}\` or a
  target's \`相手の\` buffs make the line come out differently for some, each target gets a result line of its own
  from the same dice, and the line's \`t:\` resource commands are worked out for each with the same dice too.
- Letters after the \`t\` aim at a set of pieces instead of the targets, wherever \`t\` goes: \`ta\` every piece on the
  table, \`tc\` every piece on the speaker's side, \`t[name]\` every piece in the party of that name:
  \`ta&祝福/命中+1/3\`, \`tc:HP+3\`, \`2d6 t[前衛]:範囲\`. A line takes one set only.
- \`t:rand3\` in place of \`t:\` sends the line to 3 of the pieces drawn at random (\`t:rand\` one, \`ta:rand2\` two of the
  table); \`t:rand3重複\` (or \`dup\`) draws from them all each time, so one piece may be drawn more than once. The
  message then opens with a line telling what was drawn from and what was drawn, as \`choice\` tells it:
  \`(rand2[A,B,C]) ＞ C,A\`.
- \`{目標値}\` is replaced by the number the speaker is to beat, as the chat box fills it in: a result pinned in the tab
  or the latest rolled at the speaker's piece, or else the latest rolled at nobody or a number the game master gave.
- \`{対象数}\` is replaced by how many targets the line goes to, the same in every result line of a \`t:\` or
  \`t:範囲\` line, and 0 in a line aimed at nobody. Use it in sums: \`:MP-{対象数}*2\`, \`2d6+{対象数} t:範囲\`.

## Effects and cut-ins
- \`《name》\` fires an effect from the speaker at the targets: \`2d6+3 t:HP-10 《爆炎》\`.
- \`《vs》\` with a damage line shows a battle cut-in of the attack.
- A last word matching a cut-in's name shows it (if it may be started from chat); \`@name\` plays its sound only.

## The bubble
- \`[bubble:pink]\` (or \`[吹き出し:桃]\`) anywhere in a line colours the bubble it is shown in: in the log, over its
  piece on the table, by its portrait and in the novel view. The colour is red, orange, yellow, green, cyan, blue,
  purple, pink, gray, white or black, or \`#rgb\` / \`#rrggbb\`. It is taken out of the line said; the last one
  written wins. A second colour after a slash writes the name, the time and the words in it: \`[bubble:#335/white]\`.
  A line without it, spoken as a piece the seat may edit, takes that piece's chat_bubbles.

## Portraits and pictures
- \`@2\` or \`@笑顔\` as the last word picks the portrait the line is spoken with, counted from 1 or by the name given
  to the picture; \`@hide\` speaks it with none. The word is taken out of the line said. It leaves the picture the
  piece shows on the table as it is.
- set_piece_picture switches the picture a piece shows on the table, saying nothing in chat. \`:ICON=1\` in a line
  switches it too, counted from 0, and is written to chat as any resource change is. With \`folder\` it turns the
  piece to a folder of its portraits, as for a change of shape; \`@笑顔\` then means the 笑顔 of that folder.
- \`:POS=3\` moves where the speaker's portrait stands as it speaks, a place from 0 to 11; it picks no picture.
- \`《look:poison》\` (or \`《見た目:毒》\`) lays effects on the speaker's picture, and with \`t:\` on the targets'
  instead, in place of those laid before: a state by name (the preset of set_piece_effects, or its name on the
  screen), a state of the room's list that has a look, by its name, or a code as set_piece_effects takes it,
  \`《look:color:mono motion:sway》\`. A kind by name, \`《look:tremble》\`, changes its family alone, and
  \`《look:motion:none》\` takes one family off. \`《look:none》\` takes them all off. One per line;
  set_piece_effects takes the same words as its \`name\` and does the same without a line.
`;
