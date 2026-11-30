import io
import unittest

from fastapi.testclient import TestClient

from api.analyzer import analyze_proposal, calculate_score, get_risk_status, is_negated
from api.index import app


class AnalyzerUnitTests(unittest.TestCase):
    def test_negation_detection(self) -> None:
        self.assertTrue(is_negated("We will not collect any personal information.", "personal information"))
        self.assertTrue(is_negated("Data is stored without encryption? No, never unencrypted.", "unencrypted"))
        self.assertFalse(is_negated("We collect each participant's phone number and home address.", "phone number"))

    def test_analyze_and_scoring(self) -> None:
        proposal = (
            "We will collect each participant's phone number and store it in an unencrypted file. "
            "Children may experience emotional distress during the study. "
            "Participants will not be informed without consent."
        )
        findings = analyze_proposal(proposal)
        categories = {f["category"] for f in findings}
        self.assertIn("Personal Information", categories)
        self.assertIn("Data Protection", categories)
        self.assertIn("Participant Safety", categories)
        self.assertIn("Vulnerable Participants", categories)
        self.assertIn("Informed Consent", categories)

        score = calculate_score(findings)
        self.assertEqual(score, 0)
        status, emoji = get_risk_status(score)
        self.assertEqual(status, "High Risk")
        self.assertEqual(emoji, "🔴")

    def test_clean_proposal_scores_100(self) -> None:
        proposal = "Participants will not provide any personal information and no data breach risks exist."
        findings = analyze_proposal(proposal)
        self.assertEqual(findings, [])
        self.assertEqual(calculate_score(findings), 100)
        self.assertEqual(get_risk_status(100), ("Low Risk", "🟢"))


class ApiIntegrationTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app)

    def test_health_and_static_root(self) -> None:
        health_res = self.client.get("/api/health")
        self.assertEqual(health_res.status_code, 200)
        self.assertEqual(health_res.json()["status"], "ok")

        root_res = self.client.get("/")
        self.assertEqual(root_res.status_code, 200)
        self.assertIn("Research Ethics Analyzer", root_res.text)

    def test_analyze_and_pdf_roundtrip(self) -> None:
        analyze_res = self.client.post(
            "/api/analyze",
            json={
                "title": "Sleep Study & Data <Check>",
                "text": "We collect phone number data on a public database.",
                "checklist": {"Informed consent": True, "Privacy protection": False},
            },
        )
        self.assertEqual(analyze_res.status_code, 200)
        data = analyze_res.json()
        self.assertEqual(data["score"], 50)
        self.assertEqual(data["status"], "Moderate Risk")
        self.assertEqual(len(data["findings"]), 2)

        report_res = self.client.post("/api/report", json=data)
        self.assertEqual(report_res.status_code, 200)
        self.assertEqual(report_res.headers["content-type"], "application/pdf")
        self.assertTrue(report_res.content.startswith(b"%PDF-"))

        # Verify pypdf can extract text from the generated PDF via /api/extract-pdf
        extract_res = self.client.post(
            "/api/extract-pdf",
            files={"file": ("report.pdf", io.BytesIO(report_res.content), "application/pdf")},
        )
        self.assertEqual(extract_res.status_code, 200)
        extracted_text = extract_res.json()["text"]
        self.assertIn("RESEARCH ETHICS SCREENING REPORT", extracted_text)
        self.assertIn("Sleep Study", extracted_text)

    def test_txt_extraction(self) -> None:
        extract_res = self.client.post(
            "/api/extract-pdf",
            files={"file": ("proposal.txt", io.BytesIO(b"Sample TXT proposal."), "text/plain")},
        )
        self.assertEqual(extract_res.status_code, 200)
        self.assertEqual(extract_res.json()["text"], "Sample TXT proposal.")


if __name__ == "__main__":
    unittest.main()
