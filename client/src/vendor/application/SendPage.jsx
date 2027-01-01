import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import { splitServerError } from '../../features/account/form-helpers.js';
import ProblemList from './ProblemList.jsx';
import SectionFrame from './SectionFrame.jsx';
import { LIST_PATH } from './sections.js';
import { changeStatus } from './status-action.js';

// With no application there is nothing to check, and the page says so itself.
async function loadChecks(api) {
  const result = await api.get('/vendor/application/checks');
  return result.error?.code === 'NO_APPLICATION' ? { ok: true, data: null } : result;
}

function SendForm({ api, initial, onChanged }) {
  const navigate = useNavigate();
  const [problems, setProblems] = useState(initial.problems);
  const [refused, setRefused] = useState(0);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState({ count: 0, message: '' });
  const headingRef = useRef(null);

  // The Send button has just gone away, so focus goes to what replaced it.
  useEffect(() => {
    if (refused > 0) headingRef.current?.focus();
  }, [refused]);

  async function send() {
    setSending(true);
    setFailure((current) => ({ ...current, message: '' }));
    const { done, unsure, error } = await changeStatus(
      api,
      '/vendor/application/submit',
      'awaiting_assignment'
    );
    setSending(false);

    if (done) {
      navigate(LIST_PATH, { state: { done: 'sent' } });
    } else if (unsure || ['NOT_EDITABLE', 'NO_APPLICATION'].includes(error.code)) {
      onChanged();
    } else if (error.code === 'APPLICATION_INCOMPLETE') {
      setProblems(error.problems);
      setRefused((n) => n + 1);
    } else {
      const { general } = splitServerError(error, []);
      setFailure(({ count }) => ({ count: count + 1, message: general }));
    }
  }

  if (problems.length > 0) {
    return (
      <>
        <h2 ref={headingRef} tabIndex={-1}>
          {refused > 0 ? 'Not sent: some things need attention' : 'Some things need attention'}
        </h2>
        <p>
          {problems.length === 1 ? 'There is 1 thing' : `There are ${problems.length} things`} to put
          right before you can send. Each one links to the place to do it. Save there, then come back
          to this page.
        </p>
        <ProblemList problems={problems} />
      </>
    );
  }

  return (
    <>
      <h2>Everything is ready</h2>
      <p>
        Our team will review your application. The review can include contacting your guarantors and
        visiting your business.
      </p>
      <p>
        You cannot change the application while it is being reviewed. You can withdraw it until an
        agent has been assigned.
      </p>
      {failure.message && (
        <Alert key={failure.count} variant="error">
          {failure.message}
        </Alert>
      )}
      <Button busy={sending} onClick={send}>
        Send application
      </Button>
      <p role="status" className="visually-hidden">
        {sending ? 'Sending…' : ''}
      </p>
    </>
  );
}

export default function SendPage({ api }) {
  return (
    <SectionFrame api={api} title="Check and send" loadExtra={loadChecks}>
      {({ extra, startOver }) => <SendForm api={api} initial={extra} onChanged={startOver} />}
    </SectionFrame>
  );
}
