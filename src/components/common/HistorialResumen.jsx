import { C } from "../../config/theme";

/* Historial del paciente dentro de la ficha de atención:
   alergias y antecedentes arriba (en rojo), y debajo las atenciones
   anteriores de todas las áreas y eventos, de la más nueva a la más antigua. */
const fechaCorta = (a) => {
  const f = a.fecha_atencion || (a.created_at || "").slice(0, 10);
  if (!f) return "";
  const [y, m, d] = f.split("-");
  return `${d}-${m}-${y}`;
};

export function HistorialResumen({ items = [], ficha = null, max = 8 }) {
  const alergias = (ficha?.alergias || "").trim();
  const antecedentes = (ficha?.antecedentes || "").trim();
  if (!alergias && !antecedentes && items.length === 0) return null;
  return (
    <section aria-label="Historial del paciente" style={{ border: `1px solid ${C.border}`, borderRadius: 4, background: C.surface }}>
      {(alergias || antecedentes) && (
        <div style={{ padding: "10px 12px", borderBottom: items.length ? `1px solid ${C.border}` : "none", background: C.redDim }}>
          {alergias && <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: C.red }}>Alergias: {alergias}</p>}
          {antecedentes && <p style={{ margin: alergias ? "4px 0 0" : 0, fontSize: 13, color: C.text }}>Antecedentes: {antecedentes}</p>}
        </div>
      )}
      {items.length > 0 && (
        <>
          <p style={{ margin: 0, padding: "8px 12px", fontSize: 12, fontWeight: 600, letterSpacing: 0.5, textTransform: "uppercase", color: C.textMuted, borderBottom: `1px solid ${C.border}` }}>
            Atenciones anteriores ({items.length})
          </p>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 240, overflowY: "auto" }}>
            {items.slice(0, max).map((a, i) => (
              <li key={`${a.area}-${a.id}-${i}`} style={{ padding: "8px 12px", borderBottom: i < Math.min(items.length, max) - 1 ? `1px solid ${C.border}` : "none" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                  <span style={{ fontWeight: 600, color: C.text }}>{a.area} · {fechaCorta(a)}</span>
                  <span style={{ color: C.textMuted }}>{a.evento || ""}</span>
                </div>
                {a.motivo && <p style={{ margin: "2px 0 0", fontSize: 13, color: C.text }}>{a.motivo}</p>}
                {a.detalle && <p style={{ margin: "2px 0 0", fontSize: 13, color: C.textMuted }}>{a.detalle}</p>}
                {a.medicamentos?.length > 0 && (
                  <p style={{ margin: "2px 0 0", fontSize: 12, color: C.textMuted }}>
                    Medicamentos: {a.medicamentos.flatMap(m => (m.medicamentos_administrados || []).map(x => x.nombre || x.medicamento)).filter(Boolean).join(", ")}
                  </p>
                )}
                {a.profesional && <p style={{ margin: "2px 0 0", fontSize: 12, color: C.textMuted }}>{String(a.profesional).split("@")[0]}</p>}
              </li>
            ))}
          </ul>
          {items.length > max && <p style={{ margin: 0, padding: "6px 12px", fontSize: 12, color: C.textMuted }}>Y {items.length - max} más en Historial del paciente.</p>}
        </>
      )}
    </section>
  );
}
