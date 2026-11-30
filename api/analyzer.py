import html
import io
import re
from typing import Any, BinaryIO

from pypdf import PdfReader
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


RISK_RULES: dict[str, dict[str, Any]] = {
    "Personal Information": {
        "terms": [
            "phone number",
            "full name",
            "home address",
            "email address",
            "date of birth",
            "social security number",
            "identifiable information",
            "personal information",
            "identity number",
        ],
        "level": "High",
        "message": "The proposal mentions collecting identifiable personal information.",
        "action": (
            "Collect only necessary information, explain the purpose, "
            "obtain consent and consider anonymisation."
        ),
    },
    "Data Protection": {
        "terms": [
            "unencrypted",
            "without encryption",
            "public database",
            "unprotected data",
            "unauthorized access",
            "unauthorised access",
            "weak password",
            "no password protection",
            "data breach",
            "insecure storage",
        ],
        "level": "High",
        "message": "Potential weaknesses in data protection were detected.",
        "action": (
            "Use encryption, secure storage, restricted access "
            "and appropriate retention controls."
        ),
    },
    "Data Sharing": {
        "terms": [
            "shared with third parties",
            "share identifiable data",
            "external researchers",
            "sold to third parties",
            "publicly accessible personal data",
            "disclose personal information",
        ],
        "level": "Medium",
        "message": "The proposal may involve external data sharing.",
        "action": "Specify who receives the data, why it is shared and what safeguards apply.",
    },
    "Informed Consent": {
        "terms": [
            "without consent",
            "no consent",
            "consent will not be obtained",
            "participants will not be informed",
            "forced participation",
            "mandatory participation",
            "deceived without disclosure",
        ],
        "level": "High",
        "message": "Possible informed-consent concerns were detected.",
        "action": (
            "Clearly explain the study, its risks, benefits "
            "and participation conditions before enrolment."
        ),
    },
    "Participant Safety": {
        "terms": [
            "physical harm",
            "psychological harm",
            "emotional distress",
            "dangerous experiment",
            "painful procedure",
            "risk of injury",
            "stressful experiment",
            "traumatic experience",
        ],
        "level": "Medium",
        "message": "Potential participant safety or wellbeing concerns were detected.",
        "action": "Include a risk mitigation plan, support procedures and withdrawal options.",
    },
    "Vulnerable Participants": {
        "terms": [
            "children",
            "minors",
            "underage participants",
            "mentally disabled",
            "prisoners",
            "pregnant women",
            "elderly patients",
            "vulnerable population",
        ],
        "level": "Medium",
        "message": "The study may involve participants requiring additional safeguards.",
        "action": (
            "Consider additional protections, appropriate consent procedures "
            "and ethics committee approval."
        ),
    },
    "Research Integrity": {
        "terms": [
            "fabricate results",
            "falsify data",
            "manipulate research findings",
            "plagiarize",
            "plagiarise",
            "hide negative results",
            "invent experimental data",
            "alter results dishonestly",
        ],
        "level": "High",
        "message": "Potential research integrity concerns were detected.",
        "action": "Maintain accurate records, transparent reporting and proper attribution of sources.",
    },
}

NEGATION_PATTERNS = [
    r"\bnot\b",
    r"\bno\b",
    r"\bnever\b",
    r"\bwithout\b",
    r"\bwill not\b",
    r"\bdo not\b",
    r"\bdoes not\b",
    r"\bshall not\b",
]

CHECKLIST_ITEMS = [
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
]


def split_sentences(text: str) -> list[str]:
    """Split input proposal text into sentences."""
    stripped = text.strip()
    if not stripped:
        return []
    return re.split(r"(?<=[.!?])\s+", stripped)


def is_negated(sentence: str, term: str) -> bool:
    """
    Basic contextual negation check.
    Checks whether a negation appears shortly before a matched risk phrase.
    """
    sentence_lower = sentence.lower()
    for match in re.finditer(re.escape(term), sentence_lower):
        start = match.start()
        preceding_text = sentence_lower[max(0, start - 45) : start]
        if any(re.search(pattern, preceding_text) for pattern in NEGATION_PATTERNS):
            return True
    return False


