
import OpenAI from "openai";

export function createOpenRouterClient(apiKey) {
  if (!apiKey) {
    throw new Error("OpenRouter API key is required");
  }

  return new OpenAI({
    apiKey,
    baseURL: "https://openrouter.ai/api/v1",
  });
}
