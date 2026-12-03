import { Route, Routes } from 'react-router';
import { AuthProvider } from './context/AuthContext.jsx';
import { api as defaultApi } from './services/api.js';
import { RedirectIfSignedIn } from './components/RouteGuards.jsx';
import StorefrontLayout from './layouts/StorefrontLayout.jsx';
import HomePage from './pages/storefront/HomePage.jsx';
import RegisterPage from './pages/storefront/RegisterPage.jsx';
import VerifyEmailPage from './pages/storefront/VerifyEmailPage.jsx';
import TermsPage from './pages/storefront/TermsPage.jsx';
import PrivacyPage from './pages/storefront/PrivacyPage.jsx';
import NotFoundPage from './pages/storefront/NotFoundPage.jsx';

// "api" can be replaced in tests, so they never touch the real server.
export default function App({ api = defaultApi }) {
  return (
    <AuthProvider api={api}>
      <Routes>
        <Route element={<StorefrontLayout />}>
          <Route index element={<HomePage />} />
          <Route
            path="register"
            element={
              <RedirectIfSignedIn>
                <RegisterPage />
              </RedirectIfSignedIn>
            }
          />
          <Route path="verify-email" element={<VerifyEmailPage />} />
          <Route path="terms" element={<TermsPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}