import { messageFor } from './application-status.js';

export default function TeamMessage({ application }) {
  const message = messageFor(application);
  if (!message) return null;
  return (
    <>
      <h3>Message from our team</h3>
      <p className="long-message">{message}</p>
    </>
  );
}
