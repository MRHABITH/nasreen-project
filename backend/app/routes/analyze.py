"""
Analysis route — main plagiarism detection endpoint.
POST /api/analyze   → start analysis, return task_id immediately
GET  /api/status/{task_id}  → poll progress
GET  /api/results/{task_id} → full results
POST /api/compare   → cross-document comparison
"""
import uuid
import asyncio
from typing import Optional, List

from fastapi import APIRouter, UploadFile, File, Form, HTTPException, BackgroundTasks
from fastapi.responses import JSONResponse

from app.ai_engine.plagiarism_detector import get_engine
from app.models.schemas import TaskStatus, AnalysisResult, CompareRequest
from app.store import results_store, task_status_store
from app.utils.text_extractor import extract_text_from_file
from app.services.report_generator import generate_report_v2

import shutil, os

router = APIRouter()


def _run_analysis(task_id: str, text: str, source_texts: Optional[List[str]] = None):
    """Synchronous background job — runs in thread pool via BackgroundTasks."""
    try:
        task_status_store[task_id] = {"status": "processing", "progress": 10, "message": "Extracting text..."}
        engine = get_engine()
        task_status_store[task_id] = {"status": "processing", "progress": 30, "message": "Building corpus..."}
        result = engine.analyze(text, source_texts=source_texts)
        task_status_store[task_id] = {"status": "processing", "progress": 80, "message": "Generating report..."}
        result["task_id"] = task_id
        results_store[task_id] = result
        task_status_store[task_id] = {"status": "done", "progress": 100, "message": "Complete."}
    except Exception as e:
        task_status_store[task_id] = {"status": "error", "progress": 0, "message": str(e)}


# ── POST /api/analyze ─────────────────────────────────────────────────────────
@router.post("/analyze")
async def analyze_text(
    background_tasks: BackgroundTasks,
    text: str = Form(...),
    sources: Optional[List[str]] = Form(None),
):
    """Upload raw text for plagiarism analysis. Returns task_id for polling."""
    if not text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty.")
    task_id = str(uuid.uuid4())
    task_status_store[task_id] = {"status": "pending", "progress": 0, "message": "Queued."}
    background_tasks.add_task(_run_analysis, task_id, text.strip(), sources)
    return {"task_id": task_id, "status": "pending"}


# ── POST /api/analyze-file ────────────────────────────────────────────────────
@router.post("/analyze-file")
async def analyze_file(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
):
    """Upload a file (PDF/DOCX/TXT) for analysis. Returns task_id."""
    task_id = str(uuid.uuid4())
    unique_filename = f"{task_id}_{file.filename}"
    file_path = f"reports/{unique_filename}"
    os.makedirs("reports", exist_ok=True)

    with open(file_path, "wb") as f:
        shutil.copyfileobj(file.file, f)

    try:
        text = extract_text_from_file(file_path)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        try:
            os.remove(file_path)
        except Exception:
            pass

    task_status_store[task_id] = {"status": "pending", "progress": 0, "message": "Queued."}
    background_tasks.add_task(_run_analysis, task_id, text)
    return {"task_id": task_id, "status": "pending"}


# ── GET /api/status/{task_id} ─────────────────────────────────────────────────
@router.get("/status/{task_id}")
async def get_status(task_id: str):
    """Poll the analysis progress."""
    if task_id not in task_status_store:
        raise HTTPException(status_code=404, detail="Task not found.")
    s = task_status_store[task_id]
    return TaskStatus(
        task_id=task_id,
        status=s["status"],
        progress=s["progress"],
        message=s.get("message", ""),
    )


# ── GET /api/results/{task_id} ────────────────────────────────────────────────
@router.get("/results/{task_id}")
async def get_results(task_id: str):
    """Retrieve full analysis results once status=done."""
    st = task_status_store.get(task_id, {})
    if st.get("status") == "error":
        raise HTTPException(status_code=500, detail=st.get("message", "Analysis failed."))
    if task_id not in results_store:
        raise HTTPException(status_code=404, detail="Results not found or still processing.")
    return results_store[task_id]


# ── GET /api/download-report/{task_id} ────────────────────────────────────────
from fastapi.responses import FileResponse

@router.get("/download-report/{task_id}")
async def download_report(task_id: str):
    if task_id not in results_store:
        raise HTTPException(status_code=404, detail="Task not found.")
    result = results_store[task_id]
    try:
        path = generate_report_v2(result, task_id)
        return FileResponse(path, media_type="application/pdf", filename=f"plagiarism_report_{task_id}.pdf")
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Report generation failed: {e}")


# ── POST /api/compare ─────────────────────────────────────────────────────────
@router.post("/compare")
async def compare_documents(
    background_tasks: BackgroundTasks,
    file_a: UploadFile = File(...),
    file_b: UploadFile = File(...),
):
    """Cross-document comparison: upload two files, get similarity analysis."""
    task_id = str(uuid.uuid4())
    os.makedirs("reports", exist_ok=True)

    path_a = f"reports/{task_id}_a_{file_a.filename}"
    path_b = f"reports/{task_id}_b_{file_b.filename}"

    with open(path_a, "wb") as f:
        shutil.copyfileobj(file_a.file, f)
    with open(path_b, "wb") as f:
        shutil.copyfileobj(file_b.file, f)

    try:
        text_a = extract_text_from_file(path_a)
        text_b = extract_text_from_file(path_b)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
    finally:
        for p in [path_a, path_b]:
            try: os.remove(p)
            except: pass

    task_status_store[task_id] = {"status": "pending", "progress": 0, "message": "Queued."}
    # Analyze text_a with text_b as source
    background_tasks.add_task(_run_analysis, task_id, text_a, [text_b])
    return {"task_id": task_id, "status": "pending", "mode": "cross-document"}
