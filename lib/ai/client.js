
import "server-only";

import { createAIClient } from "./providerFactory";
import { getActiveAIConfig } from "./config/settings";

export async function getAIClient() {
  const config = await getActiveAIConfig();

  if (!config) {
    throw new Error("AI provider is not configured or enabled");
  }

  const client = createAIClient(
    config.provider,
    config.apiKey
  );

  return {
    client,
    provider: config.provider,
    model: config.model,
  };
}
