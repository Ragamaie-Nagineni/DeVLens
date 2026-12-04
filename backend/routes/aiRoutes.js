// backend/routes/aiRoutes.js
import express from "express";
import { chatWithRepo, getAvailableModels } from "../Controllers/aiController.js";

const router = express.Router();

// GET /api/ai/models
router.get("/models", getAvailableModels);

// POST /api/ai/chat
router.post("/chat", chatWithRepo);

export default router;
