import "./AISuggestions.css";
import { FiCpu, FiAlertCircle, FiCheckCircle, FiTool, FiMessageSquare } from "react-icons/fi";

function AISuggestions({ impactData, onAskAIChat }) {
  const ai = impactData?.aiSuggestions;
  if (!ai) return null;

  return (
    <div className="aiSuggestions">
      <div className="aiSuggestions-header">
        <div>
          <h2>
            <FiCpu /> AI Impact Recommendations
            <span className="ai-source-badge">
              {ai.source === "ai" ? "Gemini Powered" : "AST Static Analysis"}
            </span>
          </h2>
          <p>{ai.summary}</p>
        </div>

        {onAskAIChat && (
          <button type="button" className="ask-ai-chat-btn" onClick={onAskAIChat}>
            <FiMessageSquare /> Ask in AI Chat
          </button>
        )}
      </div>

      <div className="aiSuggestions-grid">
        <div className="ai-card">
          <h3>
            <FiAlertCircle className="icon-warn" /> Breaking Change Risks
          </h3>
          <ul>
            {(ai.breakingChangeRisks || []).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="ai-card">
          <h3>
            <FiTool className="icon-refactor" /> Safe Refactoring Steps
          </h3>
          <ul>
            {(ai.safeRefactorSteps || []).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="ai-card">
          <h3>
            <FiCheckCircle className="icon-test" /> Testing Checklist
          </h3>
          <ul>
            {(ai.testingChecklist || []).map((item, idx) => (
              <li key={idx}>{item}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default AISuggestions;
