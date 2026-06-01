FROM python:3.11-slim

RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    libssl-dev \
    ca-certificates \
    curl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

ENV PYTHONUNBUFFERED=1
ENV PYTHONPATH=/app

# Pre-download turn-detector + Silero VAD ONNX models from Hugging Face at
# build-time. Without this the agent tries to fetch them at startup, fails
# the first job, then disables turn detection. Build-time download = faster
# cold-start + works offline at runtime.
# NOTE: download-files needs DB env vars to import progress_persist; we stub
# them with dummies (download runs before runtime). Failure is non-fatal —
# the agent still works without the turn detector model.
RUN DB_HOST=stub DB_NAME=stub DB_USER=stub DB_PASSWORD=stub \
    INTERNAL_AGENT_KEY=stub LIVEKIT_URL=ws://stub LIVEKIT_API_KEY=stub \
    LIVEKIT_API_SECRET=stub OPENAI_API_KEY=stub \
    python -m agent_main download-files || echo "download-files skipped"

CMD ["python", "-m", "agent_main", "start"]
