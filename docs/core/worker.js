import { repair, checkGuard } from './repair.js';
import { scan } from './history.js';

self.onmessage = ({ data }) => {
  try {
    const start = performance.now();
    if (data.type === 'check') {
      self.postMessage({ result: checkGuard(data.code, data.seed) });
    } else if (data.type === 'experiment') {
      // A user-authored rule can test the learner, never feed the ledger.
      self.postMessage({ result: repair({ seed: data.seed, code: data.code }) });
    } else if (data.type === 'run') {
      const result = repair({ seed: data.seed, maxAttempts: 5 });
      const rows = result.accepted ? scan(result.patch) : [];
      self.postMessage({
        result: { repair: result, rows, elapsedMs: performance.now() - start },
      });
    } else throw new Error('Unknown worker task.');
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
