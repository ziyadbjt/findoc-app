FROM python:3.12-slim

WORKDIR /app

# Système requis pour chromadb / sentence-transformers
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libffi-dev \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Dependances RAG (apprentissage des corrections) : lourdes (PyTorch), donc optionnelles.
# docker build --build-arg WITH_RAG=true pour les inclure.
ARG WITH_RAG=false
RUN if [ "$WITH_RAG" = "true" ]; then pip install --no-cache-dir chromadb sentence-transformers; fi

COPY . .

# Dossier persistant pour SQLite + ChromaDB
RUN mkdir -p /data/chroma_db /data/uploads

ENV PYTHONUNBUFFERED=1 \
    DB_PATH=/data/findoc.db \
    CHROMA_PATH=/data/chroma_db \
    UPLOAD_DIR=/data/uploads

EXPOSE 8000

# Railway et la plupart des hebergeurs fournissent le port dans $PORT.
CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
