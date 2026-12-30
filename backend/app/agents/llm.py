from langchain_openai import ChatOpenAI

from app.core.config import settings


def create_llm() -> ChatOpenAI:
    return ChatOpenAI(
        model=settings.llm_model,
        temperature=settings.llm_temperature,
        timeout=settings.llm_timeout_seconds,
        max_retries=settings.llm_max_retries,
        base_url=settings.openai_base_url or None,
        api_key=settings.openai_api_key.get_secret_value() or "missing",
    )
