"""
Sliding-window document chunker.
Splits text into overlapping chunks for better plagiarism coverage.
"""
from typing import List
from app.utils.text_processing import split_into_sentences


def chunk_text(
    text: str,
    chunk_words: int = 200,
    overlap_words: int = 50,
) -> List[dict]:
    """
    Split text into overlapping word-count chunks while preserving sentence
    boundaries.  Returns list of:
        { "chunk_id": int, "text": str, "start_word": int, "end_word": int }
    """
    sentences = split_into_sentences(text)
    if not sentences:
        return []

    # Build running word-count per sentence
    sent_word_counts = [len(s.split()) for s in sentences]

    chunks: List[dict] = []
    sent_idx = 0
    total_sents = len(sentences)
    chunk_id = 0

    while sent_idx < total_sents:
        chunk_sents = []
        word_count = 0
        i = sent_idx

        # Accumulate sentences until chunk_words threshold
        while i < total_sents and word_count < chunk_words:
            chunk_sents.append(sentences[i])
            word_count += sent_word_counts[i]
            i += 1

        if not chunk_sents:
            break

        chunk_text_str = " ".join(chunk_sents).strip()
        start_word = sum(sent_word_counts[:sent_idx])
        end_word = start_word + word_count

        chunks.append({
            "chunk_id": chunk_id,
            "text": chunk_text_str,
            "start_word": start_word,
            "end_word": end_word,
        })
        chunk_id += 1

        # Advance by (chunk_words - overlap_words) words
        words_to_skip = max(chunk_words - overlap_words, 1)
        skipped = 0
        while sent_idx < total_sents and skipped < words_to_skip:
            skipped += sent_word_counts[sent_idx]
            sent_idx += 1

    return chunks
