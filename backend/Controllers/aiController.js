// backend/Controllers/aiController.js

export const chatWithRepo = async (req, res) => {
  try {
    const { messages, repoId, modelChoice } = req.body;
    const latestMessage = messages?.[messages.length - 1]?.content || "";

    console.log(`\n🤖 [DevLens AI Request]`);
    console.log(`   Model: ${modelChoice || 'Claude 3.5 Sonnet'}`);
    console.log(`   Repo ID: ${repoId}`);
    console.log(`   Question: "${latestMessage}"`);

    // Simulated response for testing the round-trip
    const reply = `DevLens AI (${modelChoice || 'Claude 3.5 Sonnet'}) received your question about repository \`${repoId || 'Active'}\`:

> "${latestMessage}"

Backend controller and route are now cleanly connected! Next step: connect real AI API keys to analyze your AST graph.`;

    return res.status(200).json({ reply });
  } catch (error) {
    console.error("AI Controller Error:", error);
    return res.status(500).json({ error: error.message });
  }
};