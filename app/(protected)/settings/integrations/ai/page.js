"use client";

import { Sparkles } from "lucide-react";
import { useEffect, useState } from "react";

const ENDPOINT = "/api/ai/admin/providers";

const PROVIDERS = {
  openai: {
    name: "OpenAI",
    keyUrl: "https://platform.openai.com/api-keys",
    modelsUrl: "https://platform.openai.com/docs/models",
    keyHint: "sk-...",
    modelHint: "Paste the model ID",
    keySteps: ["Sign in to the OpenAI platform.", "Open API keys and create a new secret key.", "Copy it right away. It is shown only once."],
    modelHelp: "Copy the exact ID from the models page, not the display name.",
  },
  gemini: {
    name: "Google Gemini",
    keyUrl: "https://aistudio.google.com/apikey",
    modelsUrl: "https://ai.google.dev/gemini-api/docs/models",
    keyHint: "Paste your Gemini API key",
    modelHint: "gemini-...",
    keySteps: ["Sign in to Google AI Studio.", "Choose Create API key.", "Copy the key."],
    modelHelp: "Copy the model code, which starts with “gemini-”.",
  },
  openrouter: {
    name: "OpenRouter",
    keyUrl: "https://openrouter.ai/keys",
    modelsUrl: "https://openrouter.ai/models",
    keyHint: "sk-or-...",
    modelHint: "provider/model-name",
    keySteps: ["Sign in to OpenRouter.", "Create a new key.", "Copy it right away."],
    modelHelp: "Include the provider prefix, in the form provider/model-name.",
  },
};

const field =
  "w-full rounded-md border border-[#e3e2e0] bg-white px-3 py-2 text-sm text-[#37352f] outline-none placeholder:text-[#a5a29a] focus:border-[#2383e2] focus:ring-2 focus:ring-[#2383e2]/20";
const link = "underline decoration-[#c9c7c2] underline-offset-2 hover:text-[#37352f]";

