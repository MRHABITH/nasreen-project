"""
FAISS Vector Store — manages the in-memory similarity index.
IndexFlatIP on L2-normalized vectors = cosine similarity.
"""
import os
import pickle
import logging
import numpy as np
from typing import List, Tuple, Optional

try:
    import faiss
    FAISS_AVAILABLE = True
except ImportError:
    FAISS_AVAILABLE = False
    logging.warning("[VectorStore] faiss-cpu not installed. Falling back to numpy cosine search.")

EMBEDDING_DIM = 384   # all-MiniLM-L6-v2 output dimension
INDEX_SAVE_PATH = "data/faiss_index.pkl"


class VectorStore:
    """
    Manages a FAISS index of text chunk embeddings.
    Thread-safe for read operations; write ops should be serialized.
    """

    def __init__(self, dim: int = EMBEDDING_DIM):
        self.dim = dim
        self.texts: List[str] = []          # parallel list to index
        self.metadata: List[dict] = []       # doc_id, chunk_id, etc.

        if FAISS_AVAILABLE:
            self.index = faiss.IndexFlatIP(dim)   # Inner product on normalized vecs
        else:
            self.index = None
            self._fallback_vecs: Optional[np.ndarray] = None

    # ── Write ───────────────────────────────────────────────────────────────
    def add(self, embeddings: np.ndarray, texts: List[str], metadata: List[dict]):
        """Add embeddings + parallel text/metadata to the index."""
        if len(embeddings) == 0:
            return
        embeddings = embeddings.astype(np.float32)

        if FAISS_AVAILABLE:
            self.index.add(embeddings)
        else:
            if self._fallback_vecs is None:
                self._fallback_vecs = embeddings
            else:
                self._fallback_vecs = np.vstack([self._fallback_vecs, embeddings])

        self.texts.extend(texts)
        self.metadata.extend(metadata)

    def reset(self):
        """Clear the entire index."""
        if FAISS_AVAILABLE:
            self.index.reset()
        else:
            self._fallback_vecs = None
        self.texts = []
        self.metadata = []

    # ── Search ───────────────────────────────────────────────────────────────
    def search(
        self,
        query_embeddings: np.ndarray,
        top_k: int = 5,
    ) -> List[List[Tuple[float, str, dict]]]:
        """
        For each query vector, return top_k (score, text, metadata) tuples.
        Scores are cosine similarity in [0, 1].
        """
        if len(self.texts) == 0:
            return [[] for _ in query_embeddings]

        query_embeddings = query_embeddings.astype(np.float32)
        k = min(top_k, len(self.texts))
        results = []

        if FAISS_AVAILABLE:
            scores_mat, idx_mat = self.index.search(query_embeddings, k)
            for scores_row, idx_row in zip(scores_mat, idx_mat):
                hits = []
                for score, idx in zip(scores_row, idx_row):
                    if idx >= 0:
                        hits.append((float(score), self.texts[idx], self.metadata[idx]))
                results.append(hits)
        else:
            # Numpy fallback: dot product on L2-normalized vecs = cosine sim
            if self._fallback_vecs is None:
                return [[] for _ in query_embeddings]
            sims = query_embeddings @ self._fallback_vecs.T   # (n_q, n_corpus)
            for row in sims:
                top_idxs = np.argsort(row)[::-1][:k]
                hits = [(float(row[i]), self.texts[i], self.metadata[i]) for i in top_idxs]
                results.append(hits)

        return results

    @property
    def size(self) -> int:
        return len(self.texts)


# Global shared store — populated at detection time per request
_global_store = VectorStore()


def get_global_store() -> VectorStore:
    return _global_store
