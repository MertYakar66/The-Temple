import { expect, it } from 'vitest';
import { powerbuildingProgram, powerbuildingSourceProgram } from './powerbuildingProgram';
import { powerbuildingV2 } from './powerbuildingV2';
import { powerbuildingReplacements } from './powerbuildingReplacements';

it.each([powerbuildingProgram, powerbuildingV2])('replaces all 49 occurrences in $id, including abbreviated variants, without changing prescriptions', (program) => {
  let changed = 0;
  powerbuildingSourceProgram.blocks.forEach((block, b) => block.weeks.forEach((week, w) => week.days.forEach((day, d) => {
    const next = program.blocks[b].weeks[w].days[d];
    expect(next.dayName).toBe(day.dayName);
    expect(next.exercises).toHaveLength(day.exercises.length);
    day.exercises.forEach((row, e) => {
      const replacement = next.exercises[e];
      expect(replacement.name).toBe(powerbuildingReplacements[row.name] ?? row.name);
      for (const field of ['warmup', 'sets', 'repRange', 'lastSetIntensity', 'rirS1', 'rirS2', 'rest'] as const) expect(replacement[field]).toBe(row[field]);
      if (replacement.name !== row.name) changed++;
    });
  })));
  expect(changed).toBe(49);
  expect(JSON.stringify(program)).not.toMatch(/Glute[ -]Ham Raise|Nordic Ham Curl|Good Morning|Helms Row|Pendlay Row|Incline (Dumbbell|DB) Curl|Single[ -]Arm Lat Pull\b|Incline Shrug/i);
  expect(powerbuildingSourceProgram.blocks[0].weeks[0].days[0].exercises[3].name).toBe('Glute Ham Raise');
});
