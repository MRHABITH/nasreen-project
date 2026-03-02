import os
import logging
import warnings
from dotenv import load_dotenv

load_dotenv()

warnings.filterwarnings("ignore", category=FutureWarning)
logging.getLogger("sklearn").setLevel(logging.ERROR)

from typing import List, Optional
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from app.models.schemas import DetectionResult, SentenceScore
from app.utils.text_processing import split_into_sentences
from app.services.writing_analyzer import WritingAnalyzer
from groq import Groq
import json

import requests
from bs4 import BeautifulSoup
from googlesearch import search

# ── Thresholds calibrated for TF-IDF cosine similarity ──────────────────────
# TF-IDF cosine values are sparser than neural embeddings.
# Typical ranges: exact copy ≈ 60–100, near-paraphrase ≈ 35–60, unrelated ≈ 0–25
THRESHOLD_IDENTICAL   = 75   # near-exact copy
THRESHOLD_HIGH        = 55   # highly similar / likely copied
THRESHOLD_MEDIUM      = 38   # possible paraphrase
THRESHOLD_LOW         = 22   # weak overlap
THRESHOLD_FLAGGED     = 38   # used for _calculate_overall (flag ≥ this)
THRESHOLD_SHOW_MATCH  = 28   # show matched source in report/UI
THRESHOLD_GROQ_MIN    = 38   # send to Groq LLM for ambiguous verification
THRESHOLD_GROQ_MAX    = 90


