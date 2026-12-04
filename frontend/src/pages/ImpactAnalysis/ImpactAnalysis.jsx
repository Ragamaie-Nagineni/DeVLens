import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Sidebar from "../../components/Sidebar/Sidebar";
import Header from "../../components/Header/Header";
import { FiSearch, FiActivity, FiFile } from "react-icons/fi";
import axios from "axios";
import ImpactOverview from "../../components/ImpactAnalysis/ImpactOverview/ImpactOverview";
import ImpactSummary from "../../components/ImpactAnalysis/ImpactSummary/ImpactSummary";
import DependencyTree from "../../components/ImpactAnalysis/DependencyTree/DependencyTree";
import AISuggestions from "../../components/ImpactAnalysis/AISuggestions/AISuggestions";
import "./ImpactAnalysis.css";

function ImpactAnalysis() {
  const navigate = useNavigate();
  const [collapsed, setcollapsed] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [repos, setRepos] = useState([]);
  const [repository, setRepository] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [impactData, setImpactData] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const fetchRepositories = async () => {
      try {
        const user = JSON.parse(localStorage.getItem("user"));
        if (!user?.id) return;

        const res = await axios.get(
          `http://localhost:3000/api/repository/recent/${user.id}`
        );
        const repoList = Array.isArray(res.data) ? res.data : [];
        setRepos(repoList);

        if (repoList.length > 0) {
          const activeId = localStorage.getItem("activeRepositoryId");
          const matched = activeId
            ? repoList.find((r) => String(r.id) === String(activeId))
            : null;
          const initialRepo = matched || repoList[0];
          setRepository(initialRepo);
          localStorage.setItem("activeRepositoryId", String(initialRepo.id));
        }
      } catch (err) {
        console.error(err);
      }
    };

    fetchRepositories();
  }, []);

  const analyzeImpact = async (targetPath, symbol = null, symbolType = null) => {
    const cleanPath = typeof targetPath === "string" ? targetPath.trim() : "";
    if (!repository || !cleanPath) return;

    setAnalyzing(true);
    setErrorMsg("");

    try {
      const response = await axios.get("http://localhost:3000/api/impact-analysis", {
        params: {
          repositoryId: repository.id,
          path: cleanPath,
          ...(symbol ? { symbol, symbolType } : {})
        }
      });

      setImpactData(response.data);
      localStorage.setItem("selectedImpactFile", response.data.target?.path || cleanPath);
    } catch (err) {
      console.error(err);
      setImpactData(null);
      setErrorMsg(
        err.response?.data?.message ||
          "Could not analyze target. Make sure the file or symbol exists in this repository."
      );
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    if (!repository) return;

    const savedFile = localStorage.getItem("selectedImpactFile");
    const repoFiles = Array.isArray(repository.repository_analysis)
      ? repository.repository_analysis
      : [];

    if (savedFile && repoFiles.some((f) => f.file === savedFile)) {
      setSelectedFile({ path: savedFile, type: "file" });
      setQuery(savedFile);
      analyzeImpact(savedFile);
    } else {
      setSelectedFile(null);
      setQuery("");
      setImpactData(null);
    }
  }, [repository?.id]);

  const handleRepoChange = (newRepoId) => {
    const matched = repos.find((r) => String(r.id) === String(newRepoId));
    if (!matched) return;
    localStorage.setItem("activeRepositoryId", String(matched.id));
    localStorage.removeItem("selectedImpactFile");
    setResults([]);
    setErrorMsg("");
    setRepository(matched);
  };

  const searchFiles = async (value) => {
    setQuery(value);
    setErrorMsg("");

    if (!repository || value.trim() === "") {
      setResults([]);
      return;
    }

    try {
      const response = await axios.get(
        `http://localhost:3000/api/repository/${repository.id}/search`,
        { params: { q: value } }
      );
      setResults(Array.isArray(response.data) ? response.data : []);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSelectResult = (item) => {
    setSelectedFile(item);
    setQuery(item.type === "file" ? item.path : `${item.name} (${item.path})`);
    setResults([]);
    localStorage.setItem("selectedImpactFile", item.path);
    analyzeImpact(
      item.path,
      item.type === "file" ? null : item.name,
      item.type === "file" ? null : item.type
    );
  };

  const handleQuickAnalyze = (filePath) => {
    setSelectedFile({ path: filePath, type: "file" });
    setQuery(filePath);
    setResults([]);
    analyzeImpact(filePath);
  };

  const quickPickFiles = (() => {
    const analysis = Array.isArray(repository?.repository_analysis)
      ? repository.repository_analysis
      : [];
    return analysis
      .filter((f) => f?.file && !/(package(-lock)?\.json|vite\.config|eslint\.config)/i.test(f.file))
      .slice(0, 4)
      .map((f) => f.file);
  })();

  return (
    <>
      <Header />
      <Sidebar collapsed={collapsed} setcollapsed={setcollapsed} />

      <div className={collapsed ? "impact-page collapsed" : "impact-page"}>
        <div className="impactAnalysis-header">
          <div>
            <h1>Impact Analysis</h1>
            <p>Analyze downstream blast radius, affected functions, and AI refactor risks before modifying code.</p>
          </div>

          <select
            className="impact-repo-select"
            value={repository ? String(repository.id) : ""}
            onChange={(e) => handleRepoChange(e.target.value)}
            disabled={repos.length === 0}
          >
            {repos.length === 0 ? (
              <option value="">No Repositories Analyzed</option>
            ) : (
              repos.map((r) => (
                <option key={r.id} value={String(r.id)}>
                  {r.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="impactAnalysis-search-section">
          <h2>
            <FiActivity /> Analyze Target
          </h2>

          <form
            className="impactAnalysis-search-box"
            onSubmit={(e) => {
              e.preventDefault();
              analyzeImpact(
                selectedFile?.path || query,
                selectedFile?.type && selectedFile.type !== "file" ? selectedFile.name : null,
                selectedFile?.type && selectedFile.type !== "file" ? selectedFile.type : null
              );
            }}
          >
            <div className="impactAnalysis-input-wrapper">
              <FiSearch className="impactAnalysis-search-icon" />
              <input
                type="text"
                placeholder={
                  repository
                    ? `Search file, function, or class in ${repository.name}...`
                    : "Analyze a repository on the Dashboard first..."
                }
                value={query}
                disabled={!repository}
                onChange={(e) => {
                  setSelectedFile(null);
                  searchFiles(e.target.value);
                }}
              />

              {results.length > 0 && (
                <div className="impact-dropdown">
                  {results.map((item, index) => (
                    <div
                      key={index}
                      className="impact-dropdown-item"
                      onClick={() => handleSelectResult(item)}
                    >
                      <span className={`result-type-tag tag-${item.type}`}>
                        {item.type}
                      </span>
                      <span className="result-label">
                        {item.type === "file" ? item.path : `${item.name} — ${item.path}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="impactAnalysis-btn"
              disabled={!repository || analyzing || (!selectedFile && !query.trim())}
            >
              {analyzing ? "Analyzing..." : "Analyze"}
            </button>
          </form>

          {selectedFile && (
            <p className="impactAnalysis-selected">
              <FiFile /> Selected: <strong>{selectedFile.path}</strong>
              {selectedFile.type && selectedFile.type !== "file" ? ` (${selectedFile.name})` : ""}
            </p>
          )}

          {errorMsg && <p className="impactAnalysis-error">{errorMsg}</p>}

          {quickPickFiles.length > 0 && (
            <div className="impactAnalysis-quickpicks">
              <span>Quick pick:</span>
              {quickPickFiles.map((filePath) => (
                <button
                  key={filePath}
                  type="button"
                  className="quickpick-chip"
                  onClick={() => handleQuickAnalyze(filePath)}
                >
                  {filePath}
                </button>
              ))}
            </div>
          )}
        </div>

        {impactData && (
          <>
            <ImpactOverview impactData={impactData} />
            <ImpactSummary impactData={impactData} />
            <DependencyTree
              impactData={impactData}
              onSelectFile={(filePath) => handleQuickAnalyze(filePath)}
            />
            <AISuggestions
              impactData={impactData}
              onAskAIChat={() =>
                navigate("/aichat", {
                  state: { repositoryId: repository?.id }
                })
              }
            />
          </>
        )}
      </div>
    </>
  );
}

export default ImpactAnalysis;
