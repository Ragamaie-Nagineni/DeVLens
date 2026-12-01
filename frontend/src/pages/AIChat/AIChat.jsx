import React, { useState, useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Header from "../../components/Header/Header";
import Sidebar from "../../components/Sidebar/Sidebar";
import "./AIChat.css";

export default function AIChat() {
  const location = useLocation();
  const [collapsed, setcollapsed] = useState(false);
  const [repos, setRepos] = useState([]);
  const [selectedRepo, setSelectedRepo] = useState(location.state?.repositoryId || '');
  const [selectedModel, setSelectedModel] = useState('gemini-3.5-flash-lite');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [loadingRepos, setLoadingRepos] = useState(true);
  const messagesEndRef = useRef(null);

  const user = (() => {
    try {
      return JSON.parse(localStorage.getItem("user"));
    } catch {
      return null;
    }
  })();

  useEffect(() => {
    async function loadRepositories() {
      if (!user?.id) {
        setLoadingRepos(false);
        return;
      }
      try {
        const res = await axios.get(`http://localhost:3000/api/repository/recent/${user.id}`);
        const repoList = Array.isArray(res.data) ? res.data : [];
        setRepos(repoList);

        if (repoList.length > 0) {
          const passedId = location.state?.repositoryId || localStorage.getItem("activeRepositoryId");
          const hasPassed = passedId && repoList.some((r) => String(r.id) === String(passedId));
          const initialId = hasPassed ? String(passedId) : String(repoList[0].id);
          setSelectedRepo(initialId);
          localStorage.setItem("activeRepositoryId", initialId);
        }
      } catch (err) {
        console.error("Could not load repositories:", err);
      } finally {
        setLoadingRepos(false);
      }
    }
    loadRepositories();
  }, [user?.id, location.state?.repositoryId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const activeRepo = repos.find((r) => String(r.id) === String(selectedRepo));

  const promptSuggestions = [
    "Explain the overall project architecture",
    "Where is authentication implemented?",
    "Show me the main entry points and routing",
    "Which files have the highest incoming dependencies?"
  ];

  const handleRepoChange = (newRepoId) => {
    setSelectedRepo(newRepoId);
    localStorage.setItem("activeRepositoryId", newRepoId);
    setMessages([]);
  };

  const sendMessage = async (text) => {
    const trimmed = text.trim();
    if (!trimmed || isLoading) return;

    const userMessage = { id: Date.now().toString(), role: 'user', content: trimmed };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput('');
    setIsLoading(true);

    try {
      const res = await axios.post('http://localhost:3000/api/ai/chat', {
        repoId: selectedRepo || undefined,
        userId: user?.id,
        modelChoice: selectedModel,
        messages: updatedMessages,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: res.data?.reply || 'No response received.'
        }
      ]);
    } catch (err) {
      const errorMsg =
        err.response?.data?.reply ||
        err.response?.data?.error ||
        'Could not reach backend at http://localhost:3000/api/ai/chat.';
      setMessages((prev) => [
        ...prev,
        {
          id: (Date.now() + 1).toString(),
          role: 'assistant',
          content: errorMsg
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <div>
      <Header />
      <div className="dashboard">
        <Sidebar collapsed={collapsed} setcollapsed={setcollapsed} />

        <div className={collapsed ? "dashboard-content collapsed chat-layout" : "dashboard-content chat-layout"}>
          <div className="chat-top-bar">
            <div>
              <h2 className="chat-title">DevLens AI Assistant</h2>
              <p className="chat-subtitle">
                {activeRepo
                  ? `Analyzing: ${activeRepo.name} (${activeRepo.metrics?.files ?? 0} files, ${activeRepo.metrics?.functions ?? 0} functions)`
                  : loadingRepos
                    ? "Loading your analyzed repositories..."
                    : "No analyzed repository found — analyze one on the Dashboard first"}
              </p>
            </div>

            <div className="chat-controls">
              <select
                value={selectedRepo}
                onChange={(e) => handleRepoChange(e.target.value)}
                className="chat-select"
                disabled={repos.length === 0}
              >
                {repos.length === 0 ? (
                  <option value="">No Repositories Analyzed</option>
                ) : (
                  repos.map((repo) => (
                    <option key={repo.id} value={String(repo.id)}>
                      {repo.name}
                    </option>
                  ))
                )}
              </select>

              <select
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="chat-select model-select"
              >
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite</option>
                <option value="gemini-3.8-flash">Gemini 3.8 Flash</option>
                <option value="claude-3-5-sonnet">Claude 3.5 Sonnet (needs key)</option>
                <option value="gpt-4o">GPT-4o (needs key)</option>
              </select>
            </div>
          </div>

          <div className="chat-window">
            <div className="chat-messages-container">
              {messages.length === 0 ? (
                <div className="chat-empty-state">
                  <div className="chat-empty-icon">✦</div>
                  <h3>
                    {activeRepo
                      ? `Ask anything about ${activeRepo.name}`
                      : "How can DevLens help you today?"}
                  </h3>
                  <p>
                    {activeRepo
                      ? "Query code relationships, trace dependency trees, or ask architectural questions."
                      : "Analyze a repository on the Dashboard to start chatting with its codebase."}
                  </p>

                  <div className="chat-suggestions-grid">
                    {promptSuggestions.map((prompt, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => sendMessage(prompt)}
                        disabled={!activeRepo || isLoading}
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
                    <div className={`message-bubble ${m.role === 'assistant' ? 'markdown-content' : ''}`}>
                      {m.role === 'assistant' ? (
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                      ) : (
                        m.content
                      )}
                    </div>
                  </div>
                ))
              )}

              {isLoading && (
                <div className="message-row assistant">
                  <div className="message-avatar pulse">AI</div>
                  <div className="message-bubble loading-bubble">
                    Reading {activeRepo?.name || 'repository'} AST & source files...
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSubmit} className="chat-input-form">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  activeRepo
                    ? `Ask about ${activeRepo.name} (imports, functions, architecture, impact)...`
                    : "Analyze a repository on the Dashboard first..."
                }
                className="chat-input"
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim() || !activeRepo}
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
