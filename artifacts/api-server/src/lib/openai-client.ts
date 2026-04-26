import OpenAI from "openai";

let _client: OpenAI | null = null;

function getOpenAIClient(): OpenAI {
  if (_client) return _client;

  // Prefer a directly-supplied key (sk-...) with the real OpenAI endpoint.
  const directKey = process.env["OPENAI_API_KEY"];
  if (directKey) {
    _client = new OpenAI({ apiKey: directKey });
    return _client;
  }

  // Fall back to the Replit AI integration proxy if it is configured.
  const baseURL = process.env["AI_INTEGRATIONS_OPENAI_BASE_URL"];
  const integrationKey = process.env["AI_INTEGRATIONS_OPENAI_API_KEY"];
  if (baseURL && integrationKey) {
    _client = new OpenAI({ baseURL, apiKey: integrationKey });
    return _client;
  }

  throw new Error(
    "No OpenAI credentials found. Add your OPENAI_API_KEY as a secret in the Replit Secrets panel.",
  );
}

export const openai: Pick<OpenAI, "chat" | "embeddings"> = {
  get chat() {
    return getOpenAIClient().chat;
  },
  get embeddings() {
    return getOpenAIClient().embeddings;
  },
};
