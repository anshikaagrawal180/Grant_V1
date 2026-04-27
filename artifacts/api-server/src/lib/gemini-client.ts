import { GoogleGenAI } from "@google/genai";

let _client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (_client) return _client;

  const baseURL = process.env["AI_INTEGRATIONS_GEMINI_BASE_URL"];
  const apiKey = process.env["AI_INTEGRATIONS_GEMINI_API_KEY"];

  if (!baseURL || !apiKey) {
    throw new Error(
      "Gemini integration not configured. AI_INTEGRATIONS_GEMINI_BASE_URL and AI_INTEGRATIONS_GEMINI_API_KEY must be set.",
    );
  }

  _client = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion: "", baseUrl: baseURL },
  });
  return _client;
}

/**
 * Generate a text response from Gemini given a system prompt and user message.
 * Returns the text content of the first candidate.
 */
export async function generateText(
  systemInstruction: string,
  userPrompt: string,
  model = "gemini-2.5-flash",
): Promise<string> {
  const ai = getClient();
  const response = await ai.models.generateContent({
    model,
    contents: [{ role: "user", parts: [{ text: userPrompt }] }],
    config: {
      systemInstruction,
      maxOutputTokens: 8192,
    },
  });
  return response.text ?? "";
}
