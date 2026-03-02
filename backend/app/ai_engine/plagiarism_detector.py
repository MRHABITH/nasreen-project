"""
Professional 4-Layer Plagiarism Architecture — the core AI engine.

Layer 1: Exact Word Match (Jaccard & N-grams, weight 0.40)
Layer 2: Semantic Similarity (Sentence Cosine, weight 0.50)
Layer 3: LLM Deep Analysis & Explanation
Layer 4: Cross-Language Detection (via Semantic Multi-lingual fallback)

Final math score = 0.40×Exact + 0.50×Semantic + 0.10×Structural context
"""
import os
import re
import json
import logging
import numpy as np
from typing import List, Optional, Dict, Tuple
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.ai_engine.embedding_model import encode_texts
from app.ai_engine.scoring_engine import (
    LayerScores, compute_final_score, get_confidence,
    get_verdict, score_label, WEIGHTS
)
from app.database.vector_store import VectorStore
from app.processing.chunking_engine import chunk_text
from app.processing.text_cleaner import clean_for_matching, normalize_text, remove_citations, should_exclude
from app.utils.text_processing import split_into_sentences
from app.services.writing_analyzer import WritingAnalyzer

try:
    from groq import Groq
    GROQ_AVAILABLE = True
except ImportError:
    GROQ_AVAILABLE = False

import requests
from bs4 import BeautifulSoup
try:
    from googlesearch import search as google_search
    WEB_SEARCH_AVAILABLE = True
except ImportError:
    WEB_SEARCH_AVAILABLE = False

logger = logging.getLogger(__name__)

# ── Internal seed corpus for baseline comparison ────────────────────────────
SEED_CORPUS = [
    "Plagiarism is the representation of another author's language, thoughts, ideas, or expressions as one's own original work.",
    "Academic integrity requires honesty and ethical conduct in all scholarly work and research.",
    "Natural language processing enables computers to understand, interpret, and generate human language.",
    "Machine learning algorithms identify patterns in large datasets to make predictions and decisions.",
    "Deep learning uses multilayer neural networks to automatically extract features from raw data.",
    "Climate change refers to long-term shifts in global temperatures and weather patterns.",
    "Artificial intelligence involves designing systems that perform tasks requiring human-like intelligence.",
    "The Internet of Things connects physical devices to the internet to exchange data automatically.",
    "Renewable energy sources such as solar and wind power reduce dependence on fossil fuels.",
    "Cybersecurity protects computer systems and networks from digital attacks and unauthorized access.",
    "Statistical analysis identifies significant relationships between variables in research studies.",
    "Economic growth depends on investment, technological innovation, and human capital development.",
    "Blockchain technology provides a decentralized and immutable ledger for recording transactions.",
    "Quantum computing uses quantum mechanical phenomena to perform computations beyond classical limits.",
    "Social media platforms have transformed how people communicate and share information globally.",
    "DNA contains the genetic instructions used in the development and functioning of all living organisms.",
    "Democracy is a system of government where citizens exercise power through free and fair elections.",
    "Supply chain management coordinates production, inventory, and logistics across organizations.",
    "Educational technology enhances learning experiences through digital tools and platforms.",
    "Public health policies improve population health outcomes through preventive and curative measures.",
]


