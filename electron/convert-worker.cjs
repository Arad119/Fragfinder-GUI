// Worker thread: parses one analyzer export so the main process stays responsive.
const { parentPort, workerData } = require("node:worker_threads");
const { convertFile } = require("./convert.cjs");

convertFile(workerData.jsonPath).then(
  (match) => parentPort.postMessage({ match }),
  (err) => parentPort.postMessage({ error: err instanceof Error ? err.message : String(err) }),
);
