"""
Embedding Model — with graceful fallback.
Tries sentence-transformers (all-MiniLM-L6-v2).
If torch/transformers fail (e.g. Windows DLL issue), falls back to
TF-IDF pseudo-embeddings so the server still works.
"""
import os
import logging
import warnings
import numpy as np
from typing import List

warnings.filterwarnings("ignore")

MODEL_NAME = os.getenv("EMBEDDING_MODEL", "all-MiniLM-L6-v2")
EMBEDDING_DIM = 384

_model = None
_vectorizer_fallback = None
_use_fallback = False


def _try_load_transformer():
    global _model, _use_fallback
    try:
        import warnings
        warnings.filterwarnings("ignore")
        logging.getLogger("sentence_transformers").setLevel(logging.ERROR)
        from sentence_transformers import SentenceTransformer
        _model = SentenceTransformer(MODEL_NAME)
        print(f"[EmbeddingModel] Loaded {MODEL_NAME} ✓")
        _use_fallback = False
    except Exception as e:
        print(f"[EmbeddingModel] sentence-transformers unavailable ({e}). Using TF-IDF fallback.")
        _use_fallback = True


def _get_tfidf_fallback():
    global _vectorizer_fallback
    if _vectorizer_fallback is None:
        from sklearn.feature_extraction.text import TfidfVectorizer
        _vectorizer_fallback = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=1, max_features=EMBEDDING_DIM)
    return _vectorizer_fallback


def _ensure_loaded():
    global _model, _use_fallback
    if _model is None and not _use_fallback:
        _try_load_transformer()


def encode_texts(texts: List[str], batch_size: int = 64, normalize: bool = True) -> np.ndarray:
    """
    Returns L2-normalized embeddings of shape (len(texts), EMBEDDING_DIM).
    Uses sentence-transformers if available, TF-IDF fallback otherwise.
    """
    _ensure_loaded()
    if not texts:
        return np.zeros((0, EMBEDDING_DIM), dtype=np.float32)

    if not _use_fallback and _model is not None:
        # Neural path
        vecs = _model.encode(
            texts,
            batch_size=batch_size,
            show_progress_bar=False,
            normalize_embeddings=normalize,
            convert_to_numpy=True,
        )
        return vecs.astype(np.float32)

    # TF-IDF fallback path
    tv = _get_tfidf_fallback()
    try:
        mat = tv.fit_transform(texts).toarray().astype(np.float32)
    except Exception:
        tv = _get_tfidf_fallback()
        tv.fit(texts)
        mat = tv.transform(texts).toarray().astype(np.float32)

    # Pad/truncate to EMBEDDING_DIM
    if mat.shape[1] < EMBEDDING_DIM:
        pad = np.zeros((mat.shape[0], EMBEDDING_DIM - mat.shape[1]), dtype=np.float32)
        mat = np.hstack([mat, pad])
    else:
        mat = mat[:, :EMBEDDING_DIM]

    if normalize:
        norms = np.linalg.norm(mat, axis=1, keepdims=True)
        norms[norms == 0] = 1.0
        mat = mat / norms

    return mat

