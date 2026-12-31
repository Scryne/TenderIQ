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
        ("Ceza %0,3'ü (‰3) oranında", "bedelinin binde 3'ü (‰3) oranında"),
        ("Ceza %0,3", "binde üçü oranında"),
        ("Ceza %0,3", "%0,3 oranında"),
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
        ("Ceza %0,6", "binde 3'ü oranında", ["6"]),
        ("Ceza %0,3", "%3 oranında", ["0"]),
    ],
)
def test_kaynakta_olmayan_sayi_yakalanir(claim: str, source: str, missing: list[str]) -> None:
    assert unsupported_numbers(claim, source) == missing


_BASKA_MADDE = "Teklif geçerlilik süresi 120 (yüz yirmi) takvim günüdür. İş 90 gün. Avans %6."


@pytest.mark.parametrize(
    ("claim", "quote", "missing"),
    [
        # Belgenin başka maddesindeki sayıya değinen gerçek risk gizlenmez.
        ("Teminat 150 gün geçerli olmalı (teklif 120 gün).", "en az 150 takvim günü", []),
        ("Günlük binde 3 ceza; 90 günlük takvimle yüksek risk.", "bedelin binde 3'ü", []),
        # Aynı birimde alıntıyla çelişen sayı başka yerde geçse de reddedilir.
        ("Teminat %6, geçerlilik 150 gün.", "%3 teminat, 150 gün", ["6"]),
        ("Teminat %6.", "teklif bedelinin %3'ü", ["6"]),
        # Başka yerde başka birimle geçen ya da hiç geçmeyen sayı destek sayılmaz.
        ("Teminat 150 gün, ceza %120.", "en az 150 takvim günü", ["120"]),
        ("Teminat 150 gün, teklif 45 gün.", "en az 150 takvim günü", ["45"]),
    ],
)
def test_baska_maddeye_deginen_sayi(claim: str, quote: str, missing: list[str]) -> None:
    assert unsupported_numbers(claim, quote, quote=quote, elsewhere=_BASKA_MADDE) == missing
