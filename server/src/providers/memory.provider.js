
// Tests only: keeps emails in a list so tests can read them.
export function createMemoryEmailProvider() {
  const sent = [];
  return {
    name: 'memory',
    sent,
    async send(message) {
      sent.push({ ...message, sentAt: new Date() });
    },
    clear() {
      sent.length = 0;
    },
  };
}
