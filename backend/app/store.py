# Shared in-memory task stores.
# In production, replace with Redis or a database for multi-worker setups.
results_store: dict = {}
task_status_store: dict = {}

# Stores the original file format per task ("pdf" | "docx" | "txt" | "text")
file_format_store: dict = {}

# Stores the rewritten document per (task_id, mode) combo
rewritten_store: dict = {}
