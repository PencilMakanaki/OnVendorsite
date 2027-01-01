import { useState } from 'react';
import { Link } from 'react-router';
import { splitServerError } from '../../features/account/form-helpers.js';
import { useUnsavedWarning } from '../../hooks/useUnsavedWarning.js';
import DocumentKind from './DocumentKind.jsx';
import SectionFrame from './SectionFrame.jsx';
import { DOCUMENTS_PATH, fileProblem, loadDocuments, requiredProgress } from './documents.js';
import { LIST_PATH } from './sections.js';

const NO_OUTCOME = { count: 0, uploads: 0, error: '', note: '', focus: null };
const LOST = ['NETWORK', 'TIMEOUT'];
const CLOSED = ['NOT_EDITABLE', 'NO_APPLICATION'];

function DocumentManager({ api, initial, onClosed, onUnsure }) {
  const [listing, setListing] = useState(initial);
  const [outcomes, setOutcomes] = useState({});
  // { kind, text } while something is being sent. Only one thing at a time.
  const [working, setWorking] = useState(null);
  useUnsavedWarning(working?.uploading === true);

  const filesOf = (kind, from = listing) => from.documents.filter((file) => file.kind === kind);

  function finish(kind, { error = '', note = '', focus = null, uploaded = false }) {
    setWorking(null);
    setOutcomes((current) => {
      const last = current[kind] ?? NO_OUTCOME;
      return {
        ...current,
        [kind]: {
          count: last.count + 1,
          uploads: last.uploads + (uploaded ? 1 : 0),
          error,
          note,
          focus,
        },
      };
    });
  }

  function finishUpload(rule, next) {
    setListing(next);
    const full = rule.max > 1 && filesOf(rule.kind, next).length >= rule.max;
    // The Upload button goes away when no more files fit, so focus must not go with it.
    finish(rule.kind, { note: 'File uploaded.', uploaded: true, focus: full ? 'heading' : null });
    return true;
  }

  // Returns true when the file was stored.
  async function upload(rule, file) {
    const { kind } = rule;
    setWorking({ kind, text: 'Checking the file…' });
    const problem = await fileProblem(file, rule);
    if (problem) {
      finish(kind, { error: problem, focus: 'input' });
      return false;
    }

    setWorking({ kind, text: 'Uploading… This can take up to 2 minutes.', uploading: true });
    const before = new Set(filesOf(kind).map(({ id }) => id));
    const result = await api.upload(`${DOCUMENTS_PATH}/${kind}`, file);
    if (result.ok) return finishUpload(rule, result.data);
    if (CLOSED.includes(result.error?.code)) {
      onClosed();
      return false;
    }

    // The list may be out of date, and after a lost connection the file may have been stored
    // without our hearing of it. So look before anyone tries again (decision 151).
    const latest = await loadDocuments(api);
    const lost = LOST.includes(result.error?.code);
    if (latest.ok) {
      if (lost && filesOf(kind, latest.data).some(({ id }) => !before.has(id))) {
        return finishUpload(rule, latest.data);
      }
      setListing(latest.data);
    } else if (lost) {
      onUnsure();
      return false;
    }
    finish(kind, {
      error: lost
        ? 'The connection was lost or too slow, and the file was not stored. Try again, or choose a smaller file.'
        : splitServerError(result.error, []).general,
      focus: 'input',
    });
    return false;
  }

  async function remove({ kind }, { id }) {
    setWorking({ kind, text: 'Removing…' });
    const result = await api.post(`${DOCUMENTS_PATH}/${id}/remove`, {});
    if (CLOSED.includes(result.error?.code)) {
      onClosed();
      return;
    }

    const latest = result.ok ? result : await loadDocuments(api);
    if (!latest.ok && LOST.includes(result.error?.code)) {
      onUnsure();
      return;
    }
    if (latest.ok) setListing(latest.data);
    const gone = latest.ok && !latest.data.documents.some((file) => file.id === id);
    finish(
      kind,
      gone
        ? { note: 'File removed.', focus: 'heading' }
        : { error: splitServerError(result.error, []).general, focus: 'heading' }
    );
  }

  return (
    <>
      <p>{requiredProgress(listing)}.</p>
      <p>
        Each file is stored as soon as you upload it. We do not keep its name, and you cannot open it
        here afterwards. Word documents and HEIC phone photos are not accepted.
      </p>
      {listing.requirements.map((rule) => (
        <DocumentKind
          key={rule.kind}
          rule={rule}
          files={filesOf(rule.kind)}
          busy={working !== null}
          progress={working?.kind === rule.kind ? working.text : ''}
          outcome={outcomes[rule.kind] ?? NO_OUTCOME}
          onUpload={(file) => upload(rule, file)}
          onRemove={(file) => remove(rule, file)}
        />
      ))}
      <p>
        <Link to={LIST_PATH}>Finish and go back to your application</Link>
      </p>
    </>
  );
}

export default function DocumentsPage({ api }) {
  return (
    <SectionFrame api={api} section="documents" loadExtra={loadDocuments}>
      {({ extra, close, startOver }) => (
        <DocumentManager api={api} initial={extra} onClosed={close} onUnsure={startOver} />
      )}
    </SectionFrame>
  );
}
