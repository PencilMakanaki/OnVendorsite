import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import App from '../App.jsx';
import { signedOutApi } from './fake-api.js';

// "entry" is a path, or { pathname, state } to arrive the way a navigation would.
export function renderApp({ entry, post, api = signedOutApi(post) }) {
  const user = userEvent.setup();
  const view = render(
    <MemoryRouter initialEntries={[entry]}>
      <App api={api} />
    </MemoryRouter>
  );
  return { user, api, ...view };
}