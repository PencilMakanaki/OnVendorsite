import { useState } from 'react';
import { useNavigate } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import { splitServerError } from '../../features/account/form-helpers.js';
import { LIST_PATH } from './sections.js';

export default function StartApplication({ api, again }) {
  const navigate = useNavigate();
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState({ count: 0, message: '' });

  async function start() {
    setStarting(true);
    const result = await api.post('/vendor/application', {});
    setStarting(false);

    // Already started (perhaps in another tab) or already approved: the next page shows it.
    if (result.ok || ['APPLICATION_EXISTS', 'ALREADY_APPROVED'].includes(result.error?.code)) {
      navigate(LIST_PATH);
      return;
    }
    const { general } = splitServerError(result.error, []);
    setProblem(({ count }) => ({ count: count + 1, message: general }));
  }

  return (
    <>
      {problem.message && (
        <Alert key={problem.count} variant="error">
          {problem.message}
        </Alert>
      )}
      <Button busy={starting} onClick={start}>
        {again ? 'Start a new application' : 'Start your application'}
      </Button>
    </>
  );
}
