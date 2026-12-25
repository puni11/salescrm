
import "server-only";

import { encryptApiKey, decryptApiKey } from "../security/encryption";
import { validateProviderConfig } from "./config";
import clientPromise from "@/lib/mongodb";

const COLLECTION_NAME = "ai_provider_settings";

async function getSettingsCollection() {
  const client = await clientPromise;
  const db = client.db("internal");

  return db.collection(COLLECTION_NAME);
}

// Get active AI configuration
export async function getActiveAIConfig() {
  const collection = await getSettingsCollection();

  const settings = await collection.findOne({
    _id: "active",
  });

  if (!settings || !settings.enabled) {
    return null;
  }

  return {
    provider: settings.provider,
    model: settings.model,
    apiKey: decryptApiKey(settings.encryptedApiKey),
  };
}

// Save active AI configuration
export async function saveActiveAIConfig({
  provider,
  apiKey,
  model,
}) {
  const validation = validateProviderConfig({
    provider,
    apiKey,
    model,
  });

  if (!validation.valid) {
    throw new Error(validation.errors.join(", "));
  }

  const collection = await getSettingsCollection();

  const encryptedApiKey = encryptApiKey(apiKey);

  await collection.updateOne(
    { _id: "active" },
    {
      $set: {
        provider,
        model,
        encryptedApiKey,
        enabled: true,
        updatedAt: new Date(),
      },
      $setOnInsert: {
        createdAt: new Date(),
      },
    },
    { upsert: true }
  );

  return {
    success: true,
    provider,
    model,
  };
}
