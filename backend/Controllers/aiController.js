import fs from "fs/promises";
import path from "path";
import dotenv from "dotenv";
import pool from "../db/db.js";

dotenv.config();

const STOP_WORDS = new Set([
  "the", "is", "are", "was", "were", "a", "an", "in", "on", "at", "to", "for",
  "of", "and", "or", "with", "this", "that", "how", "what", "where", "which",
  "who", "why", "when", "does", "do", "did", "can", "could", "explain", "show",
  "tell", "me", "about", "project", "repository", "repo", "code", "file", "files",
  "overall", "main", "have", "has", "used", "using", "implemented"
]);

const MODEL_CATALOG = [
  {
    id: "gemini-3.5-flash-lite",
    label: "Gemini (3.5 Flash Lite)",
    provider: "Gemini",
    apiModel: "gemini-3.5-flash-lite",
    envVars: ["GEMINI_API_KEY"]
  },
  {
    id: "gemini-3.8-flash",
    label: "Gemini (3.8 Flash)",
    provider: "Gemini",
    apiModel: "gemini-3.8-flash",
    envVars: ["GEMINI_API_KEY"]
  },
  {
    id: "chatgpt",
    label: "ChatGPT",
    provider: "ChatGPT",
    apiModel: "gpt-6.2-sol",
    envVars: ["CHATGPT_API_KEY", "OPENAI_API_KEY"]
  },
  {
    id: "claude",
    label: "Claude",
    provider: "Claude",
    apiModel: "claude-sonnet-5-5",
    envVars: ["CLAUDE_API_KEY", "ANTHROPIC_API_KEY"]
  }
];

const LEGACY_ALIASES = {
  "gpt-4o": "chatgpt",
  "gpt-6.2-sol": "chatgpt",
  "gpt-6-luna": "chatgpt",
  "claude-3-5-sonnet": "claude",
  "claude-sonnet-5-5": "claude",
  "gemini-2.0-flash": "gemini-3.5-flash-lite"
};

function resolveModelEntry(modelChoice) {
  const normalized = LEGACY_ALIASES[modelChoice] || modelChoice;
  return MODEL_CATALOG.find((m) => m.id === normalized) || MODEL_CATALOG[0];
}

function getApiKey(envVars) {
  for (const name of envVars) {
    const val = process.env[name]?.trim();
    if (val) return val;
  }
  return "";
}

function safeParseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value;
}

