
import { GoogleGenAI } from "@google/genai";

export function createGeminiClient(apiKey) {
  if (!apiKey) {
    throw new Error("Gemini API key is required");
  }

  return new GoogleGenAI({
    apiKey,
  });
}
