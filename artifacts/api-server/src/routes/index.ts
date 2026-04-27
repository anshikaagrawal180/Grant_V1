import { Router, type IRouter } from "express";
import healthRouter from "./health";
import openaiRouter from "./openai";
import grantsRouter from "./grants";
import grantsGovRouter from "./grants-gov";
import applicationsRouter from "./applications";
import reviewerRouter from "./reviewer";
import notificationsRouter from "./notifications";
import { loadSeedKnowledgeBase } from "../lib/rag/knowledge-base";
import { loadPdfDocuments } from "../lib/pdf-loader";

loadSeedKnowledgeBase();

loadPdfDocuments().catch((err) => {
  console.error("[startup] Failed to load PDF documents into RAG store:", err);
});

const router: IRouter = Router();

router.use(healthRouter);
router.use("/openai", openaiRouter);
router.use("/grants", grantsRouter);
router.use("/grants-gov", grantsGovRouter);
router.use("/applications", applicationsRouter);
router.use("/reviewer", reviewerRouter);
router.use("/notifications", notificationsRouter);

export default router;
