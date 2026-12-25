// Diagnostic runs only: never introduce directory scans into the timed samples.
const fs = require('node:fs');
const folder = process.platform === 'darwin' ? '/dev/fd' : '/proc/self/fd';
let peak = 0, samples = 0;
function observe() {
  // Includes sockets, pipes, runtime descriptors and potentially the directory itself.
  const opened = fs.readdirSync(folder).filter(fd => /^\d+$/.test(fd)).length;
  peak = Math.max(peak, opened);
  samples++;
}
observe();
setInterval(observe, 3).unref();
process.once('exit', () => fs.writeSync(5, JSON.stringify({sampledProcessFDs:peak, samples})));
