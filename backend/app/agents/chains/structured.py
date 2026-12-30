import json

from langchain_core.language_models import BaseChatModel
from pydantic import BaseModel

from app.agents.think import strip_think
from app.agents.usage import TokenUsage
from app.core.exceptions import UpstreamError
from app.core.logging import get_logger

log = get_logger(__name__)


def _from_text[Result: BaseModel](schema: type[Result], text: str) -> Result:
    try:
        return schema.model_validate(json.loads(text[text.find("{") : text.rfind("}") + 1]))
    except ValueError:
        # every result schema leads with its prose field, followed by lists
        prose, *lists = schema.model_fields
        return schema.model_validate({prose: text, **{name: [] for name in lists}})


async def invoke_structured[Result: BaseModel](
    llm: BaseChatModel, schema: type[Result], prompt: str, usage: TokenUsage
) -> Result:
    text = ""
    try:
        structured = llm.with_structured_output(schema, method="function_calling", include_raw=True)
        response = await structured.ainvoke(prompt)
        usage.add(response["raw"])
        if response["parsed"] is not None:
            return response["parsed"]
        text = strip_think(response["raw"].text)
    except Exception:
        log.warning("structured_output_failed", exc_info=True)
    if not text:
        try:
            reply = await llm.ainvoke(prompt)
        except Exception as exc:
            log.exception("llm_request_failed")
            raise UpstreamError("LLM request failed") from exc
        usage.add(reply)
        text = strip_think(reply.text)
    if not text:
        raise UpstreamError("LLM returned an empty response")
    return _from_text(schema, text)
