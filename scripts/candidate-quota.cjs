const {setTimeout: delay} = require('node:timers/promises');

// A low balance must stop the suite before any worker reserves a tag.
module.exports = async function checkQuota(github, wait = delay, now = Date.now) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const {data} = await github.request('GET /rate_limit');
    const {remaining, reset} = data.resources.core;
    if (!Number.isSafeInteger(remaining) || !Number.isSafeInteger(reset)) {
      throw new Error('Cannot verify installation REST quota');
    }
    const when = new Date(reset * 1000).toISOString();
    console.log(`REST requests remaining: ${remaining}; reset ${when}`);
    if (remaining >= 400) return;
    const ms = (reset + 5) * 1000 - now();
    if (attempt || ms <= 0 || ms > 900000) {
      throw new Error(`Insufficient API budget for the candidate and cleanup; dispatch after ${when}`);
    }
    await wait(ms);
  }
};
