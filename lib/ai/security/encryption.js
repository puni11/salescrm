
import "server-only";
import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";

function getEncryptionKey() {
  const secret = process.env.AI_ENCRYPTION_KEY;

  if (!secret || !/^[a-fA-F0-9]{64}$/.test(secret)) {
    throw new Error(
      "AI_ENCRYPTION_KEY must be a 64-character hexadecimal key"
    );
  }

  return Buffer.from(secret, "hex");
}

export function encryptApiKey(apiKey) {
  if (!apiKey || typeof apiKey !== "string") {
    throw new Error("Valid API key is required");
  }

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(apiKey, "utf8", "hex");
  encrypted += cipher.final("hex");

  const authTag = cipher.getAuthTag();

  return {
    iv: iv.toString("hex"),
    authTag: authTag.toString("hex"),
    encryptedData: encrypted,
  };
}

export function decryptApiKey(encryptedData) {
  const key = getEncryptionKey();

  const decipher = crypto.createDecipheriv(
    ALGORITHM,
    key,
    Buffer.from(encryptedData.iv, "hex")
  );

  decipher.setAuthTag(
    Buffer.from(encryptedData.authTag, "hex")
  );

  let decrypted = decipher.update(
    encryptedData.encryptedData,
    "hex",
    "utf8"
  );

  decrypted += decipher.final("utf8");

  return decrypted;
}
