// backend/routes/aiRoutes.js
import express from "express";
import { chatWithRepo } from "../Controllers/aiController.js";

const router = express.Router();

// POST /api/ai/chat
router.post("/chat", chatWithRepo);

export default router;