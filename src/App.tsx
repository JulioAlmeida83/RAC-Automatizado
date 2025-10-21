import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";

/** ========= Tipos globais (TS: suporte à Web Speech API) ========= */
declare global {
  interface Window {
    webkitSpeechRecognition?: any;
    SpeechRecognition?: any;
  }
}

/** ========= Persistência ========= */
const STORAGE_KEY = "racEntries_v9";   // bump: versão com Observações+Voz unificados
const OPTIONS_KEY = "racOptions_v7";   // listas customizáveis

/** ========= Opções padrão ========= */
const DEFAULT_OPTIONS = {
  DURATIONS: [
    "Até 5 min",
    "5 a 15 min",
    "15 a 30 min",
    "30 a 45 min",
    "45 a 60 min",
    "60 a 90 min",
    "Mais de 90 min",
    "Mais de 120 min",
    "Mais de 180 min",
    "Outro (especificar)",
  ],
  UNIDADES: ["CJ", "NLC"],
  ATIVIDADES: [
    "Interação Whatsapp",
    "Interação Email",
    "Interação Telefone",
    "Reunião interna do órgão",
    "Reunião externa",
    "Estudos temáticos",
    "Participação em Comitê ou Comissão",
    "CIACON",
    "CEAI",
    "CGGDIESP",
    "CONEXÕES - GERAL",
    "CONEXÕES - COORD",
  ],
  MANIFESTACOES: [
    "Parecer",
    "Cota",
    "Despacho",
    "Nota Técnica",
    "Informações em MS",
    "Outras minutas",
  ],
  COM_QUEM: [
    "Colegas CJ",
    "Expediente CJ",
    "Sub Consultoria",
    "SubConsultoria_grupo_NLC",
    "Julio",
    "UGP_SP_Mais_Digital",
    "Fenili",
    "Andrea",
    "Equipes_Fenili&Andrea",
    "Gabinete SGGD",
    "Outros",
    "ColegasOutrasUnidades",
    "Joao - Sub Gov Digital",
    "Equipe do Joao - Sub Gov Digital",
    "Eva - Sub Gestão de Pessoas",
    "Equipe da Eva - Sub Gestão de Pessoas",
    "AJG",
    "Elaine - Ouvidora PGE",
    "Paulo - Sub Patrimônio",
    "Equipe do Paulo - Sub Patrimônio",
  ],
} as const;

/** ========= Utilidades ========= */
function pad2(n: number) {
  return n.toString().padStart(2, "0");
}
function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function timeOptions(start = 7, end = 21, stepMin = 5) {
  const out: string[] = [];
  for (let h = start; h <= end; h++) {
    for (let m = 0; m < 60; m += stepMin) {
      if (h === end && m > 0) break;
      out.push(`${pad2(h)}:${pad2(m)}`);
    }
  }
  return out;
}
const HORAS = timeOptions(7, 21, 5);

/** ========= Tipos ========= */
type Entry = {
  id: string;
  unidade: string;
  atividade: string;      // excludente com manifestação
  manifestacao: string;   // excludente com atividade
  comQuem: string[];      // até 3
  duracao: string;
  dificuldade: "Baixa" | "Média" | "Alta" | "Altíssima" | "";
  urgente: boolean;
  data: string;
  hora: string;
  observacoes?: string;       // agora inclui texto digitado e transcrito
  observacoesAudio?: string;  // dataURL (webm/ogg)
};

