
import OpenAI from "openai";

export function createOpenAIClient(apiKey) {
  if (!apiKey) {
    throw new Error("OpenAI API key is required");
  }

  return new OpenAI({
    apiKey,
  });
}
