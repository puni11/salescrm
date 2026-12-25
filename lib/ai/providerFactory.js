
import { createOpenAIClient } from "./providers/openai";
import { createGeminiClient } from "./providers/gemini";
import { createOpenRouterClient } from "./providers/openrouter";

export function createAIClient(provider, apiKey) {
  switch (provider) {
    case "openai":
      return createOpenAIClient(apiKey);

    case "gemini":
      return createGeminiClient(apiKey);

    case "openrouter":
      return createOpenRouterClient(apiKey);

    default:
      throw new Error(`Unsupported AI provider: ${provider}`);
  }
}
