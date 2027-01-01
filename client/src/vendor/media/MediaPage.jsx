import { useState } from 'react';
import { Link } from 'react-router';
import Page from '../../components/Page.jsx';
import { useLoad } from '../../hooks/useLoad.js';
import LoadProblem from '../application/LoadProblem.jsx';
import { STORE_PATH, SUSPENDED_TEXT } from '../store/store-form.js';
import MediaLibrary from './MediaLibrary.jsx';
import UploadPicture from './UploadPicture.jsx';
import { loadMedia } from './media.js';

function Library({ api, initial, onReload }) {
  const [media, setMedia] = useState(initial.media);
  const data = { ...initial, media };
  return (
    <>
      {data.canEdit ? (
        <UploadPicture
          api={api}
          data={data}
          onAdded={(picture) => setMedia((current) => [picture, ...current])}
          onReload={onReload}
        />
      ) : (
        <p>{SUSPENDED_TEXT}</p>
      )}
      <MediaLibrary api={api} data={data} onChange={setMedia} onReload={onReload} />
    </>
  );
}

export default function MediaPage({ api }) {
  const { loading, failure, recovered, data, reload } = useLoad(api, loadMedia);
  const loaded = !loading && failure === null;

  return (
    <Page title="Your picture library" documentTitle="Picture library" focusSignal={recovered}>
      <p>
        <Link to="/">Back to home</Link>
      </p>
      <p>
        Keep the pictures for your shop here. You can{' '}
        <Link to={STORE_PATH}>choose your logo and banner</Link> from them.
      </p>
      <div role="status">{loading && <p>Loading your pictures…</p>}</div>
      <LoadProblem failure={failure} loading={loading} onRetry={reload}>
        We could not load your pictures. Please try again.
      </LoadProblem>
      {loaded && <Library api={api} initial={data} onReload={reload} />}
    </Page>
  );
}
