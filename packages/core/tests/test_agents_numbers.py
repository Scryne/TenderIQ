"""Bulgudaki sayıların kaynakta geçtiğinin denetimi."""

from __future__ import annotations

import pytest

from tenderiq_core.agents.numbers import unsupported_numbers


@pytest.mark.parametrize(
    ("claim", "source"),
    [
        ("Geçici teminat %3 oranındadır.", "teklif bedelinin % 3’ünden az olmamak üzere"),
        ("Süre 30 gündür.", "otuz gün içinde"),
        ("Süre 35 gündür.", "otuzbeş (35) gün"),
        ("Süre 45 gün", "kırk beş gün"),
        ("Ceza binde 3", "binde üçü oranında"),
        ("Bedel 1500000 TL", "1.500.000,00 TL"),
        ("Bedel 1.500.000 TL", "1500000 TL"),
        ("15.08.2026", "15 Ağustos 2026 saat 10:00"),
        ("15 Ağustos 2026", "15/08/2026"),
        ("08.05.2026", "8.5.2026"),
        ("4734 sayılı Kanun kapsamındadır.", "Kanun kapsamında"),
        ("sözleşme süresince", "metin"),
    ],
)
def test_kaynaktaki_sayi_kabul_edilir(claim: str, source: str) -> None:
    assert unsupported_numbers(claim, source) == []


@pytest.mark.parametrize(
    ("claim", "source", "missing"),
    [
        ("Geçici teminat %6 oranındadır.", "teklif bedelinin % 3’ünden az olmamak üzere", ["6"]),
        ("16.08.2026", "15/08/2026", ["16"]),
        ("Bedel 15.000.000 TL", "1.500.000 TL", ["15000000"]),
        ("90 gün", "otuz gün içinde", ["90"]),
    ],
)
def test_kaynakta_olmayan_sayi_yakalanir(claim: str, source: str, missing: list[str]) -> None:
    assert unsupported_numbers(claim, source) == missing
