import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Link, MemoryRouter, Route, Routes, useNavigate, useSearchParams } from 'react-router-dom';
import { ScrollToTop } from './ScrollToTop';

const scrollTo = vi.fn();
beforeEach(() => { scrollTo.mockClear(); vi.stubGlobal('scrollTo', scrollTo); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function Home() { return <Link to="/blocks">Blocks</Link>; }
function Blocks() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  return <>
    <output>{params.get('week') ?? '1'}</output>
    <button onClick={() => setParams({ week: '2' }, { replace: true })}>Next week</button>
    <button onClick={() => navigate(-1)}>Back</button>
  </>;
}
const renderApp = () => render(
  <MemoryRouter initialEntries={['/']}>
    <ScrollToTop />
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/blocks" element={<Blocks />} />
    </Routes>
  </MemoryRouter>,
);

it('scrolls to the top when a link opens a new screen', () => {
  renderApp();
  expect(scrollTo).not.toHaveBeenCalled(); // the initial entry is a POP
  fireEvent.click(screen.getByRole('link', { name: 'Blocks' }));
  expect(scrollTo).toHaveBeenCalledWith(0, 0);
});

it('keeps the scroll for same-screen query changes and for back navigation', () => {
  renderApp();
  fireEvent.click(screen.getByRole('link', { name: 'Blocks' }));
  scrollTo.mockClear();
  fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
  expect(screen.getByText('2')).toBeInTheDocument();
  expect(scrollTo).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('link', { name: 'Blocks' })).toBeInTheDocument();
  expect(scrollTo).not.toHaveBeenCalled();
});
