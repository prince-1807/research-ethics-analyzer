from datetime import datetime
import io
import os
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

try:
    from .analyzer import (
        CHECKLIST_ITEMS,
        analyze_proposal,
        calculate_score,
        extract_pdf,
        generate_pdf,
        get_risk_status,
    )
except ImportError:
    from analyzer import (
        CHECKLIST_ITEMS,
        analyze_proposal,
        calculate_score,
        extract_pdf,
        generate_pdf,
        get_risk_status,
    )


app = FastAPI(title="Research Ethics Analyzer API", version="2.0")


class AnalyzeRequest(BaseModel):
    title: str = ""
    text: str
    checklist: dict[str, bool] = Field(default_factory=dict)


class ReportRequest(BaseModel):
    title: str = "Untitled Proposal"
    date: str = ""
    score: int = 100
    status: str = "Low Risk"
    findings: list[dict[str, Any]] = Field(default_factory=list)
    checklist: dict[str, bool] = Field(default_factory=dict)
    filename: str = "Research_Ethics_Report.pdf"


@app.get("/api/health")
def health() -> dict[str, str]:
    """Health check endpoint."""
    return {"status": "ok", "version": "2.0"}


@app.get("/api/checklist-items")
def checklist_items() -> dict[str, list[str]]:
    """Return the default ethics checklist items."""
    return {"items": CHECKLIST_ITEMS}


@app.post("/api/analyze")
def analyze(payload: AnalyzeRequest) -> dict[str, Any]:
    """Analyze proposal text for ethical risks and compute safety score."""
    if not payload.text.strip():
        raise HTTPException(status_code=400, detail="Proposal text must not be empty.")

    findings = analyze_proposal(payload.text)
    score = calculate_score(findings)
    status, emoji = get_risk_status(score)

    return {
        "title": payload.title.strip() or "Untitled Proposal",
        "date": datetime.now().strftime("%d %B %Y, %I:%M %p"),
        "score": score,
        "status": status,
        "emoji": emoji,
        "findings": findings,
        "text": payload.text,
        "checklist": payload.checklist,
    }


@app.post("/api/extract-pdf")
async def extract_pdf_endpoint(file: UploadFile = File(...)) -> dict[str, str]:
    """Extract text content from an uploaded PDF or TXT proposal file."""
    filename = (file.filename or "").lower()
    content = await file.read()

    if filename.endswith(".pdf"):
        try:
            text = extract_pdf(io.BytesIO(content))
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Unable to read document: {exc}") from exc
        return {"text": text, "filename": file.filename or "document.pdf"}

    if filename.endswith(".txt"):
        return {
            "text": content.decode("utf-8", errors="replace"),
            "filename": file.filename or "document.txt",
        }

    raise HTTPException(status_code=400, detail="Unsupported file type. Upload a PDF or TXT file.")


@app.post("/api/report")
def report(payload: ReportRequest) -> Response:
    """Generate and return a downloadable PDF screening report."""
    pdf_bytes = generate_pdf(payload.model_dump())
    safe_name = os.path.basename(payload.filename) or "Research_Ethics_Report.pdf"
    if not safe_name.lower().endswith(".pdf"):
        safe_name += ".pdf"

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}"'},
    )


PUBLIC_DIR = Path(__file__).resolve().parent.parent / "public"
if not os.environ.get("VERCEL") and PUBLIC_DIR.exists():
    app.mount("/", StaticFiles(directory=str(PUBLIC_DIR), html=True), name="static")
