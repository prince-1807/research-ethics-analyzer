const CHECKLIST_ITEMS = [
  "Informed consent",
  "Voluntary participation",
  "Right to withdraw",
  "Privacy protection",
  "Data retention and deletion",
  "Ethics committee approval",
  "Participant safety measures",
  "Data confidentiality",
  "Risk mitigation plan",
  "Research transparency",
];

const RISK_COLORS = {
  High: "#EF4444",
  Medium: "#F59E0B",
  Low: "#22C55E",
};

const STORAGE_KEYS = {
  history: "rea_history",
  latestResult: "rea_latest_result",
  proposalText: "rea_proposal_text",
  proposalTitle: "rea_proposal_title",
  checklist: "rea_checklist",
};

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function defaultChecklist() {
  const obj = {};
  for (const item of CHECKLIST_ITEMS) {
    obj[item] = false;
  }
  return obj;
}

const state = {
  page: "dashboard",
  history: loadJson(STORAGE_KEYS.history, []),
  latestResult: loadJson(STORAGE_KEYS.latestResult, null),
  proposalText: localStorage.getItem(STORAGE_KEYS.proposalText) || "",
  proposalTitle: localStorage.getItem(STORAGE_KEYS.proposalTitle) || "",
  checklist: { ...defaultChecklist(), ...loadJson(STORAGE_KEYS.checklist, {}) },
  uploadMessage: null,
  analysisFeedback: null,
  isAnalyzing: false,
  selectedHistoryIndex: 0,
  charts: {
    dashboard: null,
    distribution: null,
  },
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function destroyChart(key) {
  if (state.charts[key]) {
    state.charts[key].destroy();
    state.charts[key] = null;
  }
}

function statusPillClass(status) {
  if (status === "High Risk") return "status-pill status-high";
  if (status === "Moderate Risk") return "status-pill status-moderate";
  return "status-pill status-low";
}

async function downloadReport(result, filename) {
  const response = await fetch("/api/report", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: result.title || "Untitled Proposal",
      date: result.date || "",
      score: result.score ?? 100,
      status: result.status || "Low Risk",
      findings: result.findings || [],
      checklist: result.checklist || {},
      filename,
    }),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to generate PDF report.");
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/* =====================================================
   PAGE RENDERERS
   ===================================================== */

function renderDashboard(container) {
  const history = state.history;
  const total = history.length;
  const high = history.filter((h) => h.status === "High Risk").length;
  const moderate = history.filter((h) => h.status === "Moderate Risk").length;
  const low = history.filter((h) => h.status === "Low Risk").length;

  container.innerHTML = `
    <div class="hero">
      <h1>🛡️ Research Ethics Analyzer</h1>
      <p>Intelligent preliminary screening for ethical concerns in academic research proposals.</p>
    </div>

    <div class="metrics-grid-4">
      <div class="metric-card">
        <div class="metric-label">Total Analyses</div>
        <div class="metric-value">${total}</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">High Risk</div>
        <div class="metric-value">${high}</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Moderate Risk</div>
        <div class="metric-value">${moderate}</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Low Risk</div>
        <div class="metric-value">${low}</div>
      </div>
    </div>

    <h2>Welcome to your workspace</h2>
    <p>Analyze research proposals, detect ethical concerns, review recommendations and generate detailed reports.</p>

    ${
      total > 0
        ? `
      <h3>Analysis Overview</h3>
      <div class="chart-box donut-box">
        <canvas id="dashboard-donut-chart"></canvas>
      </div>
    `
        : `
      <div class="alert alert-info">
        No analysis history yet. Visit <strong>Risk Analysis</strong> to screen your first research proposal.
      </div>
    `
    }
  `;

  if (total > 0 && window.Chart) {
    destroyChart("dashboard");
    const ctx = document.getElementById("dashboard-donut-chart");
    state.charts.dashboard = new window.Chart(ctx, {
      type: "doughnut",
      data: {
        labels: ["High Risk", "Moderate Risk", "Low Risk"],
        datasets: [
          {
            data: [high, moderate, low],
            backgroundColor: ["#EF4444", "#F59E0B", "#22C55E"],
            borderColor: "#0B1120",
            borderWidth: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "55%",
        plugins: {
          legend: {
            position: "right",
            labels: { color: "#FFFFFF", font: { size: 13 } },
          },
        },
      },
    });
  }
}

function renderAnalysisResults(result) {
  const riskCounts = { High: 0, Medium: 0, Low: 0 };
  for (const finding of result.findings || []) {
    if (riskCounts[finding.level] !== undefined) {
      riskCounts[finding.level] += 1;
    }
  }

  const findingsHtml =
    result.findings && result.findings.length > 0
      ? result.findings
          .map((finding) => {
            const color = RISK_COLORS[finding.level] || "#A78BFA";
            const sentencesHtml = (finding.sentences || [])
              .map(
                (item) =>
                  `<div class="highlight-card">${escapeHtml(item.sentence)}</div>`
              )
              .join("");
            return `
              <div class="risk-card" style="border-left-color: ${color};">
                <h3>${escapeHtml(finding.category)}</h3>
                <p style="color: ${color};"><strong>${escapeHtml(finding.level.toUpperCase())} RISK</strong></p>
                <p>${escapeHtml(finding.message)}</p>
                <p><strong>Suggested Action:</strong> ${escapeHtml(finding.action)}</p>
              </div>
              <p><strong>Flagged sentences:</strong></p>
              ${sentencesHtml}
            `;
          })
          .join("")
      : `<div class="alert alert-success">No concerns were detected by the current keyword rules.</div>`;

  const recommendationsHtml =
    result.findings && result.findings.length > 0
      ? result.findings
          .map(
            (finding) =>
              `<div class="alert alert-info"><strong>${escapeHtml(finding.category)}:</strong> ${escapeHtml(finding.action)}</div>`
          )
          .join("")
      : `<div class="alert alert-success">No keyword-based risk findings. Continue reviewing all ethical requirements manually.</div>`;

  return `
    <hr class="divider" />
    <h2>📊 Analysis Results</h2>

    <div class="metrics-grid-3">
      <div class="metric-card">
        <div class="metric-label">Safety Score</div>
        <div class="metric-value">${result.score}/100</div>
        <div class="progress-track">
          <div class="progress-fill" style="width: ${result.score}%;"></div>
        </div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Risk Categories</div>
        <div class="metric-value">${result.findings.length}</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Overall Status</div>
        <div class="metric-value">${escapeHtml(result.status)}</div>
      </div>
    </div>

    <h3>Risk Distribution</h3>
    <div class="chart-box">
      <canvas id="risk-distribution-chart"></canvas>
    </div>

    <h2>🚨 Detailed Risk Findings</h2>
    ${findingsHtml}

    <hr class="divider" />
    <h2>💡 Improvement Recommendations</h2>
    ${recommendationsHtml}

    <button id="download-latest-pdf-btn" class="btn-primary" type="button">
      📥 Download Complete PDF Report
    </button>
    <div id="pdf-download-error"></div>
  `;
}

function renderRiskAnalysis(container) {
  const uploadAlert = state.uploadMessage
    ? `<div class="alert alert-${state.uploadMessage.type}">${escapeHtml(state.uploadMessage.text)}</div>`
    : "";

  const feedbackAlert = state.analysisFeedback
    ? `<div class="alert alert-${state.analysisFeedback.type}">${escapeHtml(state.analysisFeedback.text)}</div>`
    : "";

  container.innerHTML = `
    <h1>🔍 Research Risk Analysis</h1>
    <p>Enter your research proposal or upload a PDF/TXT document.</p>

    <div class="field-group">
      <label class="field-label" for="proposal-title-input">Research Proposal Title</label>
      <input
        id="proposal-title-input"
        type="text"
        placeholder="Enter your research title"
        value="${escapeHtml(state.proposalTitle)}"
      />
    </div>

    <div class="field-group">
      <label class="field-label">Upload Research Proposal</label>
      <label id="file-dropzone" class="file-uploader" for="proposal-file-input">
        <input id="proposal-file-input" type="file" accept=".pdf,.txt" />
        <div class="uploader-title">Drag and drop or click to upload PDF / TXT</div>
        <div class="caption">Supported formats: PDF, TXT</div>
      </label>
      ${uploadAlert}
    </div>

    <div class="field-group">
      <label class="field-label" for="proposal-text-input">Research Proposal Content</label>
      <textarea
        id="proposal-text-input"
        placeholder="Paste your research proposal here..."
      >${escapeHtml(state.proposalText)}</textarea>
    </div>

    <button id="analyze-btn" class="btn-primary" type="button" ${state.isAnalyzing ? "disabled" : ""}>
      ${
        state.isAnalyzing
          ? `<span class="spinner"></span>Analyzing ethical concerns...`
          : `🚀 Analyze Research Proposal`
      }
    </button>

    ${feedbackAlert}

    ${state.latestResult ? renderAnalysisResults(state.latestResult) : ""}
  `;

  const titleInput = document.getElementById("proposal-title-input");
  const textInput = document.getElementById("proposal-text-input");
  const fileInput = document.getElementById("proposal-file-input");
  const dropzone = document.getElementById("file-dropzone");
  const analyzeBtn = document.getElementById("analyze-btn");

  titleInput.addEventListener("input", (e) => {
    state.proposalTitle = e.target.value;
    localStorage.setItem(STORAGE_KEYS.proposalTitle, state.proposalTitle);
  });

  textInput.addEventListener("input", (e) => {
    state.proposalText = e.target.value;
    localStorage.setItem(STORAGE_KEYS.proposalText, state.proposalText);
  });

  async function handleFile(file) {
    if (!file) return;
    const nameLower = file.name.toLowerCase();
    if (!nameLower.endsWith(".pdf") && !nameLower.endsWith(".txt")) {
      state.uploadMessage = {
        type: "error",
        text: "Unsupported file type. Please upload a PDF or TXT document.",
      };
      render();
      return;
    }

    try {
      let extractedText = "";
      if (nameLower.endsWith(".txt")) {
        extractedText = await file.text();
      } else {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/extract-pdf", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.detail || "Unable to read PDF document.");
        }
        extractedText = data.text || "";
      }

      state.proposalText = extractedText;
      localStorage.setItem(STORAGE_KEYS.proposalText, extractedText);
      state.uploadMessage = {
        type: "success",
        text: `Successfully loaded ${file.name}`,
      };
    } catch (err) {
      state.uploadMessage = {
        type: "error",
        text: `Unable to read document: ${err.message}`,
      };
    }
    render();
  }

  fileInput.addEventListener("change", (e) => handleFile(e.target.files[0]));

  dropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("dragover");
  });
  dropzone.addEventListener("dragleave", () => {
    dropzone.classList.remove("dragover");
  });
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    handleFile(e.dataTransfer.files[0]);
  });

  analyzeBtn.addEventListener("click", async () => {
    if (!state.proposalText.trim()) {
      state.analysisFeedback = {
        type: "warning",
        text: "Please enter or upload a research proposal.",
      };
      render();
      return;
    }

    state.isAnalyzing = true;
    state.analysisFeedback = null;
    render();

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: state.proposalTitle,
          text: state.proposalText,
          checklist: state.checklist,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        throw new Error(result.detail || "Analysis failed.");
      }

      state.latestResult = result;
      state.history.push(result);
      state.selectedHistoryIndex = state.history.length - 1;
      saveJson(STORAGE_KEYS.latestResult, state.latestResult);
      saveJson(STORAGE_KEYS.history, state.history);
    } catch (err) {
      state.analysisFeedback = {
        type: "error",
        text: err.message,
      };
    } finally {
      state.isAnalyzing = false;
      render();
    }
  });

  if (state.latestResult && window.Chart) {
    const counts = { High: 0, Medium: 0, Low: 0 };
    for (const f of state.latestResult.findings || []) {
      if (counts[f.level] !== undefined) counts[f.level] += 1;
    }
    destroyChart("distribution");
    const ctx = document.getElementById("risk-distribution-chart");
    state.charts.distribution = new window.Chart(ctx, {
      type: "bar",
      data: {
        labels: ["High", "Medium", "Low"],
        datasets: [
          {
            label: "Count",
            data: [counts.High, counts.Medium, counts.Low],
            backgroundColor: ["#EF4444", "#F59E0B", "#22C55E"],
            borderRadius: 6,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
        },
        scales: {
          x: {
            ticks: { color: "#FFFFFF" },
            grid: { color: "rgba(148, 163, 184, 0.15)" },
          },
          y: {
            beginAtZero: true,
            ticks: { color: "#FFFFFF", precision: 0 },
            grid: { color: "rgba(148, 163, 184, 0.15)" },
          },
        },
      },
    });
  }

  const downloadBtn = document.getElementById("download-latest-pdf-btn");
  if (downloadBtn) {
    downloadBtn.addEventListener("click", async () => {
      const errBox = document.getElementById("pdf-download-error");
      errBox.innerHTML = "";
      downloadBtn.disabled = true;
      try {
        await downloadReport(state.latestResult, "Research_Ethics_Report.pdf");
      } catch (err) {
        errBox.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      } finally {
        downloadBtn.disabled = false;
      }
    });
  }
}

