import { useCallback, useEffect, useState } from 'react';
import { formatWait } from '../pages/storefront/form-helpers.js';

// Counts down once a second. The spoken announcement changes only at the start and
// at 30, 10 and 0 seconds, not every second (decision 67).
export function useCountdown() {
  const [seconds, setSeconds] = useState(0);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    if (seconds <= 0) return undefined;
    const timer = setTimeout(() => {
      const next = seconds - 1;
      setSeconds(next);
      if (next === 0) setAnnouncement('You can try again now.');
      else if (next === 30 || next === 10) {
        setAnnouncement(`You can try again in ${next} seconds.`);
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [seconds]);

  const start = useCallback((length) => {
    setSeconds(length);
    setAnnouncement(`You can try again in ${formatWait(length)}.`);
  }, []);

  return { seconds, announcement, start };
}