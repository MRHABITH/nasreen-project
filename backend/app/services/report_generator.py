"""
generate_report_v2 — works with the new 5-layer AnalysisResult dict.
generate_report    — legacy shim for old DetectionResult Pydantic objects.
"""
from fpdf import FPDF
import os
from datetime import datetime


def _clean(text: str) -> str:
    if not text:
        return ""
    replacements = {
        '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"',
        '\u2013': '-', '\u2014': '-', '\u2022': '-', '\u00a0': ' ',
    }
    for c, r in replacements.items():
        text = text.replace(c, r)
    return text.encode('latin-1', 'replace').decode('latin-1')


class PDFReport(FPDF):
    def header(self):
        self.set_fill_color(67, 56, 202)
        self.rect(0, 0, 210, 18, 'F')
        self.set_font('Arial', 'B', 13)
        self.set_text_color(255, 255, 255)
        self.cell(0, 18, 'AI Plagiarism Detection Report', 0, 1, 'C')
        self.set_text_color(0, 0, 0)

    def footer(self):
        self.set_y(-13)
        self.set_font('Arial', 'I', 8)
        self.set_text_color(150, 150, 150)
        self.cell(0, 10, f'Page {self.page_no()} | Powered by 5-Layer AI Detection', 0, 0, 'C')
        self.set_text_color(0, 0, 0)


def _score_color(score: float):
    if score >= 55: return (254, 226, 226), (185, 28, 28)
    if score >= 30: return (255, 237, 213), (194, 65, 12)
    return (220, 252, 231), (21, 128, 61)


