"""İş hatalarının kullanıcıya gösterilen metni.

``Job.error_message`` arayüzde ve SSE akışında aynen görünür. Ham istisna metni
(``OperationalError: ... SQL ...``, iç adresler) hem anlaşılmaz hem sızıntıdır:
ayrıntı loga yazılır, kullanıcıya ne olduğu ve ne yapabileceği söylenir.
"""

from __future__ import annotations

from celery.exceptions import SoftTimeLimitExceeded

from tenderiq_core.llm import LLMNotConfiguredError, LLMRefusalError
from tenderiq_core.models import InvalidJobTransitionError
from tenderiq_core.parsing import DocumentParsingError
from tenderiq_core.services.llm_budget import LlmBudgetExceededError
from tenderiq_core.services.quota import LIMIT_LABELS_TR, QuotaExceededError

__all__ = ["PERMANENT_ERRORS", "DocumentGoneError", "EmptyDocumentError", "user_message"]


class DocumentGoneError(Exception):
    """İşin belgesi (ya da ihalesi) silinmiş: işlenecek bir şey kalmadı."""


class EmptyDocumentError(Exception):
    """Belge ayrıştırıldı ama içinden hiç metin çıkmadı."""


#: Yeniden denemenin sonucu değiştirmediği hatalar: iş doğrudan ``failed`` olur.
PERMANENT_ERRORS: tuple[type[Exception], ...] = (
    InvalidJobTransitionError,
    QuotaExceededError,
    LlmBudgetExceededError,
    LLMRefusalError,
    LLMNotConfiguredError,
    DocumentGoneError,
    EmptyDocumentError,
)


def user_message(exc: Exception, *, final: bool) -> str:
    """İstisnayı kullanıcının anlayacağı Türkçe cümleye çevirir."""
    if isinstance(exc, QuotaExceededError):
        label = LIMIT_LABELS_TR.get(exc.limit_kind, exc.limit_kind)
        return (
            f"Aylık {label} kotanız aşıldı ({exc.used}/{exc.limit}). Planınızı yükseltin "
            "veya yeni dönemi bekleyip yeniden deneyin."
        )
    if isinstance(exc, LlmBudgetExceededError):
        return (
            "Bu dönemin yapay zekâ analiz bütçesi doldu "
            f"({exc.period_end:%d.%m.%Y} tarihinde sıfırlanır). Belge analiz edilmedi."
        )
    if isinstance(exc, LLMRefusalError):
        return "Yapay zekâ modeli bu belgeyi işlemeyi reddetti. Belge analiz edilmedi."
    if isinstance(exc, LLMNotConfiguredError):
        return "Analiz servisi yapılandırılmamış. Belge analiz edilmedi; destekle iletişime geçin."
    if isinstance(exc, DocumentGoneError):
        return "Belge silindiği için işlem durduruldu."
    if isinstance(exc, EmptyDocumentError):
        return "Belgeden metin çıkarılamadı. Dosyanın boş ya da okunaksız olmadığını denetleyin."
    if not final:
        return "Geçici bir sorun oluştu; işlem kendiliğinden yeniden denenecek."
    if isinstance(exc, SoftTimeLimitExceeded):
        return "Belgenin işlenmesi zaman sınırını aştı. Dosyayı bölerek yeniden yükleyin."
    if isinstance(exc, DocumentParsingError):
        return "Belge okunamadı. Dosya bozuk ya da parola korumalı olabilir."
    return "Belge işlenirken bir hata oluştu. Yeniden deneyin; sürerse destekle iletişime geçin."
