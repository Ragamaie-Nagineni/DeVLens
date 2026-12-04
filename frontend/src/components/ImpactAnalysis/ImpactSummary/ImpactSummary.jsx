import "./ImpactSummary.css";
import { FiShield, FiBox, FiArrowUpRight } from "react-icons/fi";

function ImpactSummary({ impactData }) {
  const summary = impactData?.impactSummary;
  const target = impactData?.target;

  if (!summary || !target) return null;

  const riskClass = `risk-pill risk-${(impactData.overallRisk || "low").toLowerCase()}`;

  return (
    <div className="impactSummary">
      <div className="impactSummary-header">
        <div>
          <h2>
            <FiShield /> Impact Summary
          </h2>
          <p>{summary.riskReason}</p>
        </div>
        <span className={riskClass}>{impactData.overallRisk} Risk</span>
      </div>

      {/* Blast Radius Progress Bar */}
      <div className="blast-radius-box">
        <div className="blast-radius-top">
          <span>
            Blast Radius: <strong>{summary.blastRadiusPercent}%</strong> of repository (
            {impactData.filesImpacted} / {summary.totalRepoFiles} files)
          </span>
          <span className="blast-split">
            {summary.directCount} Direct • {summary.transitiveCount} Transitive
          </span>
        </div>
        <div className="blast-bar-track">
          <div
            className={`blast-bar-fill risk-bg-${(impactData.overallRisk || "low").toLowerCase()}`}
            style={{ width: `${Math.min(Math.max(summary.blastRadiusPercent, 4), 100)}%` }}
          />
        </div>
      </div>

      {/* Target Module Breakdown */}
      <div className="target-breakdown-grid">
        <div className="breakdown-card">
          <h4>
            <FiBox /> Target Symbols ({target.functions?.length || 0} functions, {target.classes?.length || 0} classes)
          </h4>
          <div className="symbol-chips">
            {target.symbol && (
              <span className="symbol-chip highlighted">
                Focused: {target.symbol}
              </span>
            )}
            {(target.classes || []).map((cls, i) => (
              <span key={`c-${i}`} className="symbol-chip class-chip">
                class {cls}
              </span>
            ))}
            {(target.functions || []).slice(0, 12).map((fn, i) => (
              <span key={`f-${i}`} className="symbol-chip">
                {fn}()
              </span>
            ))}
            {(target.functions?.length || 0) === 0 && (target.classes?.length || 0) === 0 && (
              <span className="empty-symbols">No functions or classes declared in this file.</span>
            )}
          </div>
        </div>

        <div className="breakdown-card">
          <h4>
            <FiArrowUpRight /> Exposed Exports ({target.exports?.length || 0})
          </h4>
          <div className="symbol-chips">
            {(target.exports || []).slice(0, 12).map((exp, i) => (
              <span key={`e-${i}`} className="symbol-chip export-chip">
                {exp}
              </span>
            ))}
            {(target.exports?.length || 0) === 0 && (
              <span className="empty-symbols">No named or default exports detected.</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default ImpactSummary;
