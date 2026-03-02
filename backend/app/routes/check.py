"""
Legacy + new routes: rewrite, set-groq-key, upload-file, check-text.
"""
import uuid, os, shutil
from typing import List, Optional

from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import FileResponse
from fpdf import FPDF

from app.ai_engine.plagiarism_detector import get_engine
from app.models.schemas import RewriteRequest, SetKeyRequest, DetectionResult, SentenceScore
from app.store import results_store, task_status_store, file_format_store, rewritten_store
from app.services.report_generator import generate_report
from app.utils.text_extractor import extract_text_from_file

router = APIRouter()


# ── Location enrichment helper ─────────────────────────────────────────────────
def _add_location_info(result: dict) -> dict:
    """
    Enrich each sentence in detailed_sentences with:
      - paragraph_idx  (estimated paragraph number)
      - sentence_idx   (1-based sentence number in doc)
      - word_start / word_end  (word‐level position in the full text)
      - char_approx    (rough character position)
    Also compute a per-sentence 'error_summary' string for the UI.
    """
    sentences = result.get("detailed_sentences", [])
    word_cursor = 0
    para_sentence_count = 0   # sentences per paragraph estimate
    para_idx = 1

    for idx, item in enumerate(sentences):
        text = item.get("sentence", "")
        word_count = len(text.split())
        word_start = word_cursor
        word_end = word_cursor + word_count
        word_cursor = word_end

        # Estimate paragraph change every ~4 sentences
        para_sentence_count += 1
        if para_sentence_count > 4:
            para_idx += 1
            para_sentence_count = 1

        item["sentence_idx"]  = idx + 1
        item["paragraph_idx"] = para_idx
        item["word_start"]    = word_start
        item["word_end"]      = word_end

        s = item.get("final_score", 0)
        ptype = item.get("plagiarism_type", "UNIQUE")
        if ptype == "EXCLUDED":
            item["error_summary"] = "Excluded by smart settings."
        elif s >= 75:
            item["error_summary"] = f"Exact copy detected (words {word_start}–{word_end})."
        elif s >= 55:
            item["error_summary"] = f"Highly similar — likely copied from source (words {word_start}–{word_end})."
        elif s >= 38:
            item["error_summary"] = f"Paraphrase detected — same meaning, different words (words {word_start}–{word_end})."
        elif s >= 20:
            item["error_summary"] = f"Minor similarity found (words {word_start}–{word_end})."
        else:
            item["error_summary"] = "Original content."

    result["detailed_sentences"] = sentences
    return result


