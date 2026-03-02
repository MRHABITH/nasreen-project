from pydantic import BaseModel
from typing import List, Optional, Dict, Any


# ── Primitive Result Types ────────────────────────────────────────────────────

class SentenceScore(BaseModel):
    """Legacy shape — kept for backward compat with old routes."""
    sentence: str
    similarity_score: float
    matched_source: Optional[str] = None
    explanation: Optional[str] = None


class DetectionResult(BaseModel):
    """Legacy result — kept for download-report route."""
    overall_similarity: float
    detailed_scores: List[SentenceScore]
    verdict: str
    explanation: str
    metrics: Optional[Dict[str, Any]] = None


# ── New 5-Layer Result Types ───────────────────────────────────────────────────

class LayerScoresSchema(BaseModel):
    exact_match: float
    ngram: float
    sentence_tfidf: float
    semantic: float
    context: float


class SentenceResult(BaseModel):
    sentence_id: int
    sentence: str
    final_score: float
    label: str                         # HIGH / MEDIUM / LOW / ORIGINAL
    layer_scores: LayerScoresSchema
    matched_source: Optional[str] = None
    explanation: Optional[str] = None


class ChunkResult(BaseModel):
    chunk_id: int
    text: str
    final_score: float
    label: str
    layer_scores: LayerScoresSchema
    matched_source: Optional[str] = None
    start_word: int = 0
    end_word: int = 0


class AnalysisResult(BaseModel):
    task_id: str
    overall_similarity: float
    layer_scores: LayerScoresSchema
    verdict: str
    ai_confidence: str
    web_search_used: bool
    explanation: str
    detailed_sentences: List[SentenceResult]
    chunk_results: List[ChunkResult]
    metrics: Optional[Dict[str, Any]] = None


class TaskStatus(BaseModel):
    task_id: str
    status: str        # pending | processing | done | error
    progress: int      # 0-100
    message: str = ""


# ── Request Types ─────────────────────────────────────────────────────────────

class TextCheckRequest(BaseModel):
    text: str
    sources: Optional[List[str]] = None


class RewriteRequest(BaseModel):
    text: str
    mode: str = "academic"


class SetKeyRequest(BaseModel):
    api_key: str


class CompareRequest(BaseModel):
    text_a: str
    text_b: str
