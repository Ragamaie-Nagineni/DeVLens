import { getImpactAnalysisService } from "../services/impactAnalysisService.js";

export async function getImpactAnalysis(req, res) {
  try {
    const { repositoryId, path, symbol, symbolType } = req.query;

    if (!repositoryId || !path) {
      return res.status(400).json({
        message: "repositoryId and path are required"
      });
    }

    const result = await getImpactAnalysisService(
      repositoryId,
      path,
      symbol || null,
      symbolType || null
    );

    if (!result) {
      return res.status(404).json({
        message: "Target file or symbol not found in this repository's analysis"
      });
    }

    return res.json(result);
  } catch (err) {
    console.error("Impact Analysis Error:", err);
    return res.status(500).json({
      message: "Internal Server Error"
    });
  }
}
