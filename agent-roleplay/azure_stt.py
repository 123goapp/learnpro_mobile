"""Custom Azure STT — 1 lần nhận dạng Azure cho CẢ transcript + chấm phát âm.

PoC cho RolePlay (bottom-bar): thay `openai.STT` + Azure assess riêng bằng 1
recognizer Azure duy nhất:
  - AutoDetectSourceLanguageConfig([en-US, vi-VN]) → đa ngôn ngữ.
  - PronunciationAssessmentConfig (UNSCRIPTED, reference_text="") → chấm
    accuracy/fluency/prosody/(completeness) cho lượt nói.
  - Trả transcript (mọi ngôn ngữ) cho hội thoại; điểm phát âm CHỈ tính cho
    lượt tiếng Anh (detected lang en-*), khớp app học tiếng Anh.

STT non-streaming (capabilities.streaming=False) → AgentSession tự bọc VAD
StreamAdapter: VAD cắt lượt → gọi `_recognize_impl(buffer)` 1 lần/lượt.

Điểm được "stash" trên instance; agent đọc qua `pop_last_scores()` trong handler
`user_input_transcribed` để insert_evaluation_history + emit_evaluation_result
(tái dùng pipeline điểm sẵn có) — KHÔNG gọi Azure lần 2.
"""

from __future__ import annotations

import asyncio
import json
import logging
from typing import Any, Optional

import azure.cognitiveservices.speech as speechsdk
from livekit import rtc
from livekit.agents import stt

from pronunciation import AzureScores

log = logging.getLogger("agent.azure_stt")

_TARGET_RATE = 16000  # Azure pronunciation: 16kHz mono PCM


def _buffer_to_pcm16k_mono(buffer: Any) -> bytes:
    """Gộp AudioBuffer của LiveKit → PCM 16kHz mono 16-bit (định dạng Azure)."""
    frame = rtc.combine_audio_frames(buffer)
    if frame.sample_rate == _TARGET_RATE and frame.num_channels == 1:
        return bytes(frame.data)
    resampler = rtc.AudioResampler(
        input_rate=frame.sample_rate,
        output_rate=_TARGET_RATE,
        num_channels=1,
    )
    out = bytearray()
    # Downmix to mono first if needed by averaging channels handled by resampler
    # when num_channels=1 output; LiveKit resampler accepts the multi-channel frame.
    for f in resampler.push(frame):
        out += bytes(f.data)
    for f in resampler.flush():
        out += bytes(f.data)
    return bytes(out)


