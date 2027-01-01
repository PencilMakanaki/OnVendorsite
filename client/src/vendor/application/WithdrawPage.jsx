import { useState } from 'react';
import { useNavigate } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import { splitServerError } from '../../features/account/form-helpers.js';
import SectionFrame from './SectionFrame.jsx';
import { canWithdraw } from './application-status.js';
import { LIST_PATH } from './sections.js';
import { changeStatus } from './status-action.js';

const ENDED = {
  approved: 'This application has been approved, so it cannot be withdrawn.',
  rejected: 'This application was not approved, so there is nothing to withdraw.',
  withdrawn: 'You have already withdrawn this application.',
};
const whyNot = ({ status }) =>
  ENDED[status] ??
  'An agent has already been assigned, so this application can no longer be withdrawn here.';

function WithdrawForm({ api, onChanged }) {
  const navigate = useNavigate();
  const [working, setWorking] = useState(false);
  const [failure, setFailure] = useState({ count: 0, message: '' });

  async function withdraw() {
    setWorking(true);
    setFailure((current) => ({ ...current, message: '' }));
    const { done, unsure, error } = await changeStatus(
      api,
      '/vendor/application/withdraw',
      'withdrawn'
    );
    setWorking(false);

    if (done) {
      navigate(LIST_PATH, { state: { done: 'withdrawn' } });
    } else if (unsure || ['CANNOT_WITHDRAW', 'NO_APPLICATION'].includes(error.code)) {
      onChanged();
    } else {
      const { general } = splitServerError(error, []);
      setFailure(({ count }) => ({ count: count + 1, message: general }));
    }
  }

  return (
    <>
      <p>Withdrawing stops your application. You cannot undo it.</p>
      <p>
        You can start a new application afterwards, but it starts empty: you will have to type your
        details and upload your documents again. We keep the withdrawn application and its documents.
      </p>
      {failure.message && (
        <Alert key={failure.count} variant="error">
          {failure.message}
        </Alert>
      )}
      <div className="form-actions">
        <Button busy={working} onClick={withdraw}>
          Withdraw application
        </Button>
        <Button variant="secondary" busy={working} onClick={() => navigate(LIST_PATH)}>
          Keep my application
        </Button>
      </div>
      <p role="status" className="visually-hidden">
        {working ? 'Withdrawing…' : ''}
      </p>
    </>
  );
}

export default function WithdrawPage({ api }) {
  return (
    <SectionFrame
      api={api}
      title="Withdraw your application"
      allowed={canWithdraw}
      refusal={whyNot}
    >
      {({ startOver }) => <WithdrawForm api={api} onChanged={startOver} />}
    </SectionFrame>
  );
}
