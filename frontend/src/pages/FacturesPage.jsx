import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronRight, CircleCheckBig, Clock3, Download, FileText, FolderClock, Receipt, RefreshCw, Search, Sparkles, Upload, Wallet, X } from "lucide-react";

import { uploadBankStatement, uploadFactures } from "../api";
import Modal from "../components/Modal";
import ExportDialog from "../components/ExportDialog";
import FactureDetail from "../components/FactureDetail";
import DemoSamples from "../components/DemoSamples";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { formatMAD, formatDate, formatDateShort } from "../utils/format";


const TABS = [
  { key: "achats", label: "Achats" },
  { key: "ventes", label: "Ventes" },
  { key: "banque", label: "Banque" },
  { key: "tpe", label: "TPE" },
];

const buildTpeStorageKey = (dossierId) => `tpe-transactions:${dossierId || "demo"}`;
const buildImportHistoryKey = (dossierId) => `facture-import-history:${dossierId || "demo"}`;

function isFactureReviewNeeded(facture) {
  return (
    facture?.validation_status === "a_verifier" ||
    (facture?.confidence != null && facture.confidence < 0.8)
  );
}

function formatFileSize(bytes) {
  if (!bytes) return "0 Ko";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
  return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
}


function StatutBadge({ statut }) {
  const map = {
    traite: { cls: "badge pos", label: "Traitée" },
    "traité": { cls: "badge pos", label: "Traitée" },
    a_valider: { cls: "badge warn", label: "À valider" },
    extraction: { cls: "badge accent", label: "Extraction" },
    erreur: { cls: "badge neg", label: "Erreur" },
  };
  const { cls, label } = map[statut] || { cls: "badge", label: statut || "-" };
  return <span className={cls}>{label}</span>;
}


function PaiementBadge({ paiement }) {
  const map = {
    payee: { cls: "badge pos", label: "Payée" },
    "payée": { cls: "badge pos", label: "Payée" },
    en_attente: { cls: "badge", label: "En attente" },
    en_retard: { cls: "badge neg", label: "En retard" },
    a_rapprocher: { cls: "badge", label: "À rapprocher" },
  };
  const { cls, label } = map[paiement] || { cls: "badge", label: paiement || "-" };
  return <span className={cls}>{label}</span>;
}


function AmountDiff({ a, b }) {
  const diff = Math.abs(a - b);
  if (diff < 1) return <span style={{ color: "var(--pos-ink)", fontSize: 11 }}>exact</span>;
  return <span style={{ color: "var(--warn-ink)", fontSize: 11 }}>Delta {formatMAD(diff).split(",")[0]}</span>;
}

