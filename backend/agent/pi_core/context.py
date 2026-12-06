"""Pure context transforms and bounded history compaction for the agent loop."""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass, replace
from textwrap import shorten
from typing import Iterable

from backend.agent.utils.coverage_check import extract_number_facts

from .types import AgentMessage, LLMMessage


_SUPERSEDED_TEXT = "[Superseded by a newer read/edit]"


@dataclass(frozen=True)
class CompactionPolicy:
    """Controls bounded context compaction without deleting message structure."""

    max_chars: int = 24_000
    keep_recent_messages: int = 8

    @classmethod
    def from_env(cls) -> "CompactionPolicy":
        raw_limit = os.getenv("RESUME_AGENT_CONTEXT_MAX_CHARS", "")
        raw_recent = os.getenv("RESUME_AGENT_CONTEXT_KEEP_RECENT", "")
        try:
            max_chars = max(2_000, int(raw_limit)) if raw_limit else cls.max_chars
        except ValueError:
            max_chars = cls.max_chars
        try:
            keep_recent = max(1, int(raw_recent)) if raw_recent else cls.keep_recent_messages
        except ValueError:
            keep_recent = cls.keep_recent_messages
        return cls(max_chars=max_chars, keep_recent_messages=keep_recent)


def transform_context(
    messages: Iterable[AgentMessage],
    policy: CompactionPolicy | None = None,
) -> list[AgentMessage]:
    """Return a model-facing context with stale supersedable results compacted.

    The source history is never mutated.  Only tool messages carrying a
    ``supersede_key`` are eligible, and the newest result for each key wins.
    """

    source = list(messages)
    latest_keys: set[str] = set()
    transformed: list[AgentMessage] = []
    for message in reversed(source):
        key = message.supersede_key
        if message.role == "tool" and key:
            if key in latest_keys:
                transformed.append(
                    replace(
                        message,
                        content=_SUPERSEDED_TEXT,
                        structured_content=None,
                        metadata={**message.metadata, "superseded": True},
                    )
                )
                continue
            latest_keys.add(key)
        transformed.append(message)
    transformed.reverse()
    return compact_context(transformed, policy or CompactionPolicy.from_env())


def compact_context(
    messages: Iterable[AgentMessage],
    policy: CompactionPolicy,
) -> list[AgentMessage]:
    """Compact oldest message content while preserving tool-call pairing.

    Messages are never removed.  Their roles, tool call IDs and assistant
    tool-call structures stay intact so providers cannot receive an orphaned
    tool result.  Only old content is replaced once the configured character
    budget is exceeded.
    """

    result = list(messages)
    if policy.max_chars <= 0:
        return result
    total_chars = sum(_message_size(message) for message in result)
    if total_chars <= policy.max_chars:
        return result

    protected_start = max(0, len(result) - policy.keep_recent_messages)
    for role in ("tool", "assistant", "user"):
        for index, message in enumerate(result[:protected_start]):
            if total_chars <= policy.max_chars:
                return result
            if message.role != role or message.metadata.get("compacted"):
                continue
            replacement = _replacement_for(message)
            if len(replacement) >= len(message.content):
                continue
            total_chars -= len(message.content) - len(replacement)
            result[index] = replace(
                message,
                content=replacement,
                metadata={**message.metadata, "compacted": True},
            )
    return result


def _bounded_summary(text: str, limit: int) -> str:
    text = " ".join(text.split())
    if limit <= 3:
        return text[:max(0, limit)]
    if text.isascii():
        return shorten(text, width=limit, placeholder="...")
    return text[:limit]


def _replacement_for(message: AgentMessage) -> str:
    if message.role == "tool":
        prefix = f"[Compacted tool:{message.name or 'unknown'}] "
        payload = message.structured_content or {}
        if not payload and "{" in message.content:
            try:
                parsed = json.loads(message.content[message.content.index("{"):])
                if isinstance(parsed, dict):
                    payload = parsed
            except json.JSONDecodeError:
                pass
        facts = [
            f"{key}={json.dumps(payload[key], ensure_ascii=False)}"
            for key in ("error", "path", "paths", "score", "scores", "sections", "populated_sections", "summary", "message")
            if key in payload
        ]
        lead = _bounded_summary(message.content.partition("{")[0], 60)
        summary = " | ".join(part for part in (lead, *facts) if part) if facts else message.content
        return (prefix + _bounded_summary(summary, 160 - len(prefix)))[:160]
    if message.role == "assistant":
        prefix = "[Compacted assistant] "
        sentences = re.split(r"\n+|(?<=[。！？!?])\s*|(?<=\.)\s+", message.content)
        summary = next(
            (part.strip() for part in sentences
             if part.strip(" #*-\t\r") and not part.lstrip().startswith("#")),
            "",
        )
        if not summary:
            summary = ", ".join(call.name for call in message.tool_calls)
        return prefix + _bounded_summary(summary, 140 - len(prefix))

    replacement = "[Compacted user context] " + message.content[:160]
    role_cues = re.findall(
        r"(?:\btarget[ _]role\b|\bJD\b|目标(?:岗位|职位)|求职方向|应聘岗位)"
        r"\s*[:：=]?\s*[^\n。！？!?;；，,]{1,48}",
        message.content, re.IGNORECASE,
    )
    bullet_heads = re.findall(r"(?m)^\s*(?:[-*•]|\d+[.)、])\s+([^\n:：]{1,40})", message.content)
    facts = role_cues + extract_number_facts(message.content) + bullet_heads
    facts += re.findall(r"\b\d+(?:[,.]\d+)*\b", message.content)
    for fact in facts:
        fact = " ".join(fact.split())
        if fact and fact not in replacement and len(replacement) + len(fact) + 3 <= 260:
            replacement += " | " + fact
    return replacement


def _message_size(message: AgentMessage) -> int:
    calls_size = sum(len(call.name) + len(str(call.arguments)) for call in message.tool_calls)
    return len(message.content) + calls_size + 16


def convert_to_llm(messages: Iterable[AgentMessage]) -> list[LLMMessage]:
    """Strip UI-only fields before sending messages to an LLM provider."""

    return [
        LLMMessage(
            role=message.role,
            content=message.content,
            tool_calls=message.tool_calls,
            tool_call_id=message.tool_call_id,
            name=message.name,
        )
        for message in messages
    ]