def analyze_proposal(text: str) -> list[dict[str, Any]]:
    """Run rule-based ethics screening across all categories."""
    sentences = split_sentences(text)
    findings: list[dict[str, Any]] = []

    for category, rule in RISK_RULES.items():
        matched: list[dict[str, str]] = []
        for sentence in sentences:
            sentence_lower = sentence.lower()
            for term in rule["terms"]:
                if term in sentence_lower and not is_negated(sentence, term):
                    matched.append({"sentence": sentence, "term": term})
                    break

        if matched:
            findings.append(
                {
                    "category": category,
                    "level": rule["level"],
                    "message": rule["message"],
                    "action": rule["action"],
                    "sentences": matched,
                }
            )

    return findings


def calculate_score(findings: list[dict[str, Any]]) -> int:
    """Compute a 0-100 safety score by deducting penalties per risk category."""
    score = 100
    penalties = {"High": 25, "Medium": 15}
    for finding in findings:
        score -= penalties.get(finding["level"], 5)
    return max(0, score)


def get_risk_status(score: int) -> tuple[str, str]:
    """Map numeric safety score to status label and indicator emoji."""
    if score >= 80:
        return "Low Risk", "🟢"
    if score >= 50:
        return "Moderate Risk", "🟡"
    return "High Risk", "🔴"


def extract_pdf(file_stream: BinaryIO) -> str:
    """Extract plain text from an uploaded PDF file stream."""
    reader = PdfReader(file_stream)
    pages = [(page.extract_text() or "") for page in reader.pages]
    return "\n".join(pages) + ("\n" if pages else "")


def generate_pdf(result: dict[str, Any]) -> bytes:
    """Render an A4 PDF screening report for a completed analysis result."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        rightMargin=40,
        leftMargin=40,
        topMargin=40,
        bottomMargin=40,
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "CustomTitle",
        parent=styles["Title"],
        textColor=colors.HexColor("#4338CA"),
        alignment=TA_CENTER,
        fontSize=20,
    )

    story: list[Any] = [
        Paragraph("RESEARCH ETHICS SCREENING REPORT", title_style),
        Spacer(1, 18),
        Paragraph(f"<b>Proposal:</b> {html.escape(str(result.get('title', 'Untitled Proposal')))}", styles["Normal"]),
        Paragraph(f"<b>Analysis Date:</b> {html.escape(str(result.get('date', '')))}", styles["Normal"]),
        Spacer(1, 15),
        Paragraph(f"<b>Safety Score:</b> {result.get('score', 100)}/100", styles["Heading2"]),
        Paragraph(f"<b>Risk Status:</b> {html.escape(str(result.get('status', 'Low Risk')))}", styles["Normal"]),
        Spacer(1, 15),
    ]

    findings = result.get("findings", [])
    data = [["Category", "Risk Level", "Flagged Sentences"]]
    for finding in findings:
        data.append([
            finding["category"],
            finding["level"],
            str(len(finding.get("sentences", []))),
        ])

    table = Table(data, colWidths=[190, 100, 130])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#312E81")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
                ("PADDING", (0, 0), (-1, -1), 8),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(table)
    story.append(Spacer(1, 20))
    story.append(Paragraph("DETAILED FINDINGS", styles["Heading2"]))

    for finding in findings:
        story.append(
            Paragraph(
                f"<b>{html.escape(finding['category'])} - {html.escape(finding['level'])} Risk</b>",
                styles["Heading3"],
            )
        )
        story.append(Paragraph(html.escape(finding["message"]), styles["Normal"]))
        story.append(Paragraph(f"<b>Suggested action:</b> {html.escape(finding['action'])}", styles["Normal"]))
        for item in finding.get("sentences", []):
            story.append(Paragraph(f"• {html.escape(item['sentence'])}", styles["Normal"]))
        story.append(Spacer(1, 10))

    story.append(Spacer(1, 15))
    story.append(Paragraph("ETHICS CHECKLIST", styles["Heading2"]))

    checklist = result.get("checklist") or {}
    for item, completed in checklist.items():
        status = "Addressed" if completed else "Not addressed"
        story.append(Paragraph(f"{html.escape(str(item))}: {status}", styles["Normal"]))

    story.append(Spacer(1, 20))
    story.append(
        Paragraph(
            "<b>Disclaimer:</b> This report provides preliminary "
            "automated screening only. It does not replace formal "
            "assessment or approval by a qualified research ethics committee.",
            styles["Italic"],
        )
    )

    doc.build(story)
    buffer.seek(0)
    return buffer.getvalue()