# ── Legacy: check-text (sync, instant) ────────────────────────────────────────
@router.post("/check-text")
def check_text(
    text: str = Form(...),
    sources: Optional[List[str]] = Form(None),
    skip_citations: bool = Form(False),
    skip_quotes: bool = Form(False),
    skip_bibliographies: bool = Form(False),
):
    """Synchronous text check (small texts). Returns full result immediately."""
    try:
        engine = get_engine()
        result = engine.analyze(
            text, source_texts=sources,
            skip_citations=skip_citations,
            skip_quotes=skip_quotes,
            skip_bibliographies=skip_bibliographies,
        )
        task_id = str(uuid.uuid4())
        results_store[task_id] = result
        file_format_store[task_id] = "text"
        task_status_store[task_id] = {"status": "done", "progress": 100, "message": "Complete."}
        return {"task_id": task_id, "result": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── Legacy: upload-file (sync) ────────────────────────────────────────────────
@router.post("/upload-file")
def upload_file(
    file: UploadFile = File(...),
    skip_citations: bool = Form(False),
    skip_quotes: bool = Form(False),
    skip_bibliographies: bool = Form(False),
):
    # Detect original file format
    ext = os.path.splitext(file.filename or "")[1].lower().lstrip(".")
    fmt = ext if ext in ("pdf", "docx", "txt") else "txt"

    task_id = str(uuid.uuid4())
    file_path = f"reports/{task_id}_{file.filename}"
    os.makedirs("reports", exist_ok=True)

    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    try:
        text = extract_text_from_file(file_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        try: os.remove(file_path)
        except: pass

    try:
        engine = get_engine()
        result = engine.analyze(
            text,
            skip_citations=skip_citations,
            skip_quotes=skip_quotes,
            skip_bibliographies=skip_bibliographies,
        )
        # Enrich sentences with location info
        result = _add_location_info(result)
        results_store[task_id] = result
        file_format_store[task_id] = fmt
        task_status_store[task_id] = {"status": "done", "progress": 100, "message": "Complete."}
        return {"task_id": task_id, "result": result, "file_format": fmt}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ── Legacy: results endpoint ──────────────────────────────────────────────────
@router.get("/results/{task_id}")
def get_results(task_id: str):
    if task_id not in results_store:
        raise HTTPException(status_code=404, detail="Task not found.")
    return results_store[task_id]


# ── Legacy: download-report ────────────────────────────────────────────────────
@router.get("/download-report/{task_id}")
def download_report(task_id: str):
    if task_id not in results_store:
        raise HTTPException(status_code=404, detail="Task not found.")
    result = results_store[task_id]
    try:
        from app.services.report_generator import generate_report_v2
        path = generate_report_v2(result, task_id)
        return FileResponse(path, media_type="application/pdf", filename=f"plagiarism_report_{task_id}.pdf")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Report generation failed: {e}")


# ── Rewrite ────────────────────────────────────────────────────────────────────
@router.post("/rewrite")
def rewrite_content(request: RewriteRequest):
    engine = get_engine()
    rewritten = engine.rewrite_text(request.text, request.mode)
    return {"rewritten_text": rewritten}


# ── One-click rewrite all flagged sentences ────────────────────────────────────
from pydantic import BaseModel
from typing import Any

class RewriteFlaggedRequest(BaseModel):
    task_id: str
    sentence_results: Optional[list] = None

@router.post("/rewrite-flagged")
def rewrite_flagged(request: RewriteFlaggedRequest):
    engine = get_engine()
    sentences = request.sentence_results
    if sentences is None:
        if request.task_id not in results_store:
            raise HTTPException(status_code=404, detail="Task not found.")
        r = results_store[request.task_id]
        sentences = r.get("detailed_sentences", [])
    result = engine.rewrite_flagged(sentences)
    if "error" in result:
        raise HTTPException(status_code=400, detail=result["error"])
    return result


# ── Get file format info for a task ───────────────────────────────────────────
@router.get("/file-info/{task_id}")
def get_file_info(task_id: str):
    return {
        "task_id": task_id,
        "file_format": file_format_store.get(task_id, "text"),
    }


# ── Rewrite & download in SAME format as original upload ──────────────────────
class RewriteFullRequest(BaseModel):
    task_id: str
    mode: str = "academic"

@router.post("/rewrite-full")
def rewrite_full_document(request: RewriteFullRequest):
    """Rewrite the ENTIRE document via Groq. Caches per (task_id, mode)."""
    cache_key = f"{request.task_id}::{request.mode}"
    if cache_key in rewritten_store:
        return {"rewritten_text": rewritten_store[cache_key], "cached": True,
                "file_format": file_format_store.get(request.task_id, "text")}

    if request.task_id not in results_store:
        raise HTTPException(status_code=404, detail="Task not found.")

    result = results_store[request.task_id]
    sentences = result.get("detailed_sentences", [])
    if not sentences:
        raise HTTPException(status_code=400, detail="No text found for this task.")

    original_text = " ".join(s.get("sentence", "") for s in sentences)
    engine = get_engine()
    rewritten = engine.rewrite_text(original_text, request.mode)

    if rewritten.startswith("Error:"):
        raise HTTPException(status_code=400, detail=rewritten)

    rewritten_store[cache_key] = rewritten
    return {"rewritten_text": rewritten, "cached": False,
            "file_format": file_format_store.get(request.task_id, "text")}


@router.get("/download-original-format/{task_id}")
def download_original_format(task_id: str, mode: str = "academic"):
    """
    Download rewritten document in the SAME format as the original uploaded file.
    Auto-detects pdf / docx / txt from file_format_store.
    """
    cache_key = f"{task_id}::{mode}"
    text = rewritten_store.get(cache_key)
    if not text:
        raise HTTPException(status_code=404,
            detail="No rewritten document found. Run /api/rewrite-full first.")

    fmt = file_format_store.get(task_id, "txt")
    os.makedirs("reports", exist_ok=True)

    if fmt == "txt":
        path = f"reports/clean_{task_id}.txt"
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return FileResponse(path, media_type="text/plain",
                            filename="plagiarism_free_document.txt")

    elif fmt == "docx":
        try:
            from docx import Document as DocxDoc
            from docx.shared import Pt
            from docx.enum.text import WD_ALIGN_PARAGRAPH
            import datetime
            doc = DocxDoc()
            title = doc.add_heading("Plagiarism-Free Document", level=1)
            title.alignment = WD_ALIGN_PARAGRAPH.CENTER
            doc.add_paragraph(
                f"Generated by GoGenix-AI  •  Mode: {mode.capitalize()}  •  "
                f"{datetime.datetime.now().strftime('%Y-%m-%d %H:%M')}"
            )
            doc.add_paragraph("")
            for para in text.split("\n"):
                if para.strip():
                    p = doc.add_paragraph(para.strip())
                    for run in p.runs:
                        run.font.size = Pt(11)
            path = f"reports/clean_{task_id}.docx"
            doc.save(path)
            return FileResponse(
                path,
                media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                filename="plagiarism_free_document.docx",
            )
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"DOCX failed: {e}")

    else:  # pdf (default fallback)
        path = f"reports/clean_{task_id}.pdf"

        class CleanPDF(FPDF):
            def header(self):
                self.set_fill_color(67, 56, 202)
                self.rect(0, 0, 210, 14, "F")
                self.set_font("Arial", "B", 11)
                self.set_text_color(255, 255, 255)
                self.cell(0, 14, "GoGenix-AI  |  Plagiarism-Free Document", 0, 1, "C")
                self.set_text_color(0, 0, 0)
            def footer(self):
                self.set_y(-12)
                self.set_font("Arial", "I", 8)
                self.set_text_color(150, 150, 150)
                self.cell(0, 10, f"Page {self.page_no()}", 0, 0, "C")
                self.set_text_color(0, 0, 0)

        pdf = CleanPDF()
        pdf.set_auto_page_break(auto=True, margin=15)
        pdf.add_page()
        pdf.set_font("Arial", size=11)
        for line in text.split("\n"):
            clean = line.encode("latin-1", "replace").decode("latin-1")
            pdf.multi_cell(0, 7, clean)
        pdf.output(path)
        return FileResponse(path, media_type="application/pdf",
                            filename="plagiarism_free_document.pdf")



# ── Groq key hot-swap ─────────────────────────────────────────────────────────
@router.post("/set-groq-key")
def update_groq_key(request: SetKeyRequest):
    if not request.api_key or len(request.api_key.strip()) < 10:
        raise HTTPException(status_code=400, detail="Invalid API key.")
    engine = get_engine()
    engine.set_groq_key(request.api_key.strip())
    return {"status": "ok", "message": "Groq API key updated."}


# ── PDF generator for rewritten text ─────────────────────────────────────────
class SimplePDF(FPDF):
    def header(self):
        self.set_font("Arial", "B", 12)
        self.cell(0, 10, "AI Rewrite Document", 0, 1, "C")

    def footer(self):
        self.set_y(-15)
        self.set_font("Arial", "I", 8)
        self.cell(0, 10, f"Page {self.page_no()}", 0, 0, "C")


@router.post("/generate-pdf")
def generate_pdf_endpoint(request: RewriteRequest):
    pdf = SimplePDF()
    pdf.add_page()
    pdf.set_font("Arial", size=12)
    text = request.text.encode("latin-1", "replace").decode("latin-1")
    pdf.multi_cell(0, 10, text)
    os.makedirs("reports", exist_ok=True)
    path = f"reports/generated_{uuid.uuid4()}.pdf"
    pdf.output(path)
    return FileResponse(path, media_type="application/pdf", filename="ai_generated_document.pdf")


# ── Full document rewrite (Groq) ──────────────────────────────────────────────
from pydantic import BaseModel as _BaseModel

class RewriteFullRequest(_BaseModel):
    task_id: str
    mode: str = "academic"   # academic | humanize | fix | comprehensive


# In-memory store for rewritten documents keyed by task_id + mode
_rewritten_store: dict = {}


@router.post("/rewrite-full")
def rewrite_full_document(request: RewriteFullRequest):
    """
    Rewrite the ENTIRE original document text via Groq LLM.
    Caches result per (task_id, mode).
    """
    cache_key = f"{request.task_id}::{request.mode}"
    if cache_key in _rewritten_store:
        return {"rewritten_text": _rewritten_store[cache_key], "cached": True}

    if request.task_id not in results_store:
        raise HTTPException(status_code=404, detail="Task not found.")

    result = results_store[request.task_id]
    # Reconstruct original text from sentence results
    sentences = result.get("detailed_sentences", [])
    if sentences:
        original_text = " ".join(s.get("sentence", "") for s in sentences)
    else:
        raise HTTPException(status_code=400, detail="No text found for this task.")

    engine = get_engine()
    rewritten = engine.rewrite_text(original_text, request.mode)

    if rewritten.startswith("Error:"):
        raise HTTPException(status_code=400, detail=rewritten)

    _rewritten_store[cache_key] = rewritten
    return {"rewritten_text": rewritten, "cached": False}


# ── Download clean rewritten document — TXT ────────────────────────────────────
@router.get("/download-clean-txt/{task_id}")
def download_clean_txt(task_id: str, mode: str = "academic"):
    cache_key = f"{task_id}::{mode}"
    text = _rewritten_store.get(cache_key)
    if not text:
        raise HTTPException(status_code=404, detail="No rewritten document found. Run /api/rewrite-full first.")
    os.makedirs("reports", exist_ok=True)
    path = f"reports/clean_{task_id}.txt"
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)
    return FileResponse(path, media_type="text/plain", filename="plagiarism_free_document.txt")