/** ========= Persistência ========= */
function migrateEntriesIfNeeded(list: any[]): Entry[] {
  // migra 'observacoesTexto' (versões antigas) para 'observacoes' se estiver vazio
  return (list || []).map((e: any) => {
    const mergedObs =
      (e.observacoes && String(e.observacoes).trim().length > 0)
        ? e.observacoes
        : (e.observacoesTexto || "");
    const { observacoesTexto, ...rest } = e;
    return { ...rest, observacoes: mergedObs } as Entry;
  });
}
function loadEntries(): Entry[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    const migrated = migrateEntriesIfNeeded(Array.isArray(arr) ? arr : []);
    return migrated;
  } catch {
    return [];
  }
}
function saveEntries(entries: Entry[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
}
function loadOptions() {
  const raw = localStorage.getItem(OPTIONS_KEY);
  if (!raw) return { ...DEFAULT_OPTIONS };
  try {
    const obj = JSON.parse(raw);
    return { ...DEFAULT_OPTIONS, ...obj };
  } catch {
    return { ...DEFAULT_OPTIONS };
  }
}
function saveOptions(opts: any) {
  localStorage.setItem(OPTIONS_KEY, JSON.stringify(opts));
}

/** ========= Exportações ========= */
function toCSV(entries: Entry[]) {
  const headers = [
    "id",
    "unidade",
    "atividade",
    "manifestacao",
    "comQuem",
    "duracao",
    "dificuldade",
    "urgente",
    "data",
    "hora",
    "observacoes",
  ];
  const lines = [headers.join(",")];
  for (const e of entries) {
    const rec: Record<string, any> = {
      ...e,
      comQuem: (e.comQuem || []).join("; "),
      urgente: e.urgente ? "Sim" : "Não",
    };
    const row = headers.map((h) => {
      const v = rec[h] ?? "";
      const s = String(v);
      const needsQuote = /[",\n]/.test(s);
      return needsQuote ? `"${s.replace(/"/g, '""')}"` : s;
    });
    lines.push(row.join(","));
  }
  return lines.join("\n");
}
function download(filename: string, content: string, mime = "text/plain") {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** ========= Estimativa p/ resumo ========= */
function durationMinutes(label: Entry["duracao"]) {
  switch (label) {
    case "Até 5 min": return 5;
    case "5 a 15 min": return 10;
    case "15 a 30 min": return 22;
    case "30 a 45 min": return 37;
    case "45 a 60 min": return 52;
    case "60 a 90 min": return 75;
    case "Mais de 90 min": return 105;
    case "Mais de 120 min": return 135;
    case "Mais de 180 min": return 195;
    case "Outro (especificar)": return 0;
    default: return 0;
  }
}

/** ========= Estilos helpers ========= */
function inputStyle(): React.CSSProperties {
  return {
    width: "100%",
    padding: 10,
    borderRadius: 12,
    border: "1px solid #e5e7eb",
    background: "#fff",
    outline: "none",
  };
}
function cardStyle(): React.CSSProperties {
  return {
    border: "1px solid #e5e7eb",
    borderRadius: 16,
    padding: 16,
    background: "linear-gradient(180deg,#ffffff,#fafafa)",
    boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
  };
}
function btn(variant: "primary" | "outline" | "ghost" | "danger") {
  const base: React.CSSProperties = {
    padding: "10px 14px",
    borderRadius: 12,
    cursor: "pointer",
    border: "1px solid transparent",
    background: "#111827",
    color: "#fff",
    fontSize: 15,
    lineHeight: 1.1,
    transition: "transform .05s ease, box-shadow .2s ease",
  };
  if (variant === "primary") return { ...base };
  if (variant === "outline") return { ...base, background: "#fff", color: "#111827", border: "1px solid #e5e7eb" };
  if (variant === "ghost")   return { ...base, background: "#fff", color: "#111827", border: "1px dashed #e5e7eb" };
  if (variant === "danger")  return { ...base, background: "#dc2626", color: "#fff" };
  return base;
}

/** ========= UI: Section/Row ========= */
const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section style={cardStyle()}>
    <h3 style={{ margin: 0, fontSize: 14, color: "#6b7280", letterSpacing: .2 }}>{title}</h3>
    <div style={{ marginTop: 12 }}>{children}</div>
  </section>
);
const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: 10, alignItems: "center", marginBottom: 10 }}>
    <label style={{ color: "#374151", fontSize: 13, fontWeight: 600 }}>{label}</label>
    <div>{children}</div>
  </div>
);