function Step({ number, title, done, htmlFor, children }) {
  return (
    <section className="flex gap-3 py-5">
      <span
        aria-hidden="true"
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded text-xs font-medium ${
          done ? "bg-[#dbeddb] text-[#1c3829]" : "bg-[#f1f1ef] text-[#787774]"
        }`}
      >
        {done ? "✓" : number}
      </span>
      <div className="min-w-0 flex-1">
        <label htmlFor={htmlFor} className="mb-2 block text-sm font-semibold">{title}</label>
        {children}
      </div>
    </section>
  );
}

export default function AISettingsPage() {
  const [provider, setProvider] = useState("openai");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [busy, setBusy] = useState("load");
  const [message, setMessage] = useState(null);
  const [saved, setSaved] = useState(null);

  const info = PROVIDERS[provider] ?? PROVIDERS.openai;

  async function loadSettings() {
    setBusy("load");
    setMessage(null);
    try {
      const response = await fetch(ENDPOINT);
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Unable to load settings");
      if (data.configured) {
        setProvider(data.provider);
        setModel(data.model);
        setSaved({ provider: data.provider, model: data.model });
      }
    } catch (error) {
      setMessage({ error: true, text: `${error.message}. Try reloading.` });
    } finally {
      setBusy("");
    }
  }

  useEffect(() => {
    loadSettings();
  }, []);

  async function saveSettings(e) {
    e.preventDefault();
    setBusy("save");
    setMessage(null);
    try {
      const response = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, apiKey: apiKey.trim(), model: model.trim() }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Unable to save settings");
      setSaved({ provider, model: model.trim() });
      setApiKey("");
      setMessage({ error: false, text: "Configuration saved." });
    } catch (error) {
      setMessage({ error: true, text: error.message });
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="min-h-full bg-white px-5 py-10 text-[#37352f] md:px-10">
      <div className="mx-auto max-w-2xl">
        <div aria-hidden="true" className="mb-3 text-5xl"><Sparkles /></div>
        <h1 className="text-3xl font-bold tracking-tight">AI Intelligence Settings</h1>
        <p className="mt-2 text-[#787774]">Connect the AI provider used across SalesCRM.</p>

        <dl className="mt-6 grid grid-cols-[7rem_1fr] gap-y-2 border-b border-[#ededec] pb-5 text-sm">
          <dt className="text-[#787774]">Status</dt>
          <dd>
            <span className={`rounded px-2 py-0.5 ${saved ? "bg-[#dbeddb] text-[#1c3829]" : "bg-[#f1f1ef]"}`}>
              {busy === "load" ? "Checking..." : saved ? "Configured" : "Not configured"}
            </span>
          </dd>
          {saved && (
            <>
              <dt className="text-[#787774]">Provider</dt>
              <dd>{PROVIDERS[saved.provider]?.name ?? saved.provider}</dd>
              <dt className="text-[#787774]">Model</dt>
              <dd className="break-all">{saved.model}</dd>
            </>
          )}
        </dl>

        <div className="mt-5 flex gap-3 rounded-md bg-[#f1f1ef] p-4 text-sm">
          <span aria-hidden="true">💡</span>
          <p>
            Setup has three steps: pick a provider, paste its API key, then enter a model ID. Keep your key private. API usage may be billed by the provider.
          </p>
        </div>

        <form onSubmit={saveSettings} className="mt-2 divide-y divide-[#ededec]">
          <Step number={1} title="Choose a provider" done={Boolean(provider)}>
            <div role="radiogroup" aria-label="AI provider" className="flex flex-wrap gap-2">
              {Object.entries(PROVIDERS).map(([id, p]) => (
                <label
                  key={id}
                  className={`cursor-pointer rounded-md border px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-[#2383e2] ${
                    provider === id ? "border-[#2383e2] bg-[#e7f3f8]" : "border-[#e3e2e0] hover:bg-[#f7f7f5]"
                  }`}
                >
                  <input
                    type="radio"
                    name="provider"
                    className="sr-only"
                    checked={provider === id}
                    onChange={() => {
                      setProvider(id);
                      setApiKey("");
                      setModel(saved?.provider === id ? saved.model : "");
                      setMessage(null);
                    }}
                  />
                  {p.name}
                </label>
              ))}
            </div>
          </Step>

          <Step number={2} title="Paste your API key" htmlFor="apiKey" done={Boolean(apiKey.trim())}>
            <input id="apiKey" type="password" required autoComplete="new-password" className={field}
              value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder={info.keyHint} />
            <p className="mt-2 text-xs text-[#787774]">
              Your API key is encrypted before being stored.{saved && " Enter a key again to make changes."}
            </p>
            <details className="mt-2 text-sm text-[#787774]">
              <summary className="cursor-pointer">How do I get a key?</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                {info.keySteps.map((s) => <li key={s}>{s}</li>)}
              </ol>
              <a className={`mt-2 inline-block ${link}`} href={info.keyUrl} target="_blank" rel="noreferrer">
                Open {info.name} keys page
              </a>
            </details>
          </Step>

          <Step number={3} title="Enter a model ID" htmlFor="model" done={Boolean(model.trim())}>
            <input id="model" type="text" required spellCheck={false} autoCapitalize="none" className={field}
              value={model} onChange={(e) => setModel(e.target.value)} placeholder={info.modelHint} />
            <p className="mt-2 text-xs text-[#787774]">
              {info.modelHelp}{" "}
              <a className={link} href={info.modelsUrl} target="_blank" rel="noreferrer">Browse models</a>
            </p>
          </Step>

          <div className="pt-5">
            {message && (
              <p role="status" className={`mb-4 rounded-md p-3 text-sm ${message.error ? "bg-[#fdebec] text-[#5d1715]" : "bg-[#edf3ec] text-[#1c3829]"}`}>
                {message.text}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={Boolean(busy)}
                className="rounded-md bg-[#2383e2] px-4 py-2 text-sm font-medium text-white hover:bg-[#1b6ec2] disabled:opacity-50">
                {busy === "save" ? "Saving..." : "Save configuration"}
              </button>
              <button type="button" onClick={loadSettings} disabled={Boolean(busy)}
                className="rounded-md px-4 py-2 text-sm text-[#787774] hover:bg-[#f1f1ef] disabled:opacity-50">
                Reload saved settings
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}