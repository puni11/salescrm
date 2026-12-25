
const SUPPORTED_PROVIDERS = [
  "openai",
  "gemini",
  "openrouter",
];

export function validateProviderConfig({ provider, apiKey, model }) {
  const errors = [];

  if (!SUPPORTED_PROVIDERS.includes(provider)) {
    errors.push("Unsupported AI provider");
  }

  if (!apiKey || typeof apiKey !== "string") {
    errors.push("Valid API key is required");
  }

  if (!model || typeof model !== "string") {
    errors.push("Model name is required");
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
