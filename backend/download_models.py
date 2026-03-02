import nltk
import spacy
import os

def download_data():
    print("Downloading necessary AI models for build...")

    # 1. Download NLTK Data
    # Set NLTK data path to a standard location accessible in Docker
    nltk_data_path = os.path.join(os.getcwd(), "nltk_data")
    if not os.path.exists(nltk_data_path):
        os.makedirs(nltk_data_path)
    
    nltk.data.path.append(nltk_data_path)
    
    print(f"Downloading NLTK data to {nltk_data_path}...")
    nltk.download('punkt', download_dir=nltk_data_path)
    nltk.download('stopwords', download_dir=nltk_data_path)
    nltk.download('punkt_tab', download_dir=nltk_data_path)

    # 2. Download Spacy Model
    try:
        if not spacy.util.is_package("en_core_web_sm"):
            print("Downloading Spacy model 'en_core_web_sm'...")
            spacy.cli.download("en_core_web_sm")
        else:
            print("Spacy model 'en_core_web_sm' already found.")
    except Exception as e:
        print(f"Error checking/downloading Spacy model: {e}")
        # Build should fail if strict, or we can try to continue
        # For now, let's just print error.
        
    print("Download complete.")

if __name__ == "__main__":
    download_data()
