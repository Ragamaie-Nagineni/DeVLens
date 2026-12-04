import fs from "fs/promises";
import path from "path";
import dotenv from "dotenv";
import pool from "../db/db.js";

dotenv.config();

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

function buildFallbackSuggestions({
  targetPath,
  symbol,
  overallRisk,
  filesImpacted,
  directCount,
  transitiveCount,
  targetExports,
  targetFunctions,
  affectedFiles
}) {
  const topCallers = affectedFiles.slice(0, 4).map((f) => f.path);
  const symbolLabel = symbol ? `\`${symbol}\` in \`${targetPath}\`` : `\`${targetPath}\``;

  const breakingChangeRisks = [];
  if (directCount > 0) {
    breakingChangeRisks.push(
      `${directCount} direct dependent module${directCount > 1 ? "s" : ""} (${topCallers.join(", ")}) import ${symbolLabel} directly — signature, return-type, or export renames will break them immediately.`
    );
  } else {
    breakingChangeRisks.push(
      `No internal files directly import \`${targetPath}\`. It may be an entry point, route handler, or standalone UI page.`
    );
  }

  if (targetExports.length > 0) {
    breakingChangeRisks.push(
      `Exported symbols at risk: ${targetExports.slice(0, 6).map((e) => `\`${e}\``).join(", ")}.`
    );
  }
  if (transitiveCount > 0) {
    breakingChangeRisks.push(
      `${transitiveCount} transitive downstream file${transitiveCount > 1 ? "s" : ""} could experience indirect runtime or state side effects.`
    );
  }

  const safeRefactorSteps = [
    `Inspect all ${directCount} direct importer${directCount === 1 ? "" : "s"} before changing function parameters or export names in \`${targetPath}\`.`,
    targetFunctions.length > 0
      ? `Preserve backward-compatible signatures for key functions (${targetFunctions.slice(0, 4).map((f) => `\`${f}\``).join(", ")}) or update callers in lockstep.`
      : `Verify default and named exports match consumer import statements.`,
    overallRisk === "High" || overallRisk === "Critical"
      ? "Introduce changes behind an adapter/wrapper or feature flag so dependent modules can migrate incrementally."
      : "Apply edits in a dedicated branch and verify dependent imports resolve cleanly."
  ];

  const testingChecklist = [
    `Verify behavior of \`${targetPath}\` (${targetFunctions.length} declared function${targetFunctions.length === 1 ? "" : "s"}).`,
    ...(topCallers.length > 0
      ? topCallers.map((caller) => `Regression-test direct dependent \`${caller}\`.`)
      : ["Smoke-test application startup and route/component rendering."]),
    filesImpacted > 0
      ? "Run build/lint checks across the workspace to catch broken imports early."
      : "Run unit or integration tests covering this module."
  ];

  return {
    source: "static",
    summary: `Modifying ${symbolLabel} carries ${overallRisk} risk across ${filesImpacted} downstream file${filesImpacted === 1 ? "" : "s"} (${directCount} direct, ${transitiveCount} transitive).`,
    breakingChangeRisks,
    safeRefactorSteps,
    testingChecklist
  };
}

