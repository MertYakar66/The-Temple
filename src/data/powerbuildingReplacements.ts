import type { BlockExercise, BlockProgram } from './minMaxProgram';
import { defaultExercises } from './exercises';
import { blockExerciseId } from '../utils/previousSession';

export const powerbuildingReplacements: Record<string, string> = {
  'Glute Ham Raise': 'Hyper Extensions',
  'Nordic Ham Curl': 'Hyper Extensions',
  'Good Morning': 'Hyper Extensions',
  'Helms Row': 'Smith Machine Rows',
  'T-Bar / Pendlay Row': 'Smith Machine Rows',
  'Pendlay Row': 'Smith Machine Rows',
  'Incline Dumbbell Curl': 'Preacher Dumbbell Curls',
  'Incline DB Curl': 'Preacher Dumbbell Curls',
  'Incline DB Curl (21s)': 'Preacher Dumbbell Curls',
  'Single Arm Lat Pull': 'Lat Pulldown',
  'Single-Arm Lat Pull': 'Lat Pulldown',
  'Incline Shrug': 'Barbell Shrugs',
};

// Include spelling/abbreviation variants in coaching notes and substitution lists.
const references: [RegExp, string][] = [
  [/\b(?:glute[ -]ham raises?|nordic ham curls?|good mornings?)\b/gi, 'Hyper Extensions'],
  [/\b(?:helms rows?|t-bar\s*\/\s*pendlay rows?|pendlay rows?)\b/gi, 'Smith Machine Rows'],
  [/\bincline (?:dumbbell|db) curls?(?:\s*\(21s\))?/gi, 'Preacher Dumbbell Curls'],
  [/\bsingle[ -]arm lat pulls?\b/gi, 'Lat Pulldown'],
  [/\bincline shrugs?\b/gi, 'Barbell Shrugs'],
];

export function replacePowerbuildingReferences(text: string): string {
  return references.reduce((value, [pattern, name]) => value.replace(pattern, name), text);
}

export function isPowerbuilding(programId?: string): boolean {
  return programId === 'powerbuilding' || programId === 'powerbuilding-v2';
}

/** Change the movement, not its prescription or position. Safe to apply repeatedly. */
export function replacePowerbuildingExercise<T extends BlockExercise>(row: T): T {
  const name = replacePowerbuildingReferences(row.name);
  if (name !== row.name) {
    const pairing = row.note?.match(/^[A-Z]\d: superset with [^.]+\. Alternate the two, resting [^.]+\./)?.[0];
    const technique = /\(21s\)/i.test(row.name)
      ? 'Reverse 21s: 7 full-range reps, then 7 top-half, then 7 bottom-half.'
      : 'Use the prescribed reps and RIR to select your load.';
    return { ...row, name, substitutions: null,
      ...(row.exerciseId ? { exerciseId: blockExerciseId({ name }, defaultExercises) } : {}),
      note: `${pairing ? `${replacePowerbuildingReferences(pairing)} ` : ''}${technique}` };
  }
  const note = row.note ? replacePowerbuildingReferences(row.note) : row.note;
  const substitutions = row.substitutions ? Object.fromEntries(
    Object.entries(row.substitutions).map(([key, value]) => [key, replacePowerbuildingReferences(value)]),
  ) : row.substitutions;
  if (note === row.note && JSON.stringify(substitutions) === JSON.stringify(row.substitutions)) return row;
  return { ...row, ...(note !== undefined ? { note } : {}),
    ...(substitutions !== undefined ? { substitutions } : {}) };
}

export function revisePowerbuildingProgram(program: BlockProgram): BlockProgram {
  return { ...program,
    programNotes: program.programNotes.map(replacePowerbuildingReferences),
    blocks: program.blocks.map((block) => ({ ...block,
      weeks: block.weeks.map((week) => ({ ...week,
        days: week.days.map((day) => ({ ...day, exercises: day.exercises.map(replacePowerbuildingExercise) })),
      })),
    })),
  };
}
