import React, { useState, useEffect } from 'react';
import Header from "../../components/Header/Header";
import Sidebar from "../../components/Sidebar/Sidebar";
import ReactMarkdown from 'react-markdown';
import "./AIChat.css";

export default function AIChat({ repositories = [] }) {
  const [collapsed, setcollapsed] = useState(false);
  const [repos, setRepos] = useState(repositories);
  const [selectedRepo, setSelectedRepo] = useState(repositories[0]?.id || 'default');
  const [selectedModel, setSelectedModel] = useState('claude-3-5-sonnet');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // 1. Fetch repositories dynamically from backend
  useEffect(() => {
    async function loadRepositories() {
      try {
        const response = await fetch('http://localhost:3000/api/repository');
        if (response.ok) {
          const data = await response.json();
          const repoList = Array.isArray(data) ? data : (data.repositories || []);
          if (repoList.length > 0) {
            setRepos(repoList);
            setSelectedRepo(repoList[0].id || repoList[0]._id || repoList[0].name);
          }
        }
      } catch (err) {
        console.error("Could not load repositories:", err);
      }
    }
    loadRepositories();
  }, []);

  const promptSuggestions = [
    "Explain the overall project architecture",
    "Where is authentication implemented?",
    "Show me the main entry points and routing",
    "Which files have the highest incoming dependencies?"
  ];

  const handleSend = async (e) => {
    e?.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage = { id: Date.now().toString(), role: 'user', content: input };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('http://localhost:3000/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoId: selectedRepo,
          modelChoice: selectedModel,
          messages: updatedMessages,
        }),
      });

      if (!response.ok) throw new Error('Failed to get response');

      const data = await response.json();
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: data.reply || data.content || 'Analysis complete.'
        }
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: `Backend connecting error: Make sure backend is running on port 3000.`
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div>
      <Header />
      <div className="dashboard">
        <Sidebar collapsed={collapsed} setcollapsed={setcollapsed} />

        <div className={collapsed ? "dashboard-content collapsed chat-layout" : "dashboard-content chat-layout"}>
          {/* Top Chat Bar */}
          <div className="chat-top-bar">
            <div>
              <h2 className="chat-title">DevLens AI Assistant</h2>
              <p className="chat-subtitle">Ask anything about your analyzed repositories</p>
            </div>

            <div className="chat-controls">
              {/* Repositories Dropdown */}
              <select
                value={selectedRepo}
                onChange={(e) => setSelectedRepo(e.target.value)}
                className="chat-select"
              >
                {repos.length === 0 ? (
                  <option value="default">Active Repository</option>
                ) : (
                  repos.map((repo, idx) => (
                    <option key={repo.id || repo._id || idx} value={repo.id || repo._id || repo.name}>
                      {repo.name || repo.repoName || `Repository ${idx + 1}`}
                    </option>
                  ))
                )}
              </select>

              {/* Model Dropdown */}
              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="chat-select model-select"
              >
                <option value="claude-3-5-sonnet">Claude 3.5 Sonnet</option>
                <option value="gpt-4o">GPT-4o</option>
                <option value="gemini-2.0-flash">Gemini 2.0 Flash</option>
              </select>
            </div>
          </div>

          {/* Chat Window */}
          <div className="chat-window">
            <div className="chat-messages-container">
              {messages.length === 0 ? (
                <div className="chat-empty-state">
                  <div className="chat-empty-icon">✦</div>
                  <h3>How can DevLens help you today?</h3>
                  <p>Query code relationships, trace dependency trees, or ask architectural questions.</p>

                  <div className="chat-suggestions-grid">
                    {promptSuggestions.map((prompt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setInput(prompt)}
                        className="suggestion-chip"
                      >
                        {prompt} →
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className={`message-row ${m.role === 'user' ? 'user' : 'assistant'}`}>
                    <div className="message-avatar">
                      {m.role === 'user' ? 'U' : 'AI'}
                    </div>
                    <div className="message-bubble markdown-content">
                      <ReactMarkdown>{m.content}</ReactMarkdown>
                    </div>
                  </div>
                ))
              )}

              {isLoading && (
                <div className="message-row assistant">
                  <div className="message-avatar pulse">AI</div>
                  <div className="message-bubble loading-bubble">
                    Analyzing AST & traversing dependency graph...
                  </div>
                </div>
              )}
            </div>

            {/* Input Form */}
            <form onSubmit={handleSend} className="chat-input-form">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about imports, functions, architecture, or potential impact..."
                className="chat-input"
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                className="chat-send-btn"
              >
                Send
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}