function renderChecklist(container) {
  const completed = CHECKLIST_ITEMS.filter((item) => state.checklist[item]).length;
  const total = CHECKLIST_ITEMS.length;
  const percentage = Math.floor((completed / total) * 100);

  const itemsHtml = CHECKLIST_ITEMS.map(
    (item, idx) => `
      <label class="checklist-item" for="check-${idx}">
        <input
          id="check-${idx}"
          type="checkbox"
          data-item="${escapeHtml(item)}"
          ${state.checklist[item] ? "checked" : ""}
        />
        <span>${escapeHtml(item)}</span>
      </label>
    `
  ).join("");

  container.innerHTML = `
    <h1>📋 Research Ethics Checklist</h1>
    <p>Review the ethical requirements addressed in your study.</p>

    <h3>Review Requirements</h3>
    <div class="checklist-list">
      ${itemsHtml}
    </div>

    <hr class="divider" />
    <div class="metric-card" style="margin-bottom: 16px;">
      <div class="metric-label">Checklist Completion</div>
      <div class="metric-value">${percentage}%</div>
      <div class="progress-track">
        <div class="progress-fill" style="width: ${percentage}%;"></div>
      </div>
    </div>

    <p><strong>${completed} of ${total} requirements addressed.</strong></p>

    ${
      percentage === 100
        ? `<div class="alert alert-success">All checklist items have been marked addressed.</div>`
        : `<div class="alert alert-warning">Some checklist items still need attention.</div>`
    }

    <button id="save-checklist-btn" class="btn-primary" type="button">
      Save Checklist Results
    </button>
    <div id="checklist-save-msg"></div>
  `;

  container.querySelectorAll('input[type="checkbox"]').forEach((checkbox) => {
    checkbox.addEventListener("change", (e) => {
      const item = e.target.dataset.item;
      state.checklist[item] = e.target.checked;
      saveJson(STORAGE_KEYS.checklist, state.checklist);
      render();
    });
  });

  document.getElementById("save-checklist-btn").addEventListener("click", () => {
    const msgBox = document.getElementById("checklist-save-msg");
    saveJson(STORAGE_KEYS.checklist, state.checklist);

    if (state.latestResult) {
      state.latestResult.checklist = { ...state.checklist };
      saveJson(STORAGE_KEYS.latestResult, state.latestResult);
      if (state.history.length > 0) {
        state.history[state.history.length - 1].checklist = { ...state.checklist };
        saveJson(STORAGE_KEYS.history, state.history);
      }
      msgBox.innerHTML = `<div class="alert alert-success">Checklist saved to the latest analysis.</div>`;
    } else {
      msgBox.innerHTML = `<div class="alert alert-info">Your checklist selections are saved in this browser. Run an analysis to include them in a report.</div>`;
    }
  });
}

