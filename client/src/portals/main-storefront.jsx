import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/global.css';

function StorefrontApp() {
  return (
    <main>
      <h1>OnVendorsite Storefront</h1>
      <p>This is the customer storefront portal.</p>
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StorefrontApp />
  </StrictMode>
);