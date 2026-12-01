// backend/Controllers/aiController.js
import dotenv from "dotenv";
// If you have graphService, you can import it:
// import { getRepositoryGraphService } from "../services/graphService.js";

dotenv.config();

// Helper to fetch or format repo structure
async function getRepoContext(repoId) {
  try {
    // If you have graphService or DB, query it here:
    // const graphData = await getRepositoryGraphService(repoId);
    
    // For now, if no specific DB record is returned, provide an intelligent summary:
    return `Repository: ${repoId || "DevLens"}
Core Files & Dependencies:
- backend/server.js (Entry point: initializes Express, mounts routes /api/auth, /api/repository, /api/graph, /api/ai)
- backend/routes/aiRoutes.js (Routes POST /chat to aiController)
- backend/Controllers/aiController.js (Handles LLM API communication & context injection)
- backend/services/fileWalker.js (Recursively scans files, filters node_modules, ignores non-code files)
- backend/services/graphBuilder.js (Builds AST using Babel, extracts functions, classes, and IMPORTS edges)
- backend/services/graphService.js (Stores and retrieves dependency graph in Neo4j)
- frontend/src/pages/AIChat/AIChat.jsx (React chat UI with model selector and dynamic repo dropdown)`;
  } catch (err) {
    return `Repository ID: ${repoId}`;
  }
}

export const chatWithRepo = async (req, res) => {
  try {
    const { messages, repoId } = req.body;
    const latestMessage = messages?.[messages.length - 1]?.content || "Explain this project architecture";
    const apiKey = process.env.GEMINI_API_KEY?.trim();

    if (!apiKey) {
      return res.status(500).json({ reply: "⚠️ GEMINI_API_KEY is missing in backend/.env" });
    }

    console.log(`\n🤖 [DevLens Gemini Call]`);
    console.log(`   Repo: ${repoId}`);
    console.log(`   Prompt: "${latestMessage}"`);

    // 1. Fetch Repository Context (AST / File Dependencies)
    const repoContext = await getRepoContext(repoId);

    // 2. Build the System + Context Prompt
    const systemAndContextPrompt = `You are DevLens AI, an expert developer intelligence and code architecture assistant.
You have direct access to the repository's AST analysis, file list, and dependency graph below:

=== REPOSITORY CONTEXT ===
${repoContext}
==========================

INSTRUCTIONS:
1. Answer the developer's question directly using the repository context above.
2. When mentioning files, functions, or modules, wrap them in backticks (e.g., \`backend/server.js\`).
3. Explain relationships, imports, and architectural flow clearly.
4. Format your answer with clean Markdown, bold text, and bullet points.

Developer's Question:
${latestMessage}`;

    // 3. Send to Gemini 3.5 Flash Lite
    const model = "gemini-3.5-flash-lite";
    console.log(`   ⏳ Connecting to Google (${model})...`);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: systemAndContextPrompt
              }
            ]
          }
        ]
      })
    });

    clearTimeout(timeoutId);
    console.log(`   📡 Google HTTP Status: ${response.status}`);

    const data = await response.json();

    if (!response.ok) {
      console.error("Google Error:", data);
      return res.status(response.status).json({
        reply: `Google API Error: ${data.error?.message || "Generation failed"}`
      });
    }

    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || "No reply generated.";
    console.log("   ✅ Gemini responded with repository context!");

    return res.status(200).json({ reply });

  } catch (error) {
    console.error("Server Error:", error.message);
    return res.status(500).json({ reply: `Error: ${error.message}` });
  }
};