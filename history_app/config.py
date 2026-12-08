# config.py
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    # debug: bool = False
    # database_url: str
    # secret_key: str
    SQLALCHEMY_DATABASE_URL:str
    INV_URL:str
    # LOKI_URL:str
    LOG_FILE_PATH:str
    # The history, location and accelerometer updates read each station's metadata file from INV_URL
    # ("IA.{station_code}" becomes the station's own network). Seconds to wait for it, extra tries
    # after a failure, and the seconds between them.
    INV_TIMEOUT:int = 30
    INV_RETRIES:int = 1
    INV_RETRY_DELAY:float = 5

    class Config:
        env_file = ".env"  # Optional if you're using python-dotenv
        extra='ignore'    # This is the key setting

settings = Settings()
