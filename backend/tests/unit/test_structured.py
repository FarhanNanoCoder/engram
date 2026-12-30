from langchain_core.messages import AIMessage

from app.agents.chains.analysis_chain import CodeAnalysis
from app.agents.chains.structured import invoke_structured
from app.agents.usage import TokenUsage


class TextOnlyLLM:
    def __init__(self, text):
        self.text = text

    def with_structured_output(self, *_, **__):
        return self

    async def ainvoke(self, _):
        return {"raw": AIMessage(self.text), "parsed": None}


async def test_text_reply_is_parsed_as_json_or_prose():
    body = '```json\n{"explanation": "e", "dependencies": ["d"], "observations": []}\n```'
    parsed = await invoke_structured(TextOnlyLLM(body), CodeAnalysis, "p", TokenUsage())
    prose = await invoke_structured(TextOnlyLLM("just text"), CodeAnalysis, "p", TokenUsage())

    assert parsed.dependencies == ["d"]
    assert (prose.explanation, prose.dependencies) == ("just text", [])
