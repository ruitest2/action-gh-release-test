// No raw paths, payloads or headers. First negative response headers and
// completion of the response body are deliberately different observations.
const {subscribe} = require('node:diagnostics_channel');
const {writeSync} = require('node:fs');
const start = new Map();
let header, body, signalRequest, last, afterHeader=0, afterBody=0, peak=0;
let started=0, peakDelete=0, deletes=0, peakUpload=0, uploads=0;
subscribe('undici:request:create', ({request}) => {
  const type = request.method === 'DELETE' ? 'delete' : request.method === 'POST' && request.path.includes('/assets?') ? 'upload' : null;
  if (!type) return;
  if (type === 'delete') {
    started++;
    if (header !== undefined) afterHeader++;
    if (body !== undefined) afterBody++;
    peakDelete=Math.max(peakDelete,++deletes);
  } else peakUpload=Math.max(peakUpload,++uploads);
  start.set(request,type);
  peak=Math.max(peak,start.size);
});
subscribe('undici:request:headers', ({request,response}) => {
  if (start.has(request) && response.statusCode >= 400 && header === undefined) {
    signalRequest=request;
    header=performance.now();
  }
});
function end({request}) {
  const type=start.get(request);
  if(!type) return;
  start.delete(request);
  if (type==='delete') deletes--;
  else uploads--;
  last=performance.now();
  if(request===signalRequest) body=last;
}
subscribe('undici:request:trailers',end);
subscribe('undici:request:error',end);
process.once('exit',()=>writeSync(4,JSON.stringify({started,afterHeader,afterBody,peak,peakDelete,peakUpload,
  unfinished:start.size, headerMs:header, bodyMs:body, drainMs:header===undefined?null:last-header,
  exitAfterHeadersMs:header===undefined?null:performance.now()-header})));
