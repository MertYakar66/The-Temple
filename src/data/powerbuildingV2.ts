import type { BlockExercise, BlockProgram } from './minMaxProgram';
import { powerbuildingProgram } from './powerbuildingProgram';

export const powerbuildingReplacements: Record<string, string> = {
  'Glute Ham Raise': 'Hyper Extensions',
  'Nordic Ham Curl': 'Hyper Extensions',
  'Good Morning': 'Hyper Extensions',
  'Helms Row': 'Smith Machine Rows',
  'T-Bar / Pendlay Row': 'Smith Machine Rows',
  'Incline Dumbbell Curl': 'Preacher Dumbbell Curls',
  'Single-Arm Lat Pull': 'Lat Pulldown',
  'Incline Shrug': 'Barbell Shrugs',
};

function replaceExercise(row: BlockExercise): BlockExercise {
  const name = powerbuildingReplacements[row.name];
  if (!name) return { ...row, ...(row.note ? { note: row.note.replaceAll('Incline Shrug', 'Barbell Shrugs') } : {}) };
  // Keep loading and placement; obsolete technique/substitution cues belong to the old movement.
  const pairing = row.note?.match(/^A1: superset with [^.]+\. Alternate the two, resting 30 sec between\./)?.[0];
  return { ...row, name, substitutions: null,
    note: `${pairing ? `${pairing} ` : ''}Use the prescribed reps and RIR to select your load.` };
}

/** A separate version: historical sessions and the original template keep their identities. */
export const powerbuildingV2: BlockProgram = {
  ...powerbuildingProgram,
  id: 'powerbuilding-v2',
  name: 'Powerbuilding · Revised Block',
  programNotes: [
    'Your revised Powerbuilding block. Exercise substitutions keep the original sets, reps, intensity targets, rest periods and week/day order.',
    ...powerbuildingProgram.programNotes.filter((note) => !note.startsWith("Can't do an exercise?")),
  ],
  blocks: powerbuildingProgram.blocks.map((block) => ({ ...block,
    weeks: block.weeks.map((week) => ({ ...week,
      days: week.days.map((day) => ({ ...day, exercises: day.exercises.map(replaceExercise) })),
    })),
  })),
};
