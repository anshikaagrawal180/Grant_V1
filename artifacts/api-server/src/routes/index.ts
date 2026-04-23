import { Router, type IRouter } from "express";
import healthRouter from "./health";
import openaiRouter from "./openai";
import grantsRouter from "./grants";
import { loadSeedKnowledgeBase } from "../lib/rag/knowledge-base";

loadSeedKnowledgeBase();

const router: IRouter = Router();

router.use(healthRouter);
router.use("/openai", openaiRouter);
router.use("/grants", grantsRouter);

export default router;
