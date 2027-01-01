import { useState } from 'react';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import { placeValues } from './branch-form.js';

// Copies nothing by itself: that address may be private, so the vendor asks for it and checks
// it before saving (decision 156).
export default function FillFromApplication({ api, onFill }) {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [failures, setFailures] = useState(0);
  const [failed, setFailed] = useState(false);

  async function fill() {
    setWorking(true);
    setFailed(false);
    setMessage('Getting your business address…');
    const result = await api.get('/vendor/application');
    setWorking(false);
    const business = result.ok ? result.data.application?.business : null;
    if (!business) {
      setMessage('');
      setFailed(true);
      setFailures((n) => n + 1);
      return;
    }
    onFill(placeValues(business.businessAddress, business.gps));
    setMessage('The address and map location are filled in. Check them before you save.');
  }

  return (
    <div className="field">
      <p id="fill-note" className="field__hint">
        You can start with the business address and map location from your application. Customers will
        see a branch’s address when public store pages open, so do not use a private address.
      </p>
      <Button variant="secondary" busy={working} onClick={fill} aria-describedby="fill-note">
        Fill in from my application
      </Button>
      <div role="status">{message && <p>{message}</p>}</div>
      {failed && (
        <Alert key={failures} variant="error">
          We could not get your business address. Try again, or type the address instead.
        </Alert>
      )}
    </div>
  );
}
