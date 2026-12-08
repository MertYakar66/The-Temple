import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { DietRecipeEditor } from './DietRecipeEditor';
import { DietMeals } from './DietMeals';
import { useDietStore } from '../store/useDietStore';
import { defaultFoods } from '../data/foods';

beforeEach(() => useDietStore.getState().resetStore());
afterEach(cleanup);
function open(path = '/diet/recipes/new') {
  render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/diet/recipes/new" element={<DietRecipeEditor />} />
    <Route path="/diet/recipes/:id/edit" element={<DietRecipeEditor />} />
    <Route path="/diet/meals" element={<DietMeals />} />
  </Routes></MemoryRouter>);
}

it('adding an ingredient twice increases one quantity without linked duplicate rows', () => {
  open();
  fireEvent.change(screen.getByPlaceholderText('e.g., Protein Overnight Oats'), { target: { value: 'QA bowl' } });
  for (let i = 0; i < 2; i++) {
    fireEvent.click(screen.getByRole('button', { name: 'Add Ingredient' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chicken Breast 165 cal • 31g P' }));
  }
  expect(screen.getAllByText('Chicken Breast')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Increase Chicken Breast quantity' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save Recipe' }));
  expect(screen.getByRole('heading', { name: 'QA bowl' })).toBeInTheDocument();
  const recipe = useDietStore.getState().recipes[0];
  expect(recipe.ingredients).toHaveLength(1);
  expect(recipe.ingredients[0].quantity).toBe(2.25);
  expect(recipe.totalMacros.calories).toBe(371.25);
});

it('consolidates existing duplicate ingredients while preserving their total portion', () => {
  const food = defaultFoods[0];
  useDietStore.getState().addRecipe({ name: 'Old duplicate recipe', servings: 2, ingredients: [
    { foodId: food.id, food, quantity: 1.25 }, { foodId: food.id, food, quantity: 1.25 },
  ] });
  const original = useDietStore.getState().recipes[0];
  open(`/diet/recipes/${original.id}/edit`);
  expect(screen.getAllByText('Chicken Breast')).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Update Recipe' }));
  expect(screen.getByRole('heading', { name: 'Old duplicate recipe' })).toBeInTheDocument();
  const saved = useDietStore.getState().recipes[0];
  expect(saved.ingredients).toHaveLength(1);
  expect(saved.ingredients[0].quantity).toBe(2.5);
  expect(saved.totalMacros).toEqual(original.totalMacros);
  expect(saved.macrosPerServing).toEqual(original.macrosPerServing);
});