# ── Download clean rewritten document — DOCX ──────────────────────────────────
@router.get("/download-clean-docx/{task_id}")
def download_clean_docx(task_id: str, mode: str = "academic"):
    cache_key = f"{task_id}::{mode}"
    text = _rewritten_store.get(cache_key)
    if not text:
        raise HTTPException(status_code=404, detail="No rewritten document found. Run /api/rewrite-full first.")
    try:
        from docx import Document as DocxDocument
        from docx.shared import Pt, RGBColor
        from docx.enum.text import WD_ALIGN_PARAGRAPH
        doc = DocxDocument()
        # Title
        title = doc.add_heading("Plagiarism-Free Document", level=1)
        title.alignment = WD_ALIGN_PARAGRAPH.CENTER
        doc.add_paragraph(f"Generated by GoGenix-AI • Mode: {mode.capitalize()} • {__import__('datetime').datetime.now().strftime('%Y-%m-%d %H:%M')}")
        doc.add_paragraph("")  # spacer
        # Body paragraphs
        for para in text.split("\n"):
            if para.strip():
                p = doc.add_paragraph(para.strip())
                p.runs[0].font.size = Pt(11)
        os.makedirs("reports", exist_ok=True)
        path = f"reports/clean_{task_id}.docx"
        doc.save(path)
        return FileResponse(
            path,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            filename="plagiarism_free_document.docx",
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"DOCX generation failed: {e}")


