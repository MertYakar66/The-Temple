import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DietLog } from './DietLog';
import { Diet } from './Diet';
import { useDietStore } from '../store/useDietStore';
import { useStore } from '../store/useStore';
import { defaultFoods } from '../data/foods';

beforeEach(() => { useDietStore.getState().resetStore(); useStore.getState().resetStore(); });
afterEach(cleanup);
function open(path = '/diet/log?date=2026-10-04&meal=lunch') {
  render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/diet/log" element={<DietLog />} />
    <Route path="/diet" element={<Diet />} />
  </Routes></MemoryRouter>);
}

it('searches the complete food library even when recent foods exist', () => {
  useDietStore.getState().logFood({ date: '2026-10-04', type: 'food', foodId: defaultFoods[0].id, servings: 1, mealType: 'breakfast' });
  open();
  fireEvent.change(screen.getByPlaceholderText('Search foods...'), { target: { value: ' banana ' } });
  fireEvent.click(screen.getByRole('button', { name: /Banana/ }));
  fireEvent.change(screen.getByLabelText('Servings'), { target: { value: '0.5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }));
  expect(screen.getByText('October 4, 2026')).toBeInTheDocument();
  expect(useDietStore.getState().foodLog.at(-1)).toMatchObject({ date: '2026-10-04', mealType: 'lunch', servings: 0.5, macros: { calories: 44.5 } });
});

it('logs a saved meal into the selected day and updates the diary immediately on removal', () => {
  const food = defaultFoods[0];
  useDietStore.getState().addMeal({ name: 'QA meal', mealType: 'lunch', items: [{ id: 'item', type: 'food', foodId: food.id, food, servings: 2, macros: { ...food.macros, calories: 330, protein: 62, fat: 7.2 } }] });
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Saved Meals' }));
  fireEvent.click(screen.getByRole('button', { name: /QA meal/ }));
  expect(screen.getByText('QA meal')).toBeInTheDocument();
  expect(useDietStore.getState().foodLog[0]).toMatchObject({ date: '2026-10-04', mealType: 'lunch', type: 'meal', servings: 1, macros: { calories: 330 } });
  fireEvent.click(screen.getByRole('button', { name: 'Remove QA meal' }));
  expect(screen.queryByText('QA meal')).not.toBeInTheDocument();
  expect(useDietStore.getState().foodLog).toHaveLength(0);
});

it('logs recipe servings with the recipe macros and selected meal slot', () => {
  const food = defaultFoods[0];
  useDietStore.getState().addRecipe({ name: 'QA recipe', servings: 2, ingredients: [{ foodId: food.id, food, quantity: 2 }] });
  open();
  fireEvent.click(screen.getByRole('button', { name: 'Recipes' }));
  fireEvent.click(screen.getByRole('button', { name: /QA recipe/ }));
  fireEvent.change(screen.getByLabelText('Servings'), { target: { value: '1.5' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to lunch' }));
  expect(screen.getByText('QA recipe')).toBeInTheDocument();
  expect(useDietStore.getState().foodLog[0]).toMatchObject({ date: '2026-10-04', mealType: 'lunch', type: 'recipe', servings: 1.5, macros: { calories: 247.5 } });
});
