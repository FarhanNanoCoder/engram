"""What happens during a turn: sent live to a sink and kept as the persisted trace."""

from collections.abc import Callable
from time import perf_counter

from app.agents.results import AgentResult
from app.agents.tool_markup import strip_tool_markup
from app.core.text import strip_nul
from app.schemas.chat import ThinkingTrace, ToolTrace, TraceItem

Emit = Callable[[str, dict], None]


def _no_sink(event: str, data: dict) -> None:
    pass


class TurnRecorder:
    def __init__(self, emit: Emit | None = None) -> None:
        self.live = emit is not None
        self.emit = emit or _no_sink
        self.result = AgentResult()
        self.trace: list[TraceItem] = []
        # answer text streamed by the current LLM call
        self.answer = ""
        self.stopped = False
        self.committing = False
        self._step = 0
        self._block: ThinkingTrace | None = None
        self._block_started = 0.0
        self._running: dict[str, tuple[ToolTrace, float]] = {}

    def begin_call(self) -> None:
        self._block = None
        self.answer = ""

    def feed(self, parts: list[tuple[str, str]]) -> None:
        for kind, text in parts:
            if kind == "thinking":
                self.thinking(text)
            elif kind == "answer":
                text = strip_nul(text)
                self.answer += text
                self.emit("answer", {"delta": text})
            else:
                self.answer_reset()

    def thinking(self, delta: str) -> None:
        delta = strip_nul(delta)
        if self._block is None:
            # an empty <think></think> pair is not a block
            if not delta.strip():
                return
            self._open_block()
        self._block.text += delta
        self._block.duration_ms = round((perf_counter() - self._block_started) * 1000)
        self.emit("thinking", {"step": self._block.step, "delta": delta})

    def answer_reset(self) -> None:
        """The text streamed as answer was not the answer: move it into the latest thinking."""
        if not self.answer:
            return
        if text := strip_tool_markup(self.answer):
            blocks = [item for item in self.trace if isinstance(item, ThinkingTrace)]
            target = blocks[-1] if blocks else self._open_block()
            target.text = f"{target.text}\n\n{text}" if target.text else text
        self.answer = ""
        self.emit("answer_reset", {})

    def tool_start(self, call_id: str, tool: str, args: dict) -> None:
        item = ToolTrace(id=call_id, tool=tool, status="running", input=args)
        self.trace.append(item)
        self._running[call_id] = item, perf_counter()
        self.emit("tool_start", {"id": call_id, "tool": tool, "input": args, "step": self._step})

    def tool_end(
        self,
        call_id: str,
        status: str,
        duration_ms: int,
        error: str | None,
        summary: str | None,
        retrieved_chunks: int,
    ) -> None:
        item, _ = self._running.pop(call_id)
        item.status, item.duration_ms = status, duration_ms
        item.error, item.summary = error, summary
        self.emit(
            "tool_end",
            {
                "id": call_id,
                "tool": item.tool,
                "status": status,
                "duration_ms": duration_ms,
                "error": error,
                "summary": summary,
                "retrieved_chunks": retrieved_chunks,
            },
        )

    def close_open_items(self) -> None:
        for item, started in self._running.values():
            item.status, item.error = "failed", "Stopped"
            item.duration_ms = round((perf_counter() - started) * 1000)
        self._running.clear()

    def _open_block(self) -> ThinkingTrace:
        self._step += 1
        self._block = ThinkingTrace(step=self._step, text="")
        self._block_started = perf_counter()
        self.trace.append(self._block)
        return self._block