/** ========= Componente: Três inserções de "Com quem" ========= */
function ComQuemTriple({
  value,
  onChange,
  options,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  options: string[];
}) {
  const [local, setLocal] = useState<string[]>([value[0] || "", value[1] || "", value[2] || ""]);
  useEffect(() => setLocal([value[0] || "", value[1] || "", value[2] || ""]), [value]);

  function setIdx(idx: number, v: string) {
    const next = [...local];
    next[idx] = v;
    setLocal(next);
    const cleaned = next.filter(Boolean);
    const dedup = Array.from(new Set(cleaned)).slice(0, 3);
    onChange(dedup);
  }

  function availableFor(idx: number) {
    const others = local.filter((_, i) => i !== idx && local[i]);
    return options.filter((opt) => !others.includes(opt));
  }

  const slotStyle: React.CSSProperties = {
    display: "grid",
    gridTemplateColumns: "1fr auto",
    gap: 8,
    alignItems: "center",
  };

  return (
    <div style={{ display: "grid", gap: 8 }}>
      {[0, 1, 2].map((i) => (
        <div key={i} style={slotStyle}>
          <select
            value={local[i]}
            onChange={(e) => setIdx(i, e.target.value)}
            style={inputStyle()}
          >
            <option value="">— Selecione —</option>
            {availableFor(i).map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          {local[i] && (
            <button
              onClick={() => setIdx(i, "")}
              title="Limpar"
              style={{ ...btn("ghost"), padding: "8px 10px" }}
            >
              ×
            </button>
          )}
        </div>
      ))}
      <div style={{ fontSize: 12, color: "#6b7280" }}>Adicione até 3 atores. Deixe em branco os que não precisar.</div>
    </div>
  );
}

/** ========= Formulário ========= */
function EntryForm({
  onSubmit,
  initial,
  options,
  onCancel,
}: {
  onSubmit: (e: Entry) => void;
  initial?: Partial<Entry>;
  options: typeof DEFAULT_OPTIONS;
  onCancel?: () => void;
}) {
  const [unidade, setUnidade] = useState<string>(initial?.unidade ?? options.UNIDADES[0] ?? "");
  const [atividade, setAtividade] = useState<string>(initial?.atividade ?? "");
  const [manifestacao, setManifestacao] = useState<string>(initial?.manifestacao ?? "");
  const [comQuem, setComQuem] = useState<string[]>(initial?.comQuem ?? []);
  const [duracao, setDuracao] = useState<string>(initial?.duracao ?? options.DURATIONS[0] ?? "");
  const [dificuldade, setDificuldade] = useState<Entry["dificuldade"]>(initial?.dificuldade ?? "");
  const [urgente, setUrgente] = useState<boolean>(!!initial?.urgente);
  const [data, setData] = useState<string>(initial?.data ?? todayISO());
  const [hora, setHora] = useState<string>(initial?.hora ?? new Date().toTimeString().slice(0, 5));

  // Observações (texto/voz unificado)
  const [obs, setObs] = useState<string>(initial?.observacoes ?? "");

  // CAPTURA UNIFICADA (áudio + transcrição, escrevendo em 'obs')
  const [capturing, setCapturing] = useState(false);
  const [audioData, setAudioData] = useState<string | undefined>(initial?.observacoesAudio);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  const recognitionRef = useRef<any>(null);
  const finalTextRef = useRef<string>("");

  const editingId = initial?.id;

  function handleAtividade(v: string) {
    setAtividade(v);
    if (v) setManifestacao("");
  }
  function handleManifestacao(v: string) {
    setManifestacao(v);
    if (v) { setAtividade(""); setComQuem([]); }
  }

  async function startCapture() {
    if (capturing) return;
    // Áudio
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      chunksRef.current = [];
      mr.ondataavailable = (ev) => { if (ev.data.size > 0) chunksRef.current.push(ev.data); };
      mr.onstop = () => {
        const mime = mr.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        const reader = new FileReader();
        reader.onload = () => setAudioData(String(reader.result));
        reader.readAsDataURL(blob);
        stream.getTracks().forEach((t) => t.stop());
      };
      mr.start();
    } catch {
      alert("Permissão de microfone negada.");
      return;
    }

    // STT
    const SR = (window as any).webkitSpeechRecognition || (window as any).SpeechRecognition;
    if (SR) {
      const rec = new SR();
      recognitionRef.current = rec;
      rec.lang = "pt-BR";
      rec.interimResults = true;
      rec.continuous = true;
      finalTextRef.current = (obs || "").trim();

      rec.onresult = (ev: any) => {
        let final = finalTextRef.current;
        let interim = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const res = ev.results[i];
          const txt = (res[0]?.transcript || "").trim();
          if (!txt) continue;
          if (res.isFinal) {
            if (!final.endsWith(txt)) {
              final = (final + " " + txt).replace(/\s+/g, " ").trim();
            }
          } else {
            interim = (interim + " " + txt).replace(/\s+/g, " ").trim();
          }
        }
        finalTextRef.current = final;
        setObs([final, interim].filter(Boolean).join(" ").trim());
      };
      rec.onend = () => { setObs(finalTextRef.current); };
      rec.onerror = () => {};
      rec.start();
    }

    setCapturing(true);
  }

  function stopCapture() {
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== "inactive") mr.stop();
    const rec = recognitionRef.current;
    if (rec) rec.stop();
    setObs(finalTextRef.current);
    setCapturing(false);
  }
  function clearAudio() { setAudioData(undefined); }

  function submit() {
    if (!atividade && !manifestacao) {
      alert("Preencha Atividade OU Manifestação.");
      return;
    }
    if (atividade && (comQuem.filter(Boolean).length === 0)) {
      alert('Informe pelo menos 1 ator em "Com quem".');
      return;
    }

    const e: Entry = {
      id: editingId ?? crypto.randomUUID(),
      unidade,
      atividade,
      manifestacao,
      comQuem: comQuem.filter(Boolean).slice(0, 3),
      duracao,
      dificuldade,
      urgente,
      data,
      hora,
      observacoes: obs,
      observacoesAudio: audioData,
    };
    onSubmit(e);
  }

  return (
    <Section title={editingId ? "Editar registro" : "Novo registro"}>
      <Row label="Unidade">
        <select value={unidade} onChange={(e) => setUnidade(e.target.value)} style={inputStyle()}>
          {options.UNIDADES.map((u) => (
            <option key={u} value={u}>{u}</option>
          ))}
        </select>
      </Row>

      <Row label="Atividade">
        <select value={atividade} onChange={(e) => handleAtividade(e.target.value)} style={inputStyle()}>
          <option value="">— Selecione —</option>
          {options.ATIVIDADES.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>
      </Row>

      <Row label="Manifestação">
        <select value={manifestacao} onChange={(e) => handleManifestacao(e.target.value)} style={inputStyle()}>
          <option value="">— Selecione —</option>
          {options.MANIFESTACOES.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
      </Row>

      {atividade && (
        <Row label="Com quem (até 3)">
          <ComQuemTriple value={comQuem} onChange={setComQuem} options={options.COM_QUEM} />
        </Row>
      )}

      <Row label="Duração">
        <select value={duracao} onChange={(e) => setDuracao(e.target.value)} style={inputStyle()}>
          {options.DURATIONS.map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>
      </Row>

      <Row label="Dificuldade">
        <select value={dificuldade} onChange={(e) => setDificuldade(e.target.value as Entry["dificuldade"]) } style={inputStyle()}>
          <option value="">— Selecione —</option>
          <option value="Baixa">Baixa</option>
          <option value="Média">Média</option>
          <option value="Alta">Alta</option>
          <option value="Altíssima">Altíssima</option>
        </select>
      </Row>

      <Row label="Urgente">
        <label style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={urgente} onChange={(e) => setUrgente(e.target.checked)} />
          <span>Marcar como urgente</span>
        </label>
      </Row>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Row label="Data">
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} style={inputStyle()} />
        </Row>
        <Row label="Hora">
          <select value={hora} onChange={(e) => setHora(e.target.value)} style={inputStyle()}>
            {HORAS.map((h) => (
              <option key={h} value={h}>{h}</option>
            ))}
          </select>
        </Row>
      </div>

      {/* Observações + Voz UNIFICADOS */}
      <Row label="Observações (texto/voz)">
        <div style={{ display: "grid", gap: 8 }}>
          <textarea
            placeholder="Digite ou use o microfone e edite se quiser"
            value={obs}
            onChange={(e) => setObs(e.target.value)}
            style={{ ...inputStyle(), minHeight: 96 }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {!capturing ? (
              <button onClick={startCapture} style={btn("outline")}>Iniciar gravação + transcrição</button>
            ) : (
              <button onClick={stopCapture} style={btn("danger")}>Parar</button>
            )}
            {audioData && (
              <>
                <audio src={audioData} controls style={{ height: 32 }} />
                <button onClick={clearAudio} style={btn("ghost")}>Remover áudio</button>
              </>
            )}
            {!audioData && !capturing && (
              <span style={{ fontSize: 12, color: "#6b7280" }}>(opcional) Grave áudio; a transcrição entra acima</span>
            )}
          </div>
        </div>
      </Row>

      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
        {onCancel && (
          <button onClick={onCancel} style={btn("ghost")}>Cancelar</button>
        )}
        <button onClick={submit} style={btn("primary")}>{editingId ? "Salvar" : "Registrar"}</button>
      </div>
    </Section>
  );
}

/** ========= Hooks ========= */
function useEntries() {
  const [entries, setEntries] = useState<Entry[]>([]);
  useEffect(() => { setEntries(loadEntries()); }, []);
  useEffect(() => { saveEntries(entries); }, [entries]);
  return { entries, setEntries };
}
function useOptions() {
  const [opts, setOpts] = useState(loadOptions());
  useEffect(() => { saveOptions(opts); }, [opts]);
  return { opts, setOpts };
}

/** ========= Resumo ========= */
function Summary({ entries }: { entries: Entry[] }) {
  const totalMin = useMemo(() => entries.reduce((acc, e) => acc + durationMinutes(e.duracao), 0), [entries]);
  const horas = (totalMin / 60).toFixed(1);
  const porAtividade = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of entries) {
      const key = e.atividade || `(via ${e.manifestacao})`;
      map.set(key, (map.get(key) || 0) + 1);
    }
    return Array.from(map.entries()).map(([name, qty]) => ({ name, qty }));
  }, [entries]);

  return (
    <Section title="Resumo">
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div style={{ background: "#f3f4f6", borderRadius: 12, padding: 12 }}>
          <div style={{ fontSize: 12, color: "#6b7280" }}>Registros</div>
          <div style={{ fontSize: 28, fontWeight: 800 }}>{entries.length}</div>
        </div>
        <div style={{ background: "#f3f4f6", borderRadius: 12, padding: 12 }}>
          <div style={{ fontSize: 12, color: "#6b7280" }}>Tempo estimado</div>
          <div style={{ fontSize: 28, fontWeight: 800 }}>{horas} h</div>
        </div>
      </div>

      <div style={{ height: 260, marginTop: 12 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={porAtividade}>
            <XAxis dataKey="name" interval={0} angle={-15} textAnchor="end" height={60} />
            <YAxis allowDecimals={false} />
            <Tooltip />
            <Bar dataKey="qty" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <p style={{ fontSize: 12, color: "#6b7280", marginTop: 8 }}>
        Contagem por atividade (ou “via Manifestação” quando não há atividade).
      </p>
    </Section>
  );
}

/** ========= Item da lista ========= */
function ListRow({
  e,
  onEdit,
  onDelete,
}: {
  e: Entry;
  onEdit: (e: Entry) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div style={{ ...cardStyle(), display: "grid", gridTemplateColumns: "1fr auto", gap: 8 }}>
      <div>
        <div style={{ fontWeight: 700, fontSize: 15 }}>
          {e.atividade || e.manifestacao}
          <span style={{ fontSize: 12, color: "#6b7280" }}> • {e.unidade}</span>
          {e.urgente && (
            <span
              style={{
                marginLeft: 8,
                fontSize: 11,
                color: "#b91c1c",
                border: "1px solid #fecaca",
                background: "#fee2e2",
                padding: "1px 6px",
                borderRadius: 8,
              }}
            >
              URGENTE
            </span>
          )}
        </div>
        <div style={{ fontSize: 12, color: "#6b7280" }}>
          {e.data} às {e.hora} • Duração: {e.duracao} • Dificuldade: {e.dificuldade || "—"}
        </div>
        {e.comQuem?.length > 0 && (
          <div style={{ marginTop: 6, fontSize: 12, color: "#374151" }}>
            <strong>Com quem:</strong> {e.comQuem.join(", ")}
          </div>
        )}
        {e.observacoes && (
          <div style={{ fontSize: 13, marginTop: 6 }}>{e.observacoes}</div>
        )}
        {e.observacoesAudio && (
          <div style={{ marginTop: 6 }}>
            <audio src={e.observacoesAudio} controls style={{ width: "100%" }} />
          </div>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "start" }}>
        <button onClick={() => onEdit(e)} style={btn("ghost")}>Editar</button>
        <button onClick={() => onDelete(e.id)} style={btn("danger")}>Excluir</button>
      </div>
    </div>
  );
}

/** ========= App ========= */
export default function App() {
  const { entries, setEntries } = useEntries();
  const { opts, setOpts } = useOptions();

  const [editing, setEditing] = useState<Entry | null>(null);
  const [query, setQuery] = useState("");

  function upsert(entry: Entry) {
    setEntries((prev) => {
      const idx = prev.findIndex((p) => p.id === entry.id);
      if (idx === -1) return [entry, ...prev];
      const copy = [...prev];
      copy[idx] = entry;
      return copy;
    });
    setEditing(null);
  }
  function remove(id: string) {
    setEntries((prev) => prev.filter((p) => p.id !== id));
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) =>
      [
        e.atividade,
        e.manifestacao,
        e.comQuem.join(", "),
        e.observacoes || "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [entries, query]);

  function exportCSV() {
    download(`rac_export_${todayISO()}.csv`, toCSV(filtered), "text/csv");
  }
  function exportJSON() {
    download(
      `rac_backup_${todayISO()}.json`,
      JSON.stringify(entries, null, 2),
      "application/json"
    );
  }

  // ====== Opções: adicionar/remover/exportar/importar ======
  function addTo(listKey: keyof typeof DEFAULT_OPTIONS, value: string) {
    if (!value.trim()) return;
    setOpts((prev: any) => ({
      ...prev,
      [listKey]: Array.from(new Set([...(prev[listKey] || []), value.trim()])),
    }));
  }
  function removeFrom(listKey: keyof typeof DEFAULT_OPTIONS, value: string) {
    setOpts((prev: any) => ({
      ...prev,
      [listKey]: (prev[listKey] || []).filter((x: string) => x !== value),
    }));
  }
  function exportOptions() {
    download(`rac_options_${todayISO()}.json`, JSON.stringify(opts, null, 2), "application/json");
  }
  function importOptions(ev: React.ChangeEvent<HTMLInputElement>) {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        const merged = { ...DEFAULT_OPTIONS, ...data };
        setOpts(merged);
        alert("Opções atualizadas.");
      } catch (e: any) {
        alert(`Falha ao importar opções: ${e?.message || e}`);
      }
    };
    reader.readAsText(file);
  }

  return (
    <div style={{ maxWidth: 940, margin: "0 auto", padding: 16, paddingBottom: 80 }}>
      <header
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 900, letterSpacing: 0.2 }}>
            RAC Mobile
          </h1>
          <div style={{ fontSize: 12, color: "#6b7280" }}>
            Coleta diária simples • 100% local (offline)
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button onClick={exportCSV} style={btn("outline")}>
            Exportar CSV
          </button>
          <button onClick={exportJSON} style={btn("outline")}>
            Backup
          </button>
        </div>
      </header>

      {/* Registrar / Editar */}
      {!editing ? (
        <EntryForm onSubmit={upsert} options={opts} />
      ) : (
        <EntryForm
          onSubmit={upsert}
          options={opts}
          initial={editing}
          onCancel={() => setEditing(null)}
        />
      )}

      {/* Busca + Lista */}
      <Section title="Lista">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por atividade, manifestação, com quem ou observação"
          style={{ ...inputStyle(), marginBottom: 10 }}
        />
        <div style={{ display: "grid", gap: 10 }}>
          {filtered.map((e) => (
            <ListRow key={e.id} e={e} onEdit={setEditing} onDelete={remove} />
          ))}
          {filtered.length === 0 && (
            <div
              style={{
                textAlign: "center",
                color: "#6b7280",
                fontSize: 13,
                padding: 24,
              }}
            >
              Nenhum registro encontrado.
            </div>
          )}
        </div>
      </Section>

      {/* Resumo */}
      <Summary entries={filtered} />

      {/* Configurar listas (customizável pelo usuário) */}
      <Section title="Configurar listas">
        {(
          [
            ["UNIDADES", "Unidades"],
            ["ATIVIDADES", "Atividades"],
            ["MANIFESTACOES", "Manifestações"],
            ["COM_QUEM", "Com quem"],
            ["DURATIONS", "Durações"],
          ] as const
        ).map(([key, label]) => (
          <div key={key} style={{ marginBottom: 16 }}>
            <div style={{ marginBottom: 6, fontSize: 14, fontWeight: 700 }}>{label}</div>
            <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
              <input
                placeholder={`Adicionar em ${label}`}
                onKeyDown={(e: any) => {
                  if (e.key === "Enter" && e.currentTarget.value.trim()) {
                    addTo(key as any, e.currentTarget.value);
                    e.currentTarget.value = "";
                  }
                }}
                style={{ ...inputStyle(), flex: 1 }}
              />
              <button
                onClick={() => {
                  const active = document.activeElement as HTMLInputElement;
                  if (active && active.tagName === "INPUT" && active.value.trim()) {
                    addTo(key as any, active.value);
                    active.value = "";
                  }
                }}
                style={btn("primary")}
              >
                Adicionar
              </button>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {(opts as any)[key].map((v: string) => (
                <span
                  key={v}
                  style={{
                    fontSize: 13,
                    background: "#f3f4f6",
                    padding: "6px 10px",
                    borderRadius: 999,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  {v}
                  <button
                    onClick={() => removeFrom(key as any, v)}
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "#6b7280",
                      cursor: "pointer",
                    }}
                    title="Remover"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        ))}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button onClick={exportOptions} style={btn("outline")}>
            Exportar opções
          </button>
          <label>
            <input
              type="file"
              accept="application/json"
              style={{ display: "none" }}
              onChange={importOptions}
            />
            <span style={btn("ghost")}>Importar opções</span>
          </label>
        </div>
      </Section>

      <footer
        style={{
          textAlign: "center",
          fontSize: 12,
          color: "#6b7280",
          marginTop: 24,
        }}
      >
        Versão local • Adicione à tela inicial do celular
      </footer>
    </div>
  );
}
