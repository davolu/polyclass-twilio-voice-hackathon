import { loadConfig, missingLiveEnv } from "./config.js";
import { loadRepoEnv } from "./dotenv.js";
import { logEvent } from "./log.js";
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
logEvent("listening", {
  port: running.port,
  mode: config.mode,
  llm: config.llmProvider,
  publicBase: config.publicBaseUrl,
});