# ── Download clean rewritten document — PDF ────────────────────────────────────
@router.get("/download-clean-pdf/{task_id}")
def download_clean_pdf(task_id: str, mode: str = "academic"):
    cache_key = f"{task_id}::{mode}"
    text = _rewritten_store.get(cache_key)
    if not text:
        raise HTTPException(status_code=404, detail="No rewritten document found. Run /api/rewrite-full first.")
    os.makedirs("reports", exist_ok=True)
    path = f"reports/clean_{task_id}.pdf"

    class CleanPDF(FPDF):
        def header(self):
            self.set_fill_color(67, 56, 202)
            self.rect(0, 0, 210, 14, "F")
            self.set_font("Arial", "B", 11)
            self.set_text_color(255, 255, 255)
            self.cell(0, 14, "GoGenix-AI  |  Plagiarism-Free Document", 0, 1, "C")
            self.set_text_color(0, 0, 0)
        def footer(self):
            self.set_y(-12)
            self.set_font("Arial", "I", 8)
            self.set_text_color(150, 150, 150)
            self.cell(0, 10, f"Page {self.page_no()}", 0, 0, "C")
            self.set_text_color(0, 0, 0)

    pdf = CleanPDF()
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()
    pdf.set_font("Arial", size=11)
    for line in text.split("\n"):
        clean = line.encode("latin-1", "replace").decode("latin-1")
        pdf.multi_cell(0, 7, clean)
    pdf.output(path)
    return FileResponse(path, media_type="application/pdf", filename="plagiarism_free_document.pdf")

