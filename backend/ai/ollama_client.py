import json
import os
import urllib.error
import urllib.request

DEFAULT_OLLAMA_URL = os.getenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
DEFAULT_MODEL = os.getenv("OLLAMA_MODEL", "qwen3.5:9b")


def list_models(base_url: str | None = None, timeout: float = 5.0) -> list[str]:
    """Return locally available Ollama model names, or [] if Ollama is unreachable."""
    url = f"{(base_url or DEFAULT_OLLAMA_URL).rstrip('/')}/api/tags"
    req = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return [m["name"] for m in data.get("models", []) if "name" in m]
    except (urllib.error.URLError, TimeoutError, OSError, ValueError, KeyError):
        return []


def generate_response(
    prompt: str,
    *,
    system: str = "",
    model: str | None = None,
    base_url: str | None = None,
    timeout: float = 180.0,
    temperature: float | None = None,
    seed: int | None = None,
) -> dict:
    """Send a prompt to local Ollama and return a structured result with error handling."""
    selected_model = (model or DEFAULT_MODEL).strip() or DEFAULT_MODEL
    url = f"{(base_url or DEFAULT_OLLAMA_URL).rstrip('/')}/api/generate"
    payload = {
        "model": selected_model,
        "prompt": prompt,
        "system": system,
        "stream": False,
        "think": False,
    }
    options = {}
    if temperature is not None:
        options["temperature"] = temperature
    if seed is not None:
        options["seed"] = seed
    if options:
        payload["options"] = options
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
        data = json.loads(raw)
        if "error" in data:
            return {
                "ok": False,
                "model": selected_model,
                "response": "",
                "error": str(data["error"]),
            }
        return {
            "ok": True,
            "model": data.get("model", selected_model),
            "response": str(data.get("response", "")).strip(),
            "error": None,
        }
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        return {
            "ok": False,
            "model": selected_model,
            "response": "",
            "error": f"Ollama HTTP {exc.code}: {detail or exc.reason}",
        }
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        return {
            "ok": False,
            "model": selected_model,
            "response": "",
            "error": f"Ollama unavailable: {exc}",
        }
    except ValueError as exc:
        return {
            "ok": False,
            "model": selected_model,
            "response": "",
            "error": f"Invalid Ollama response: {exc}",
        }