function renderHistory(container) {
  const history = state.history;

  if (history.length === 0) {
    container.innerHTML = `
      <h1>📊 Reports &amp; Analysis History</h1>
      <div class="alert alert-info">No previous analyses available.</div>
    `;
    return;
  }

  if (state.selectedHistoryIndex >= history.length) {
    state.selectedHistoryIndex = history.length - 1;
  }
  const selected = history[state.selectedHistoryIndex];

  const rowsHtml = history
    .map(
      (item) => `
        <tr>
          <td>${escapeHtml(item.title)}</td>
          <td>${escapeHtml(item.date)}</td>
          <td>${item.score}</td>
          <td><span class="${statusPillClass(item.status)}">${escapeHtml(item.status)}</span></td>
          <td>${(item.findings || []).length}</td>
        </tr>
      `
    )
    .join("");

  const optionsHtml = history
    .map(
      (item, idx) => `
        <option value="${idx}" ${idx === state.selectedHistoryIndex ? "selected" : ""}>
          ${escapeHtml(item.title)} - ${escapeHtml(item.date)}
        </option>
      `
    )
    .join("");

  container.innerHTML = `
    <h1>📊 Reports &amp; Analysis History</h1>
    <p>Total completed analyses: <strong>${history.length}</strong></p>

    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Proposal</th>
            <th>Date</th>
            <th>Safety Score</th>
            <th>Risk Status</th>
            <th>Findings</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>

    <h3>View Previous Assessment</h3>
    <div class="field-group">
      <label class="field-label" for="history-select">Select a proposal</label>
      <select id="history-select">
        ${optionsHtml}
      </select>
    </div>

    <div class="metric-card" style="margin-bottom: 16px;">
      <div class="metric-label">Previous Safety Score</div>
      <div class="metric-value">${selected.score}/100</div>
    </div>

    <p><strong>Status:</strong> ${escapeHtml(selected.status)}</p>

    <div style="display: flex; gap: 12px; flex-wrap: wrap;">
      <button id="download-selected-btn" class="btn-primary" style="flex: 1; min-width: 220px;" type="button">
        📥 Download Selected Report
      </button>
      <button id="clear-history-btn" class="btn-secondary" type="button">
        Clear History
      </button>
    </div>
    <div id="history-error"></div>

    <hr class="divider" />
    <p class="caption">
      Analysis history is stored locally in your browser (localStorage). It is not permanent server database storage.
    </p>
  `;

  document.getElementById("history-select").addEventListener("change", (e) => {
    state.selectedHistoryIndex = Number(e.target.value);
    render();
  });

  document.getElementById("download-selected-btn").addEventListener("click", async () => {
    const errBox = document.getElementById("history-error");
    errBox.innerHTML = "";
    try {
      await downloadReport(selected, "Previous_Ethics_Report.pdf");
    } catch (err) {
      errBox.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  });

  document.getElementById("clear-history-btn").addEventListener("click", () => {
    state.history = [];
    state.latestResult = null;
    state.selectedHistoryIndex = 0;
    saveJson(STORAGE_KEYS.history, []);
    localStorage.removeItem(STORAGE_KEYS.latestResult);
    render();
  });
}

/* =====================================================
   ROUTER & BOOTSTRAP
   ===================================================== */

function render() {
  destroyChart("dashboard");
  destroyChart("distribution");

  const container = document.getElementById("page-container");
  if (state.page === "dashboard") renderDashboard(container);
  else if (state.page === "analysis") renderRiskAnalysis(container);
  else if (state.page === "checklist") renderChecklist(container);
  else if (state.page === "history") renderHistory(container);

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.page === state.page);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  const sidebar = document.getElementById("sidebar");
  const mobileBtn = document.getElementById("mobile-menu-btn");

  mobileBtn.addEventListener("click", () => {
    sidebar.classList.toggle("open");
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.page = btn.dataset.page;
      sidebar.classList.remove("open");
      render();
    });
  });

  render();
});
