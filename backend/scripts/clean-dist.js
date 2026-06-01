const fs = require('fs');
const path = require('path');

const workspace = path.resolve(__dirname, '..');
const distPath = path.join(workspace, 'dist');

if (!fs.existsSync(distPath)) {
  process.exit(0);
}

const resolvedDist = path.resolve(distPath);
if (!resolvedDist.startsWith(workspace + path.sep)) {
  throw new Error(`Refusing to remove path outside workspace: ${resolvedDist}`);
}

let lastError;
for (let attempt = 1; attempt <= 5; attempt += 1) {
  try {
    fs.rmSync(resolvedDist, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    lastError = undefined;
    break;
  } catch (error) {
    lastError = error;
  }
}

if (lastError) {
  throw lastError;
}
