import { Route, Routes } from 'react-router';
import { AuthProvider } from '../context/AuthContext.jsx';
import { vendorApi } from '../services/vendor-api.js';
import { RedirectIfSignedIn, RequireSignedIn } from '../components/RouteGuards.jsx';
import LoginPage from '../features/account/LoginPage.jsx';
import MfaStepPage from '../features/account/MfaStepPage.jsx';
import AccountPage from '../features/account/AccountPage.jsx';
import SecurityPage from '../features/account/SecurityPage.jsx';
import RegisterPage from '../features/account/RegisterPage.jsx';
import VerifyEmailPage from '../features/account/VerifyEmailPage.jsx';
import ForgotPasswordPage from '../features/account/ForgotPasswordPage.jsx';
import ResetPasswordPage from '../features/account/ResetPasswordPage.jsx';
import TermsPage from '../features/legal/TermsPage.jsx';
import PrivacyPage from '../features/legal/PrivacyPage.jsx';
import NotFoundPage from '../pages/storefront/NotFoundPage.jsx';
import VendorLayout from './VendorLayout.jsx';
import VendorHomePage from './VendorHomePage.jsx';
import ApplicationPage from './application/ApplicationPage.jsx';
import BankPage from './application/BankPage.jsx';
import BusinessPage from './application/BusinessPage.jsx';
import DocumentsPage from './application/DocumentsPage.jsx';
import GuarantorsPage from './application/GuarantorsPage.jsx';
import PersonalPage from './application/PersonalPage.jsx';
import SendPage from './application/SendPage.jsx';
import WithdrawPage from './application/WithdrawPage.jsx';
import BranchFormPage from './branches/BranchFormPage.jsx';
import BranchesPage from './branches/BranchesPage.jsx';
import MediaPage from './media/MediaPage.jsx';
import ProductFormPage from './products/ProductFormPage.jsx';
import ProductsPage from './products/ProductsPage.jsx';
import StorePage from './store/StorePage.jsx';

// Vendors land on the page with their application status (decision 146).
const HOME = '/';

const signedOutOnly = (page) => <RedirectIfSignedIn to={HOME}>{page}</RedirectIfSignedIn>;
const signedInOnly = (page) => <RequireSignedIn>{page}</RequireSignedIn>;

// "api" can be replaced in tests, so they never touch the real server.
export default function VendorApp({ api = vendorApi }) {
  return (
    <AuthProvider api={api}>
      <Routes>
        <Route element={<VendorLayout />}>
          <Route index element={<VendorHomePage api={api} />} />
          <Route
            path="login"
            element={signedOutOnly(<LoginPage api={api} afterLoginPath={HOME} />)}
          />
          <Route path="login/verify" element={<MfaStepPage api={api} afterLoginPath={HOME} />} />
          <Route
            path="register"
            element={signedOutOnly(
              <RegisterPage
                api={api}
                registerPath="/vendor/register"
                title="Create your vendor account"
                documentTitle="Create vendor account"
              />
            )}
          />
          <Route path="verify-email" element={<VerifyEmailPage api={api} />} />
          <Route path="forgot-password" element={signedOutOnly(<ForgotPasswordPage api={api} />)} />
          <Route path="reset-password" element={signedOutOnly(<ResetPasswordPage api={api} />)} />
          <Route path="account" element={signedInOnly(<AccountPage />)} />
          <Route path="account/security" element={signedInOnly(<SecurityPage api={api} />)} />
          <Route path="application" element={signedInOnly(<ApplicationPage api={api} />)} />
          <Route path="application/personal" element={signedInOnly(<PersonalPage api={api} />)} />
          <Route path="application/business" element={signedInOnly(<BusinessPage api={api} />)} />
          <Route path="application/bank" element={signedInOnly(<BankPage api={api} />)} />
          <Route
            path="application/guarantors"
            element={signedInOnly(<GuarantorsPage api={api} />)}
          />
          <Route path="application/documents" element={signedInOnly(<DocumentsPage api={api} />)} />
          <Route path="application/send" element={signedInOnly(<SendPage api={api} />)} />
          <Route path="application/withdraw" element={signedInOnly(<WithdrawPage api={api} />)} />
          <Route path="store" element={signedInOnly(<StorePage api={api} />)} />
          <Route path="store/branches" element={signedInOnly(<BranchesPage api={api} />)} />
          <Route path="store/branches/new" element={signedInOnly(<BranchFormPage api={api} />)} />
          <Route
            path="store/branches/:branchId"
            element={signedInOnly(<BranchFormPage api={api} />)}
          />
          <Route path="store/media" element={signedInOnly(<MediaPage api={api} />)} />
          <Route path="store/products" element={signedInOnly(<ProductsPage api={api} />)} />
          <Route path="store/products/new" element={signedInOnly(<ProductFormPage api={api} />)} />
          <Route
            path="store/products/:productId"
            element={signedInOnly(<ProductFormPage api={api} />)}
          />
          <Route path="terms" element={<TermsPage />} />
          <Route path="privacy" element={<PrivacyPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
