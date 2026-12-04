import "./DependencyTree.css";
import { FiGitBranch, FiFile, FiArrowRight } from "react-icons/fi";

function DependencyTree({ impactData, onSelectFile }) {
    const levels = impactData?.dependencyLevels || [];
    const dependencies = impactData?.dependencyTree || [];

    return (
        <div className="dependencyTree">
            <div className="dependencyTree-header">
                <h2>
                    <FiGitBranch />
                    Dependency Tree
                </h2>
                <p>
                    Downstream propagation from <code>{impactData?.target?.path}</code> (click any affected file to trace its impact).
                </p>
            </div>

            <div className="dependencyTree-card">
                {dependencies.length === 0 ? (
                    <div className="dependencyTree-empty">
                        <FiFile className="dependencyTree-empty-icon" />
                        <h3>No Downstream Dependents</h3>
                        <p>
                            No other files in this repository import <code>{impactData?.target?.path}</code>.
                        </p>
                    </div>
                ) : levels.length > 0 ? (
                    <div className="dependencyTree-levels">
                        {levels.map((level) => (
                            <div key={level.depth} className="dependencyTree-level-group">
                                <div className="level-badge">
                                    <span>{level.label}</span>
                                    <span className="level-count">{level.files.length} file{level.files.length === 1 ? "" : "s"}</span>
                                </div>

                                <div className="dependencyTree-list">
                                    {level.files.map((item, idx) => (
                                        <div
                                            key={`${level.depth}-${idx}`}
                                            className="dependencyTree-node clickable"
                                            onClick={() => onSelectFile && onSelectFile(item.path)}
                                            title="Click to analyze this file's impact"
                                        >
                                            <div className="node-left">
                                                <FiFile />
                                                <div>
                                                    <span className="node-path">{item.path}</span>
                                                    {item.importedFrom && (
                                                        <small className="node-via">imports {item.importedFrom}</small>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="node-right">
                                                <span className="node-fn-count">{item.functionsCount ?? 0} fns</span>
                                                <FiArrowRight className="node-arrow" />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="dependencyTree-list">
                        {dependencies.map((item, index) => (
                            <div
                                key={index}
                                className="dependencyTree-node clickable"
                                onClick={() => onSelectFile && onSelectFile(item.path)}
                            >
                                <div className="node-left">
                                    <FiFile />
                                    <span className="node-path">{item.path}</span>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

export default DependencyTree;
