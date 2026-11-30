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

## Deploy to Vercel

### Option A: Deploy via GitHub + Vercel Dashboard (Recommended)
1. Push this folder to a GitHub repository.
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. Leave the framework preset as **Other** (Vercel auto-detects `public/` and `api/index.py` via `vercel.json`).
4. Click **Deploy**.

### Option B: Deploy via Vercel CLI (`npx vercel`)
```bash
npx vercel
```
Follow the login/project prompts, then deploy to production with:
```bash
npx vercel --prod
```

## Run Locally

```bash
python -m venv .venv
.venv\Scripts\activate      # Windows
pip install -r requirements.txt
uvicorn api.index:app --reload
```
Then open `http://127.0.0.1:8000` in your browser.
