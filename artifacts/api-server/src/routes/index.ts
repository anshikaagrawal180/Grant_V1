import { Router, type IRouter } from "express";
import healthRouter from "./health";
import openaiRouter from "./openai";
import grantsRouter from "./grants";
import grantsGovRouter from "./grants-gov";
import applicationsRouter from "./applications";
import { loadSeedKnowledgeBase } from "../lib/rag/knowledge-base";

loadSeedKnowledgeBase();

const router: IRouter = Router();

router.use(healthRouter);
router.use("/openai", openaiRouter);
router.use("/grants", grantsRouter);
router.use("/grants-gov", grantsGovRouter);
router.use("/applications", applicationsRouter);

export default router;
