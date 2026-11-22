import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/global.css';

function AgentApp() {
  return (
    <main>
      <h1>OnVendorsite Agent Portal</h1>
      <p>This is the agent verification portal.</p>
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AgentApp />
  </StrictMode>
);