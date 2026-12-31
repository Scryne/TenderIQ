"""Çıkarılan metindeki sayıların kaynakta gerçekten geçip geçmediğinin denetimi.

Alıntı doğrulaması (``agents.grounding``) alıntının belgede BULUNDUĞUNU kanıtlar;
bulgunun o alıntıyı doğru aktardığını kanıtlamaz. Model "geçici teminat %3" maddesini
doğru alıntılayıp metne "%6" yazabilir: kullanıcı kaynağa bağlı görünen yanlış bir
sayıya güvenir. Sayı, tarih, oran ve tutar şartnamenin en pahalı hata sınıfıdır ve
denetimi deterministiktir (LLM'siz).

Kural: bulgudaki her sayı kaynak bloğunda geçmelidir. Yazım farkları hata sayılmaz:
``08`` = ``8``, ``1.500.000`` = ``1500000``, ``otuz`` = ``30``, ``Ağustos`` = ``8``.
"""

from __future__ import annotations

import re

from tenderiq_core.agents.grounding import normalize_for_match

__all__ = ["unsupported_numbers"]

_NUMBER_RE = re.compile(r"\d{1,3}(?:\.\d{3})+(?!\d)|\d+")

_UNITS = {
    "bir": 1,
    "iki": 2,
    "üç": 3,
    "dört": 4,
    "beş": 5,
    "altı": 6,
    "yedi": 7,
    "sekiz": 8,
    "dokuz": 9,
}
_TENS = {
    "on": 10,
    "yirmi": 20,
    "otuz": 30,
    "kırk": 40,
    "elli": 50,
    "altmış": 60,
    "yetmiş": 70,
    "seksen": 80,
    "doksan": 90,
}
_SCALES = {"yüz": 100, "bin": 1000, "milyon": 1_000_000}
_MONTHS = (
    "ocak",
    "şubat",
    "mart",
    "nisan",
    "mayıs",
    "haziran",
    "temmuz",
    "ağustos",
    "eylül",
    "ekim",
    "kasım",
    "aralık",
)
_WORD_NUMBER_RE = re.compile(rf"\b({'|'.join(_TENS)})?\s?({'|'.join(_UNITS)})?")

# Mevzuat numaraları belge içeriği değil, genel atıftır: istem de bunları anar.
_STATUTE_NUMBERS = frozenset({"4734", "4735"})


def _digits(text: str) -> set[str]:
    """Metindeki sayılar; binlik ayraçlı yazım hem bitişik hem parçalı hâliyle."""
    found: set[str] = set()
    for match in _NUMBER_RE.finditer(text):
        raw = match.group()
        found.add(str(int(raw.replace(".", ""))))
    return found


def _source_numbers(text: str) -> set[str]:
    normalized = normalize_for_match(text)
    numbers = _digits(normalized)
    # "15.08.2026" gibi tarihlerde ve "7.2" gibi maddelerde parçalar da sayıdır.
    numbers.update(str(int(piece)) for piece in re.findall(r"\d+", normalized))
    for match in _WORD_NUMBER_RE.finditer(normalized):
        tens, unit = match.groups()
        if tens or unit:
            numbers.add(str(_TENS.get(tens or "", 0) + _UNITS.get(unit or "", 0)))
    numbers.update(str(value) for word, value in _SCALES.items() if word in normalized)
    numbers.update(
        str(index) for index, month in enumerate(_MONTHS, start=1) if month in normalized
    )
    return numbers


def unsupported_numbers(claim: str, source: str) -> list[str]:
    """``claim`` içinde geçip ``source``ta karşılığı olmayan sayılar (sıralı)."""
    claimed = _digits(normalize_for_match(claim)) - _STATUTE_NUMBERS
    if not claimed:
        return []
    return sorted(claimed - _source_numbers(source), key=int)
