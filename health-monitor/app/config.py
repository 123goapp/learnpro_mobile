"""Load cấu hình từ .env + services.yaml."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

import yaml
from dotenv import load_dotenv

load_dotenv()


@dataclass
class ServiceCfg:
    name: str
    url: str
    method: str = "GET"
    expect_status: int = 200
    expect_json: dict | None = None
    timeout: float | None = None  # None -> dùng DEFAULT_TIMEOUT

    # --- deep-check ---
    # check_type: "liveness" (ping /health, free) hoặc "deep" (gọi nghiệp vụ thật)
    check_type: str = "liveness"
    body: dict | None = None        # JSON body cho POST deep-check
    needs_auth: bool = False        # gắn Authorization: Bearer (JWT) không
    # validate: cách đánh giá pass cho deep/provider-check
    #   "status_json"             -> expect_status (+ expect_json) như liveness
    #   "audio"                   -> content-type phải bắt đầu bằng audio/ (TTS thật)
    #   "translation"             -> translatedList[0].content KHÁC input (dịch thật)
    #   "openai_models"           -> GET /v1/models (key sống + có required_model)
    #   "elevenlabs_subscription" -> GET /v1/user/subscription (key sống + quota)
    validate: str = "status_json"
    translate_input: str | None = None   # từ gốc gửi đi (để so với bản dịch)
    required_model: str | None = None    # openai_models: model bắt buộc phải có quyền
    quota_warn_ratio: float = 0.95       # elevenlabs: cảnh báo khi dùng >= tỉ lệ này
    agent_name: str | None = None        # check_type=agent: tên worker đăng ký LiveKit


@dataclass
class Settings:
    webhook_url: str
    check_interval: int = 300
    deep_check_interval: int = 1800
    failure_threshold: int = 2
    default_timeout: float = 10.0
    daily_healthy_hours: list[int] = field(default_factory=lambda: [9, 20])
    timezone: str = "Asia/Ho_Chi_Minh"
    mention_everyone: bool = True
    services: list[ServiceCfg] = field(default_factory=list)

    # --- auth cho deep-check (JWT, nếu dùng) ---
    jwt_private_key: str = ""        # PEM RS256 (mint token); ưu tiên dùng cái này
    deep_bearer_token: str = ""      # hoặc token tĩnh dài hạn (nếu không có private key)
    jwt_algorithm: str = "RS256"
    jwt_sub: str = "health-monitor"
    jwt_ttl_seconds: int = 300

    # --- provider API keys (cho provider-check OpenAI/ElevenLabs) ---
    openai_api_key: str = ""
    elevenlabs_api_key: str = ""

    # --- LiveKit (cho agent-check qua dispatch) ---
    agent_check_interval: int = 3600
    livekit_url: str = ""
    livekit_api_key: str = ""
    livekit_api_secret: str = ""
    livekit_join_timeout: int = 20   # giây chờ agent join room test

    @property
    def liveness_services(self) -> list[ServiceCfg]:
        return [s for s in self.services if s.check_type == "liveness"]

    @property
    def deep_services(self) -> list[ServiceCfg]:
        """Nhịp THƯA HTTP: deep (JWT) + provider (key). KHÔNG gồm agent."""
        return [s for s in self.services if s.check_type in ("deep", "provider")]

    @property
    def agent_services(self) -> list[ServiceCfg]:
        return [s for s in self.services if s.check_type == "agent"]

    @property
    def has_livekit_creds(self) -> bool:
        return bool(self.livekit_url and self.livekit_api_key and self.livekit_api_secret)


def _as_bool(value: str | None, default: bool = True) -> bool:
    if value is None:
        return default
    return value.strip().lower() in ("1", "true", "yes", "y", "on")


def _read_key_material(value: str) -> str:
    """value có thể là đường dẫn file PEM hoặc nội dung PEM trực tiếp."""
    if not value:
        return ""
    if value.strip().startswith("-----BEGIN"):
        return value
    p = Path(value)
    if p.exists():
        return p.read_text(encoding="utf-8")
    return value  # để nguyên (có thể là key 1 dòng \n escaped)


def load_settings() -> Settings:
    base = Path(__file__).resolve().parent.parent
    services_file = base / os.getenv("SERVICES_FILE", "services.yaml")

    with open(services_file, "r", encoding="utf-8") as f:
        raw = yaml.safe_load(f) or {}

    services: list[ServiceCfg] = []
    for item in raw.get("services", []):
        services.append(
            ServiceCfg(
                name=item["name"],
                url=item["url"],
                method=item.get("method", "GET").upper(),
                expect_status=int(item.get("expect_status", 200)),
                expect_json=item.get("expect_json"),
                timeout=item.get("timeout"),
                check_type=item.get("check_type", "liveness"),
                body=item.get("body"),
                needs_auth=bool(item.get("needs_auth", False)),
                validate=item.get("validate", "status_json"),
                translate_input=item.get("translate_input"),
                required_model=item.get("required_model"),
                quota_warn_ratio=float(item.get("quota_warn_ratio", 0.95)),
                agent_name=item.get("agent_name"),
            )
        )

    hours_raw = os.getenv("DAILY_HEALTHY_HOURS", "9,20")
    daily_hours = [int(h.strip()) for h in hours_raw.split(",") if h.strip() != ""]

    webhook = os.getenv("DISCORD_WEBHOOK_URL", "").strip()
    if not webhook:
        raise RuntimeError(
            "Thiếu DISCORD_WEBHOOK_URL trong .env — không thể gửi thông báo Discord."
        )

    jwt_private_key = _read_key_material(os.getenv("JWT_PRIVATE_KEY", "").strip())
    deep_bearer_token = os.getenv("DEEP_CHECK_BEARER_TOKEN", "").strip()

    return Settings(
        webhook_url=webhook,
        check_interval=int(os.getenv("CHECK_INTERVAL_SECONDS", "300")),
        deep_check_interval=int(os.getenv("DEEP_CHECK_INTERVAL_SECONDS", "1800")),
        failure_threshold=int(os.getenv("FAILURE_THRESHOLD", "2")),
        default_timeout=float(os.getenv("DEFAULT_TIMEOUT", "10")),
        daily_healthy_hours=daily_hours,
        timezone=os.getenv("TIMEZONE", "Asia/Ho_Chi_Minh"),
        mention_everyone=_as_bool(os.getenv("MENTION_EVERYONE"), True),
        services=services,
        jwt_private_key=jwt_private_key,
        deep_bearer_token=deep_bearer_token,
        jwt_algorithm=os.getenv("JWT_ALGORITHM", "RS256"),
        jwt_sub=os.getenv("DEEP_CHECK_JWT_SUB", "health-monitor"),
        jwt_ttl_seconds=int(os.getenv("DEEP_CHECK_JWT_TTL", "300")),
        openai_api_key=os.getenv("OPENAI_API_KEY", "").strip(),
        elevenlabs_api_key=(os.getenv("ELEVENLABS_API_KEY") or os.getenv("ELEVEN_API_KEY") or "").strip(),
        agent_check_interval=int(os.getenv("AGENT_CHECK_INTERVAL_SECONDS", "3600")),
        livekit_url=os.getenv("LIVEKIT_URL", "").strip(),
        livekit_api_key=os.getenv("LIVEKIT_API_KEY", "").strip(),
        livekit_api_secret=os.getenv("LIVEKIT_API_SECRET", "").strip(),
        livekit_join_timeout=int(os.getenv("LIVEKIT_JOIN_TIMEOUT", "20")),
    )
