from langchain_core.language_models import BaseChatModel
from pydantic import BaseModel

from app.agents.usage import TokenUsage
from app.core.exceptions import UpstreamError
from app.core.logging import get_logger

log = get_logger(__name__)


async def invoke_structured[Result: BaseModel](
    llm: BaseChatModel, schema: type[Result], prompt: str, usage: TokenUsage
) -> Result:
    try:
        response = await llm.with_structured_output(schema, include_raw=True).ainvoke(prompt)
    except Exception as exc:
        log.exception("llm_request_failed")
        raise UpstreamError("LLM request failed") from exc
    usage.add(response["raw"])
    if response["parsed"] is None:
        raise UpstreamError("LLM returned malformed output")
    return response["parsed"]
