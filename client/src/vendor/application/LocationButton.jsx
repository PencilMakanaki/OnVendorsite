import { useState } from 'react';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';

const PROBLEMS = {
  1: 'Your browser did not allow us to use your location. You can type the numbers instead.',
  3: 'Finding your location took too long. Try again, or type the numbers instead.',
};
const UNAVAILABLE = 'We could not find your location. Try again, or type the numbers instead.';

// Asks for the location only when the button is pressed, and saves nothing by itself.
export default function LocationButton({ onLocation }) {
  const [finding, setFinding] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState({ count: 0, text: '' });

  if (!navigator.geolocation) return null;

  function find() {
    setFinding(true);
    setMessage('Finding your location…');
    setProblem((current) => ({ ...current, text: '' }));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setFinding(false);
        setMessage(
          `Location filled in, accurate to about ${Math.ceil(coords.accuracy)} metres. Save the page to keep it.`
        );
        // Six decimal places is about 10 centimetres.
        onLocation(String(Number(coords.latitude.toFixed(6))), String(Number(coords.longitude.toFixed(6))));
      },
      (error) => {
        setFinding(false);
        setMessage('');
        setProblem(({ count }) => ({ count: count + 1, text: PROBLEMS[error.code] ?? UNAVAILABLE }));
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }
    );
  }

  return (
    <div className="field">
      <p id="location-note" className="field__hint">
        The button takes where this device is now, which may not be where your shop is. Use it only
        when you are at the shop.
      </p>
      <Button variant="secondary" busy={finding} onClick={find} aria-describedby="location-note">
        Use my current location
      </Button>
      <div role="status">{message && <p>{message}</p>}</div>
      {problem.text && (
        <Alert key={problem.count} variant="error">
          {problem.text}
        </Alert>
      )}
    </div>
  );
}
