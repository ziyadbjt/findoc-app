from types import SimpleNamespace

import pytest
from fpdf import FPDF

from services import document_ai, llm


def make_pdf(lines):
    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=12)
    for line in lines:
        pdf.cell(0, 10, line, new_x="LMARGIN", new_y="NEXT")
    return bytes(pdf.output())


INVOICE = [
    "SOCIETE MAROC BUREAU SARL",
    "ICE: 001234567000089",
    "Facture N FA-2026-0412",
    "Date: 15/11/2026",
    "Client: ATLAS INDUSTRIES SA",
    "Fournitures de bureau",
    "Total HT: 10 000,00 MAD",
    "TVA 20%: 2 000,00 MAD",
    "Total TTC: 12 000,00 MAD",
    "Echeance: 15/12/2026",
]


def test_parse_invoice_text_reads_amounts_and_dates():
    parsed = document_ai.parse_invoice_text("\n".join(INVOICE))
    assert parsed["montant_ht"] == 10000.0
    assert parsed["tva"] == 2000.0
    assert parsed["montant_ttc"] == 12000.0
    assert parsed["montants_coherents"] is True
    assert parsed["date_facture"] == "2026-11-15"
    assert parsed["date_echeance"] == "2026-12-15"
    assert parsed["num_facture"] == "FA-2026-0412"
    assert parsed["fournisseur"] == "SOCIETE MAROC BUREAU SARL"


def test_parse_invoice_text_completes_missing_vat():
    parsed = document_ai.parse_invoice_text("Montant HT 1.500,00\nNet a payer 1.800,00")
    assert parsed["montant_ht"] == 1500.0
    assert parsed["montant_ttc"] == 1800.0
    assert parsed["tva"] == 300.0


def test_upload_pdf_without_ai_reads_real_amounts(client, admin_headers):
    res = client.post(
        "/factures/2/upload",
        files={"files": ("facture.pdf", make_pdf(INVOICE), "application/pdf")},
        headers=admin_headers,
    )
    assert res.status_code == 200, res.text
    result = res.json()["resultats"][0]
    assert result["source_ai"] == "fallback"
    assert result["montant_ttc"] == 12000.0
    assert result["fournisseur"] == "SOCIETE MAROC BUREAU SARL"
    # Sans IA, une facture est toujours a verifier.
    assert result["validation_status"] == "a_verifier"

    ecritures = [e for e in client.get("/factures/2/ecritures", headers=admin_headers).json() if e["facture_id"] == result["id"]]
    assert ecritures
    assert round(sum(e["debit"] for e in ecritures), 2) == round(sum(e["credit"] for e in ecritures), 2)


def test_unreadable_image_without_ai_creates_no_entries(client, admin_headers):
    res = client.post(
        "/factures/2/upload",
        files={"files": ("scan.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 64, "image/png")},
        headers=admin_headers,
    )
    result = res.json()["resultats"][0]
    assert result["montant_ttc"] == 0.0
    assert result["validation_status"] == "a_verifier"
    assert result["confiance"] == 0.0
    ecritures = [e for e in client.get("/factures/2/ecritures", headers=admin_headers).json() if e["facture_id"] == result["id"]]
    assert ecritures == []


def test_parse_json_handles_fences_and_text():
    assert llm.parse_json('```json\n{"a": 1}\n```') == {"a": 1}
    assert llm.parse_json('Voici le resultat : {"a": {"b": 2}} merci') == {"a": {"b": 2}}
    with pytest.raises(llm.ClaudeUnavailable):
        llm.parse_json("pas de json")


def test_response_text_skips_thinking_blocks_and_refusals():
    message = SimpleNamespace(
        stop_reason="end_turn",
        content=[SimpleNamespace(type="thinking", thinking=""), SimpleNamespace(type="text", text='{"ok": true}')],
    )
    assert llm.response_text(message) == '{"ok": true}'
    with pytest.raises(llm.ClaudeUnavailable):
        llm.response_text(SimpleNamespace(stop_reason="refusal", content=[]))


def test_default_model_is_current(monkeypatch):
    for var in ("ANTHROPIC_MODEL", "ANTHROPIC_VISION_MODEL", "ANTHROPIC_CHAT_MODEL"):
        monkeypatch.delenv(var, raising=False)
    assert llm.model_for("vision") == "claude-opus-5-5"
    monkeypatch.setenv("ANTHROPIC_CHAT_MODEL", "claude-haiku-5-5")
    assert llm.model_for("chat") == "claude-haiku-5-5"


def test_incoherent_ai_amounts_are_flagged(tmp_path, monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test")
    answers = {
        "fournisseur": "ACME", "num_facture": "F1", "date_facture": "2026-11-01",
        "montant_ht": 1000, "tva": 200, "montant_ttc": 9999, "type": "achat",
    }

    def fake_ask_json(content, **kwargs):
        if kwargs.get("kind") == "vision":
            return answers
        raise llm.ClaudeUnavailable("pas de cle")

    monkeypatch.setattr(llm, "ask_json", fake_ask_json)
    path = tmp_path / "f.pdf"
    path.write_bytes(make_pdf(["ACME"]))
    result = document_ai.extract_facture(str(path), "f.pdf", dossier_id=2)
    assert result["source_ai"] == "claude_vision"
    assert result["niveau_risque"] == "eleve"
    assert "incoherents" in result["commentaire_analyse"]
