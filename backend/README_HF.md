# Deploying to Hugging Face Spaces

This backend is optimized for Hugging Face Spaces (Docker SDK), which provides **16GB of RAM** locally for free, solving the "Out of Memory" issues found on Render.

## Steps to Deploy

1.  **Create a New Space**:
    *   Go to [Hugging Face New Space](https://huggingface.co/new-space).
    *   **Space Name**: `plagiarism-backend` (or similar).
    *   **License**: `MIT` (or your choice).
    *   **Select SDK**: **Docker**.
    *   **Space Hardware**: **CPU Basic (2 vCPU, 16GB RAM)** (Default, Free).
    *   Click **Create Space**.

2.  **Upload Files**:
    *   You need to upload the contents of this `backend` folder to the root of your Hugging Face Space repository.
    *   *Option A (Web UI)*:
        *   In your new Space, go to "Files".
        *   Click "Add file" -> "Upload files".
        *   Drag and drop the contents of your local `backend` folder (ensure `Dockerfile` is at the root of the Space).
        *   Commit changes.
    *   *Option B (Git)*:
        ```bash
        git clone https://huggingface.co/spaces/<your-username>/<your-space-name>
        cp -r backend/* <your-space-name>/
        cd <your-space-name>
        git add .
        git commit -m "Initial deploy"
        git push
        ```

3.  **Wait for Build**:
    *   Hugging Face will automatically build the Docker image.
    *   You can watch the "Logs" tab.
    *   It will verify "Build" (downloading models) and then "Running".

4.  **Get URL**:
    *   Once running, your API URL will be: `https://<your-username>-<your-space-name>.hf.space`
    *   Update your Frontend `.env` or API configuration to verify it works.
    *   Swagger UI will be at `https://.../docs`.

## Why this works better?
-   **Build-Time Downloads**: We explicitly download heavy AI models (Spacy, NLTK, BERT) during the *Build* phase (in the Dockerfile). This prevents the server from crashing when it tries to start up.
-   **Memory**: 16GB RAM is plenty for our NLP models.