function SortHeaderCell({ col, right = false, sortCol, sortDir, onSort, children }) {
  return (
    <th className={`th${right ? " right" : ""}`} onClick={() => onSort(col)} style={{ cursor: "pointer", userSelect: "none" }}>
      {children}
      {sortCol === col ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
    </th>
  );
}

function getFacturePriority(facture) {
  if (facture?.statut === "erreur") return "error";
  if (facture?.validation_status === "a_verifier") return "review";
  if (facture?.confidence != null && facture.confidence < 0.8) return "warning";
  if (facture?.paiement === "en_retard") return "overdue";
  if (facture?.paiement === "en_attente") return "pending";
  return "ok";
}

function getFacturePriorityMeta(facture) {
  const priority = getFacturePriority(facture);
  if (priority === "error") return { label: "Erreur", tone: "neg", icon: <AlertTriangle size={12} /> };
  if (priority === "review") return { label: "À vérifier", tone: "accent", icon: <Sparkles size={12} /> };
  if (priority === "warning") return { label: "Confiance faible", tone: "warn", icon: <Sparkles size={12} /> };
  if (priority === "overdue") return { label: "En retard", tone: "neg", icon: <Clock3 size={12} /> };
  if (priority === "pending") return { label: "En attente", tone: "warn", icon: <FolderClock size={12} /> };
  return { label: "Prête", tone: "pos", icon: <CircleCheckBig size={12} /> };
}

function FactureListCard({ facture, active, onOpen }) {
  const priority = getFacturePriorityMeta(facture);
  const confidence = facture?.confidence != null ? Math.round(facture.confidence * 100) : null;

  return (
    <button
      type="button"
      className={`facture-list-card${active ? " active" : ""}`}
      onClick={() => onOpen(facture)}
    >
      <div className="facture-list-card__top">
        <div>
          <div className="facture-list-card__title">{facture.fournisseur || "Fournisseur à confirmer"}</div>
          <div className="facture-list-card__meta">
            <span className="mono">{facture.num_facture || "Sans numéro"}</span>
            <span>{formatDateShort(facture.date_facture)}</span>
            <span>{facture.code_tiers || facture.categorie || "Sans code tiers"}</span>
          </div>
        </div>
        <div className="facture-list-card__amount">
          {formatMAD(facture.montant_ttc || 0).split(",")[0]}
          <span>MAD</span>
        </div>
      </div>

      <div className="facture-list-card__middle">
        <span className={`facture-priority-chip ${priority.tone}`}>
          {priority.icon}
          {priority.label}
        </span>
        <StatutBadge statut={facture.statut} />
        <PaiementBadge paiement={facture.paiement} />
        {confidence != null && (
          <span
            className="facture-confidence"
            style={{ color: confidence > 94 ? "var(--pos-ink)" : confidence > 80 ? "var(--warn-ink)" : "var(--neg-ink)" }}
            title={confidence > 94 ? "Extraction fiable" : confidence > 80 ? "Extraction à vérifier" : "Confiance faible — révision recommandée"}
          >
            IA {confidence}%
          </span>
        )}
      </div>

      <div className="facture-list-card__bottom">
        <div className="facture-list-card__dates">
          <span>Échéance {formatDateShort(facture.date_echeance)}</span>
          <span>HT {formatMAD(facture.montant_ht || 0).split(",")[0]}</span>
        </div>
        <span className="facture-list-card__cta">
          Ouvrir
          <ChevronRight size={14} />
        </span>
      </div>
    </button>
  );
}


function BanqueTab({ factures, dossierId }) {
  const { token } = useAuth();
  const toast = useToast();
  const uploadRef = useRef(null);
  const [bankLines, setBankLines] = useState([]);
  const [pairs, setPairs] = useState({});
  const [ignored, setIgnored] = useState({});
  const [activeLine, setActiveLine] = useState(null);
  const [filter, setFilter] = useState("all");
  const [uploadingBank, setUploadingBank] = useState(false);

  const pendingFactures = factures.filter((facture) => facture.paiement !== "payee" && facture.paiement !== "payée" && facture.statut !== "erreur");
  const matchedBankIds = new Set(Object.keys(pairs));
  const matchedFactureIds = new Set(Object.values(pairs));
  const matched = matchedBankIds.size;
  const ignoredCount = Object.keys(ignored).length;
  const pending = bankLines.length - matched - ignoredCount;
  const pct = Math.round((matched / (bankLines.length || 1)) * 100);

  const autoMatch = () => {
    const nextPairs = { ...pairs };
    bankLines.forEach((line) => {
      if (nextPairs[line.id] || ignored[line.id]) return;
      const match = pendingFactures.find(
        (facture) =>
          !matchedFactureIds.has(String(facture.id)) &&
          Math.abs((facture.montant_ttc || 0) - Math.abs(line.montant)) < 5
      );
      if (match) nextPairs[line.id] = String(match.id);
    });
    setPairs(nextPairs);
  };

  const handleBankUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    await importBankFile(file);
  };

  const importBankFile = async (file) => {
    if (!file) return;
    setUploadingBank(true);
    try {
      const res = await uploadBankStatement(token, dossierId, file);
      const lines = res.data?.bank_lines || [];
      const suggestedPairs = {};
      lines.forEach((line) => {
        if (line.matched_to != null) suggestedPairs[line.id] = String(line.matched_to);
      });
      setBankLines(lines);
      setPairs(suggestedPairs);
      setIgnored({});
      setActiveLine(null);
      toast(`${lines.length} ligne(s) de relevé extraites`, "pos");
    } catch {
      toast("Erreur import relevé bancaire", "neg");
    } finally {
      setUploadingBank(false);
    }
  };

  const linesToShow = bankLines.filter((line) => {
    if (filter === "matched") return matchedBankIds.has(String(line.id));
    if (filter === "pending") return !matchedBankIds.has(String(line.id)) && !ignored[line.id];
    if (filter === "ignored") return !!ignored[line.id];
    return true;
  });

  const paired = bankLines.filter((line) => pairs[line.id]);
  const totalBank = paired.reduce((sum, line) => sum + Math.abs(line.montant), 0);
  const totalFacture = paired.reduce((sum, line) => {
    const facture = factures.find((row) => String(row.id) === String(pairs[line.id]));
    return sum + (facture?.montant_ttc || 0);
  }, 0);

  return (
    <div>
      <div className="card" style={{ padding: "14px 18px", marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 5, fontSize: 12 }}>
              <span style={{ color: "var(--ink-2)" }}>Rapprochement</span>
              <span className="mono tabular" style={{ fontWeight: 600 }}>{pct}%</span>
            </div>
            <div style={{ height: 5, background: "var(--bg-inset)", borderRadius: 3, overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${pct}%`, background: pct === 100 ? "var(--pos-ink)" : "var(--accent)", borderRadius: 3, transition: "width 0.5s" }} />
            </div>
          </div>

          {[
            { label: "Rapprochées", val: matched, color: "var(--pos-ink)" },
            { label: "En attente", val: pending, color: "var(--warn-ink)" },
            { label: "Ignorées", val: ignoredCount, color: "var(--ink-3)" },
          ].map((stat) => (
            <div key={stat.label} style={{ textAlign: "center", minWidth: 56 }}>
              <div style={{ fontSize: 20, fontWeight: 600, color: stat.color }}>{stat.val}</div>
              <div style={{ fontSize: 11, color: "var(--ink-2)" }}>{stat.label}</div>
            </div>
          ))}

          <button className="btn btn-secondary" onClick={autoMatch} disabled={!bankLines.length}>
            <RefreshCw size={13} /> Auto-match
          </button>
          <button className="btn btn-primary" onClick={() => uploadRef.current?.click()} disabled={uploadingBank}>
            <Upload size={13} /> {uploadingBank ? "Analyse..." : "Importer relevé"}
          </button>
          <input ref={uploadRef} type="file" accept=".pdf,.png,.jpg,.jpeg,.csv,.txt" style={{ display: "none" }} onChange={handleBankUpload} />
        </div>

        {matched > 0 && (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--line-1)", display: "flex", gap: 20, fontSize: 12, flexWrap: "wrap" }}>
            <span style={{ color: "var(--ink-2)" }}>Relevé · <span className="mono tabular" style={{ color: "var(--ink-0)" }}>{formatMAD(totalBank).split(",")[0]} MAD</span></span>
            <span style={{ color: "var(--ink-2)" }}>Factures · <span className="mono tabular" style={{ color: "var(--ink-0)" }}>{formatMAD(totalFacture).split(",")[0]} MAD</span></span>
            <AmountDiff a={totalBank} b={totalFacture} />
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 4, marginBottom: 10, flexWrap: "wrap" }}>
        {[["all", "Tout"], ["pending", `En attente (${pending})`], ["matched", `Rapprochées (${matched})`], ["ignored", "Ignorées"]].map(([key, label]) => (
          <button key={key} className={`chip${filter === key ? " active" : ""}`} onClick={() => setFilter(key)}>{label}</button>
        ))}
      </div>

      {bankLines.length === 0 && (
        <div className="card" style={{ padding: 28, marginBottom: 12, textAlign: "center" }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Aucun relevé importé</div>
          <div style={{ fontSize: 12.5, color: "var(--ink-2)" }}>Importez un relevé bancaire (PDF, CSV ou TXT) pour proposer les rapprochements.</div>
          <DemoSamples kind="releve" dossierId={dossierId} disabled={uploadingBank} onFiles={([file]) => importBankFile(file)} style={{ margin: "14px auto 0" }} />
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: activeLine ? "1fr 1fr" : "1fr", gap: 12 }}>
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "11px 16px", borderBottom: "1px solid var(--line-1)", fontSize: 13, fontWeight: 500 }}>Lignes de relevé</div>
          <div style={{ overflowY: "auto", maxHeight: 480 }}>
            {linesToShow.map((line) => {
              const matchedFactureId = pairs[line.id];
              const matchedFacture = matchedFactureId ? factures.find((facture) => String(facture.id) === String(matchedFactureId)) : null;
              const isIgnored = !!ignored[line.id];
              const isActive = activeLine === line.id;

              return (
                <div
                  key={line.id}
                  style={{ padding: "11px 16px", borderBottom: "1px solid var(--line-1)", background: isActive ? "var(--accent-bg)" : matchedFacture ? "var(--pos-bg)" : isIgnored ? "var(--bg-inset)" : "var(--bg-1)", opacity: isIgnored ? 0.55 : 1, cursor: matchedFacture || isIgnored ? "default" : "pointer" }}
                  onClick={() => !matchedFacture && !isIgnored && setActiveLine(isActive ? null : line.id)}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 500, marginBottom: 2 }}>{line.libelle}</div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-2)" }}>{formatDate(line.date)} · <span className="mono">{line.reference}</span></div>
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <div className="mono tabular" style={{ fontSize: 13, fontWeight: 600, color: line.montant < 0 ? "var(--neg-ink)" : "var(--pos-ink)" }}>
                        {line.montant < 0 ? "-" : "+"}{formatMAD(Math.abs(line.montant)).split(",")[0]}
                      </div>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      {matchedFacture ? (
                        <button className="icon-btn" onClick={() => setPairs((prev) => { const next = { ...prev }; delete next[line.id]; return next; })}><X size={12} /></button>
                      ) : (
                        !isIgnored && <ChevronRight size={14} style={{ color: isActive ? "var(--accent-ink)" : "var(--ink-3)" }} />
                      )}
                      <button className="icon-btn" style={{ fontSize: 10 }} onClick={() => setIgnored((prev) => { const next = { ...prev }; if (next[line.id]) delete next[line.id]; else next[line.id] = true; return next; })}>
                        {isIgnored ? "<" : "-"}
                      </button>
                    </div>
                  </div>
                  {matchedFacture && (
                    <div style={{ marginTop: 7, padding: "5px 10px", background: "var(--bg-1)", borderRadius: 6, fontSize: 11.5, display: "flex", gap: 8, alignItems: "center" }}>
                      <Check size={12} style={{ color: "var(--pos-ink)" }} />
                      <span style={{ fontWeight: 500 }}>{matchedFacture.fournisseur}</span>
                      <span style={{ color: "var(--ink-2)" }}>{matchedFacture.num_facture}</span>
                      <span className="mono tabular" style={{ marginLeft: "auto" }}>{formatMAD(matchedFacture.montant_ttc).split(",")[0]}</span>
                      <AmountDiff a={Math.abs(line.montant)} b={matchedFacture.montant_ttc || 0} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {activeLine && (
          <div className="card" style={{ padding: 0, overflow: "hidden" }}>
            <div style={{ padding: "11px 16px", borderBottom: "1px solid var(--line-1)", display: "flex", alignItems: "center", gap: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 500, flex: 1 }}>Lier a une facture</div>
              <button className="icon-btn" onClick={() => setActiveLine(null)}><X size={14} /></button>
            </div>
            <div style={{ overflowY: "auto", maxHeight: 480 }}>
              {pendingFactures.filter((facture) => !matchedFactureIds.has(String(facture.id))).map((facture) => (
                <div
                  key={facture.id}
                  style={{ padding: "11px 16px", borderBottom: "1px solid var(--line-1)", cursor: "pointer" }}
                  onClick={() => {
                    setPairs((prev) => ({ ...prev, [activeLine]: facture.id }));
                    setActiveLine(null);
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between" }}>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 500 }}>{facture.fournisseur}</div>
                      <div style={{ fontSize: 11.5, color: "var(--ink-2)" }}>{facture.num_facture} · {formatDateShort(facture.date_echeance)}</div>
                    </div>
                    <div className="mono tabular" style={{ fontSize: 13, fontWeight: 600 }}>{formatMAD(facture.montant_ttc).split(",")[0]}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}


function TPETab({ transactions, setTransactions, onExport }) {
  const toast = useToast();
  const fileRef = useRef(null);
  const [uploading, setUploading] = useState(false);

  const totals = useMemo(() => ({
    count: transactions.length,
    amount: transactions.reduce((sum, row) => sum + (Number(row.montant) || 0), 0),
    settled: transactions.filter((row) => (row.statut || "").toLowerCase() === "valide").length,
  }), [transactions]);

  const parseCsv = (text) => {
    const [headerLine, ...lines] = text.split(/\r?\n/).filter(Boolean);
    if (!headerLine) return [];
    const headers = headerLine.split(/[;,]/).map((item) => item.trim().toLowerCase());
    return lines.map((line, index) => {
      const values = line.split(/[;,]/);
      const row = Object.fromEntries(headers.map((header, i) => [header, values[i]?.trim() || ""]));
      return {
        id: `tpe-${Date.now()}-${index}`,
        date: row.date || row.transaction_date || row.created_at || "",
        reference: row.reference || row.ref || row.operation || `TPE-${index + 1}`,
        libelle: row.libelle || row.label || row.description || "Encaissement TPE",
        client: row.client || row.customer || "",
        terminal: row.terminal || row.tpe || "",
        canal: row.canal || "TPE",
        statut: row.statut || row.status || "valide",
        montant: Number(String(row.montant || row.amount || 0).replace(",", ".")) || 0,
        tva: Number(String(row.tva || 0).replace(",", ".")) || 0,
        montant_ht: Number(String(row.montant_ht || row.ht || row.amount_ht || 0).replace(",", ".")) || 0,
        compte_pcm: row.compte_pcm || "511100",
      };
    }).filter((row) => row.date || row.reference || row.montant);
  };

  const normalizeJsonRows = (rows) =>
    (rows || []).map((row, index) => ({
      id: row.id || `tpe-${Date.now()}-${index}`,
      date: row.date || row.transaction_date || row.created_at || "",
      reference: row.reference || row.ref || row.operation || `TPE-${index + 1}`,
      libelle: row.libelle || row.label || row.description || "Encaissement TPE",
      client: row.client || row.customer || "",
      terminal: row.terminal || row.tpe || "",
      canal: row.canal || "TPE",
      statut: row.statut || row.status || "valide",
      montant: Number(row.montant ?? row.amount ?? 0) || 0,
      tva: Number(row.tva ?? 0) || 0,
      montant_ht: Number(row.montant_ht ?? row.ht ?? row.amount_ht ?? 0) || 0,
      compte_pcm: row.compte_pcm || "511100",
    })).filter((row) => row.date || row.reference || row.montant);

  const handleImport = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      let rows = [];
      if (file.name.toLowerCase().endsWith(".json")) {
        rows = normalizeJsonRows(JSON.parse(await file.text()));
      } else if (file.name.toLowerCase().endsWith(".xlsx") || file.name.toLowerCase().endsWith(".xls")) {
        const XLSX = await import("xlsx");
        const buffer = await file.arrayBuffer();
        const workbook = XLSX.read(buffer, { type: "array" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        rows = normalizeJsonRows(XLSX.utils.sheet_to_json(sheet, { defval: "" }));
      } else {
        rows = parseCsv(await file.text());
      }

      if (!rows.length) {
        toast("Aucune transaction TPE exploitable trouvee", "neg");
      } else {
        setTransactions(rows);
        toast(`${rows.length} transaction(s) TPE importée(s)`, "pos");
      }
    } catch {
      toast("Erreur import TPE", "neg");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="card" style={{ padding: "14px 18px" }}>
        <div style={{ display: "flex", gap: 20, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ flex: 1, minWidth: 220 }}>
            <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>Terminal de paiement electronique</div>
            <div style={{ fontSize: 12.5, color: "var(--ink-2)" }}>
              Importez vos remises TPE depuis CSV, JSON ou Excel puis exportez le journal correspondant.
            </div>
          </div>
          <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ textAlign: "center", minWidth: 74 }}>
              <div style={{ fontSize: 20, fontWeight: 600 }}>{totals.count}</div>
              <div style={{ fontSize: 11, color: "var(--ink-2)" }}>Transactions</div>
            </div>
            <div style={{ textAlign: "center", minWidth: 110 }}>
              <div className="mono tabular" style={{ fontSize: 20, fontWeight: 600 }}>{formatMAD(totals.amount).split(",")[0]}</div>
              <div style={{ fontSize: 11, color: "var(--ink-2)" }}>Montant total</div>
            </div>
            <div style={{ textAlign: "center", minWidth: 74 }}>
              <div style={{ fontSize: 20, fontWeight: 600, color: "var(--pos-ink)" }}>{totals.settled}</div>
              <div style={{ fontSize: 11, color: "var(--ink-2)" }}>Validées</div>
            </div>
            <button className="btn btn-secondary" onClick={onExport}>
              <Download size={13} /> Exporter
            </button>
            <button className="btn btn-primary" onClick={() => fileRef.current?.click()} disabled={uploading}>
              <Upload size={13} /> {uploading ? "Import..." : "Importer"}
            </button>
            <input ref={fileRef} type="file" accept=".csv,.json,.xlsx,.xls" style={{ display: "none" }} onChange={handleImport} />
          </div>
        </div>
      </div>

      {transactions.length === 0 ? (
        <div className="card" style={{ padding: 32, textAlign: "center" }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>Aucune transaction TPE importée</div>
          <div style={{ fontSize: 12.5, color: "var(--ink-2)" }}>
            Chargez un export de terminal ou un relevé de remises pour alimenter ce journal.
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table className="table">
            <thead>
              <tr>
                <th className="th">Date</th>
                <th className="th">Reference</th>
                <th className="th">Libelle</th>
                <th className="th">Terminal</th>
                <th className="th">Statut</th>
                <th className="th right">Montant</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((row) => (
                <tr key={row.id} className="tr-hover">
                  <td className="td">{row.date ? formatDateShort(row.date) : "—"}</td>
                  <td className="td mono" style={{ fontSize: 11.5, color: "var(--ink-2)" }}>{row.reference || "—"}</td>
                  <td className="td" style={{ fontWeight: 500 }}>{row.libelle || row.client || "Transaction TPE"}</td>
                  <td className="td mono" style={{ fontSize: 11.5, color: "var(--ink-2)" }}>{row.terminal || "—"}</td>
                  <td className="td"><span className={`badge ${(row.statut || "").toLowerCase() === "valide" ? "pos" : "warn"}`}>{row.statut || "valide"}</span></td>
                  <td className="td right tabular" style={{ fontWeight: 600, color: "var(--pos-ink)" }}>{formatMAD(row.montant || 0).split(",")[0]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}


export default function FacturesPage({ factures, dossierId, onRefresh, ecritures, layout }) {
  const { token } = useAuth();
  const toast = useToast();
  const [tab, setTab] = useState("achats");
  const [q, setQ] = useState("");
  const [statutFilter, setStatutFilter] = useState("toutes");
  const [sortCol, setSortCol] = useState("date_facture");
  const [sortDir, setSortDir] = useState("desc");
  const [selected, setSelected] = useState(null);
  const [showUpload, setShowUpload] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState("idle");
  const [uploadFiles, setUploadFiles] = useState([]);
  const [lastImportSummary, setLastImportSummary] = useState(null);
  const [importHistory, setImportHistory] = useState([]);
  const [tpeTransactions, setTpeTransactions] = useState([]);
  const fileRef = useRef(null);

  const addUploadFiles = useCallback((files) => {
    const incoming = [...(files || [])].filter((file) => {
      const name = String(file.name || "").toLowerCase();
      return (
        file.type === "application/pdf" ||
        file.type.startsWith("image/") ||
        /\.(pdf|png|jpe?g)$/.test(name)
      );
    });
    if (!incoming.length) return;
    setUploadFiles((current) => {
      const seen = new Set(current.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
      return [
        ...current,
        ...incoming.filter((file) => {
          const key = `${file.name}:${file.size}:${file.lastModified}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }),
      ];
    });
  }, []);

  useEffect(() => {
    try {
      setTpeTransactions(JSON.parse(localStorage.getItem(buildTpeStorageKey(dossierId)) || "[]"));
    } catch {
      setTpeTransactions([]);
    }
  }, [dossierId]);

  useEffect(() => {
    try {
      setImportHistory(JSON.parse(sessionStorage.getItem(buildImportHistoryKey(dossierId)) || "[]"));
    } catch {
      setImportHistory([]);
    }
  }, [dossierId]);

  useEffect(() => {
    localStorage.setItem(buildTpeStorageKey(dossierId), JSON.stringify(tpeTransactions));
  }, [dossierId, tpeTransactions]);

  useEffect(() => {
    sessionStorage.setItem(buildImportHistoryKey(dossierId), JSON.stringify(importHistory));
  }, [dossierId, importHistory]);

  const tabFactures = factures.filter((facture) => (tab === "achats" ? (facture.type || "achat") === "achat" : tab === "ventes" ? facture.type === "vente" : true));

  const filtered = tabFactures
    .filter((facture) => {
      if (statutFilter === "traite" && facture.statut !== "traite" && facture.statut !== "traité") return false;
      if (statutFilter === "a_valider" && facture.statut !== "a_valider" && facture.statut !== "à_valider") return false;
      if (statutFilter === "a_verifier" && !isFactureReviewNeeded(facture)) return false;
      if (statutFilter === "en_retard" && facture.paiement !== "en_retard") return false;
      if (q.trim()) {
        const qq = q.toLowerCase();
        if (!(facture.fournisseur || "").toLowerCase().includes(qq) && !(facture.num_facture || "").toLowerCase().includes(qq) && !(facture.code_tiers || "").toLowerCase().includes(qq)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      let va = a[sortCol];
      let vb = b[sortCol];
      if (typeof va === "string") va = va.toLowerCase();
      if (typeof vb === "string") vb = vb.toLowerCase();
      return va < vb ? (sortDir === "asc" ? -1 : 1) : va > vb ? (sortDir === "asc" ? 1 : -1) : 0;
    });

  const sort = (col) => {
    if (sortCol === col) setSortDir((dir) => (dir === "asc" ? "desc" : "asc"));
    else {
      setSortCol(col);
      setSortDir("asc");
    }
  };

  const handleDrop = useCallback((event) => {
    event.preventDefault();
    setDragging(false);
    addUploadFiles(event.dataTransfer.files);
  }, [addUploadFiles]);

  const handleUpload = async () => {
    if (!uploadFiles.length) return;
    setUploading(true);
    setUploadProgress(0);
    setUploadStage("uploading");
    try {
      const response = await uploadFactures(token, dossierId, uploadFiles, {
        onUploadProgress: (event) => {
          if (!event.total) return;
          setUploadProgress(Math.min(95, Math.round((event.loaded / event.total) * 100)));
        },
      });
      setUploadStage("processing");
      setUploadProgress(100);
      const results = response.data?.resultats || [];
      const fallbackCount = results.filter((row) => row.source_ai === "fallback").length;
      const errorCount = results.filter((row) => row.statut === "erreur").length;
      const reviewCount = results.filter((row) => isFactureReviewNeeded({
        confidence: row.confiance,
        validation_status: row.validation_status,
      })).length;
      const importedIds = results.map((row) => row.id).filter(Boolean);
      const nextSummary = {
        batchId: `${Date.now()}`,
        createdAt: new Date().toISOString(),
        total: uploadFiles.length,
        successCount: results.length - errorCount,
        errorCount,
        fallbackCount,
        reviewCount,
        importedIds,
        items: results,
      };
      setLastImportSummary(nextSummary);
      setImportHistory((current) => [nextSummary, ...current].slice(0, 5));
      toast(
        errorCount
          ? `${results.length - errorCount} facture(s) importée(s), ${errorCount} fichier(s) en erreur`
          : fallbackCount
            ? `${uploadFiles.length} fichier(s) importé(s), ${fallbackCount} à vérifier (Claude non disponible ou lecture faible)`
            : `${uploadFiles.length} facture(s) extraite(s)`,
        errorCount || fallbackCount ? "warn" : "pos"
      );
      setShowUpload(false);
      setUploadFiles([]);
      onRefresh();
    } catch (error) {
      const detail = error?.response?.data?.detail;
      toast(typeof detail === "string" ? detail : "Erreur upload", "neg");
    } finally {
      setUploading(false);
      setUploadProgress(0);
      setUploadStage("idle");
    }
  };

  const totalTTC = filtered.reduce((sum, facture) => sum + (facture.montant_ttc || 0), 0);
  const reviewFactures = useMemo(
    () => factures.filter((f) => f.statut !== "erreur" && isFactureReviewNeeded(f)),
    [factures]
  );
  const importedReviewFactures = useMemo(() => {
    if (!lastImportSummary?.importedIds?.length) return [];
    const importedIds = new Set(lastImportSummary.importedIds.map(String));
    return factures.filter((facture) => importedIds.has(String(facture.id)) && isFactureReviewNeeded(facture));
  }, [factures, lastImportSummary]);
  const getReviewFacturesForSummary = useCallback((summary) => {
    if (!summary?.importedIds?.length) return [];
    const importedIds = new Set(summary.importedIds.map(String));
    return factures.filter((facture) => importedIds.has(String(facture.id)) && isFactureReviewNeeded(facture));
  }, [factures]);
  const uploadTotalBytes = useMemo(
    () => uploadFiles.reduce((sum, file) => sum + (file.size || 0), 0),
    [uploadFiles]
  );
  const [showBatchValidation, setShowBatchValidation] = useState(false);
  const selectedFacture = selected
    ? { ...(factures.find((facture) => String(facture.id) === String(selected.id)) || {}), ...selected }
    : null;
  const selectedPriority = selectedFacture ? getFacturePriorityMeta(selectedFacture) : null;
  const factureCounts = useMemo(() => ({
    total: tabFactures.length,
    review: tabFactures.filter((facture) => isFactureReviewNeeded(facture)).length,
    pending: tabFactures.filter((facture) => facture.paiement === "en_attente").length,
    overdue: tabFactures.filter((facture) => facture.paiement === "en_retard").length,
  }), [tabFactures]);
  const selectionCounts = useMemo(() => ({
    review: filtered.filter((facture) => isFactureReviewNeeded(facture)).length,
    pending: filtered.filter((facture) => facture.paiement === "en_attente").length,
    overdue: filtered.filter((facture) => facture.paiement === "en_retard").length,
  }), [filtered]);
  const factureHero = useMemo(() => {
    const journal = tab === "ventes" ? "Ventes" : "Achats";
    const visibleAmount = `${formatMAD(totalTTC).split(",")[0]} MAD`;
    const visibleLabel = `${filtered.length} ligne${filtered.length > 1 ? "s" : ""}`;

    if (selectionCounts.review > 0) {
      return {
        eyebrow: `${journal} - ${visibleLabel}`,
        title: `${selectionCounts.review} facture${selectionCounts.review > 1 ? "s" : ""} à revoir`,
        subtitle: `${visibleAmount} visibles. Priorité aux statuts à vérifier, aux confiances faibles et aux rattachements comptables incomplets.`,
      };
    }

    if (selectionCounts.overdue > 0) {
      return {
        eyebrow: `${journal} - retards actifs`,
        title: `${selectionCounts.overdue} facture${selectionCounts.overdue > 1 ? "s" : ""} en retard sur la sélection`,
        subtitle: `${visibleAmount} visibles. Les échéances dépassées passent avant les nouvelles validations.`,
      };
    }

    if (selectionCounts.pending > 0) {
      return {
        eyebrow: `${journal} - paiements ouverts`,
        title: `${selectionCounts.pending} paiement${selectionCounts.pending > 1 ? "s" : ""} en attente`,
        subtitle: `${visibleAmount} visibles. Le suivi porte sur les prochaines échéances et les montants non soldés.`,
      };
    }

    return {
      eyebrow: `${journal} - ${visibleLabel}`,
      title: filtered.length ? "Aucun signal bloquant sur la sélection" : "Aucune facture dans la sélection",
      subtitle: filtered.length
        ? `${visibleAmount} visibles. Les factures ouvertes peuvent être traitées en revue standard.`
        : "Les filtres actuels ne remontent aucune ligne à traiter.",
    };
  }, [filtered.length, selectionCounts.overdue, selectionCounts.pending, selectionCounts.review, tab, totalTTC]);
  const factureListSubtitle = filtered.length
    ? `${filtered.length} ligne${filtered.length > 1 ? "s" : ""} filtre${filtered.length > 1 ? "es" : "e"} - ${formatMAD(totalTTC).split(",")[0]} MAD visibles.`
    : "Aucune ligne ne correspond aux filtres actuels.";

  return (
    <div className="page-inner">
      <div className="page-header">
        <div>
          <h1 className="page-title">Factures</h1>
          <p className="page-subtitle">{factures.length} total · {formatMAD(factures.reduce((sum, facture) => sum + (facture.montant_ttc || 0), 0))} MAD</p>
        </div>
        <div className="page-actions">
          <button className="btn btn-secondary" onClick={() => setShowExport(true)}><Download size={13} /> Exporter</button>
          <button className="btn btn-primary" onClick={() => setShowUpload(true)}><Upload size={13} /> Importer</button>
        </div>
      </div>

      {importHistory.length > 0 && (
        <div className="card" style={{ padding: 16, marginBottom: 14, background: "var(--bg-1)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 12, flexWrap: "wrap" }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Historique des derniers lots</div>
            <button
              className="btn btn-ghost sm"
              onClick={() => {
                setImportHistory([]);
                setLastImportSummary(null);
              }}
            >
              Vider
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {importHistory.map((summary, index) => {
              const summaryReviewFactures = getReviewFacturesForSummary(summary);
              return (
                <div key={summary.batchId || `${summary.createdAt}-${index}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 12px", borderRadius: 10, background: "var(--bg-inset)", border: "1px solid var(--line-1)", flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                      Lot {index === 0 ? "récent" : `#${importHistory.length - index}`} · {summary.successCount} traitée{summary.successCount > 1 ? "s" : ""} / {summary.total}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--ink-2)", marginTop: 2 }}>
                      {new Date(summary.createdAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                      {summary.errorCount > 0 ? ` · ${summary.errorCount} erreur(s)` : ""}
                      {summaryReviewFactures.length > 0 ? ` · ${summaryReviewFactures.length} à revoir` : ""}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {summaryReviewFactures.length > 0 && (
                      <button className="btn btn-secondary sm" onClick={() => setSelected(summaryReviewFactures[0])}>
                        <Sparkles size={12} /> Reprendre la revue
                      </button>
                    )}
                    <button className="btn btn-ghost sm" onClick={() => setLastImportSummary(summary)}>
                      Voir le résumé
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {lastImportSummary && (
        <div className="card" style={{ padding: 16, marginBottom: 14, background: "var(--bg-1)" }}>
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>
                Dernier import · {lastImportSummary.successCount} facture{lastImportSummary.successCount > 1 ? "s" : ""} traitée{lastImportSummary.successCount > 1 ? "s" : ""}
              </div>
              <div style={{ fontSize: 12, color: "var(--ink-2)" }}>
                {lastImportSummary.errorCount > 0 ? `${lastImportSummary.errorCount} fichier(s) en erreur · ` : ""}
                {lastImportSummary.reviewCount > 0 ? `${lastImportSummary.reviewCount} extraction(s) à revoir · ` : ""}
                {lastImportSummary.fallbackCount > 0 ? `${lastImportSummary.fallbackCount} passée(s) en lecture fallback` : "Import analysé et classé."}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {importedReviewFactures.length > 0 && (
                <button className="btn btn-secondary" onClick={() => setSelected(importedReviewFactures[0])}>
                  <Sparkles size={13} /> Ouvrir la première à revoir
                </button>
              )}
              <button className="btn btn-ghost" onClick={() => setLastImportSummary(null)}>
                Fermer
              </button>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 10, marginTop: 14 }}>
            {[
              { label: "Traitées", value: lastImportSummary.successCount, tone: "var(--ink-0)" },
              { label: "À revoir", value: importedReviewFactures.length, tone: "var(--warn-ink)" },
              { label: "Fallback IA", value: lastImportSummary.fallbackCount, tone: "var(--accent-ink)" },
              { label: "Erreurs", value: lastImportSummary.errorCount, tone: "var(--neg-ink)" },
            ].map((item) => (
              <div key={item.label} style={{ padding: "10px 12px", borderRadius: 10, background: "var(--bg-inset)", border: "1px solid var(--line-1)" }}>
                <div style={{ fontSize: 11, color: "var(--ink-2)", marginBottom: 4 }}>{item.label}</div>
                <div className="tabular" style={{ fontSize: 18, fontWeight: 700, color: item.tone }}>{item.value}</div>
              </div>
            ))}
          </div>
          {lastImportSummary.errorCount > 0 && (
            <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
              {lastImportSummary.items.filter((item) => item.statut === "erreur").map((item) => (
                <div key={item.fichier} style={{ fontSize: 12, color: "var(--neg-ink)", background: "var(--neg-bg)", border: "1px solid color-mix(in srgb, var(--neg-ink) 20%, transparent)", borderRadius: 8, padding: "8px 10px" }}>
                  {item.fichier} n'a pas pu être traité. Vérifiez le format ou réessayez l'import.
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {reviewFactures.length > 0 && (
        <div style={{
          background: "var(--warn-bg)", borderRadius: 10, padding: "12px 16px",
          marginBottom: 14, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12,
          border: "1px solid color-mix(in srgb, var(--warn-ink) 25%, transparent)"
        }}>
          <Sparkles size={15} style={{ color: "var(--warn-ink)", flexShrink: 0 }} />
          <div style={{ flex: 1 }}>
            <span style={{ fontSize: 13, fontWeight: 600, color: "var(--warn-ink)" }}>
              {reviewFactures.length} facture{reviewFactures.length > 1 ? "s" : ""} à revoir
            </span>
            <span style={{ fontSize: 12, color: "var(--ink-2)", marginLeft: 8 }}>
              Confiance d'extraction faible ou rattachement comptable à vérifier
            </span>
          </div>
          <button
            className="btn btn-ghost"
            style={{ fontSize: 12 }}
            onClick={() => setSelected(reviewFactures[0])}
          >
            Ouvrir la première
          </button>
          <button
            className="btn btn-secondary"
            style={{ fontSize: 12 }}
            onClick={() => setShowBatchValidation(v => !v)}
          >
            {showBatchValidation ? "Masquer" : "Voir toutes"}
          </button>
        </div>
      )}

      {showBatchValidation && reviewFactures.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: "hidden", marginBottom: 14 }}>
          <div style={{ padding: "10px 16px", borderBottom: "1px solid var(--line-1)", fontSize: 12.5, fontWeight: 500 }}>
            Factures à revoir en priorité
          </div>
          {reviewFactures.map((f) => (
            <div key={f.id}
              style={{ padding: "10px 16px", borderBottom: "1px solid var(--line-1)", display: "flex", alignItems: "center", gap: 12, cursor: "pointer" }}
              onClick={() => setSelected(f)}
            >
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12.5, fontWeight: 500 }}>{f.fournisseur || "—"}</div>
                <div style={{ fontSize: 11.5, color: "var(--ink-2)" }}>{f.num_facture} · {formatDate(f.date_facture)}</div>
              </div>
              <div className="mono tabular" style={{ fontSize: 13, fontWeight: 600 }}>{formatMAD(f.montant_ttc).split(",")[0]}</div>
              {f.validation_status === "a_verifier" ? (
                <span style={{
                  fontSize: 11, padding: "2px 8px", borderRadius: 99, fontWeight: 600,
                  background: "var(--accent-bg)", color: "var(--accent-ink)",
                  border: "1px solid color-mix(in srgb, var(--accent-ink) 20%, transparent)"
                }}>
                  À vérifier
                </span>
              ) : (
                <span style={{
                  fontSize: 11, padding: "2px 8px", borderRadius: 99, fontWeight: 600,
                  background: "var(--warn-bg)", color: "var(--warn-ink)",
                  border: "1px solid color-mix(in srgb, var(--warn-ink) 20%, transparent)"
                }}>
                  {Math.round((f.confidence || 0) * 100)}% confiance
                </span>
              )}
              <ChevronRight size={14} style={{ color: "var(--ink-3)" }} />
            </div>
          ))}
        </div>
      )}

      <div className="facture-tabs">
        {TABS.map((tabItem) => (
          <button
            key={tabItem.key}
            className={`facture-tab${tab === tabItem.key ? " active" : ""}`}
            onClick={() => setTab(tabItem.key)}
          >
            {tabItem.label}
          </button>
        ))}
      </div>

      {tab === "banque" && <BanqueTab factures={factures} dossierId={dossierId} />}
      {tab === "tpe" && <TPETab dossierId={dossierId} transactions={tpeTransactions} setTransactions={setTpeTransactions} onExport={() => setShowExport(true)} />}

      {(tab === "achats" || tab === "ventes") && (
        <>
          <div className="facture-stats">
            {[
              { label: "Total", val: formatMAD(tabFactures.reduce((s, f) => s + (f.montant_ttc || 0), 0)).split(",")[0], sub: `${tabFactures.length} facture${tabFactures.length > 1 ? "s" : ""}`, color: "var(--ink-0)" },
              { label: "Payées", val: tabFactures.filter(f => f.paiement === "payee" || f.paiement === "payée").length, sub: formatMAD(tabFactures.filter(f => f.paiement === "payee" || f.paiement === "payée").reduce((s, f) => s + (f.montant_ttc || 0), 0)).split(",")[0] + " MAD", color: "var(--pos-ink)" },
              { label: "En attente", val: tabFactures.filter(f => f.paiement === "en_attente").length, sub: formatMAD(tabFactures.filter(f => f.paiement === "en_attente").reduce((s, f) => s + (f.montant_ttc || 0), 0)).split(",")[0] + " MAD", color: "var(--warn-ink)" },
              { label: "En retard", val: tabFactures.filter(f => f.paiement === "en_retard").length, sub: formatMAD(tabFactures.filter(f => f.paiement === "en_retard").reduce((s, f) => s + (f.montant_ttc || 0), 0)).split(",")[0] + " MAD", color: "var(--neg-ink)" },
            ].map((s) => (
              <div key={s.label} className="facture-stat">
                <div className="facture-stat__val" style={{ color: s.color }}>{s.val}</div>
                <div className="facture-stat__label">{s.label}</div>
                <div className="facture-stat__sub">{s.sub}</div>
              </div>
            ))}
          </div>

          <section className="facture-workspace-hero">
            <div className="facture-workspace-hero__main">
              <div className="facture-workspace-hero__eyebrow">{factureHero.eyebrow}</div>
              <div className="facture-workspace-hero__title">{factureHero.title}</div>
              <div className="facture-workspace-hero__subtitle">{factureHero.subtitle}</div>
            </div>
            <div className="facture-workspace-hero__stats">
              <div className="facture-hero-stat">
                <Receipt size={16} />
                <div>
                  <strong>{factureCounts.total}</strong>
                  <span>dans ce journal</span>
                </div>
              </div>
              <div className="facture-hero-stat">
                <Sparkles size={16} />
                <div>
                  <strong>{factureCounts.review}</strong>
                  <span>à revoir</span>
                </div>
              </div>
              <div className="facture-hero-stat">
                <Wallet size={16} />
                <div>
                  <strong>{factureCounts.pending}</strong>
                  <span>en attente</span>
                </div>
              </div>
              <div className="facture-hero-stat">
                <Clock3 size={16} />
                <div>
                  <strong>{factureCounts.overdue}</strong>
                  <span>en retard</span>
                </div>
              </div>
            </div>
          </section>

          <div className="filter-bar">
            <div className="filter-search">
              <Search size={14} />
              <input placeholder="Fournisseur, numéro facture..." value={q} onChange={(e) => setQ(e.target.value)} />
              {q && <button className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => setQ("")}><X size={11} /></button>}
            </div>
            <div className="filter-chips">
              <button className={`chip${statutFilter === "toutes" ? " active" : ""}`} onClick={() => setStatutFilter("toutes")}>Toutes</button>
              <button className={`chip${statutFilter === "traite" ? " active" : ""}`} onClick={() => setStatutFilter("traite")}>
                <span className="chip-dot pos" />Traitées
              </button>
              <button className={`chip${statutFilter === "a_valider" ? " active" : ""}`} onClick={() => setStatutFilter("a_valider")}>
                <span className="chip-dot warn" />À valider
              </button>
              <button className={`chip${statutFilter === "a_verifier" ? " active" : ""}`} onClick={() => setStatutFilter("a_verifier")}>
                <span className="chip-dot accent" />À revoir
              </button>
              <button className={`chip${statutFilter === "en_retard" ? " active" : ""}`} onClick={() => setStatutFilter("en_retard")}>
                <span className="chip-dot neg" />En retard
              </button>
            </div>
            <div style={{ marginLeft: "auto", fontSize: 11.5, color: "var(--ink-2)" }}>{filtered.length} résultat{filtered.length > 1 ? "s" : ""}</div>
          </div>

          <div className="facture-workspace">
            <div className="facture-workspace__list">
              <div className="facture-list-header">
                <div>
                  <div className="facture-list-header__title">Liste de travail</div>
                  <div className="facture-list-header__subtitle">{factureListSubtitle}</div>
                </div>
                <div className="facture-list-header__summary">
                  <span>{filtered.length} visible{filtered.length > 1 ? "s" : ""}</span>
                  <span>{formatMAD(totalTTC).split(",")[0]} MAD</span>
                </div>
              </div>

              {layout === "cards" ? (
                <div className="facture-card-grid">
                  {filtered.map((facture) => (
                    <FactureListCard
                      key={facture.id}
                      facture={facture}
                      active={String(selectedFacture?.id) === String(facture.id)}
                      onOpen={setSelected}
                    />
                  ))}
                </div>
              ) : (
                <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                  <table className="table">
                    <thead>
                      <tr>
                        <SortHeaderCell col="fournisseur" sortCol={sortCol} sortDir={sortDir} onSort={sort}>Fournisseur</SortHeaderCell>
                        <SortHeaderCell col="num_facture" sortCol={sortCol} sortDir={sortDir} onSort={sort}>N° Facture</SortHeaderCell>
                        <SortHeaderCell col="date_facture" sortCol={sortCol} sortDir={sortDir} onSort={sort}>Date</SortHeaderCell>
                        <SortHeaderCell col="date_echeance" sortCol={sortCol} sortDir={sortDir} onSort={sort}>Échéance</SortHeaderCell>
                        <SortHeaderCell col="montant_ttc" right sortCol={sortCol} sortDir={sortDir} onSort={sort}>Montant TTC</SortHeaderCell>
                        <th className="th">Priorité</th>
                        <th className="th">Paiement</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.length === 0 && (
                        <tr>
                          <td colSpan={7} style={{ textAlign: "center", padding: 48, color: "var(--ink-3)", fontSize: 13 }}>
                            <div style={{ marginBottom: 6 }}>Aucune facture</div>
                            <div style={{ fontSize: 12 }}>Importez des factures via le bouton Importer</div>
                          </td>
                        </tr>
                      )}
                      {filtered.map((facture) => {
                        const priority = getFacturePriorityMeta(facture);
                        return (
                          <tr key={facture.id} className="tr-hover" onClick={() => setSelected(facture)} style={{ cursor: "pointer" }}>
                            <td className="td">
                              <div style={{ fontWeight: 600, fontSize: 13 }}>{facture.fournisseur || "—"}</div>
                              <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 1 }}>{facture.code_tiers || facture.categorie || ""}</div>
                            </td>
                            <td className="td mono" style={{ fontSize: 12, color: "var(--ink-2)" }}>{facture.num_facture || "—"}</td>
                            <td className="td" style={{ fontSize: 12.5 }}>{formatDateShort(facture.date_facture)}</td>
                            <td className="td" style={{ fontSize: 12.5, color: facture.paiement === "en_retard" ? "var(--neg-ink)" : "var(--ink-1)", fontWeight: facture.paiement === "en_retard" ? 600 : 400 }}>
                              {formatDateShort(facture.date_echeance)}
                            </td>
                            <td className="td right">
                              <div className="tabular" style={{ fontWeight: 600, fontSize: 13 }}>{formatMAD(facture.montant_ttc).split(",")[0]} <span style={{ fontSize: 10, color: "var(--ink-3)", fontWeight: 400 }}>MAD</span></div>
                              <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 1 }}>HT {formatMAD(facture.montant_ht).split(",")[0]}</div>
                            </td>
                            <td className="td">
                              <span className={`facture-priority-chip ${priority.tone}`}>
                                {priority.icon}
                                {priority.label}
                              </span>
                            </td>
                            <td className="td"><PaiementBadge paiement={facture.paiement} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                    {filtered.length > 0 && (
                      <tfoot>
                        <tr style={{ borderTop: "2px solid var(--line-0)", background: "var(--bg-inset)" }}>
                          <td colSpan={4} className="td" style={{ fontWeight: 600, fontSize: 12, color: "var(--ink-2)" }}>
                            Total · {filtered.length} facture{filtered.length > 1 ? "s" : ""}
                          </td>
                          <td className="td right tabular" style={{ fontWeight: 700, fontSize: 14 }}>
                            {formatMAD(totalTTC).split(",")[0]} <span style={{ fontSize: 10, fontWeight: 400, color: "var(--ink-3)" }}>MAD</span>
                          </td>
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              )}
            </div>

            <aside className="facture-workspace__side">
              <div className="facture-side-card">
                <div className="facture-side-card__eyebrow">File prioritaire</div>
                <div className="facture-side-card__title">À traiter maintenant</div>
                <div className="facture-side-card__body">
                  {reviewFactures.length > 0 ? reviewFactures.slice(0, 4).map((facture) => (
                    <button
                      key={facture.id}
                      type="button"
                      className="facture-side-item"
                      onClick={() => setSelected(facture)}
                    >
                      <div>
                        <div className="facture-side-item__title">{facture.fournisseur || "Facture à revoir"}</div>
                        <div className="facture-side-item__meta">{facture.num_facture || "Sans numéro"} · {formatDateShort(facture.date_facture)}</div>
                      </div>
                      <span className="facture-side-item__badge">{Math.round((facture.confidence || 0) * 100)}%</span>
                    </button>
                  )) : (
                    <div className="facture-side-empty">Aucune facture sensible pour ce journal.</div>
                  )}
                </div>
              </div>

              <div className="facture-side-card">
                <div className="facture-side-card__eyebrow">Sélection active</div>
                <div className="facture-side-card__title">Pré-ouverture</div>
                <div className="facture-side-card__body">
                  {selectedFacture ? (
                    <>
                      <div className="facture-preview">
                        <div className="facture-preview__top">
                          <div>
                            <div className="facture-preview__title">{selectedFacture.fournisseur || "Fournisseur à confirmer"}</div>
                            <div className="facture-preview__meta">{selectedFacture.num_facture || "Sans numéro"} · {formatDateShort(selectedFacture.date_facture)}</div>
                          </div>
                          {selectedPriority && (
                            <span className={`facture-priority-chip ${selectedPriority.tone}`}>
                              {selectedPriority.icon}
                              {selectedPriority.label}
                            </span>
                          )}
                        </div>
                        <div className="facture-preview__grid">
                          <div>
                            <span>Montant TTC</span>
                            <strong>{formatMAD(selectedFacture.montant_ttc || 0).split(",")[0]} MAD</strong>
                          </div>
                          <div>
                            <span>Échéance</span>
                            <strong>{formatDateShort(selectedFacture.date_echeance)}</strong>
                          </div>
                          <div>
                            <span>Statut</span>
                            <strong>{selectedFacture.validation_status || selectedFacture.statut || "—"}</strong>
                          </div>
                          <div>
                            <span>Confiance IA</span>
                            <strong>{Math.round((selectedFacture.confidence || 0) * 100)}%</strong>
                          </div>
                        </div>
                      </div>
                      <button className="btn btn-primary" onClick={() => setSelected(selectedFacture)}>
                        <FileText size={13} /> Ouvrir la facture
                      </button>
                    </>
                  ) : (
                    <div className="facture-side-empty">Sélectionnez une facture dans la liste pour ouvrir son panneau de détail.</div>
                  )}
                </div>
              </div>
            </aside>
          </div>
        </>
      )}

      {showUpload && (
        <Modal
          open={showUpload}
          onClose={() => { setShowUpload(false); setUploadFiles([]); }}
          closeOnBackdrop={!uploading}
          title="Importer des factures"
          icon={<FileText size={16} />}
          header={(
            <>
              <FileText size={16} /><div style={{ fontWeight: 500, fontSize: 14 }}>Importer des factures</div>
              <button className="icon-btn" style={{ marginLeft: "auto" }} onClick={() => { setShowUpload(false); setUploadFiles([]); }} disabled={uploading}><X size={15} /></button>
            </>
          )}
          footer={(
            <>
              <button className="btn btn-ghost" onClick={() => { setShowUpload(false); setUploadFiles([]); }} disabled={uploading}>Annuler</button>
              <button className="btn btn-primary" disabled={!uploadFiles.length || uploading} onClick={handleUpload}>
                {uploading ? <><span className="spinner" /> {uploadStage === "uploading" ? `Envoi ${uploadProgress}%` : "Analyse..."}</> : <><Sparkles size={13} /> Extraire · {uploadFiles.length} fichier{uploadFiles.length > 1 ? "s" : ""}</>}
              </button>
            </>
          )}
        >
              <div className={`dropzone${dragging ? " drag-over" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={handleDrop} onClick={() => fileRef.current?.click()}>
                <div className="dropzone-icon"><Upload size={20} /></div>
                <div className="dropzone-title">Glissez vos factures ici</div>
                <div className="dropzone-sub">PDF, PNG ou JPG · vous pouvez ajouter plusieurs lots</div>
                <input
                  ref={fileRef}
                  type="file"
                  multiple
                  accept=".pdf,.png,.jpg,.jpeg"
                  style={{ display: "none" }}
                  onChange={(event) => {
                    addUploadFiles(event.target.files);
                    event.target.value = "";
                  }}
                />
              </div>
              {uploadFiles.length === 0 && (
                <DemoSamples kind="factures" dossierId={dossierId} onFiles={addUploadFiles} style={{ margin: "12px auto 0" }} />
              )}
              {uploadFiles.length > 0 && (
                <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 2 }}>
                    <span style={{ fontSize: 12, color: "var(--ink-2)" }}>
                      {uploadFiles.length} fichier{uploadFiles.length > 1 ? "s" : ""} prêt{uploadFiles.length > 1 ? "s" : ""} · {formatFileSize(uploadTotalBytes)}
                    </span>
                    <button type="button" className="btn btn-ghost sm" onClick={() => fileRef.current?.click()} disabled={uploading}>
                      Ajouter
                    </button>
                  </div>
                  {uploading && (
                    <div style={{ padding: "10px 12px", borderRadius: 10, background: "var(--bg-inset)", border: "1px solid var(--line-1)" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 8 }}>
                        <div style={{ fontSize: 12.5, fontWeight: 600 }}>
                          {uploadStage === "uploading" ? "Téléversement du lot..." : "Analyse des factures en cours..."}
                        </div>
                        <div className="mono tabular" style={{ fontSize: 12, color: "var(--ink-2)" }}>{uploadProgress}%</div>
                      </div>
                      <div className="progress" style={{ height: 6 }}>
                        <div className="fill" style={{ width: `${uploadProgress}%` }} />
                      </div>
                      <div style={{ marginTop: 8, fontSize: 11.5, color: "var(--ink-2)" }}>
                        {uploadStage === "uploading"
                          ? "Envoi des fichiers vers Findoc."
                          : "Les fichiers sont reçus, l'extraction et les écritures continuent."}
                      </div>
                    </div>
                  )}
                  {uploadFiles.map((file, index) => (
                    <div key={index} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 12px", background: "var(--bg-inset)", borderRadius: 8, fontSize: 12.5 }}>
                      <FileText size={13} style={{ color: "var(--accent-ink)" }} />
                      <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{file.name}</span>
                      <span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{formatFileSize(file.size)}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Retirer"
                        onClick={() => setUploadFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}
                        style={{ width: 26, height: 26 }}
                        disabled={uploading}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
        </Modal>
      )}

      {showExport && (
        <ExportDialog
          open={showExport}
          onClose={() => setShowExport(false)}
          dossierId={dossierId}
          factures={factures}
          ecritures={ecritures}
          tpeTransactions={tpeTransactions}
          defaultJournal={tab}
        />
      )}

      {selected && (
        <FactureDetail
          facture={selectedFacture}
          ecritures={(ecritures || []).filter((ecriture) => String(ecriture.facture_id) === String(selectedFacture.id))}
          onClose={() => setSelected(null)}
          reviewQueue={reviewFactures}
          onSelectFacture={setSelected}
          onAdvanceAfterDecision={(currentFacture) => {
            const currentIndex = reviewFactures.findIndex((facture) => String(facture.id) === String(currentFacture.id));
            const nextFacture = currentIndex >= 0 ? reviewFactures[currentIndex + 1] : null;
            if (nextFacture) {
              setSelected(nextFacture);
              return;
            }
            setSelected(null);
            toast("File de revue terminée pour ce lot.", "pos");
          }}
          onUpdate={(next) => {
            setSelected(next);
            onRefresh();
          }}
          dossierId={dossierId}
        />
      )}
    </div>
  );
}
