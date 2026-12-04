import "./ImpactOverview.css";
import {
    FiAlertTriangle,
    FiFile,
    FiCode,
    FiLayers,
} from "react-icons/fi";

function ImpactOverview({ impactData }) {
    const riskColorMap = {
        low: "#4ade80",
        medium: "#facc15",
        high: "#fb923c",
        critical: "#f87171",
    };
    const riskColor = riskColorMap[(impactData.overallRisk || "low").toLowerCase()] || "#ffffff";

    return (
        <div className="impactOverview">

            <div className="impactOverview-header">
                <h2>Impact Overview — <span>{impactData.target?.path}</span></h2>
            </div>

            <div className="impactOverview-grid">

                <div className="impact-card">
                    <div className="impact-card-icon">
                        <FiAlertTriangle />
                    </div>

                    <div className="impact-card-content">
                        <span>Overall Risk</span>
                        <h3 style={{ color: riskColor }}>{impactData.overallRisk}</h3>
                    </div>
                </div>

                <div className="impact-card">
                    <div className="impact-card-icon">
                        <FiFile />
                    </div>

                    <div className="impact-card-content">
                        <span>Files Impacted</span>
                        <h3>
                            {impactData.filesImpacted}
                            {typeof impactData.directCount === "number" && (
                                <small style={{ fontSize: "0.75rem", color: "#9ea7d7", marginLeft: "6px" }}>
                                    ({impactData.directCount} direct)
                                </small>
                            )}
                        </h3>
                    </div>
                </div>

                <div className="impact-card">
                    <div className="impact-card-icon">
                        <FiCode />
                    </div>

                    <div className="impact-card-content">
                        <span>Functions Impacted</span>
                        <h3>{impactData.functionsImpacted}</h3>
                    </div>
                </div>

                <div className="impact-card">
                    <div className="impact-card-icon">
                        <FiLayers />
                    </div>

                    <div className="impact-card-content">
                        <span>Dependency Depth</span>
                        <h3>{impactData.dependencyDepth} {impactData.dependencyDepth === 1 ? "hop" : "hops"}</h3>
                    </div>
                </div>

            </div>

        </div>
    );
}

export default ImpactOverview;
