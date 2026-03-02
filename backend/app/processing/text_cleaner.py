import re
import unicodedata
import nltk
from nltk.corpus import stopwords
from nltk.tokenize import word_tokenize
from nltk.stem import WordNetLemmatizer

# Pre-load NLTK components for speed
try:
    stop_words = set(stopwords.words('english'))
    lemmatizer = WordNetLemmatizer()
except LookupError:
    stop_words = set()
    lemmatizer = WordNetLemmatizer()


def normalize_text(text: str) -> str:
    text = unicodedata.normalize("NFC", text)
    text = text.replace("\x00", "")
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def clean_for_matching(text: str) -> str:
    """
    Step 1: Text Preprocessing (High Accuracy)
    - Lowercasing
    - removing punctuation / stopwords
    - Lemmatization
    """
    text = normalize_text(text).lower()
    # Remove punctuation
    text = re.sub(r"[^\w\s]", " ", text)
    
    try:
        # Tokenize
        tokens = word_tokenize(text)
        # Remove stopwords and Lemmatize
        cleaned_tokens = [
            lemmatizer.lemmatize(word) for word in tokens 
            if word not in stop_words and len(word) > 1
        ]
        text = " ".join(cleaned_tokens)
    except Exception:
        # Fallback if NLTK data goes missing temporarily
        text = re.sub(r"\s+", " ", text)
        
    return text.strip()


def remove_citations(text: str) -> str:
    text = re.sub(r"\([A-Za-z].*?\d{4}[a-z]?\)", "", text)
    text = re.sub(r"\[\d+(?:,\s*\d+)*\]", "", text)
    return text.strip()


# ── Smart Exclusion Detectors ─────────────────────────────────────────────────

_CITATION_RE = re.compile(
    r'(\([A-Za-z][A-Za-z\s,\.&]+\d{4}[a-z]?\))'
    r'|(\[[0-9]+(?:,\s*[0-9]+)*\])'
    r'|(ibid\.?|op\.?\s*cit\.?|loc\.?\s*cit\.?)',
    re.IGNORECASE,
)

_QUOTE_RE = re.compile(r'^[\"\'\u201c\u00ab].{20,}[\"\'\u201d\u00bb][.,!?]?\s*$')

_BIBLIO_RE = re.compile(
    r'(doi:\s*10\.|https?://|www\.)'
    r'|(^\s*\[?\d+\]?\s+[A-Z][a-z]+.*\d{4})'
    r'|(^\s*[A-Z][a-z]+,\s+[A-Z]\..*\(\d{4}\))',
    re.IGNORECASE,
)


def is_citation(sentence: str) -> bool:
    cleaned = sentence.strip()
    return bool(_CITATION_RE.fullmatch(cleaned.strip("() [].")))


def is_quoted(sentence: str) -> bool:
    return bool(_QUOTE_RE.match(sentence.strip()))


def is_bibliography(sentence: str) -> bool:
    return bool(_BIBLIO_RE.search(sentence.strip()))


def should_exclude(
    sentence: str,
    skip_citations: bool = False,
    skip_quotes: bool = False,
    skip_bibliographies: bool = False,
) -> bool:
    if skip_citations and is_citation(sentence):
        return True
    if skip_quotes and is_quoted(sentence):
        return True
    if skip_bibliographies and is_bibliography(sentence):
        return True
    return False
