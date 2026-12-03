import { Route, Routes } from 'react-router';
import StorefrontLayout from './layouts/StorefrontLayout.jsx';
import HomePage from './pages/storefront/HomePage.jsx';
import RegisterPage from './pages/storefront/RegisterPage.jsx';
import VerifyEmailPage from './pages/storefront/VerifyEmailPage.jsx';
import TermsPage from './pages/storefront/TermsPage.jsx';
import PrivacyPage from './pages/storefront/PrivacyPage.jsx';
import NotFoundPage from './pages/storefront/NotFoundPage.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<StorefrontLayout />}>
        <Route index element={<HomePage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route path="terms" element={<TermsPage />} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}