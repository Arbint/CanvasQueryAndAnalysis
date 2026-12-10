from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Optional: when unset, each browser supplies its own token (X-Canvas-Token).
    canvas_api_token: str = ""
    # Always from the server's environment, so a browser can't point the
    # server at another host.
    canvas_api_url: str = ""

    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")


settings = Settings()