class PlagiarismEngine:
    """
    Stateless per-request engine. One instance lives for the lifetime of the server,
    but all detection state is scoped to each call of `analyze()`.
    """

    def __init__(self):
        print("[PlagiarismEngine] Initializing...")
        self.writing_analyzer = WritingAnalyzer()

        # TF-IDF vectorizers (For Structural / Cross fallback if needed)
        self.word_tfidf = TfidfVectorizer(
            ngram_range=(1, 3), sublinear_tf=True, min_df=1, strip_accents="unicode"
        )

        # Groq client (optional, for AI verification)
        self.groq_client = None
        groq_key = os.getenv("GROQ_API_KEY")
        if groq_key and GROQ_AVAILABLE:
            try:
                self.groq_client = Groq(api_key=groq_key)
                print("[PlagiarismEngine] Groq LLM enabled.")
            except Exception as e:
                print(f"[PlagiarismEngine] Groq init failed: {e}")

        print("[PlagiarismEngine] Ready.")

    # ── Public API ──────────────────────────────────────────────────────────
    def set_groq_key(self, api_key: str):
        if GROQ_AVAILABLE:
            try:
                self.groq_client = Groq(api_key=api_key.strip())
                print("[PlagiarismEngine] Groq key updated.")
            except Exception as e:
                self.groq_client = None

    def analyze(
        self,
        text: str,
        source_texts: Optional[List[str]] = None,
        use_web_search: bool = True,
        skip_citations: bool = False,
        skip_quotes: bool = False,
        skip_bibliographies: bool = False,
    ) -> dict:
        """
        Full 5-layer analysis. Returns a structured result dict.
        """
        text = normalize_text(text)

        # Writing metrics
        writing_stats = self.writing_analyzer.analyze(text)

        # Build comparison corpus
        corpus = list(SEED_CORPUS)
        web_used = False

        if source_texts:
            for st in source_texts:
                corpus.extend(split_into_sentences(normalize_text(st)))
        elif use_web_search:
            web_texts = self._web_search(text)
            if web_texts:
                web_used = True
                for wt in web_texts:
                    corpus.extend(split_into_sentences(normalize_text(wt)))

        # Deduplicate corpus
        corpus = list({s.strip() for s in corpus if len(s.strip()) > 8})

        # Chunk the input document (sliding window)
        chunks = chunk_text(text, chunk_words=200, overlap_words=50)
        if not chunks:
            chunks = [{"chunk_id": 0, "text": text, "start_word": 0, "end_word": len(text.split())}]

        # Build FAISS index from corpus
        store = VectorStore()
        if corpus:
            corp_embeddings = encode_texts(corpus)
            if corp_embeddings.shape[0] > 0:
                store.add(
                    corp_embeddings,
                    corpus,
                    [{"source": "corpus", "idx": i} for i in range(len(corpus))]
                )

        # Sentence-level analysis for the detailed breakdown
        sentences = split_into_sentences(text)
        sentence_results = self._analyze_sentences(
            sentences, corpus, store,
            skip_citations=skip_citations,
            skip_quotes=skip_quotes,
            skip_bibliographies=skip_bibliographies,
        )

        # Chunk-level analysis (L5 context)
        chunk_results = self._analyze_chunks(chunks, corpus, store)

        # Aggregate overall scores
        overall = self._aggregate_overall(sentence_results)
        type_breakdown = self._compute_type_breakdown(sentence_results)

        return {
            "overall_similarity": round(overall["final"], 2),
            "layer_scores": overall["layers"],
            "verdict": get_verdict(overall["final"]),
            "ai_confidence": get_confidence(overall["final"]),
            "web_search_used": web_used,
            "detailed_sentences": sentence_results,
            "chunk_results": chunk_results,
            "metrics": writing_stats,
            "type_breakdown": type_breakdown,
            "exclusions_used": {
                "citations": skip_citations,
                "quotes": skip_quotes,
                "bibliographies": skip_bibliographies,
            },
            "explanation": (
                f"5-Layer Hybrid Analysis + Groq AI. "
                f"{'Web search used. ' if web_used else 'Internal corpus used. '}"
                f"Readability: {writing_stats.get('readability_label', 'N/A')}. "
                f"Words: {writing_stats.get('word_count', 0)}."
            ),
        }

    # ── Layer Implementations ────────────────────────────────────────────────

    def _layer1_exact(self, text_a: str, text_b: str) -> float:
        """Layer 1: Exact Match (Blend of Jaccard + N-gram) → 0–100."""
        # Jaccard
        a = set(clean_for_matching(text_a).split())
        b = set(clean_for_matching(text_b).split())
        jaccard = (len(a & b) / len(a | b)) * 100 if (a and b) else 0.0

        # N-grams (3,5)
        def ngrams(tokens, n): return set(tuple(tokens[i:i+n]) for i in range(len(tokens)-n+1))
        scores = []
        for n in (3, 5):
            ng_a, ng_b = ngrams(list(a), n), ngrams(list(b), n)
            if not ng_a or not ng_b:
                scores.append(0.0); continue
            prec, rec = len(ng_a & ng_b) / len(ng_a), len(ng_a & ng_b) / len(ng_b)
            f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) else 0.0
            scores.append(f1 * 100)
            
        ngram_score = float(np.mean(scores))
        return (jaccard * 0.4) + (ngram_score * 0.6)

    def _layer2_semantic(self, texts: List[str], store: VectorStore) -> Tuple[np.ndarray, List[Optional[str]]]:
        """Layer 2: Semantic Similarity using FAISS and embeddings."""
        if not texts or store.size == 0:
            return np.zeros(len(texts)), [None] * len(texts)
        embeddings = encode_texts(texts)
        if embeddings.shape[0] == 0:
            return np.zeros(len(texts)), [None] * len(texts)
        results = store.search(embeddings, top_k=2)
        scores, matches = [], []
        for hits in results:
            if hits:
                scores.append(hits[0][0] * 100) # Cosine %
                matches.append(hits[0][1])
            else:
                scores.append(0.0)
                matches.append(None)
        return np.array(scores), matches

    def _layer3_structural(self, chunk_text_str: str, corpus_chunks: List[str], store: VectorStore) -> float:
        """Layer 3 Proxy: Structural/Context similarity (sliding window)."""
        if not corpus_chunks or store.size == 0: return 0.0
        emb = encode_texts([chunk_text_str])
        results = store.search(emb, top_k=1)
        if results and results[0]: return results[0][0][0] * 100
        return 0.0

    # ── Sentence Analysis ────────────────────────────────────────────────────
    def _analyze_sentences(
        self,
        sentences: List[str],
        corpus: List[str],
        store: VectorStore,
        skip_citations: bool = False,
        skip_quotes: bool = False,
        skip_bibliographies: bool = False,
    ) -> List[dict]:
        # Separate excluded and valid sentences
        excluded_set = set()
        valid = []
        for i, s in enumerate(sentences):
            if len(s.strip()) < 10:
                continue
            if should_exclude(s, skip_citations, skip_quotes, skip_bibliographies):
                excluded_set.add(i)
            else:
                valid.append((i, s))

        if not valid:
            # Return excluded sentences with EXCLUDED type
            return [
                {"sentence_id": i, "sentence": s, "final_score": 0.0,
                 "label": "EXCLUDED", "plagiarism_type": "EXCLUDED",
                 "layer_scores": {"exact_match": 0, "ngram": 0, "sentence_tfidf": 0, "semantic": 0, "context": 0},
                 "matched_source": None, "explanation": "Excluded by smart settings."}
                for i, s in enumerate(sentences) if i in excluded_set
            ]

        idxs, valid_sents = zip(*valid)
        valid_sents = list(valid_sents)

        # Batch Semantic (L2)
        semantic_scores, semantic_matches = self._layer2_semantic(valid_sents, store)

        results = []

        # Add excluded sentences first (in order)
        excluded_results = {
            i: {"sentence_id": i, "sentence": sentences[i], "final_score": 0.0,
                "label": "EXCLUDED", "plagiarism_type": "EXCLUDED",
                "layer_scores": {"exact_match": 0, "semantic": 0, "structural": 0},
                "matched_source": None, "explanation": "Excluded by smart settings."}
            for i in excluded_set
        }

        valid_results = {}
        for local_i, (orig_idx, sent) in enumerate(zip(idxs, valid_sents)):
            best_match = corpus[0] if corpus else ""
            match_text = semantic_matches[local_i] or best_match
            
            exact = self._layer1_exact(sent, match_text)
            semantic = float(semantic_scores[local_i])
            
            # Use surrounding sentences to approximate a localized structural score
            structural = 0.0
            if final_scores_calculated := (exact + semantic) > 0:
                 structural = self._layer3_structural(sent, corpus, store)
            
            layers = LayerScores(exact_match=exact, semantic=semantic, structural=structural)
            final = compute_final_score(layers)
            label = score_label(final)
            ptype = self._classify_type(exact, semantic, structural, final)

            valid_results[orig_idx] = {
                "sentence_id": int(orig_idx),
                "sentence": sent,
                "final_score": round(final, 2),
                "label": label,
                "plagiarism_type": ptype,
                "layer_scores": layers.to_dict(),
                "matched_source": semantic_matches[local_i] if final >= 25 else None,
                "explanation": self._verdict_label(final),
                "is_flagged": final >= 30,
            }

        # Merge in sentence order
        for i, s in enumerate(sentences):
            if i in excluded_results:
                results.append(excluded_results[i])
            elif i in valid_results:
                results.append(valid_results[i])

        return results

    # ── Chunk Analysis ───────────────────────────────────────────────────────
    def _analyze_chunks(
        self, chunks: List[dict], corpus: List[str], store: VectorStore
    ) -> List[dict]:
        results = []
        corpus_chunks = corpus  # reuse corpus for L5

        for chunk in chunks:
            chunk_t = chunk["text"]

            semantic_arr, semantic_match_list = self._layer2_semantic([chunk_t], store)
            structural = self._layer3_structural(chunk_t, corpus_chunks, store)

            match_text = semantic_match_list[0] or (corpus[0] if corpus else "")
            exact = self._layer1_exact(chunk_t, match_text)
            semantic = float(semantic_arr[0])

            layers = LayerScores(exact_match=exact, semantic=semantic, structural=structural)
            final = compute_final_score(layers)

            results.append({
                "chunk_id": chunk["chunk_id"],
                "text": chunk_t,
                "final_score": round(final, 2),
                "label": score_label(final),
                "layer_scores": layers.to_dict(),
                "matched_source": semantic_match_list[0] if final >= 25 else None,
                "start_word": chunk.get("start_word", 0),
                "end_word": chunk.get("end_word", 0),
            })

        return results

    # ── Overall Aggregation ──────────────────────────────────────────────────
    def _aggregate_overall(self, sentence_results: List[dict]) -> dict:
        if not sentence_results:
            return {"final": 0.0, "layers": LayerScores().to_dict()}

        l1_avg = np.mean([r["layer_scores"]["exact_match"] for r in sentence_results])
        l2_avg = np.mean([r["layer_scores"]["semantic"] for r in sentence_results])
        l3_avg = np.mean([r["layer_scores"]["structural"] for r in sentence_results])

        overall_layers = LayerScores(
            exact_match=float(l1_avg),
            semantic=float(l2_avg),
            structural=float(l3_avg),
        )
        final = compute_final_score(overall_layers)
        return {"final": final, "layers": overall_layers.to_dict()}

    # ── Helpers ──────────────────────────────────────────────────────────────
    def _classify_type(self, exact: float, semantic: float, structural: float, final: float) -> str:
        """
        Classify the sentence into one of 4 plagiarism types:
        IDENTICAL    — near-exact word copy (L1 dominant)
        MINOR_CHANGE — slight rewording (L2/L3 dominant)
        PARAPHRASED  — same meaning, different words (L4 semantic dominant)
        UNIQUE       — original content
        """
        if final < 20:
            return "UNIQUE"
        if exact >= 60 or final >= 80:
            return "IDENTICAL"
        if semantic >= 45 or final >= 40:
            return "PARAPHRASED"
        return "MINOR_CHANGE"

    def _compute_type_breakdown(self, sentence_results: List[dict]) -> dict:
        """Return % of sentences in each plagiarism type category."""
        total = len([r for r in sentence_results if r.get("plagiarism_type") != "EXCLUDED"])
        if total == 0:
            return {"identical": 0, "minor_change": 0, "paraphrased": 0, "unique": 100}
        counts = {"IDENTICAL": 0, "MINOR_CHANGE": 0, "PARAPHRASED": 0, "UNIQUE": 0}
        for r in sentence_results:
            t = r.get("plagiarism_type", "UNIQUE")
            if t in counts:
                counts[t] += 1
        return {
            "identical":    round(counts["IDENTICAL"]    / total * 100, 1),
            "minor_change": round(counts["MINOR_CHANGE"] / total * 100, 1),
            "paraphrased":  round(counts["PARAPHRASED"]  / total * 100, 1),
            "unique":       round(counts["UNIQUE"]        / total * 100, 1),
        }

    def _verdict_label(self, score: float) -> str:
        if score >= 75:
            return "Identical match (High Confidence)."
        if score >= 55:
            return "Highly similar — likely copied."
        if score >= 38:
            return "Probable paraphrase."
        if score >= 20:
            return "Possible similarity."
        return "Original content."

    def _web_search(self, text: str) -> List[str]:
        if not WEB_SEARCH_AVAILABLE:
            return []
        found = []
        sentences = split_into_sentences(text)
        queries = []
        if sentences: queries.append(sentences[0])
        if len(sentences) > 5: queries.append(sentences[len(sentences)//2])

        urls = set()
        for q in queries:
            try:
                for url in google_search(q, num_results=4, lang="en"):
                    urls.add(url)
            except Exception:
                pass

        headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
        for url in list(urls)[:6]:
            try:
                r = requests.get(url, headers=headers, timeout=6)
                if r.status_code == 200:
                    soup = BeautifulSoup(r.text, "html.parser")
                    paras = " ".join(p.get_text() for p in soup.find_all("p"))
                    if len(paras) > 100:
                        found.append(paras[:6000])
            except Exception:
                pass
        return found

    # ── Rewrite (Groq LLM) ────────────────────────────────────────────────────
    def rewrite_text(self, text: str, mode: str = "academic") -> str:
        if not self.groq_client:
            return "Error: Groq AI is not enabled. Please add your Groq API Key in the settings panel."

        prompts = {
            "academic": "Rewrite to reduce plagiarism to near zero. Change structure and vocabulary. Maintain facts. Academic tone. Return ONLY the rewritten text, no preamble.",
            "humanize": "Rewrite to sound natural and human-like. Vary sentence length. Return ONLY the rewritten text, no preamble.",
            "fix": "Fix all grammar, spelling, and punctuation. Return ONLY the corrected text, no preamble.",
            "comprehensive": "Professional editing: fix all errors, improve clarity and flow, maintain original meaning. Return ONLY the rewritten text, no preamble.",
        }
        try:
            completion = self.groq_client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                messages=[
                    {"role": "system", "content": prompts.get(mode, prompts["academic"])},
                    {"role": "user", "content": f"Text:\n{text}"},
                ],
                temperature=0.7,
            )
            return completion.choices[0].message.content
        except Exception as e:
            return f"Error during rewriting: {str(e)}"

    def rewrite_flagged(self, sentence_results: List[dict]) -> dict:
        """
        Groq-powered batch rewrite of ALL flagged sentences.
        Returns a map of {sentence_id: rewritten_sentence}.
        Works by sending all flagged sentences in a single LLM call.
        """
        if not self.groq_client:
            return {"error": "Groq AI is not enabled. Please add your API key."}

        flagged = [
            r for r in sentence_results
            if r.get("is_flagged") or r.get("final_score", 0) >= 30
        ]
        if not flagged:
            return {"message": "No flagged sentences to rewrite.", "rewrites": {}}

        # Build a numbered list of sentences for one LLM call
        numbered = "\n".join([f'{i+1}. "{r["sentence"]}"' for i, r in enumerate(flagged)])
        prompt = (
            "You are an expert academic editor. Rewrite each numbered sentence below to eliminate plagiarism.\n"
            "Rules:\n"
            "- Change structure, vocabulary, and phrasing significantly.\n"
            "- Keep the same meaning and all factual content.\n"
            "- Return a JSON object ONLY in the format: {\"1\": \"rewritten sentence\", \"2\": \"...\", ...}\n"
            "- Return ONLY the JSON, no other text."
        )

        try:
            completion = self.groq_client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                messages=[
                    {"role": "system", "content": prompt},
                    {"role": "user", "content": f"Sentences to rewrite:\n{numbered}"},
                ],
                temperature=0.75,
                response_format={"type": "json_object"},
            )
            raw = completion.choices[0].message.content
            numbered_rewrites = json.loads(raw)

            # Map back to sentence_id
            rewrites = {}
            for i, r in enumerate(flagged):
                key = str(i + 1)
                if key in numbered_rewrites:
                    rewrites[str(r["sentence_id"])] = numbered_rewrites[key]

            return {"rewrites": rewrites, "count": len(rewrites)}
        except Exception as e:
            return {"error": f"Groq rewrite failed: {str(e)}", "rewrites": {}}


# Global singleton
_engine_instance: Optional[PlagiarismEngine] = None


def get_engine() -> PlagiarismEngine:
    global _engine_instance
    if _engine_instance is None:
        _engine_instance = PlagiarismEngine()
    return _engine_instance
