// Archived v3.1.0 replacement campaign with frozen pins. Not part of a normal release.
// Preload in a fresh action process. Observe the actual Undici client; never log
// headers, paths, bodies, environment variables or raw transport errors.
const {subscribe} = require('node:diagnostics_channel');
const fs = require('node:fs/promises');
const {writeFileSync} = require('node:fs');
const {syncBuiltinESMExports} = require('node:module');

// Error codes, classes and fixed origin labels only. Never messages, URLs or causes' text.
const CODE = /^(UND_ERR_[A-Z_]{1,40}|E[A-Z]{2,20})$/;
function classify(error) {
  const codes = [];
  for (let e = error, depth = 0; e && typeof e === 'object' && depth < 4; e = e.cause, depth++) {
    if (typeof e.code === 'string' && CODE.test(e.code) && !codes.includes(e.code)) codes.push(e.code);
  }
  const name = typeof error?.name === 'string' && /^[A-Za-z]{1,40}Error$/.test(error.name) ? error.name : 'Other';
  return {name, codes};
}
const ORIGINS = {'api.github.com': 'api', 'uploads.github.com': 'uploads'};
const rounded = ms => ms === null || ms === undefined ? null : Math.round(ms);

// Bound both origins together, including DELETEs. Finish the wave before
// pausing; subtract only idle time with a nonempty queue and zero active I/O.
function pace(dispatch, now = () => performance.now(), delay = setTimeout) {
  const queue = [];
  let writes = 0, timer, blocked = false;
  const stats = {idleMs: 0, pauses: 0, pending: 0, inflight: 0};
  // Release time of the current wave, separate from the scored stats.
  const wave = {at: now()};
  function release() {
    if (blocked) {
      for (const [, handler] of queue.splice(0)) handler.onError(new Error('provider throttled'));
      stats.pending = 0;
      return;
    }
    if (stats.inflight || timer || !queue.length) return;
    const start = now();
    timer = delay(() => {
      stats.idleMs += now() - start;
      stats.pauses++;
      timer = undefined;
      writes = 0;
      wave.at = now();
      while (writes < 64 && queue.length) {
        stats.pending--;
        send(...queue.shift());
      }
    }, 61000);
  }
  function send(options, handler) {
    if (blocked) {
      handler.onError(new Error('provider throttled'));
      return false;
    }
    if (options.method !== 'GET' && options.method !== 'HEAD') {
      if (writes >= 64) {
        queue.push([options, handler]);
        stats.pending++;
        release();
        return false;
      }
      writes++;
    }
    return dispatch(options, handler);
  }
  return {send, stats, wave, start() { stats.inflight++; }, finish(status) {
    if (status === 403 || status === 429) blocked = true;
    stats.inflight--;
    release();
  }};
}

