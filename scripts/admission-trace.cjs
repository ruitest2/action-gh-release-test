// Observe the real client, not the time the provider wrote to its socket. No
// request paths, credentials, headers or bodies cross the diagnostic pipe.
const { subscribe } = require('node:diagnostics_channel');
const { writeSync } = require('node:fs');
const uploads = new Map();
const emit = event => writeSync(3, `${event}\n`);

subscribe('undici:request:create', ({ request }) => {
  if (String(request.origin) !== process.env.GITHUB_API_URL) process.exit(2);
  if (request.method === 'DELETE') emit('delete');
  if (request.method === 'POST' && request.path.includes('/assets?')) {
    uploads.set(request, undefined);
    emit('upload');
  }
});
subscribe('undici:request:headers', ({ request, response }) => {
  if (!uploads.has(request)) return;
  uploads.set(request, response.statusCode);
  if (response.statusCode >= 400) emit(`headers:${response.statusCode}`);
});
subscribe('undici:request:trailers', ({ request }) => {
  const status = uploads.get(request);
  if (uploads.delete(request)) emit(`body:${status}`);
});
subscribe('undici:request:error', ({ request }) => {
  if (uploads.delete(request)) emit('lost');
});
