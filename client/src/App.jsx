import { Route, Routes } from 'react-router';
import { AuthProvider } from './context/AuthContext.jsx';
import { api as defaultApi } from './services/api.js';
import { RedirectIfSignedIn, RequireSignedIn } from './components/RouteGuards.jsx';
import StorefrontLayout from './layouts/StorefrontLayout.jsx';
import HomePage from './pages/storefront/HomePage.jsx';
import AboutPage from './pages/storefront/AboutPage.jsx';
import NotFoundPage from './pages/storefront/NotFoundPage.jsx';
import LoginPage from './features/account/LoginPage.jsx';
import MfaStepPage from './features/account/MfaStepPage.jsx';
import AccountPage from './features/account/AccountPage.jsx';
import SecurityPage from './features/account/SecurityPage.jsx';
import RegisterPage from './features/account/RegisterPage.jsx';
import VerifyEmailPage from './features/account/VerifyEmailPage.jsx';
import ForgotPasswordPage from './features/account/ForgotPasswordPage.jsx';
import ResetPasswordPage from './features/account/ResetPasswordPage.jsx';
import TermsPage from './features/legal/TermsPage.jsx';
import PrivacyPage from './features/legal/PrivacyPage.jsx';

// "api" can be replaced in tests, so they never touch the real server.
export default function App({ api = defaultApi }) {
  return (
    <AuthProvider api={api}>
      <Routes>
        <Route element={<StorefrontLayout />}>
          <Route index element={<HomePage />} />
          <Route path="about" element={<AboutPage />} />
          <Route
            path="login"
            element={
              <RedirectIfSignedIn>
                <LoginPage api={api} />
              </RedirectIfSignedIn>
            }
          />
          <Route path="login/verify" element={<MfaStepPage api={api} />} />
          <Route
            path="account"
            element={
              <RequireSignedIn>
                <AccountPage />
              </RequireSignedIn>
            }
          />
          <Route
            path="account/security"
            element={
              <RequireSignedIn>
                <SecurityPage api={api} />
              </RequireSignedIn>
            }
          />
          <Route
            path="register"
            element={
              <RedirectIfSignedIn>
                <RegisterPage api={api} />
              </RedirectIfSignedIn>
            }
          />
          <Route path="verify-email" element={<VerifyEmailPage api={api} />} />
          <Route
            path="forgot-password"
            element={
              <RedirectIfSignedIn>
                <ForgotPasswordPage api={api} />
              </RedirectIfSignedIn>
            }
          />
          <Route
            path="reset-password"
            element={
              <RedirectIfSignedIn>
                <ResetPasswordPage api={api} />
              </RedirectIfSignedIn>
            }
          />
          <Route path="terms" element={<TermsPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}