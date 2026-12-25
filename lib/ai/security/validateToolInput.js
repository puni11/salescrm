const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;

export class AIToolValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "AIToolValidationError";
    this.status = 400;
  }
}

export function validateToolInput({
  input,
  required = [],
  allowed = [],
  objectIdFields = [],
}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new AIToolValidationError(
      "Tool input must be an object"
    );
  }

  // Reject unexpected properties.
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) {
      throw new AIToolValidationError(
        `Unexpected input field: ${key}`
      );
    }
  }

  // Check required properties.
  for (const key of required) {
    if (
      input[key] === undefined ||
      input[key] === null ||
      input[key] === ""
    ) {
      throw new AIToolValidationError(
        `Missing required field: ${key}`
      );
    }
  }

  // Validate MongoDB ObjectId fields.
  for (const key of objectIdFields) {
    if (input[key] === undefined || input[key] === null) {
      continue;
    }

    if (
      typeof input[key] !== "string" ||
      !OBJECT_ID_REGEX.test(input[key])
    ) {
      throw new AIToolValidationError(
        `Invalid ID supplied for: ${key}`
      );
    }
  }

  return input;
}