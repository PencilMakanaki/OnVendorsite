import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import Button from '../../components/Button.jsx';
import TextField from '../../components/TextField.jsx';
import { formatSize, formatTime } from '../application/documents.js';
import { STORE_PATH } from '../store/store-form.js';
import { descriptionProblem, describeUses, howToFree, pictureUrl } from './media.js';

// One picture. "mode" is '' , 'editing' or 'asking', and focus follows it: to the box or the
// question, and back to the button that was pressed.
export default function MediaItem({ picture, canEdit, busy, onDescribe, onRemove }) {
  const [mode, setMode] = useState('');
  const [text, setText] = useState(picture.description);
  const [error, setError] = useState('');
  const boxId = `description-${picture.id}`;
  const questionRef = useRef(null);
  const actionsRef = useRef(null);
  const lastMode = useRef('');

  useEffect(() => {
    if (mode === 'editing') document.getElementById(boxId)?.focus();
    else if (mode === 'asking') questionRef.current?.focus();
    else if (lastMode.current) {
      actionsRef.current?.querySelector(`[data-opens="${lastMode.current}"]`)?.focus();
    }
    lastMode.current = mode;
  }, [mode, boxId]);

  const which = <span className="visually-hidden">{picture.description}</span>;
  const uses = describeUses(picture);
  const free = howToFree(picture);
  // It may have come into use, in another tab, after the question was asked.
  const view = mode === 'asking' && uses ? '' : mode;

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    const problem = descriptionProblem(text);
    setError(problem);
    if (problem) document.getElementById(boxId)?.focus();
    else if (await onDescribe(text.trim())) setMode('');
  }

  return (
    <li>
      <h3>{picture.description}</h3>
      {/* The heading already says what it shows, so it is not read out twice. */}
      <img
        className="media-list__picture"
        src={pictureUrl(picture.urls.small)}
        alt=""
        width={picture.width}
        height={picture.height}
        loading="lazy"
      />
      <dl className="fact-list">
        <dt>Size</dt>
        <dd>
          {picture.width} by {picture.height} pixels, {formatSize(picture.bytes)}
        </dd>
        <dt>Added</dt>
        <dd>{formatTime(picture.uploadedAt)}</dd>
        <dt>Source</dt>
        <dd>{picture.source === 'upload' ? 'Uploaded by you' : picture.source}</dd>
        <dt>Used as</dt>
        <dd>{uses ? uses[0].toUpperCase() + uses.slice(1) : 'Not used'}</dd>
      </dl>
      {canEdit && view === 'editing' && (
        <form noValidate onSubmit={save}>
          <TextField
            id={boxId}
            label="New description"
            error={error}
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoComplete="off"
          />
          <div className="form-actions">
            <Button type="submit" busy={busy}>
              Save description
            </Button>
            <Button
              variant="secondary"
              busy={busy}
              onClick={() => {
                setText(picture.description);
                setError('');
                setMode('');
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
      {canEdit && view === 'asking' && (
        <>
          <p ref={questionRef} tabIndex={-1}>
            Delete this picture? You cannot undo it. {which}
          </p>
          <div className="form-actions">
            <Button busy={busy} onClick={onRemove}>
              Delete {which}
            </Button>
            <Button variant="secondary" busy={busy} onClick={() => setMode('')}>
              Keep {which}
            </Button>
          </div>
        </>
      )}
      {canEdit && view === '' && (
        <div ref={actionsRef}>
          {uses && (
            <p>
              To delete this picture, first{' '}
              {free.shop && <Link to={STORE_PATH}>choose another picture for {free.shop}</Link>}
              {free.shop && free.product && ' and '}
              {free.product && 'take it out of every product that uses it'}.
            </p>
          )}
          <div className="form-actions">
            <Button variant="secondary" busy={busy} data-opens="editing" onClick={() => setMode('editing')}>
              Edit description {which}
            </Button>
            {!uses && (
              <Button variant="secondary" busy={busy} data-opens="asking" onClick={() => setMode('asking')}>
                Delete… {which}
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
