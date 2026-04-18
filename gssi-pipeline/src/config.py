import os
from dotenv import load_dotenv

# Load environment variables from .env file
env_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env")
load_dotenv(env_path)

FRED_API_KEY = os.environ.get("FRED_API_KEY", "your_key_here")
DATA_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "data")
RAW_DIR = os.path.join(DATA_DIR, "raw")
PROCESSED_DIR = os.path.join(DATA_DIR, "processed")
OUTPUT_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "outputs")

# GSSI parameters
GSSI_START_DATE = "1998-01-01"
GSSI_END_DATE = "2025-12-31"
PMI_ECONOMIES = ["US", "EU", "CN", "JP", "KR", "TW", "UK"]

# Alert thresholds (standard deviations)
THRESHOLD_YELLOW = 1.0
THRESHOLD_RED = 2.0
THRESHOLD_CRITICAL = 3.0
