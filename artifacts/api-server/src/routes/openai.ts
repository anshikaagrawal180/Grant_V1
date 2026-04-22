import { Router } from "express";

const router = Router();

const OPENAI_API_KEY = process.env["OPENAI_API_KEY"];

router.post("/embeddings", async (req, res) => {
  if (!OPENAI_API_KEY) {
    res.status(500).json({ error: { message: "OPENAI_API_KEY is not configured on the server." } });
    return;
  }
  try {
    const response = await fetch("https://api.openai.com/v1/embeddings", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(req.body),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    res.status(500).json({ error: { message: "Failed to reach OpenAI embeddings API." } });
  }
});

router.post("/chat", async (req, res) => {
  if (!OPENAI_API_KEY) {
    res.status(500).json({ error: { message: "OPENAI_API_KEY is not configured on the server." } });
    return;
  }
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(req.body),
    });
    const data = await response.json();
    res.status(response.status).json(data);
  } catch (err) {
    res.status(500).json({ error: { message: "Failed to reach OpenAI chat API." } });
  }
});

export default router;