async function generateAISuggestions({
  repoName,
  clonePath,
  targetPath,
  symbol,
  overallRisk,
  filesImpacted,
  directCount,
  transitiveCount,
  targetExports,
  targetFunctions,
  affectedFiles
}) {
  const fallback = buildFallbackSuggestions({
    targetPath,
    symbol,
    overallRisk,
    filesImpacted,
    directCount,
    transitiveCount,
    targetExports,
    targetFunctions,
    affectedFiles
  });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return fallback;

  try {
    const codeSnippet = await readSafeFile(clonePath, targetPath, 2800);
    const affectedList = affectedFiles
      .slice(0, 15)
      .map((f) => `- ${f.path} (Hop ${f.depth}, ${f.functionsCount} functions)`)
      .join("\n");

    const prompt = `You are a senior software architect performing Change Impact Analysis on repository "${repoName}".

Target File: ${targetPath}${symbol ? `\nFocused Symbol: ${symbol}` : ""}
Overall Risk: ${overallRisk}
Files Impacted: ${filesImpacted} (${directCount} direct, ${transitiveCount} transitive)
Target Exports: ${targetExports.join(", ") || "none"}
Target Functions: ${targetFunctions.join(", ") || "none"}

Downstream Affected Files:
${affectedList || "- None (leaf/entry file)"}

${codeSnippet ? `Target Source Code:\n\`\`\`\n${codeSnippet}\n\`\`\`` : ""}

Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "summary": "2-sentence concise architectural impact summary",
  "breakingChangeRisks": ["risk 1", "risk 2", "risk 3"],
  "safeRefactorSteps": ["step 1", "step 2", "step 3"],
  "testingChecklist": ["test 1", "test 2", "test 3"]
}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 12000);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }]
          })
        }
      );

      if (!response.ok) return fallback;
      const data = await response.json();
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
      const cleaned = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/```\s*$/, "")
        .trim();

      const parsed = JSON.parse(cleaned);
      if (!parsed.summary || !Array.isArray(parsed.breakingChangeRisks)) {
        return fallback;
      }

      return {
        source: "ai",
        summary: parsed.summary,
        breakingChangeRisks: parsed.breakingChangeRisks.slice(0, 4),
        safeRefactorSteps: Array.isArray(parsed.safeRefactorSteps)
          ? parsed.safeRefactorSteps.slice(0, 4)
          : fallback.safeRefactorSteps,
        testingChecklist: Array.isArray(parsed.testingChecklist)
          ? parsed.testingChecklist.slice(0, 4)
          : fallback.testingChecklist
      };
    } finally {
      clearTimeout(timeoutId);
    }
  } catch {
    return fallback;
  }
}

export async function getImpactAnalysisService(repositoryId, targetPath, symbol = null, symbolType = null) {
  const result = await pool.query(
    `
    SELECT
      r.id,
      r.name,
      r.clone_path,
      s.graph,
      s.metrics,
      s.repository_analysis
    FROM repositories r
    LEFT JOIN LATERAL (
      SELECT *
      FROM analysis_snapshots
      WHERE repository_id = r.id
      ORDER BY created_at DESC
      LIMIT 1
    ) s ON TRUE
    WHERE r.id = $1
    LIMIT 1
    `,
    [repositoryId]
  );

  if (result.rows.length === 0) {
    return null;
  }

  const repoRow = result.rows[0];
  const analysis = safeParseJson(repoRow.repository_analysis, []);
  const graph = safeParseJson(repoRow.graph, { nodes: [], edges: [] });
  const edges = Array.isArray(graph.edges) ? graph.edges : [];

  const normalizedTarget = (targetPath || "").replace(/\\/g, "/").trim();
  const fileMap = new Map();
  for (const entry of analysis) {
    if (entry?.file) fileMap.set(entry.file, entry);
  }

  // Exact or suffix match for the target file
  let matchedPath = fileMap.has(normalizedTarget) ? normalizedTarget : null;
  if (!matchedPath) {
    matchedPath =
      [...fileMap.keys()].find(
        (p) => p.toLowerCase() === normalizedTarget.toLowerCase() || p.toLowerCase().endsWith("/" + normalizedTarget.toLowerCase())
      ) || null;
  }

  // Fallback: match by function or class name if user typed a symbol directly
  let resolvedSymbol = symbol || null;
  let resolvedSymbolType = symbolType || null;
  if (!matchedPath && normalizedTarget) {
    const qLower = normalizedTarget.toLowerCase();
    for (const entry of analysis) {
      const fnMatch = (entry.functions || []).find((f) => {
        const name = typeof f === "string" ? f : f.name;
        return name && name.toLowerCase() === qLower;
      });
      if (fnMatch) {
        matchedPath = entry.file;
        resolvedSymbol = typeof fnMatch === "string" ? fnMatch : fnMatch.name;
        resolvedSymbolType = "function";
        break;
      }
      const clsMatch = (entry.classes || []).find((c) => {
        const name = typeof c === "string" ? c : c.name;
        return name && name.toLowerCase() === qLower;
      });
      if (clsMatch) {
        matchedPath = entry.file;
        resolvedSymbol = typeof clsMatch === "string" ? clsMatch : clsMatch.name;
        resolvedSymbolType = "class";
        break;
      }
    }
  }

  if (!matchedPath) {
    return null;
  }

  const targetEntry = fileMap.get(matchedPath) || {};
  const targetFunctions = (targetEntry.functions || []).map((f) => (typeof f === "string" ? f : f.name)).filter(Boolean);
  const targetClasses = (targetEntry.classes || []).map((c) => (typeof c === "string" ? c : c.name)).filter(Boolean);
  const targetExports = (targetEntry.exports || []).map((e) => (typeof e === "string" ? e : e.name)).filter(Boolean);
  const targetImports = targetEntry.imports || [];

  // Reverse adjacency list: file -> [files that import it]
  const reverseImports = new Map();
  for (const edge of edges) {
    if (edge.type === "IMPORTS" && edge.from && edge.to) {
      const list = reverseImports.get(edge.to) || [];
      if (!list.includes(edge.from)) {
        list.push(edge.from);
        reverseImports.set(edge.to, list);
      }
    }
  }

  // BFS to find all direct & transitive downstream dependents with exact hop depth
  const visited = new Map(); // path -> { depth, importedFrom }
  const queue = [{ file: matchedPath, depth: 0 }];
  visited.set(matchedPath, { depth: 0, importedFrom: null });

  while (queue.length > 0) {
    const current = queue.shift();
    const callers = reverseImports.get(current.file) || [];
    for (const caller of callers) {
      if (!visited.has(caller)) {
        const nextDepth = current.depth + 1;
        visited.set(caller, { depth: nextDepth, importedFrom: current.file });
        queue.push({ file: caller, depth: nextDepth });
      }
    }
  }

  visited.delete(matchedPath);

  const affectedFiles = [...visited.entries()]
    .map(([filePath, meta]) => {
      const entry = fileMap.get(filePath) || {};
      const fns = (entry.functions || []).map((f) => (typeof f === "string" ? f : f.name)).filter(Boolean);
      return {
        path: filePath,
        depth: meta.depth,
        relationship: meta.depth === 1 ? "Direct" : "Transitive",
        importedFrom: meta.importedFrom,
        functionsCount: fns.length,
        functions: fns.slice(0, 8)
      };
    })
    .sort((a, b) => a.depth - b.depth || a.path.localeCompare(b.path));

  const filesImpacted = affectedFiles.length;
  const directCount = affectedFiles.filter((f) => f.depth === 1).length;
  const transitiveCount = filesImpacted - directCount;
  const functionsImpacted = affectedFiles.reduce((sum, f) => sum + f.functionsCount, 0);
  const dependencyDepth = affectedFiles.reduce((max, f) => Math.max(max, f.depth), 0);

  let overallRisk = "Low";
  if (filesImpacted >= 10) overallRisk = "Critical";
  else if (filesImpacted >= 5) overallRisk = "High";
  else if (filesImpacted >= 2) overallRisk = "Medium";

  const totalRepoFiles = analysis.length || 1;
  const blastRadiusPercent = Math.round((filesImpacted / totalRepoFiles) * 100);

  // Group into hop levels for the Dependency Tree UI
  const levelsMap = new Map();
  for (const file of affectedFiles) {
    if (!levelsMap.has(file.depth)) levelsMap.set(file.depth, []);
    levelsMap.get(file.depth).push(file);
  }
  const dependencyLevels = [...levelsMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([depth, files]) => ({
      depth,
      label: depth === 1 ? "Direct Importers (Hop 1)" : `Transitive Dependents (Hop ${depth})`,
      files
    }));

  const aiSuggestions = await generateAISuggestions({
    repoName: repoRow.name,
    clonePath: repoRow.clone_path,
    targetPath: matchedPath,
    symbol: resolvedSymbol,
    overallRisk,
    filesImpacted,
    directCount,
    transitiveCount,
    targetExports,
    targetFunctions,
    affectedFiles
  });

  return {
    target: {
      path: matchedPath,
      name: path.posix.basename(matchedPath),
      symbol: resolvedSymbol,
      symbolType: resolvedSymbolType,
      functions: targetFunctions,
      classes: targetClasses,
      exports: targetExports,
      imports: targetImports
    },
    overallRisk,
    filesImpacted,
    directCount,
    transitiveCount,
    functionsImpacted,
    dependencyDepth,
    affectedFiles,
    dependencyTree: affectedFiles,
    dependencyLevels,
    impactSummary: {
      repositoryName: repoRow.name,
      totalRepoFiles: analysis.length,
      blastRadiusPercent,
      directCount,
      transitiveCount,
      exportedSymbolsCount: targetExports.length,
      targetFunctionsCount: targetFunctions.length,
      targetClassesCount: targetClasses.length,
      riskReason:
        filesImpacted === 0
          ? "No internal files import this target, so edits are isolated unless it is an entry point or external API route."
          : `${directCount} file${directCount === 1 ? "" : "s"} directly import this target and ${transitiveCount} more depend on it transitively across ${dependencyDepth} hop${dependencyDepth === 1 ? "" : "s"}.`
    },
    aiSuggestions
  };
}
