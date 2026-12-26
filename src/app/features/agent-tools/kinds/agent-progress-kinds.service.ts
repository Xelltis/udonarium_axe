import { inject, Injectable } from '@angular/core';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { type ClockSetting, ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { AgentToolError } from '@axe/core/agent/agent-error';
import {
  MAX_CLOCK_NAME,
  MAX_CLOCK_SEGMENTS,
  MIN_CLOCK_SEGMENTS,
  ProgressClock,
} from '@axe/domain/progress-clock/progress-clock';
import {
  type AgentKind,
  type AnyAgentKind,
  anyKind,
  flagField,
  numberField,
  objectInput,
  textField,
} from '@axe/features/agent-tools/kinds/agent-kind';

/** The segments a clock made without a number given is parted into. */
const SEGMENTS_AT_FIRST = 6;

/** A colour as the screen's picker writes one. */
const COLOUR = /^#[0-9a-f]{6}$/i;

/** The room's clocks of progress, as the AI link's generic tools offer them under the rules of the screen. */
@Injectable({ providedIn: 'root' })
export class AgentProgressKinds {
  private readonly clocks = inject(ProgressClockService);
  private readonly chat = inject(ChatMessageService);

  readonly kinds: readonly AnyAgentKind[] = [anyKind(this.progressClock())];

  private progressClock(): AgentKind<ProgressClock> {
    const puts =
      <K extends keyof ClockSetting>(key: K) =>
      (clock: ProgressClock, value: ProgressClock[K]): void =>
        this.clocks.set(clock, { [key]: value });
    return {
      kind: ProgressClock.aliasName,
      description:
        "A clock of progress: a circle parted into segments that fill one at a time until what it is named for comes about, as the guards arriving. Not the story's clock, which is in config. Move it with its move action. Listed are the clocks this seat is shown.",
      list: () => this.clocks.clocks(),
      idOf: (clock) => clock.identifier,
      nameOf: (clock) => clock.name,
      fields: [
        textField<ProgressClock>(
          'name',
          'What it counts towards, by which a switch moves it too.',
          'gm',
          (clock) => clock.name,
          puts('name'),
          MAX_CLOCK_NAME
        ),
        numberField<ProgressClock>(
          'segments',
          'How many segments it is parted into.',
          'gm',
          { minimum: MIN_CLOCK_SEGMENTS, maximum: MAX_CLOCK_SEGMENTS, integer: true },
          (clock) => clock.size,
          puts('segments')
        ),
        numberField<ProgressClock>(
          'filled',
          'How many of them are filled. The move action changes it.',
          null,
          { minimum: 0, maximum: MAX_CLOCK_SEGMENTS, integer: true },
          (clock) => clock.progress
        ),
        {
          ...textField<ProgressClock>(
            'colour',
            'The colour of its filled segments, as #rrggbb.',
            'gm',
            (clock) => clock.color,
            puts('color'),
            7
          ),
          refuse: (_clock, value) =>
            COLOUR.test(value as string) ? null : 'The colour must be a colour written as #rrggbb.',
        },
        {
          ...flagField<ProgressClock>(
            'master_only',
            'Whether only the game master is shown it; it is then never said in chat.',
            'gm',
            (clock) => clock.masterOnly,
            puts('masterOnly')
          ),
          refuse: (_clock, value) =>
            value && !this.clocks.mayKeepToMaster()
              ? "This room's server is too old to keep a clock to the game master."
              : null,
        },
        flagField<ProgressClock>(
          'players_move',
          'Whether players may move it too.',
          'gm',
          (clock) => clock.openToPlayers,
          puts('openToPlayers')
        ),
        flagField<ProgressClock>(
          'says',
          'Whether moving it is said in chat.',
          'gm',
          (clock) => clock.announces,
          puts('announces')
        ),
      ],
      create: {
        access: 'gm',
        description: `Makes an empty clock of ${SEGMENTS_AT_FIRST} segments after the others.`,
        input: objectInput(),
        make: () => {
          const made = this.clocks.add('', SEGMENTS_AT_FIRST);
          if (!made) throw new AgentToolError('not_allowed', "Clocks of progress are the game master's to make.");
          return made;
        },
      },
      remove: { access: 'gm', take: (clock) => this.clocks.remove(clock) },
      actions: [
        {
          name: 'move',
          description:
            'Fills so many more segments, or empties them below 0, and says so in chat where it is set to. A player may move only one open to players.',
          access: 'write',
          plays: true,
          input: objectInput(
            {
              by: {
                type: 'integer',
                minimum: -MAX_CLOCK_SEGMENTS,
                maximum: MAX_CLOCK_SEGMENTS,
                description: 'How many segments to fill; below 0 to empty.',
              },
            },
            ['by']
          ),
          run: (clock, args) => {
            if (!this.clocks.mayMove(clock)) {
              throw new AgentToolError('not_allowed', "This clock is the game master's to move.");
            }
            this.chat.asAiWords(() => this.clocks.move(clock, args['by'] as number, { atOnce: true }));
            return { filled: clock.progress, segments: clock.size, full: clock.isFull };
          },
        },
      ],
    };
  }
}
