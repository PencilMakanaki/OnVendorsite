import { useEffect, useRef, useState } from 'react';
import Alert from '../../components/Alert.jsx';
import Button from '../../components/Button.jsx';
import ErrorSummary from '../../components/ErrorSummary.jsx';
import TextField from '../../components/TextField.jsx';
import { splitServerError, toSummary } from '../../features/account/form-helpers.js';
import { useUnsavedWarning } from '../../hooks/useUnsavedWarning.js';
import { MAX_FILE_BYTES, acceptFor, fileProblem, formatNames, formatSize } from '../application/documents.js';
import { CLOSED, MAX_DESCRIPTION, PICTURE_RULE, descriptionProblem, uploadPicture } from './media.js';

const FIELDS = ['picture-file', 'description'];

// "onAdded" gets the stored picture. "onReload" is for when the page can no longer be sure what
// is stored, or when the store can no longer be changed.
export default function UploadPicture({ api, data, onAdded, onReload }) {
  const [file, setFile] = useState(null);
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState({});
  const [general, setGeneral] = useState('');
  const [focusSignal, setFocusSignal] = useState(0);
  const [progress, setProgress] = useState('');
  const [note, setNote] = useState('');
  const [uploads, setUploads] = useState(0);
  const headingRef = useRef(null);
  const busy = progress !== '';
  const full = data.media.length >= data.limit;
  useUnsavedWarning(busy);

  // The form goes away when the library is full, so focus must not go with it.
  useEffect(() => {
    if (full && uploads > 0) headingRef.current?.focus();
  }, [full, uploads]);

  function showProblems(found, message = '') {
    setProgress('');
    setErrors(found);
    setGeneral(message);
    setFocusSignal((n) => n + 1);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setGeneral('');
    setNote('');
    setProgress('Checking the picture…');

    const found = {};
    const problem = await fileProblem(file, PICTURE_RULE);
    if (problem) found['picture-file'] = problem;
    const wording = descriptionProblem(description);
    if (wording) found.description = wording;
    if (Object.keys(found).length > 0) {
      showProblems(found);
      return;
    }

    setErrors({});
    setProgress('Uploading… This can take up to 2 minutes.');
    const { picture, unsure, error } = await uploadPicture(api, {
      file,
      description,
      media: data.media,
    });
    if (picture) {
      setProgress('');
      setNote('Success: the picture is in your library.');
      setFile(null);
      setDescription('');
      setUploads((n) => n + 1);
      onAdded(picture);
    } else if (unsure || CLOSED.includes(error.code)) {
      onReload();
    } else {
      const split = splitServerError(error, FIELDS);
      showProblems(split.fields, split.general);
    }
  }

  const fileError = errors['picture-file'];
  return (
    <section aria-labelledby="add-heading">
      <h2 id="add-heading" ref={headingRef} tabIndex={-1}>
        Add a picture
      </h2>
      <ErrorSummary errors={toSummary(errors, FIELDS)} focusSignal={focusSignal} />
      {general && (
        <Alert key={focusSignal} variant="error">
          {general}
        </Alert>
      )}
      {full ? (
        <p>Your library is full. Delete a picture you do not use to make room.</p>
      ) : (
        <>
          <p>
            Shop pictures are public: anyone who has the web address of a picture can open it. We
            remove hidden details, such as the place where a photo was taken.
          </p>
          <form noValidate onSubmit={handleSubmit}>
            <div className={fileError ? 'field field--error' : 'field'}>
              <label htmlFor="picture-file" className="field__label">
                Choose a picture
              </label>
              <p id="picture-file-hint" className="field__hint">
                {formatNames(PICTURE_RULE)}, up to {formatSize(MAX_FILE_BYTES)}. Each side at least
                200 pixels.
              </p>
              {fileError && (
                <p id="picture-file-error" className="field__error">
                  <span className="visually-hidden">Error:</span> {fileError}
                </p>
              )}
              <input
                // A new key after each success empties the box.
                key={uploads}
                id="picture-file"
                type="file"
                className="field__input"
                accept={acceptFor(PICTURE_RULE)}
                onChange={(event) => setFile(event.target.files[0] ?? null)}
                aria-invalid={fileError ? 'true' : undefined}
                aria-describedby={fileError ? 'picture-file-hint picture-file-error' : 'picture-file-hint'}
              />
            </div>
            <TextField
              id="description"
              label="Describe the picture"
              hint={`For example: Red leather shoe, side view. Customers who cannot see the picture will hear this. Up to ${MAX_DESCRIPTION} characters.`}
              error={errors.description}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              autoComplete="off"
            />
            <div className="form-actions">
              <Button type="submit" busy={busy}>
                Upload picture
              </Button>
            </div>
          </form>
        </>
      )}
      {/* Always present, so screen readers announce what changes inside it. */}
      <div role="status">{(progress || note) && <p>{progress || note}</p>}</div>
    </section>
  );
}
