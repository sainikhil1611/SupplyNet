FROM python:3.12-slim-bookworm
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# Batch job, not a long-running service. Default to --export only: it reuses
# the raw/processed CSVs already committed to the repo (fully offline, no API
# keys needed). Run `--all --export` instead (see README) for a full
# fetch + rebuild against live data sources.
CMD ["python", "main.py", "--export"]
