import { Route, Routes } from 'react-router';
import StorefrontLayout from './layouts/StorefrontLayout.jsx';
import HomePage from './pages/storefront/HomePage.jsx';
import NotFoundPage from './pages/storefront/NotFoundPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<StorefrontLayout />}>
        <Route index element={<HomePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}