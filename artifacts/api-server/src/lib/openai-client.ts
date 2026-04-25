import OpenAI from "openai";

let _client: OpenAI | null = null;

/**
 * Returns the OpenAI client, initializing it on first use.
 * Throws a clear error only when an AI feature is actually called,
 * so the server can start and serve non-AI routes (e.g. local grants)
 * even when the AI integration credentials are not yet configured.
 */
function getOpenAIClient(): OpenAI {
  if (_client) return _client;

  const baseURL = process.env["AI_INTEGRATIONS_OPENAI_BASE_URL"];
  const apiKey = process.env["AI_INTEGRATIONS_OPENAI_API_KEY"];

  if (!baseURL || !apiKey) {
    throw new Error(
      "AI_INTEGRATIONS_OPENAI_BASE_URL and AI_INTEGRATIONS_OPENAI_API_KEY must be set. " +
        "Enable the OpenAI AI integration in your Replit project to configure these automatically.",
    );
  }

  _client = new OpenAI({ baseURL, apiKey });
  return _client;
}

export const openai: Pick<OpenAI, "chat" | "embeddings"> = {
  get chat() {
    return getOpenAIClient().chat;
  },
  get embeddings() {
    return getOpenAIClient().embeddings;
  },
};
