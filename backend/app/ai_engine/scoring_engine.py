"""
Plagiarism Scoring Engine
Final weighted formula:
  Score = 0.35×L1 + 0.25×L2 + 0.10×L3 + 0.25×L4 + 0.05×L5
"""
from dataclasses import dataclass
from typing import Dict


@dataclass
class LayerScores:
    exact_match: float    = 0.0   # L1
    semantic: float       = 0.0   # L2
    structural: float     = 0.0   # L3 / Chunk context overlap

    def to_dict(self) -> Dict[str, float]:
        return {
            "exact_match":    round(self.exact_match, 2),
            "semantic":       round(self.semantic, 2),
            "structural":     round(self.structural, 2),
        }


# Weights per requirement:
# Final Score = (Exact Match × 0.4) + (Semantic Similarity × 0.5) + (Structural Similarity × 0.1)
WEIGHTS = {
    "exact_match": 0.40,
    "semantic":    0.50,
    "structural":  0.10,
}


def compute_final_score(layers: LayerScores) -> float:
    """
    Weighted combination of all required detection layers → final 0-100 score.
    """
    score = (
        WEIGHTS["exact_match"] * layers.exact_match +
        WEIGHTS["semantic"]    * layers.semantic +
        WEIGHTS["structural"]  * layers.structural
    )
    return round(min(max(score, 0.0), 100.0), 2)


def get_confidence(final_score: float) -> str:
    if final_score >= 80:
        return "High"
    if final_score >= 40:
        return "Medium"
    return "Low"


def get_verdict(overall_score: float) -> str:
    if overall_score >= 40:
        return "Heavy Plagiarism Detected"
    if overall_score >= 20:
        return "Plagiarism Detected"
    if overall_score >= 10:
        return "Minor Similarity Found"
    return "Clean"


def score_label(chunk_score: float) -> str:
    """Per-chunk label for UI color coding."""
    if chunk_score >= 75:
        return "HIGH"
    if chunk_score >= 45:
        return "MEDIUM"
    if chunk_score >= 20:
        return "LOW"
    return "ORIGINAL"
