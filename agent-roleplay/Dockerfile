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

# Pre-download turn-detector + Silero VAD ONNX models at build time, same
# pattern as agent-learnpath. download-files needs the env to import the
# agent module; we feed dummies (download runs at build, not runtime).
RUN DB_HOST=stub DB_NAME=stub DB_USER=stub DB_PASSWORD=stub \
    INTERNAL_AGENT_KEY=stub LIVEKIT_URL=ws://stub LIVEKIT_API_KEY=stub \
    LIVEKIT_API_SECRET=stub OPENAI_API_KEY=stub \
    python -m agent_main download-files || echo "download-files skipped"

CMD ["python", "-m", "agent_main", "start"]
