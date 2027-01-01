import { useRef, useState } from 'react';
import Alert from '../../components/Alert.jsx';
import SelectField from '../../components/SelectField.jsx';
import TextField from '../../components/TextField.jsx';
import { splitServerError } from '../../features/account/form-helpers.js';
import MediaItem from './MediaItem.jsx';
import { CLOSED, LOST, MEDIA_API, USE_OPTIONS, filterMedia, loadMedia } from './media.js';

// The pictures themselves, with search, filter, describing and deleting. "onChange" gets the
// new list. "onReload" is for when the store can no longer be changed.
export default function MediaLibrary({ api, data, onChange, onReload }) {
  const { media, canEdit, limit } = data;
  const [filter, setFilter] = useState({ search: '', use: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [problem, setProblem] = useState({ count: 0, text: '' });
  const headingRef = useRef(null);
  const shown = filterMedia(media, filter);

  function begin() {
    setBusy(true);
    setMessage('');
    setProblem((current) => ({ ...current, text: '' }));
  }
  function fail(error) {
    setBusy(false);
    setProblem(({ count }) => ({ count: count + 1, text: splitServerError(error, []).general }));
  }

  // Returns true when it was saved.
  async function describe({ id }, description) {
    begin();
    const result = await api.post(`${MEDIA_API}/${id}`, { description });
    if (CLOSED.includes(result.error?.code)) {
      onReload();
      return false;
    }
    if (!result.ok) {
      fail(result.error);
      return false;
    }
    setBusy(false);
    setMessage('Success: the description is saved.');
    onChange(media.map((item) => (item.id === id ? result.data.picture : item)));
    return true;
  }

  async function remove({ id }) {
    begin();
    const result = await api.post(`${MEDIA_API}/${id}/remove`, {});
    if (CLOSED.includes(result.error?.code)) {
      onReload();
      return;
    }

    // After a lost connection, or when this list was out of date, the real list decides.
    let next = result.ok ? media.filter((item) => item.id !== id) : null;
    if (!next && [...LOST, 'PICTURE_NOT_FOUND', 'PICTURE_IN_USE'].includes(result.error?.code)) {
      const latest = await loadMedia(api);
      if (latest.ok) next = latest.data.media;
    }
    if (next) onChange(next);
    const left = next ? next.find((item) => item.id === id) : { usedAs: [] };
    if (left) {
      fail(result.error);
      // A picture in use loses its Delete button, so focus must not go with it.
      if (left.usedAs.length > 0) headingRef.current?.focus();
      return;
    }
    setBusy(false);
    setMessage('Success: the picture is deleted.');
    // The picture and its buttons have gone, so focus goes to the heading of the list.
    headingRef.current?.focus();
  }

  return (
    <section aria-labelledby="pictures-heading">
      <h2 id="pictures-heading" ref={headingRef} tabIndex={-1}>
        Your pictures
      </h2>
      <div role="status">{message && <p>{message}</p>}</div>
      {problem.text && (
        <Alert key={problem.count} variant="error">
          {problem.text}
        </Alert>
      )}
      {media.length > 0 && (
        <div role="search" aria-label="Your pictures">
          <TextField
            id="media-search"
            label="Search the descriptions"
            type="search"
            value={filter.search}
            onChange={(event) => setFilter({ ...filter, search: event.target.value })}
            autoComplete="off"
            aria-required={undefined}
          />
          <SelectField
            id="media-use"
            label="Show"
            options={USE_OPTIONS}
            emptyLabel="All pictures"
            value={filter.use}
            onChange={(event) => setFilter({ ...filter, use: event.target.value })}
            aria-required={undefined}
          />
        </div>
      )}
      <p role="status">
        {media.length === 0
          ? 'Your library is empty.'
          : `Showing ${shown.length} of ${media.length} pictures. Your library can hold ${limit}.`}
      </p>
      {shown.length > 0 && (
        <ul className="media-list">
          {shown.map((picture) => (
            <MediaItem
              key={picture.id}
              picture={picture}
              canEdit={canEdit}
              busy={busy}
              onDescribe={(description) => describe(picture, description)}
              onRemove={() => remove(picture)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
