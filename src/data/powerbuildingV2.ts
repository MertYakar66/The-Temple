import type { BlockProgram } from './minMaxProgram';
import { powerbuildingProgram } from './powerbuildingProgram';

/** Keep this id for existing revised schedules; both library entries use the same replacements. */
export const powerbuildingV2: BlockProgram = {
  ...powerbuildingProgram,
  id: 'powerbuilding-v2',
  name: 'Powerbuilding · Revised Block',
  programNotes: [
    'Your revised Powerbuilding block. Exercise substitutions keep the original sets, reps, intensity targets, rest periods and week/day order.',
    ...powerbuildingProgram.programNotes.filter((note) => !note.startsWith("Can't do an exercise?")),
  ],
};
