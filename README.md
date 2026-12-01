# Research Ethics Analyzer (Vercel Edition)

A Vercel-native conversion of the **Research Ethics Analyzer** web application. It preserves the full rule-based NLP ethics screening engine, contextual negation handling, safety score calculation, PDF/TXT upload & text extraction, ReportLab PDF report generation, interactive charts, and dark theme.

## Project Structure

```text
research-ethics-analyzer/
├── api/
│   ├── analyzer.py      # Risk rules, negation check, scoring, pypdf & reportlab logic
│   └── index.py         # FastAPI serverless entrypoint (/api/analyze, /api/extract-pdf, /api/report)
├── public/
│   ├── index.html       # Web app shell
│   ├── styles.css       # Custom dark theme matching the original Streamlit UI
│   └── app.js           # Dashboard, Risk Analysis, Ethics Checklist, Reports & History
├── requirements.txt     # Lightweight Python dependencies for Vercel
└── vercel.json          # Vercel routing (/api/* -> /api/index.py)
```


