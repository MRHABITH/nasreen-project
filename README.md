# AI-Based Plagiarism Detection System (NLP)
**Version:** 1.0

## 1. Problem Statement
Plagiarism is the act of presenting someone else's ideas, wording, or structure as original work. Classic plagiarism detectors depend heavily on **keyword matching**, which fails when text is paraphrased, reordered, or expressed using synonyms. As a result, keyword-based systems miss **semantic plagiarism**, where meaning is copied but words are changed.

To address this limitation, this project uses **semantic similarity detection**. By representing documents numerically with TF-IDF vectors and comparing them using cosine similarity, the system can detect **direct copying and paraphrased content** based on meaning rather than exact word overlap.

## 2. System Architecture (Text Diagram)
```
[User Interface]
       |
       v
[Document Input Module] --> (text, PDF, DOC)
       |
       v
[Text Preprocessing]
  - Tokenization
  - Stop-word removal
  - Stemming / Lemmatization
       |
       v
[Feature Extraction]
  - TF-IDF vectors
  - Optional embeddings
       |
       v
[Similarity Analysis Engine]
  - Cosine similarity
  - Sentence-level matching
       |
       v
[Plagiarism Report Generator]
  - Similarity %
  - Highlighted sentences
```

## 3. NLP & ML Implementation
- **Language**: Python
- **Preprocessing**: NLTK (tokenization, stop-words, lemmatization)
- **Features**: TF-IDF vectors
- **Similarity**: Cosine similarity at document and sentence level
- **Detection**: Direct plagiarism (high overlap) and paraphrased plagiarism (semantic overlap)

## 4. Code Overview
The code is modular and organized into reusable components:
- `preprocessing.py` handles tokenization, stop-word removal, and normalization.
- `feature_extraction.py` extracts TF-IDF vectors.
- `similarity.py` compares documents and sentences using cosine similarity.
- `report.py` formats results into a readable report.
- `detector.py` orchestrates the entire pipeline.

## 5. Sample Execution Output
### How to Run (Quickstart)
1. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
2. Run the demo:
   ```bash
   python main.py
   ```

> Note: NLTK resources are downloaded automatically on first run.

### Sample Execution Output
Run the demo:
```bash
python main.py
```
Example output:
```
Plagiarism Detection Report
==============================
Overall similarity: 71.32%

Top similar sentence pairs:
1. Similarity: 87.45%
   Document A: Modern plagiarism detection systems look beyond exact keyword matching.
   Document B: Traditional plagiarism detection relies on keyword overlaps only.

2. Similarity: 82.10%
   Document A: Researchers use cosine similarity and TF-IDF to compare documents effectively.
   Document B: TF-IDF with cosine similarity is commonly used to compare documents efficiently.
```

## 6. Extra Enhancements
- **Large dataset support**: `batch_analyze` in `detector.py` compares multiple documents in pairs.
- **Extensible embeddings**: The system is structured so Word2Vec or Sentence-BERT can be added.
- **Web-ready**: Clean module boundaries make it easy to integrate with Flask/Streamlit.

## 7. Advantages Over Existing Systems
- Detects paraphrasing by focusing on semantic similarity.
- Provides both document-level and sentence-level similarity scores.
- Modular design makes it easy to extend with advanced embedding models.

## 8. Future Enhancements
- Add **Sentence-BERT** for deep semantic embeddings.
- Add PDF/DOC parsing (e.g., `pdfplumber`, `python-docx`).
- Store similarity scores in a database for audit trails.
- Build a UI with Streamlit or React for interactive reports.

## 9. Requirements
Install dependencies:
```bash
pip install -r requirements.txt
```

## 10. Project Structure
```
.
├── examples/
│   ├── document_a.txt
│   └── document_b.txt
├── plagiarism_detector/
│   ├── __init__.py
│   ├── detector.py
│   ├── feature_extraction.py
│   ├── preprocessing.py
│   ├── report.py
│   └── similarity.py
├── main.py
├── requirements.txt
└── README.md
```