function monitor() {
  const latencies = {upload: [], delete: [], other: []};
  const responses = {};
  function count(request, status) {
    const kind = request.method === 'DELETE' ? 'delete' :
      request.method === 'POST' && /\/releases\/\d+\/assets\?/.test(request.path) ? 'upload' : 'other';
    const key = `${kind}:${status}`;
    responses[key] = (responses[key] ?? 0) + 1;
  }
  const active = new Map();
  // Per-request transport lifecycle and per-socket reuse; only numbers and labels leave the process.
  const lifecycle = new WeakMap(), sockets = new WeakMap(), transports = [], connections = {};
  let socketIds = 0;
  let peakActive = 0, opened = 0, openAtExit = 0, peakOpenFiles = 0, first24Ms;
  let gate, failures = 0;
  const open = fs.open;
  fs.open = async (path, ...args) => {
    const file = await open(path, ...args);
    if (typeof path === 'string' && /(^|\/)payload\//.test(path)) {
      opened++;
      peakOpenFiles = Math.max(peakOpenFiles, ++openAtExit);
      file.once('close', () => openAtExit--);
    }
    return file;
  };
  syncBuiltinESMExports();
  subscribe('undici:request:create', ({request}) => {
    // The initial release discovery GET initializes the bundle's dispatcher.
    if (!gate) {
      const agent = globalThis[Symbol.for('undici.globalDispatcher.1')];
      if (!agent || request.method !== 'GET') throw new Error('unexpected initial transport');
      gate = pace(agent.dispatch.bind(agent));
      agent.dispatch = gate.send;
    }
    gate.start();
    active.set(request, performance.now());
    peakActive = Math.max(peakActive, active.size);
  });
  subscribe('undici:client:connected', ({connectParams, socket}) => {
    const origin = ORIGINS[connectParams?.hostname] ?? 'other';
    connections[origin] = (connections[origin] ?? 0) + 1;
    sockets.set(socket, {id: ++socketIds, uses: 0, idleSince: undefined, origin});
  });
  subscribe('undici:client:sendHeaders', ({request, socket}) => {
    const now = performance.now();
    const state = sockets.get(socket) ?? {id: ++socketIds, uses: 0, idleSince: undefined, origin: 'unknown'};
    sockets.set(socket, state);
    lifecycle.set(request, {socket: state, socketId: state.id, socketUses: state.uses, origin: state.origin,
      socketIdleMs: state.idleSince === undefined ? null : now - state.idleSince, sentAt: now});
    state.uses++;
    state.idleSince = undefined;
  });
  subscribe('undici:request:bodySent', ({request}) => {
    const item = lifecycle.get(request);
    if (item) item.bodySentAt = performance.now();
  });
  subscribe('undici:request:trailers', ({request}) => {
    const item = lifecycle.get(request);
    if (item) item.socket.idleSince = performance.now();
  });
  subscribe('undici:request:headers', ({request, response}) => {
    count(request, response.statusCode);
    const elapsed = performance.now() - active.get(request);
    const upload = request.method === 'POST' && /\/releases\/\d+\/assets\?/.test(request.path);
    const kind = upload && response.statusCode === 201 ? 'upload' : request.method === 'DELETE' ? 'delete' : 'other';
    latencies[kind].push(elapsed);
    if (latencies.upload.length === 24 && first24Ms === undefined) first24Ms = performance.now() - gate.stats.idleMs;
    if (response.statusCode === 403 || response.statusCode === 429 || response.statusCode >= 500) failures++;
    active.delete(request);
    gate.finish(response.statusCode);
  });
  subscribe('undici:request:error', ({request, error}) => {
    count(request, 'transport');
    failures++;
    const now = performance.now(), item = lifecycle.get(request), start = active.get(request);
    const kind = request.method === 'DELETE' ? 'delete' :
      request.method === 'POST' && /\/releases\/\d+\/assets\?/.test(request.path) ? 'upload' : 'other';
    if (transports.length < 8) transports.push({kind, ...classify(error), origin: item?.origin ?? 'unsent',
      headersSent: Boolean(item), bodySent: item?.bodySentAt !== undefined,
      elapsedMs: rounded(start === undefined ? null : now - start),
      afterBodyMs: rounded(item?.bodySentAt === undefined ? null : now - item.bodySentAt),
      wave: gate?.stats.pauses ?? 0, sinceWaveMs: rounded(gate ? now - gate.wave.at : null),
      socketId: item?.socketId ?? null, socketUses: item?.socketUses ?? null, socketIdleMs: rounded(item?.socketIdleMs),
      inflight: gate?.stats.inflight ?? 0});
    if (active.delete(request)) gate.finish(0);
  });
  process.once('exit', () => {
    const usage = process.resourceUsage();
    writeFileSync(process.env.LIVE105_TRACE, JSON.stringify({latencies, responses, opened, peakOpenFiles, openAtExit,
      first24Ms, peakActive, failures, peakRssKiB: usage.maxRSS, cpuMs: (usage.userCPUTime + usage.systemCPUTime) / 1000,
      requests: Object.values(latencies).flat().length, transports, connections, sockets: socketIds,
      ...gate?.stats}), {flag:'wx'});
  });
}
if (process.env.LIVE105_TRACE) monitor();
module.exports = {pace, classify};
