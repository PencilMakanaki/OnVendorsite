import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import Button from '../../components/Button.jsx';
import Checkbox from '../../components/Checkbox.jsx';
import TextField from '../../components/TextField.jsx';
import { MEDIA_PATH, filterMedia, loadMedia, pictureUrl } from '../media/media.js';
import { LIMITS, movePhoto } from './product-form.js';

const itemId = (id) => `photo-${id}`;

function ChosenPhoto({ picture, position, count, onMove, onRemove }) {
  const which = <span className="visually-hidden">{picture.description}</span>;
  return (
    <li>
      <p id={itemId(picture.id)} tabIndex={-1}>
        <strong>{position === 0 ? 'Main photo' : `Photo ${position + 1}`}:</strong>{' '}
        {picture.description}
      </p>
      <img src={pictureUrl(picture.urls.small)} alt="" loading="lazy" />
      <div className="form-actions">
        {position > 0 && (
          <Button variant="secondary" onClick={() => onMove(0)}>
            Make main {which}
          </Button>
        )}
        {position > 1 && (
          <Button variant="secondary" onClick={() => onMove(position - 1)}>
            Move earlier {which}
          </Button>
        )}
        {position < count - 1 && (
          <Button variant="secondary" onClick={() => onMove(position + 1)}>
            Move later {which}
          </Button>
        )}
        <Button variant="secondary" onClick={onRemove}>
          Take out {which}
        </Button>
      </div>
    </li>
  );
}

// The photos of a product, chosen from the library and put in order with buttons. "onChange" gets
// the new list of ids.
export default function PhotoFields({ api, media, photoIds, confirmed, errors, onChange, onConfirm, onMedia }) {
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const focusNext = useRef('');
  const byId = new Map(media.map((picture) => [picture.id, picture]));
  const chosen = photoIds.map((id) => byId.get(id)).filter(Boolean);
  const offered = filterMedia(media, { search, use: '' }).filter(({ source }) => source === 'upload');
  const errorId = errors.photoIds ? 'photoIds-error' : undefined;

  // A moved photo changes its buttons, and one taken out loses them, so focus is put back.
  useEffect(() => {
    if (!focusNext.current) return;
    document.getElementById(focusNext.current)?.focus();
    focusNext.current = '';
  }, [photoIds]);

  // Other photos take the tick away from the box below (withPhotos), so that is said too.
  const again = confirmed ? ' Confirm the photos again below.' : '';

  function move({ id, description }, position) {
    onChange(movePhoto(photoIds, id, position));
    focusNext.current = itemId(id);
    setMessage(
      position === 0
        ? `${description} is now the main photo.`
        : `${description} is now photo ${position + 1} of ${photoIds.length}.`
    );
  }

  function takeOut({ id, description }) {
    onChange(photoIds.filter((item) => item !== id));
    setMessage(`${description} is taken out.${again}`);
  }

  function toggle(picture, wanted) {
    if (!wanted) {
      takeOut(picture);
    } else if (photoIds.length >= LIMITS.photos) {
      setMessage(`You have chosen ${LIMITS.photos} photos, which is the most. Take one out first.`);
    } else {
      onChange([...photoIds, picture.id]);
      setMessage(`${picture.description} is photo ${photoIds.length + 1}.${again}`);
    }
  }

  async function refresh() {
    setLoading(true);
    setMessage('');
    const result = await loadMedia(api);
    setLoading(false);
    if (!result.ok) {
      setMessage('We could not load your pictures. Please try again.');
      return;
    }
    const latest = result.data.media;
    onMedia(latest);
    const left = photoIds.filter((id) => latest.some((picture) => picture.id === id));
    if (left.length < photoIds.length) onChange(left);
    setMessage(
      `Your library has ${latest.length} ${latest.length === 1 ? 'picture' : 'pictures'}.` +
        (left.length < photoIds.length ? ' A photo you had chosen was deleted there.' + again : '')
    );
  }

  return (
    <>
      <h2 id="photoIds" tabIndex={-1} aria-describedby={errorId}>
        Photos
      </h2>
      {errors.photoIds && (
        <p id={errorId} className="field__error">
          <span className="visually-hidden">Error:</span> {errors.photoIds}
        </p>
      )}
      <p>Choose up to {LIMITS.photos} photos of the real item. Customers see the main photo first.</p>
      {chosen.length === 0 ? (
        <p>You have not chosen a photo yet.</p>
      ) : (
        <ol className="product-photos">
          {chosen.map((picture, position) => (
            <ChosenPhoto
              key={picture.id}
              picture={picture}
              position={position}
              count={chosen.length}
              onMove={(next) => move(picture, next)}
              onRemove={() => {
                focusNext.current = 'photoIds';
                takeOut(picture);
              }}
            />
          ))}
        </ol>
      )}
      <p role="status">{message}</p>

      {media.length > 0 && (
        <TextField
          id="photo-search"
          label="Search your library"
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          // Enter would otherwise save the whole product.
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
          autoComplete="off"
          aria-required={undefined}
        />
      )}
      <fieldset className="field-group">
        <legend className="field__label">Pictures in your library</legend>
        <p role="status">
          {media.length === 0
            ? 'Your library is empty.'
            : `Showing ${offered.length} of ${media.length} pictures.`}
        </p>
        <div className="picture-choices picture-choices--many">
          {offered.map((picture) => (
            <label key={picture.id} className="picture-choices__item">
              <input
                type="checkbox"
                checked={photoIds.includes(picture.id)}
                onChange={(event) => toggle(picture, event.target.checked)}
              />
              <img src={pictureUrl(picture.urls.small)} alt="" loading="lazy" />
              <span>{picture.description}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p>
        To add a picture, save your product, then <Link to={MEDIA_PATH}>open your picture library</Link>.
        If you add one in another tab, load the list again here.
      </p>
      <div className="form-actions">
        <Button variant="secondary" busy={loading} onClick={refresh}>
          Load my pictures again
        </Button>
      </div>
      <Checkbox
        id="photosConfirmed"
        label="These photos show the real item I am selling"
        error={errors.photosConfirmed}
        checked={confirmed}
        onChange={(event) => onConfirm(event.target.checked)}
      />
    </>
  );
}
