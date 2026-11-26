// Development only: prints emails to the terminal instead of sending them.
export function createConsoleEmailProvider() {
  return {
    name: 'console',
    async send(message) {
      console.log('--- EMAIL (console provider, development only) ---');
      console.log(`To: ${message.to}`);
      console.log(`Subject: ${message.subject}`);
      console.log(message.text);
      console.log('--- END EMAIL ---');
    },
  };
}