class PlagiarismDetector:
    def __init__(self):
        print("Loading Plagiarism Detection Pipeline (TF-IDF Engine)...")

        # TF-IDF Vectorizer — zero downloads, fully offline.
        # char_wb n-grams catch morphological variants; word n-grams catch phrases.
        self.vectorizer = TfidfVectorizer(
            analyzer="word",
            ngram_range=(1, 3),       # unigrams + bigrams + trigrams
            sublinear_tf=True,
            min_df=1,
            max_df=0.95,
            strip_accents="unicode",
        )

        # Char-level vectorizer for short / technical sentences
        self.char_vectorizer = TfidfVectorizer(
            analyzer="char_wb",
            ngram_range=(4, 6),
            sublinear_tf=True,
            min_df=1,
            max_df=0.95,
        )

        self.writing_analyzer = WritingAnalyzer()

        # Groq LLM client
        self.groq_api_key = os.getenv("GROQ_API_KEY")
        self.groq_client = None
        if self.groq_api_key:
            try:
                self.groq_client = Groq(api_key=self.groq_api_key)
                print("Groq AI Client Initialized (Llama-3.3-70b) for Deep Analysis")
            except Exception as e:
                print(f"Failed to init Groq: {e}")
        else:
            print("Warning: GROQ_API_KEY not found. AI rewriting disabled.")

        # Internal fallback corpus — broad academic / general-purpose text
        self.internal_corpus = [
            # Academic writing
            "Plagiarism is the representation of another author's language, thoughts, ideas, or expressions as one's own original work.",
            "The rapid growth of the Internet has made it easier to plagiarize content from various sources without proper attribution.",
            "Natural Language Processing enables computers to understand, interpret and generate human language in a useful way.",
            "Academic integrity is a fundamental principle of scholarly work requiring honesty and ethical conduct in research.",
            "Copying text from online sources without proper citation constitutes plagiarism in academic and professional settings.",
            "Machine learning algorithms can be trained on large datasets to recognize patterns in text and classify documents.",
            "Deep learning models use neural networks with multiple layers to extract features from raw input data automatically.",
            "The study of artificial intelligence involves designing systems that can perform tasks normally requiring human intelligence.",
            "Climate change refers to long-term shifts in temperatures and weather patterns across the globe.",
            "Economic growth depends on factors such as investment, technological innovation, and human capital development.",
            "Social media platforms have transformed communication by enabling users to share content with global audiences instantly.",
            "The human genome contains approximately three billion base pairs of DNA encoding the genetic information for life.",
            "Financial markets operate through the interaction of buyers and sellers who trade assets such as stocks and bonds.",
            "Literature review is an essential component of academic research that summarizes existing knowledge on a topic.",
            "Cybersecurity involves protecting computer systems and networks from digital attacks, theft and unauthorized access.",
            "The scientific method involves forming hypotheses, conducting experiments, and analyzing results to draw conclusions.",
            "Renewable energy sources such as solar and wind power are alternatives to fossil fuels for electricity generation.",
            "Statistical analysis is used to interpret data and identify significant relationships between variables in research studies.",
            "The Internet of Things refers to the network of physical devices connected to the internet to exchange data.",
            "Public health policies are designed to improve the health outcomes of entire populations through preventive measures.",
            "Urbanization is the process by which rural areas become transformed into urban areas as populations grow and migrate.",
            "Biodiversity refers to the variety of life on Earth at the genetic, species and ecosystem levels.",
            "Supply chain management involves the coordination of production, inventory, location, and transportation in an organization.",
            "Democracy is a system of government in which citizens exercise power by voting in elections.",
            "Quantum computing uses quantum mechanical phenomena to perform computations that are difficult for classical computers.",
        ]
        print("TF-IDF Plagiarism Engine Ready.")

    # ── Key hot-swap ────────────────────────────────────────────────────────
    def set_groq_key(self, api_key: str):
        self.groq_api_key = api_key
        try:
            self.groq_client = Groq(api_key=api_key)
            print("Groq client re-initialized with new API key.")
        except Exception as e:
            self.groq_client = None
            print(f"Failed to re-init Groq: {e}")

    # ── Web Search ──────────────────────────────────────────────────────────
    def _web_search(self, text: str) -> List[str]:
        print("Performing Web Search...")
        found_texts = []
        sentences = split_into_sentences(text)

        search_queries = []
        if sentences:
            search_queries.append(sentences[0])
        if len(sentences) > 5:
            search_queries.append(sentences[len(sentences) // 2])
        if len(sentences) > 10:
            search_queries.append(sentences[-1])

        urls = set()
        for query in search_queries:
            try:
                for url in search(query, num_results=4, lang="en"):
                    urls.add(url)
            except Exception as e:
                print(f"Search failed for query: {e}")

        print(f"Found {len(urls)} potential sources.")
        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/121.0.0.0 Safari/537.36"
            )
        }

        for url in urls:
            try:
                response = requests.get(url, headers=headers, timeout=6)
                if response.status_code == 200:
                    soup = BeautifulSoup(response.text, "html.parser")
                    paragraphs = [p.get_text() for p in soup.find_all("p")]
                    page_text = " ".join(paragraphs)
                    if len(page_text) > 100:
                        found_texts.append(page_text[:6000])
            except Exception as e:
                print(f"Failed to scrape {url}: {e}")

        return found_texts

    # ── TF-IDF Hybrid Similarity ─────────────────────────────────────────────
    def _compute_similarity(
        self, input_sentences: List[str], corpus_sentences: List[str]
    ) -> np.ndarray:
        """
        Hybrid TF-IDF similarity:
        - Word n-gram TF-IDF (1–3): captures phrasing and vocabulary
        - Char n-gram TF-IDF (4–6): captures morphological closeness
        Returns score matrix in [0, 100].
        """
        all_docs = input_sentences + corpus_sentences
        n_input = len(input_sentences)

        try:
            # Word-level
            word_mat = self.vectorizer.fit_transform(all_docs)
            word_scores = cosine_similarity(word_mat[:n_input], word_mat[n_input:])

            # Char-level
            char_mat = self.char_vectorizer.fit_transform(all_docs)
            char_scores = cosine_similarity(char_mat[:n_input], char_mat[n_input:])

            # Weighted blend — word carries more weight
            blended = 0.65 * word_scores + 0.35 * char_scores
        except Exception:
            # Fallback to word-only if char fails (e.g., very short docs)
            word_mat = self.vectorizer.fit_transform(all_docs)
            blended = cosine_similarity(word_mat[:n_input], word_mat[n_input:])

        return blended * 100  # → percentage scale

    # ── Main Detection Pipeline ───────────────────────────────────────────────
    def detect(self, text: str, sources: Optional[List[str]] = None) -> DetectionResult:
        sentences = split_into_sentences(text)
        writing_stats = self.writing_analyzer.analyze(text)

        # Build comparison corpus
        comparison_sentences: List[str] = []
        web_search_used = False

        if sources:
            for src in sources:
                comparison_sentences.extend(split_into_sentences(src))
        else:
            print("No sources provided. Initiating Web Search...")
            web_sources = self._web_search(text)
            if web_sources:
                web_search_used = True
                for src in web_sources:
                    comparison_sentences.extend(split_into_sentences(src))

        # Always augment with internal corpus so there's always a reference base
        comparison_sentences.extend(self.internal_corpus)

        # Deduplicate and filter empty
        comparison_sentences = list({s.strip() for s in comparison_sentences if len(s.strip()) > 5})

        if not comparison_sentences:
            comparison_sentences = self.internal_corpus[:]

        # Separate valid (≥10 chars) from trivially short sentences
        valid_idxs = [i for i, s in enumerate(sentences) if len(s.strip()) >= 10]
        valid_sentences = [sentences[i] for i in valid_idxs]

        raw_results = {}   # index → result dict

        if valid_sentences:
            sim_matrix = self._compute_similarity(valid_sentences, comparison_sentences)

            for local_idx, global_idx in enumerate(valid_idxs):
                sent = sentences[global_idx]
                row = sim_matrix[local_idx]

                best_corpus_idx = int(np.argmax(row))
                tfidf_score = float(row[best_corpus_idx])
                matched_sent = comparison_sentences[best_corpus_idx]

                # Lexical Jaccard boost
                exact_score = self._get_exact_match_score(sent, matched_sent)

                # Final: weighted blend favouring TF-IDF but boosted by exact
                final_score = max(tfidf_score, exact_score * 0.8)
                final_score = min(final_score, 100.0)

                explanation = self._determine_verdict(final_score)

                raw_results[global_idx] = {
                    "sentence": sent,
                    "score": final_score,
                    "match": matched_sent if final_score >= THRESHOLD_SHOW_MATCH else None,
                    "explanation": explanation,
                }

        # Build detailed_scores preserving original sentence order
        detailed_scores: List[SentenceScore] = []

        for idx, sent in enumerate(sentences):
            if idx not in raw_results:
                detailed_scores.append(
                    SentenceScore(
                        sentence=sent,
                        similarity_score=0.0,
                        matched_source=None,
                        explanation="Too short to analyze.",
                    )
                )
                continue

            res = raw_results[idx]
            final_score = res["score"]
            explanation = res["explanation"]

            # Groq LLM verification for ambiguous mid-range sentences
            if self.groq_client and THRESHOLD_GROQ_MIN < final_score < THRESHOLD_GROQ_MAX and res["match"]:
                ai_result = self._verify_with_groq(res["sentence"], res["match"])
                if ai_result:
                    ai_score = float(ai_result.get("score", final_score))
                    # Blend AI score with TF-IDF score (AI gets more weight)
                    final_score = round(0.6 * ai_score + 0.4 * final_score, 2)
                    explanation = f"[AI Verified] {ai_result.get('explanation', explanation)}"

            detailed_scores.append(
                SentenceScore(
                    sentence=res["sentence"],
                    similarity_score=round(final_score, 2),
                    matched_source=res["match"],
                    explanation=explanation,
                )
            )

        overall_similarity = self._calculate_overall(detailed_scores)
        search_note = "Web Search Active" if web_search_used else "Internal Corpus"

        return DetectionResult(
            overall_similarity=round(overall_similarity, 2),
            detailed_scores=detailed_scores,
            verdict="Plagiarism Detected" if overall_similarity > 15 else "Clean",
            explanation=(
                f"TF-IDF Hybrid Analysis Complete ({search_note}). "
                f"Readability: {writing_stats['readability_label']}. "
                f"Words analyzed: {writing_stats.get('word_count', 0)}."
            ),
            metrics=writing_stats,
        )

    # ── Helpers ───────────────────────────────────────────────────────────────
    def _get_exact_match_score(self, sent1: str, sent2: str) -> float:
        """Jaccard word-level overlap, returns 0–100."""
        set1 = set(sent1.lower().split())
        set2 = set(sent2.lower().split())
        if not set1 or not set2:
            return 0.0
        intersection = len(set1 & set2)
        union = len(set1 | set2)
        return (intersection / union) * 100

    def _determine_verdict(self, score: float) -> str:
        """Verdict labels calibrated for TF-IDF cosine percentage scale."""
        if score >= THRESHOLD_IDENTICAL:
            return "Identical match (High Confidence)."
        if score >= THRESHOLD_HIGH:
            return "Highly similar content."
        if score >= THRESHOLD_MEDIUM:
            return "Likely paraphrased."
        if score >= THRESHOLD_LOW:
            return "Possible similarity."
        return "Original content."

    def _calculate_overall(self, scores: List[SentenceScore]) -> float:
        """
        Percentage of sentences flagged as plagiarised.
        Uses THRESHOLD_FLAGGED calibrated for TF-IDF scale (not 60 as before).
        """
        if not scores:
            return 0.0
        analysable = [s for s in scores if s.similarity_score > 0]
        if not analysable:
            return 0.0
        flagged = [s for s in analysable if s.similarity_score >= THRESHOLD_FLAGGED]
        return (len(flagged) / len(analysable)) * 100

    def _verify_with_groq(self, suspect_text: str, source_text: str) -> dict:
        """Groq Llama-3 plagiarism verification for ambiguous sentences."""
        if not self.groq_client:
            return None

        prompt = f"""Analyze these two text segments for plagiarism.

Text A (Suspect): "{suspect_text}"
Text B (Source): "{source_text}"

Task:
1. Compare meaning, structure, and vocabulary.
2. Determine if Text A is derived from Text B.

Return ONLY a JSON object with:
- "is_plagiarism": boolean
- "score": number (0-100) representing similarity
- "explanation": short one-sentence explanation of *why*.
"""
        try:
            completion = self.groq_client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                messages=[{"role": "user", "content": prompt}],
                temperature=0,
                response_format={"type": "json_object"},
            )
            return json.loads(completion.choices[0].message.content)
        except Exception:
            return None

    # ── AI Rewrite ────────────────────────────────────────────────────────────
    def rewrite_text(self, text: str, mode: str = "academic") -> str:
        if not self.groq_client:
            return "Error: Groq AI is not enabled. Please add your Groq API Key in the settings panel."

        prompts = {
            "academic": (
                "Rewrite the following text to reduce plagiarism score to near zero.\n"
                "- Change structure and vocabulary significantly.\n"
                "- Maintain all facts and meaning.\n"
                "- Use academic tone.\n"
                "Return ONLY the rewritten text, no preamble."
            ),
            "humanize": (
                "Refine the text to sound natural and human-like.\n"
                "- Vary sentence length and rhythm.\n"
                "- Remove robotic, formulaic flow.\n"
                "Return ONLY the rewritten text, no preamble."
            ),
            "fix": (
                "Fix all grammar, spelling, and punctuation errors.\n"
                "Return ONLY the corrected text, no preamble."
            ),
            "comprehensive": (
                "Act as a professional editor.\n"
                "1. Fix ALL grammar, spelling, and punctuation errors.\n"
                "2. Improve sentence flow and clarity.\n"
                "3. Maintain the original meaning but make it sound professional and polished.\n"
                "Return ONLY the rewritten text, no preamble."
            ),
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
