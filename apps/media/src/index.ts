import { loadConfig, missingLiveEnv } from "./config.js";
import { loadRepoEnv } from "./dotenv.js";
import { startServer } from "./server.js";

loadRepoEnv();
const config = loadConfig();

if (config.mode === "live") {
  const missing = missingLiveEnv(config);
  if (missing.length > 0) {
    console.error(`Polyclass media is in live mode and is missing: ${missing.join(", ")}`);
    process.exit(1);
  }
}

const running = await startServer(config);
console.log(`Polyclass media listening on :${running.port} (${config.mode})`);
