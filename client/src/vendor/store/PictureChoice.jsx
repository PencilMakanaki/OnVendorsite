import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import SelectField from '../../components/SelectField.jsx';
import { splitServerError } from '../../features/account/form-helpers.js';
import { CLOSED, MEDIA_PATH, loadMedia, pictureUrl } from '../media/media.js';

const POSITION_OPTIONS = [
  { value: 'top', label: 'Top' },
  { value: 'middle', label: 'Middle' },
  { value: 'bottom', label: 'Bottom' },
];

function Current({ kind, picture }) {
  if (!picture) return <p>You have not chosen a {kind} yet.</p>;
  return (
    <img
      className={`shop-${kind}${kind === 'banner' ? ` shop-banner--${picture.position}` : ''}`}
      src={pictureUrl(picture.urls.medium)}
      alt={`Your ${kind}: ${picture.description}`}
    />
  );
}

// The library as a list of radio buttons, so it works the same with a keyboard, a mouse and a
// screen reader.
function Chooser({ kind, media, current, busy, onUse, onCancel }) {
  const [chosen, setChosen] = useState(current?.id ?? '');
  const [position, setPosition] = useState(current?.position ?? 'middle');
  const [missing, setMissing] = useState(false);
  const groupRef = useRef(null);

  useEffect(() => {
    groupRef.current?.focus();
  }, []);

  function handleSubmit(event) {
    event.preventDefault();
    setMissing(!chosen);
    if (chosen) onUse(kind === 'banner' ? { mediaId: chosen, position } : { mediaId: chosen });
    else groupRef.current?.querySelector('input')?.focus();
  }

  if (media.length === 0) {
    return (
      <>
        <p ref={groupRef} tabIndex={-1}>
          Your library is empty. <Link to={MEDIA_PATH}>Add a picture to your library</Link> first,
          then come back here.
        </p>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </>
    );
  }

  const errorId = missing ? `${kind}-choice-error` : undefined;
  return (
    <form noValidate onSubmit={handleSubmit}>
      <fieldset ref={groupRef} tabIndex={-1} className="field-group" aria-describedby={errorId}>
        <legend className="field__label">Choose a picture for your {kind}</legend>
        {missing && (
          <p id={errorId} role="alert" className="field__error">
            <span className="visually-hidden">Error:</span> Choose a picture first
          </p>
        )}
        <div className="picture-choices">
          {media.map((picture) => (
            <label key={picture.id} className="picture-choices__item">
              <input
                type="radio"
                name={`${kind}-choice`}
                value={picture.id}
                checked={chosen === picture.id}
                onChange={() => setChosen(picture.id)}
              />
              <img src={pictureUrl(picture.urls.small)} alt="" loading="lazy" />
              <span>{picture.description}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {kind === 'banner' && (
        <SelectField
          id="banner-position"
          label="Which part to keep"
          hint="A banner is wide and low, so the top or bottom of a taller picture is cut off."
          options={POSITION_OPTIONS}
          emptyLabel={null}
          value={position}
          onChange={(event) => setPosition(event.target.value)}
        />
      )}
      <div className="form-actions">
        <Button type="submit" busy={busy}>
          Use as {kind}
        </Button>
        <Button variant="secondary" busy={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// The logo or the banner ("kind"). It saves at once, apart from the texts on the same page.
export default function PictureChoice({ api, kind, title, note, initial, onClosed }) {
  const [picture, setPicture] = useState(initial);
  // The library while choosing, otherwise null.
  const [library, setLibrary] = useState(null);
  const [progress, setProgress] = useState('');
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState({ count: 0, text: '' });
  const headingRef = useRef(null);
  const busy = progress !== '';

  function begin(text) {
    setProgress(text);
    setMessage('');
    setProblem((current) => ({ ...current, text: '' }));
  }
  function fail(text) {
    setProgress('');
    setProblem(({ count }) => ({ count: count + 1, text }));
  }
  function finish(text = '') {
    setLibrary(null);
    setProgress('');
    setMessage(text);
    headingRef.current?.focus();
  }

  async function open() {
    begin('Loading your pictures…');
    const result = await loadMedia(api);
    if (!result.ok) {
      fail('We could not load your pictures. Please try again.');
      return;
    }
    setProgress('');
    setLibrary(result.data.media);
  }

  async function save(choice) {
    begin('Saving…');
    const result = await api.post(`/vendor/store/${kind}`, choice);
    if (result.ok) {
      setPicture(result.data.store[kind]);
      finish(`Success: your ${kind} is ${choice.mediaId ? 'saved' : 'removed'}.`);
      return;
    }
    if (CLOSED.includes(result.error?.code)) {
      onClosed();
      return;
    }
    if (result.error?.code === 'PICTURE_NOT_FOUND') {
      const latest = await loadMedia(api);
      if (latest.ok) setLibrary(latest.data.media);
    }
    fail(splitServerError(result.error, []).general);
  }

  return (
    <section aria-labelledby={`${kind}-heading`}>
      <h2 id={`${kind}-heading`} ref={headingRef} tabIndex={-1}>
        {title}
      </h2>
      <p>{note}</p>
      <Current kind={kind} picture={picture} />
      <div role="status">{(progress || message) && <p>{progress || message}</p>}</div>
      {problem.text && (
        <Alert key={problem.count} variant="error">
          {problem.text}
        </Alert>
      )}
      {library ? (
        <Chooser
          kind={kind}
          media={library}
          current={picture}
          busy={busy}
          onUse={save}
          onCancel={() => finish()}
        />
      ) : (
        <div className="form-actions">
          <Button variant="secondary" busy={busy} onClick={open}>
            {picture ? 'Change' : 'Choose'} {kind}
          </Button>
          {picture && (
            <Button
              variant="secondary"
              busy={busy}
              onClick={() => save({ mediaId: null })}
            >
              Remove {kind}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