function extractKeywords(text) {
  return (text || "")
    .toLowerCase()
    .replace(/[^a-z0-9_./-]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

async function fetchRepositorySnapshot(repoId, userId) {
  const baseSelect = `
    SELECT
      r.id,
      r.user_id,
      r.name,
      r.source,
      r.github_repo_url,
      r.language,
      r.clone_path,
      r.analyzed_at,
      s.total_files,
      s.total_dependencies,
      s.metrics,
      s.graph,
      s.repository_analysis
    FROM repositories r
    LEFT JOIN LATERAL (
      SELECT *
      FROM analysis_snapshots
      WHERE repository_id = r.id
      ORDER BY created_at DESC
      LIMIT 1
    ) s ON TRUE
  `;

  if (repoId && repoId !== "default") {
    const byId = await pool.query(`${baseSelect} WHERE r.id = $1 LIMIT 1`, [repoId]);
    if (byId.rows.length > 0) return byId.rows[0];
  }

  if (userId) {
    const byUser = await pool.query(
      `${baseSelect} WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT 1`,
      [userId]
    );
    if (byUser.rows.length > 0) return byUser.rows[0];
  }

  return null;
}

async function readSafeFile(clonePath, relativePath, maxChars = 3500) {
  if (!clonePath || !relativePath) return null;
  try {
    const root = path.resolve(clonePath);
    const target = path.resolve(root, relativePath);
    if (!target.startsWith(root + path.sep) && target !== root) return null;

    const content = await fs.readFile(target, "utf-8");
    if (content.length <= maxChars) return content;
    return content.slice(0, maxChars) + "\n// ... [truncated]";
  } catch {
    return null;
  }
}

async function buildRepositoryContext(repoRow, userQuestion) {
  const metrics = safeParseJson(repoRow.metrics, {});
  const graph = safeParseJson(repoRow.graph, { nodes: [], edges: [] });
  const analysis = safeParseJson(repoRow.repository_analysis, []);

  const edges = Array.isArray(graph.edges) ? graph.edges : [];
  const incomingMap = new Map();
  const outgoingMap = new Map();

  for (const edge of edges) {
    if (edge.type === "IMPORTS" && edge.from && edge.to) {
      outgoingMap.set(edge.from, [...(outgoingMap.get(edge.from) || []), edge.to]);
      incomingMap.set(edge.to, [...(incomingMap.get(edge.to) || []), edge.from]);
    }
  }

  const hubFiles = [...incomingMap.entries()]
    .map(([file, callers]) => ({ file, incomingCount: callers.length, callers }))
    .sort((a, b) => b.incomingCount - a.incomingCount)
    .slice(0, 10);

  const keywords = extractKeywords(userQuestion);
  const isBroadQuestion =
    keywords.length === 0 ||
    /architecture|overview|structure|summary|entry|routing|routes|dependenc/i.test(userQuestion);

  const scoredFiles = analysis.map((entry) => {
    const filePath = entry.file || "";
    const lowerPath = filePath.toLowerCase();
    const baseName = path.posix.basename(lowerPath);
    const fnNames = (entry.functions || []).map((f) => (typeof f === "string" ? f : f.name || ""));
    const classNames = (entry.classes || []).map((c) => (typeof c === "string" ? c : c.name || ""));
    const exportNames = (entry.exports || []).map((e) => (typeof e === "string" ? e : e.name || ""));
    const imports = entry.imports || [];

    let score = 0;
    for (const kw of keywords) {
      if (lowerPath.includes(kw)) score += 6;
      if (fnNames.some((n) => n.toLowerCase().includes(kw))) score += 5;
      if (classNames.some((n) => n.toLowerCase().includes(kw))) score += 5;
      if (exportNames.some((n) => n.toLowerCase().includes(kw))) score += 4;
      if (imports.some((imp) => imp.toLowerCase().includes(kw))) score += 2;
    }

    if (isBroadQuestion && /^(server|app|index|main)\.(js|jsx|ts|tsx)$/.test(baseName)) {
      score += 4;
    }
    if (isBroadQuestion && /(route|router|controller|auth|config|db)/i.test(lowerPath)) {
      score += 2;
    }

    const incomingCount = (incomingMap.get(filePath) || []).length;
    score += Math.min(incomingCount, 3);

    return { entry, filePath, score, fnNames, classNames, exportNames, imports };
  });

  // 1-hop graph expansion for matched files
  const topMatched = scoredFiles.filter((f) => f.score >= 5).slice(0, 5);
  const neighborBoost = new Set();
  for (const m of topMatched) {
    (incomingMap.get(m.filePath) || []).forEach((n) => neighborBoost.add(n));
    (outgoingMap.get(m.filePath) || []).forEach((n) => neighborBoost.add(n));
  }
  for (const item of scoredFiles) {
    if (neighborBoost.has(item.filePath)) item.score += 3;
  }

  scoredFiles.sort((a, b) => b.score - a.score);

  const astSummaryLines = analysis.slice(0, 120).map((entry) => {
    const fns = (entry.functions || [])
      .map((f) => {
        if (typeof f === "string") return f;
        const calls = f.calls?.length ? ` -> calls(${f.calls.slice(0, 6).join(", ")})` : "";
        return `${f.name}${calls}`;
      })
      .slice(0, 12);
    const classes = (entry.classes || []).slice(0, 6);
    const exports = (entry.exports || []).map((e) => (typeof e === "string" ? e : e.name)).slice(0, 8);
    const importedBy = incomingMap.get(entry.file) || [];
    const localImports = outgoingMap.get(entry.file) || [];

    const parts = [`- \`${entry.file}\``];
    if (exports.length) parts.push(`exports: [${exports.join(", ")}]`);
    if (classes.length) parts.push(`classes: [${classes.join(", ")}]`);
    if (fns.length) parts.push(`functions: [${fns.join("; ")}]`);
    if (localImports.length) parts.push(`imports: [${localImports.join(", ")}]`);
    else if (entry.imports?.length) parts.push(`external/imports: [${entry.imports.slice(0, 6).join(", ")}]`);
    if (importedBy.length) parts.push(`importedBy: [${importedBy.join(", ")}]`);
    return parts.join(" | ");
  });

  const sourceSnippets = [];
  let charBudget = 24000;

  if (repoRow.clone_path) {
    if (isBroadQuestion) {
      for (const metaFile of ["package.json", "README.md", "backend/package.json", "frontend/package.json"]) {
        const content = await readSafeFile(repoRow.clone_path, metaFile, 2500);
        if (content && charBudget > content.length) {
          sourceSnippets.push(`### File: \`${metaFile}\`\n\`\`\`\n${content}\n\`\`\``);
          charBudget -= content.length;
        }
      }
    }

    for (const item of scoredFiles.slice(0, 8)) {
      if (charBudget <= 500) break;
      const content = await readSafeFile(repoRow.clone_path, item.filePath, 3500);
      if (content) {
        sourceSnippets.push(`### File: \`${item.filePath}\`\n\`\`\`\n${content}\n\`\`\``);
        charBudget -= content.length;
      }
    }
  }

  return `Repository Name: ${repoRow.name}
Repository URL: ${repoRow.github_repo_url || "Uploaded ZIP / Local"}
Primary Language: ${repoRow.language || "JavaScript"}
Metrics: ${metrics.files ?? analysis.length} files, ${metrics.functions ?? 0} functions, ${metrics.classes ?? 0} classes, ${edges.length} graph edges

Most Depended-On Files (Incoming Imports):
${hubFiles.length ? hubFiles.map((h) => `- \`${h.file}\` (imported by ${h.incomingCount} files: ${h.callers.slice(0, 6).join(", ")})`).join("\n") : "- No internal import edges detected"}

AST File & Dependency Inventory (${Math.min(analysis.length, 120)} of ${analysis.length} files):
${astSummaryLines.join("\n")}

Relevant Source Code Snippets (from cloned repository):
${sourceSnippets.length ? sourceSnippets.join("\n\n") : "Source files on disk were not found; rely on the AST inventory and dependency graph above."}`;
}

async function callGemini({ model, systemInstruction, messages }) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is missing in backend/.env");
  }

  const contents = messages
    .filter((m) => m?.content?.trim())
    .map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }]
    }));

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35000);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents
      })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error?.message || `Gemini HTTP ${response.status}`);
    }

    return data.candidates?.[0]?.content?.parts?.[0]?.text || "No response generated.";
  } finally {
    clearTimeout(timeoutId);
  }
}

async function callChatGPT({ modelEntry, systemInstruction, messages }) {
  const apiKey = getApiKey(modelEntry.envVars);
  if (!apiKey) {
    throw new Error(
      "ChatGPT API key is missing in backend/.env. Add CHATGPT_API_KEY (or OPENAI_API_KEY) and restart the server."
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35000);

  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: modelEntry.apiModel,
        messages: [
          { role: "system", content: systemInstruction },
          ...messages
            .filter((m) => m?.content?.trim())
            .map((m) => ({
              role: m.role === "assistant" ? "assistant" : "user",
              content: m.content
            }))
        ]
      })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error?.message || `ChatGPT HTTP ${response.status}`);
    }
    return data.choices?.[0]?.message?.content || "No response generated.";
  } finally {
    clearTimeout(timeoutId);
  }
}

async function callClaude({ modelEntry, systemInstruction, messages }) {
  const apiKey = getApiKey(modelEntry.envVars);
  if (!apiKey) {
    throw new Error(
      "Claude API key is missing in backend/.env. Add CLAUDE_API_KEY (or ANTHROPIC_API_KEY) and restart the server."
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 35000);

  try {
    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01"
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: modelEntry.apiModel,
        max_tokens: 4096,
        system: systemInstruction,
        messages: messages
          .filter((m) => m?.content?.trim())
          .map((m) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: m.content
          }))
      })
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error?.message || `Claude HTTP ${response.status}`);
    }
    return data.content?.[0]?.text || "No response generated.";
  } finally {
    clearTimeout(timeoutId);
  }
}

export const getAvailableModels = (req, res) => {
  const models = MODEL_CATALOG.map(({ id, label, provider, envVars }) => ({
    id,
    label,
    provider,
    envVar: envVars[0],
    configured: Boolean(getApiKey(envVars))
  }));

  return res.status(200).json({ models });
};

export const chatWithRepo = async (req, res) => {
  try {
    const { messages = [], repoId, userId, modelChoice = "gemini-3.5-flash-lite" } = req.body;
    const latestMessage = messages?.[messages.length - 1]?.content?.trim() || "";

    if (!latestMessage) {
      return res.status(400).json({ reply: "Please enter a question about the repository." });
    }

    const repoRow = await fetchRepositorySnapshot(repoId, userId);

    if (!repoRow) {
      return res.status(200).json({
        reply:
          "No analyzed repository is loaded yet. Please submit a GitHub URL or ZIP file on the **Dashboard** first, then select it from the repository dropdown above."
      });
    }

    const modelEntry = resolveModelEntry(modelChoice);
    console.log(
      `\n🤖 [DevLens AI] Repo: ${repoRow.name} (id=${repoRow.id}) | AI: ${modelEntry.label}`
    );
    console.log(`   Query: "${latestMessage}"`);

    const repoContext = await buildRepositoryContext(repoRow, latestMessage);

    const systemInstruction = `You are DevLens AI, a senior software architect and code intelligence assistant.
You are strictly analyzing the user's selected repository: "${repoRow.name}".

=== ANALYZED REPOSITORY CONTEXT ===
${repoContext}
===================================

RULES:
1. Answer ONLY based on the analyzed repository "${repoRow.name}" above (its AST, dependency graph, and source code). Do NOT talk about DevLens itself unless the selected repository is DevLens.
2. Cite exact file paths, function names, class names, and import/dependency relationships in backticks (e.g., \`src/auth.js\`).
3. If something is not present in the provided AST or source snippets, say so explicitly rather than guessing.
4. Format responses with clean Markdown headings, bullet points, and code blocks.`;

    let reply;
    if (modelEntry.provider === "Gemini") {
      reply = await callGemini({ model: modelEntry.apiModel, systemInstruction, messages });
    } else if (modelEntry.provider === "Claude") {
      reply = await callClaude({ modelEntry, systemInstruction, messages });
    } else {
      reply = await callChatGPT({ modelEntry, systemInstruction, messages });
    }

    console.log(`   ✅ Responded for repo "${repoRow.name}" via ${modelEntry.label}`);
    return res.status(200).json({
      reply,
      repoName: repoRow.name,
      repoId: repoRow.id,
      modelUsed: modelEntry.label
    });
  } catch (error) {
    console.error("AI Controller Error:", error.message);
    return res.status(500).json({ reply: `Error: ${error.message}` });
  }
};
