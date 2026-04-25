import { Router } from "express";
import { openai } from "../lib/openai-client";

const router = Router();

router.post("/embeddings", async (req, res) => {
  try {
    const { input, model = "text-embedding-3-small", ...rest } = req.body;
    const response = await openai.embeddings.create({ input, model, ...rest });
    res.json(response);
  } catch (err: any) {
    res.status(500).json({ error: { message: err?.message ?? "Failed to generate embeddings." } });
  }
});

router.post("/chat", async (req, res) => {
  try {
    const { model = "gpt-4o-mini", messages, ...rest } = req.body;
    const completion = await openai.chat.completions.create({ model, messages, ...rest });
    res.json(completion);
  } catch (err: any) {
    res.status(500).json({ error: { message: err?.message ?? "Failed to generate chat completion." } });
  }
});

export default router;
