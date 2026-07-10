FROM python:3.12-slim-bookworm
WORKDIR /app
COPY requirements.txt .
# sentiment_server.py always forces inference onto CPU (see get_pipeline()),
# so install the CPU-only torch build first — the default PyPI torch wheel
# drags in several GB of CUDA/cuDNN packages that are never used here and
# make the image needlessly huge and slow to build.
RUN pip install --no-cache-dir torch --index-url https://download.pytorch.org/whl/cpu \
    && pip install --no-cache-dir -r requirements.txt
COPY . .
EXPOSE 8765
CMD ["python", "sentiment_server.py"]
