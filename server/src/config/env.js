const DEFAULT_PORT = 4000;

function readPort() {
  const raw = process.env.PORT;
  if (raw === undefined || raw === '') return DEFAULT_PORT;

  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value "${raw}". Use a whole number from 1 to 65535.`);
  }
  return port;
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: readPort(),
};