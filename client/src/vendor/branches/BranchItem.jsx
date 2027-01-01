import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import Button from '../../components/Button.jsx';
import { branchPath } from './branch-form.js';
import { describeHours } from './hours.js';

// The buttons for one branch. Closing asks first, and focus goes to the question, and back
// to the button if the person keeps the branch open. After a change the page moves focus.
function BranchActions({ branch, otherOpen, busy, onAction }) {
  const [asking, setAsking] = useState(false);
  const questionRef = useRef(null);
  const closeRef = useRef(null);
  const keptOpen = useRef(false);

  useEffect(() => {
    if (asking) questionRef.current?.focus();
    else if (keptOpen.current) closeRef.current?.querySelector('button')?.focus();
    keptOpen.current = false;
  }, [asking]);

  const which = <span className="visually-hidden">{branch.name}</span>;

  if (asking) {
    return (
      <>
        <p ref={questionRef} tabIndex={-1}>
          Close {branch.name}? It stays in your list, and you can reopen it at any time.
        </p>
        <div className="form-actions">
          <Button
            busy={busy}
            onClick={async () => {
              // After a failure the question stays, so it can be tried again.
              if (await onAction('close')) setAsking(false);
            }}
          >
            Close branch {which}
          </Button>
          <Button
            variant="secondary"
            busy={busy}
            onClick={() => {
              keptOpen.current = true;
              setAsking(false);
            }}
          >
            Keep it open {which}
          </Button>
        </div>
      </>
    );
  }

  const open = branch.status === 'open';
  return (
    <>
      {branch.main && otherOpen && (
        <p>To close this branch, first make another open branch the main one.</p>
      )}
      <div className="form-actions">
        <Link to={branchPath(branch.id)}>Edit {which}</Link>
        {open && !branch.main && (
          <Button variant="secondary" busy={busy} onClick={() => onAction('make-main')}>
            Make main branch {which}
          </Button>
        )}
        {open && !(branch.main && otherOpen) && (
          <div ref={closeRef}>
            <Button variant="secondary" busy={busy} onClick={() => setAsking(true)}>
              Close… {which}
            </Button>
          </div>
        )}
        {!open && (
          <Button variant="secondary" busy={busy} onClick={() => onAction('reopen')}>
            Reopen {which}
          </Button>
        )}
      </div>
    </>
  );
}

export const branchHeadingId = (id) => `branch-${id}`;

export default function BranchItem({ branch, canEdit, ...actions }) {
  const { address, location } = branch;
  return (
    <li>
      <h2 id={branchHeadingId(branch.id)} tabIndex={-1}>
        {branch.name}
      </h2>
      <dl className="fact-list">
        <dt>Status</dt>
        <dd>
          {branch.status === 'open' ? 'Open for business' : 'Closed'}
          {branch.main && ', main branch'}
        </dd>
        <dt>Checked by our team</dt>
        <dd>{branch.checkStatus === 'checked' ? 'Yes' : 'Not checked'}</dd>
        <dt>Address</dt>
        <dd>
          {address.line1}, {address.city}, {address.state}
        </dd>
        <dt>Map location</dt>
        <dd>
          Latitude {location.latitude}, longitude {location.longitude}
        </dd>
        <dt>Phone number</dt>
        <dd>{branch.phone}</dd>
        {branch.email && (
          <>
            <dt>Email address</dt>
            <dd>{branch.email}</dd>
          </>
        )}
        <dt>Opening hours</dt>
        {describeHours(branch.hours).map(({ days, text }) => (
          <dd key={days}>
            {days}: {text}
          </dd>
        ))}
      </dl>
      {canEdit && <BranchActions branch={branch} {...actions} />}
    </li>
  );
}