def generate_report_v2(result: dict, task_id: str) -> str:
    """Generate PDF from new 5-layer result dict."""
    pdf = PDFReport()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    overall = result.get("overall_similarity", 0)
    verdict = result.get("verdict", "Unknown")
    confidence = result.get("ai_confidence", "N/A")
    layers = result.get("layer_scores", {})
    metrics = result.get("metrics", {})
    sentences = result.get("detailed_sentences", [])
    chunks = result.get("chunk_results", [])

    # ── Summary block ───────────────────────────────────────────────────────
    bg, fg = _score_color(overall)
    pdf.set_fill_color(*bg)
    pdf.set_text_color(*fg)
    pdf.set_font('Arial', 'B', 22)
    pdf.cell(0, 16, f'Overall Plagiarism Score: {overall:.1f}%', 0, 1, 'C', fill=True)
    pdf.set_font('Arial', 'B', 13)
    pdf.cell(0, 9, f'Verdict: {_clean(verdict)}   |   AI Confidence: {confidence}', 0, 1, 'C')
    pdf.set_text_color(0, 0, 0)
    pdf.set_font('Arial', '', 10)
    pdf.cell(0, 7, f'Report ID: {_clean(task_id)}', 0, 1)
    pdf.cell(0, 7, f'Date: {datetime.now().strftime("%Y-%m-%d %H:%M:%S")}', 0, 1)
    pdf.ln(4)

    # ── 5-Layer Score Breakdown table ───────────────────────────────────────
    pdf.set_font('Arial', 'B', 11)
    pdf.set_text_color(67, 56, 202)
    pdf.cell(0, 8, '5-Layer Detection Score Breakdown', 0, 1)
    pdf.line(10, pdf.get_y(), 200, pdf.get_y())
    pdf.ln(2)

    layer_labels = [
        ('L1 Exact Word Match (35%)',  layers.get('exact_match', 0)),
        ('L2 N-gram Match (25%)',       layers.get('ngram', 0)),
        ('L3 TF-IDF Sentence (10%)',    layers.get('sentence_tfidf', 0)),
        ('L4 Semantic / FAISS (25%)',   layers.get('semantic', 0)),
        ('L5 Context / Paragraph (5%)',layers.get('context', 0)),
    ]
    pdf.set_font('Arial', '', 10)
    pdf.set_text_color(0, 0, 0)
    col = 47
    # Header
    pdf.set_fill_color(237, 233, 254)
    pdf.set_font('Arial', 'B', 10)
    for h in ['Detection Layer', 'Score', 'Detection Layer', 'Score']:
        pdf.cell(col, 7, h, 1, 0, 'C', fill=True)
    pdf.ln()
    pdf.set_font('Arial', '', 10)
    for i in range(0, len(layer_labels), 2):
        a = layer_labels[i]
        b = layer_labels[i+1] if i+1 < len(layer_labels) else ('', '')
        pdf.cell(col, 7, _clean(a[0]), 1, 0)
        pdf.cell(col, 7, f'{a[1]:.1f}%', 1, 0, 'C')
        pdf.cell(col, 7, _clean(b[0]) if b[0] else '', 1, 0)
        pdf.cell(col, 7, f'{b[1]:.1f}%' if b[1] != '' else '', 1, 0, 'C')
        pdf.ln()
    pdf.ln(4)

    # ── Writing Quality Metrics ─────────────────────────────────────────────
    if metrics:
        pdf.set_font('Arial', 'B', 11)
        pdf.set_text_color(67, 56, 202)
        pdf.cell(0, 8, 'Writing Quality Metrics', 0, 1)
        pdf.line(10, pdf.get_y(), 200, pdf.get_y())
        pdf.ln(2)
        pdf.set_text_color(0, 0, 0)
        pdf.set_font('Arial', '', 10)
        m_rows = [
            ('Word Count', str(metrics.get('word_count', 0)),
             'Sentence Count', str(metrics.get('sentence_count', 0))),
            ('Readability', str(metrics.get('readability_label', 'N/A')),
             'Readability Score', str(round(metrics.get('readability_score', 0), 1))),
            ('Spelling Errors', str(metrics.get('spelling_errors', 0)),
             'Grammar Issues', str(metrics.get('grammar_issues', 0))),
        ]
        pdf.set_fill_color(237, 233, 254)
        pdf.set_font('Arial', 'B', 10)
        for h in ['Metric', 'Value', 'Metric', 'Value']:
            pdf.cell(col, 7, h, 1, 0, 'C', fill=True)
        pdf.ln()
        pdf.set_font('Arial', '', 10)
        for row in m_rows:
            for cell in row:
                pdf.cell(col, 7, _clean(str(cell)), 1, 0)
            pdf.ln()
        pdf.ln(4)

    # ── Chunk Analysis ──────────────────────────────────────────────────────
    if chunks:
        pdf.set_font('Arial', 'B', 11)
        pdf.set_text_color(67, 56, 202)
        pdf.cell(0, 8, f'Chunk Analysis ({len(chunks)} chunks detected)', 0, 1)
        pdf.line(10, pdf.get_y(), 200, pdf.get_y())
        pdf.ln(2)

        high = sum(1 for c in chunks if c.get('final_score', 0) >= 55)
        med  = sum(1 for c in chunks if 30 <= c.get('final_score', 0) < 55)
        low  = sum(1 for c in chunks if c.get('final_score', 0) < 30)
        pdf.set_text_color(0, 0, 0)
        pdf.set_font('Arial', '', 10)
        pdf.cell(0, 7, f'HIGH (>=55%): {high}   MEDIUM (30-55%): {med}   LOW (<30%): {low}', 0, 1)
        pdf.ln(2)

        for chunk in chunks:
            s = chunk.get('final_score', 0)
            bg, fg = _score_color(s)
            pdf.set_fill_color(*bg)
            pdf.set_text_color(*fg)
            pdf.set_font('Arial', 'B', 9)
            pdf.cell(0, 6, f'[Chunk #{chunk["chunk_id"]+1}]  Score: {s:.1f}%  Label: {chunk.get("label","?")}', 0, 1, fill=True)
            pdf.set_text_color(30, 30, 30)
            pdf.set_font('Arial', '', 9)
            chunk_text = _clean(chunk.get("text", ""))[:300]
            pdf.multi_cell(0, 6, chunk_text + ("..." if len(chunk.get("text","")) > 300 else ""))
            if chunk.get("matched_source"):
                pdf.set_font('Arial', 'I', 8)
                pdf.set_text_color(100, 100, 100)
                ms = _clean(chunk["matched_source"])[:200]
                pdf.multi_cell(0, 5, f'Matched: {ms}...')
            pdf.set_text_color(0, 0, 0)
            pdf.ln(2)
            pdf.set_draw_color(229, 231, 235)
            pdf.line(10, pdf.get_y(), 200, pdf.get_y())
            pdf.ln(2)

    # ── Sentence Detail (abbreviated) ───────────────────────────────────────
    flagged = [s for s in sentences if s.get('final_score', 0) >= 30]
    if flagged:
        pdf.add_page()
        pdf.set_font('Arial', 'B', 11)
        pdf.set_text_color(67, 56, 202)
        pdf.cell(0, 8, f'Flagged Sentences Detail ({len(flagged)} flagged)', 0, 1)
        pdf.line(10, pdf.get_y(), 200, pdf.get_y())
        pdf.ln(2)

        for item in flagged:
            s = item.get('final_score', 0)
            bg, fg = _score_color(s)
            pdf.set_fill_color(*bg)
            pdf.set_text_color(*fg)
            pdf.set_font('Arial', 'B', 9)
            pdf.cell(0, 6, f'{s:.1f}%  |  {item.get("explanation", "")}', 0, 1, fill=True)
            pdf.set_text_color(30, 30, 30)
            pdf.set_font('Arial', '', 9)
            pdf.multi_cell(0, 6, _clean(item.get('sentence', '')))
            if item.get('matched_source'):
                pdf.set_font('Arial', 'I', 8)
                pdf.set_text_color(100, 100, 100)
                pdf.multi_cell(0, 5, f'Matched: {_clean(item["matched_source"])[:180]}...')
            pdf.set_text_color(0, 0, 0)
            pdf.ln(2)

    os.makedirs('reports', exist_ok=True)
    path = f'reports/report_{task_id}.pdf'
    pdf.output(path)
    return path


# ── Legacy shim ───────────────────────────────────────────────────────────────
def generate_report(result, task_id: str) -> str:
    """Compatibility wrapper for old DetectionResult Pydantic objects."""
    if hasattr(result, 'overall_similarity'):
        d = {
            "overall_similarity": result.overall_similarity,
            "verdict": result.verdict,
            "ai_confidence": "N/A",
            "layer_scores": {},
            "metrics": result.metrics or {},
            "detailed_sentences": [
                {"sentence": s.sentence, "final_score": s.similarity_score,
                 "explanation": s.explanation, "matched_source": s.matched_source,
                 "label": "HIGH" if s.similarity_score > 55 else "LOW"}
                for s in (result.detailed_scores or [])
            ],
            "chunk_results": [],
        }
        return generate_report_v2(d, task_id)
    return generate_report_v2(result, task_id)
