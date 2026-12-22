import { useState, useEffect, useCallback } from "react";
import { C } from "../../config/theme";
import { sb } from "../../config/supabase";
import { normIdent } from "../../config/pacientes";

/* Registro de quién abrió el historial de cada paciente (Ley 21.719).
   Lo escribe la base (fn_historial_paciente); aquí solo se lee, de a 200. */
const PAGINA = 200;

export function AccesosFichas({ usuario }) {
  const [filas, setFilas] = useState([]);
  const [ident, setIdent] = useState("");
  const [desde, setDesde] = useState("");
  const [offset, setOffset] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [noDisponible, setNoDisponible] = useState(false);

  const cargar = useCallback(async (off = 0) => {
    setCargando(true);
    const partes = ["select=id,identificacion,usuario_nombre,origen,created_at", "order=created_at.desc", `limit=${PAGINA}`, `offset=${off}`];
    if (normIdent(ident)) partes.push(`identificacion=eq.${normIdent(ident)}`);
    if (desde) partes.push(`created_at=gte.${desde}`);
    const res = await sb(`logs_lectura_ficha?${partes.join("&")}`, { _silent: true }, usuario?.token);
    setNoDisponible(res === null);
    setFilas(Array.isArray(res) ? res : []);
    setOffset(off);
    setCargando(false);
  }, [ident, desde, usuario?.token]);

  useEffect(() => { cargar(0); }, [cargar]);

  const celda = { padding: "8px 10px", borderBottom: `1px solid ${C.border}`, fontSize: 14 };
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: C.textMuted }}>
          RUT o pasaporte
          <input value={ident} onChange={e => setIdent(e.target.value)} placeholder="12.345.678-5" style={{ height: 38, padding: "0 10px", border: `1px solid ${C.border}`, borderRadius: 4, background: C.surface, color: C.text }} />
        </label>
        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: C.textMuted }}>
          Desde
          <input type="date" value={desde} onChange={e => setDesde(e.target.value)} style={{ height: 38, padding: "0 10px", border: `1px solid ${C.border}`, borderRadius: 4, background: C.surface, color: C.text }} />
        </label>
      </div>
      {noDisponible && <p style={{ margin: 0, fontSize: 14, color: C.textMuted }}>El registro de accesos se activa cuando se aplique la migración de consentimiento y lecturas en la base.</p>}
      <div style={{ overflowX: "auto", border: `1px solid ${C.border}`, borderRadius: 4 }}>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr>{["Fecha y hora", "Paciente", "Quién abrió", "Desde"].map(h => <th key={h} style={{ ...celda, textAlign: "left", fontSize: 12, color: C.textMuted, textTransform: "uppercase" }}>{h}</th>)}</tr></thead>
          <tbody>
            {filas.map(f => (
              <tr key={f.id}>
                <td style={celda}>{new Date(f.created_at).toLocaleString("es-CL")}</td>
                <td style={celda}>{f.identificacion}</td>
                <td style={celda}>{f.usuario_nombre || "—"}</td>
                <td style={{ ...celda, color: C.textMuted }}>{f.origen}</td>
              </tr>
            ))}
            {!cargando && filas.length === 0 && <tr><td colSpan={4} style={{ ...celda, color: C.textMuted }}>Sin accesos registrados para este filtro.</td></tr>}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button type="button" disabled={offset === 0 || cargando} onClick={() => cargar(Math.max(0, offset - PAGINA))} style={{ minHeight: 40, padding: "0 14px" }}>Anteriores</button>
        <button type="button" disabled={filas.length < PAGINA || cargando} onClick={() => cargar(offset + PAGINA)} style={{ minHeight: 40, padding: "0 14px" }}>Siguientes</button>
      </div>
    </section>
  );
}
