"""Wrapper OpenAI client với structured output + retry."""

import json
import os
from typing import Any

from openai import OpenAI
from tenacity import retry, stop_after_attempt, wait_exponential

_client: OpenAI | None = None


def client() -> OpenAI:
    global _client
    if _client is None:
        _client = OpenAI(api_key=os.environ["OPENAI_API_KEY"])
    return _client


@retry(
    stop=stop_after_attempt(3),
    wait=wait_exponential(multiplier=1, min=2, max=10),
    reraise=True,
)
def generate_json(
    system: str,
    user: str,
    schema_name: str,
    schema: dict[str, Any],
    model: str = "gpt-4.1-mini",  # 2026-06-16: gpt-4o-mini → gpt-4.1-mini
    temperature: float = 0.4,
) -> dict[str, Any]:
    """Call OpenAI with JSON schema constraint, return parsed dict."""
    resp = client().chat.completions.create(
        model=model,
        temperature=temperature,
        messages=[
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        response_format={
            "type": "json_schema",
            "json_schema": {
                "name": schema_name,
                "strict": True,
                "schema": schema,
            },
        },
    )
    content = resp.choices[0].message.content
    if not content:
        raise RuntimeError("OpenAI returned empty content")
    return json.loads(content)
