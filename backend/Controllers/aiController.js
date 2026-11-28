import dotenv from "dotenv";
dotenv.config();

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

    // Using Google's recommended lightweight model
    const model = "gemini-3.5-flash-lite";
    console.log(`   ⏳ Connecting to Google (${model})...`);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    // 30-second timeout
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
                text: `You are DevLens AI, an expert software architecture and code intelligence assistant.
Format your answer with concise Markdown and bullet points.

Question:
${latestMessage}`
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
    console.log("   ✅ Gemini 3.5 Flash Lite responded successfully!");

    return res.status(200).json({ reply });

  } catch (error) {
    console.error("Server Error:", error.message);
    return res.status(500).json({ reply: `Error: ${error.message}` });
  }
};