def _recognize_and_assess(
    pcm_bytes: bytes,
    *,
    speech_key: str,
    speech_region: str,
    languages: list[str],
) -> tuple[str, str, Optional[AzureScores]]:
    """1 recognize_once: trả (recognized_text, detected_lang, AzureScores|None).
    Điểm chỉ trả khi ngôn ngữ nhận diện là tiếng Anh (en-*).
    """
    try:
        speech_config = speechsdk.SpeechConfig(subscription=speech_key, region=speech_region)
        # Cố định en-US: Azure PronunciationAssessment CHỈ chạy khi ngôn ngữ cố
        # định (KHÔNG chạy chung AutoDetect). RolePlay = luyện tiếng Anh.
        speech_config.speech_recognition_language = "en-US"

        fmt = speechsdk.audio.AudioStreamFormat(
            samples_per_second=_TARGET_RATE, bits_per_sample=16, channels=1
        )
        push_stream = speechsdk.audio.PushAudioInputStream(stream_format=fmt)
        audio_config = speechsdk.audio.AudioConfig(stream=push_stream)
        push_stream.write(pcm_bytes)
        push_stream.close()

        recognizer = speechsdk.SpeechRecognizer(
            speech_config=speech_config,
            audio_config=audio_config,
        )

        # UNSCRIPTED: reference_text rỗng → Azure tự nhận dạng + chấm.
        pron_config = speechsdk.PronunciationAssessmentConfig(
            reference_text="",
            grading_system=speechsdk.PronunciationAssessmentGradingSystem.HundredMark,
            granularity=speechsdk.PronunciationAssessmentGranularity.Phoneme,
        )
        try:
            pron_config.enable_prosody_assessment()
        except Exception:  # noqa: BLE001
            pass
        pron_config.apply_to(recognizer)

        result = recognizer.recognize_once_async().get()
        if result.reason != speechsdk.ResultReason.RecognizedSpeech:
            return "", "", None

        text = result.text or ""
        detected = "en-US"

        scores: Optional[AzureScores] = None
        if text.strip():
            try:
                raw_json = (
                    result.properties.get(
                        speechsdk.PropertyId.SpeechServiceResponse_JsonResult
                    )
                    or "{}"
                )
                raw = json.loads(raw_json)
                pa = speechsdk.PronunciationAssessmentResult(result)
                scores = AzureScores(
                    pron_score=int(round(pa.pronunciation_score)),
                    accuracy_score=int(round(pa.accuracy_score)),
                    fluency_score=int(round(pa.fluency_score)),
                    completeness_score=int(round(getattr(pa, "completeness_score", 0) or 0)),
                    prosody_score=int(round(getattr(pa, "prosody_score", 0) or 0)),
                    recognized_text=text,
                    raw=raw,
                )
            except Exception as e:  # noqa: BLE001
                log.warning("[AzureSTT] pronunciation parse failed: %s", e)

        return text, detected, scores
    except Exception as e:  # noqa: BLE001
        log.exception("[AzureSTT] recognize_and_assess failed: %s", e)
        return "", "", None


class AzureSTT(stt.STT):
    """Non-streaming Azure STT trả transcript + stash điểm phát âm/lượt."""

    def __init__(
        self,
        *,
        speech_key: str,
        speech_region: str,
        languages: Optional[list[str]] = None,
    ) -> None:
        super().__init__(
            capabilities=stt.STTCapabilities(streaming=False, interim_results=False)
        )
        self._speech_key = speech_key
        self._speech_region = speech_region
        self._languages = languages or ["en-US", "vi-VN"]
        self._last_scores: Optional[AzureScores] = None
        self._last_lang: str = ""

    def pop_last_scores(self) -> Optional[AzureScores]:
        """Lấy + xoá điểm của lượt vừa nhận dạng (agent gọi trong handler)."""
        s = self._last_scores
        self._last_scores = None
        return s

    @property
    def last_language(self) -> str:
        return self._last_lang

    async def _recognize_impl(self, buffer, *, language=None, conn_options=None, **kwargs):  # type: ignore[override]
        # DIAG 2026-06-14 (RolePlay voice không nhận): xác nhận AgentSession CÓ
        # gọi recognize sau khi VAD segment audio. Nếu thấy ENTER mà không thấy
        # "[AzureSTT] text=..." → Azure recognize lỗi/hang; nếu KHÔNG thấy ENTER
        # → VAD/turn-detection không trigger recognize (vấn đề ở pipeline).
        log.info("[AzureSTT][diag] _recognize_impl ENTER — VAD đã segment audio, gọi Azure recognize")
        pcm = _buffer_to_pcm16k_mono(buffer)
        text, detected, scores = await asyncio.to_thread(
            _recognize_and_assess,
            pcm,
            speech_key=self._speech_key,
            speech_region=self._speech_region,
            languages=list(self._languages),
        )
        self._last_scores = scores
        self._last_lang = detected
        log.info(
            "[AzureSTT] text=%r lang=%s pron=%s",
            text,
            detected,
            scores.pron_score if scores else None,
        )
        lang = (detected or "en-US").split("-")[0]
        return stt.SpeechEvent(
            type=stt.SpeechEventType.FINAL_TRANSCRIPT,
            alternatives=[stt.SpeechData(language=lang, text=text)],
        )
