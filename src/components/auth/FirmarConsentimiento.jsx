import { useEffect, useState } from "react";
import { C } from "../../config/theme";
import { sb } from "../../config/supabase";
import { FirmaPantalla } from "../common/FirmaPantalla";

/* Página pública que abre el paciente al escanear el QR: lee el texto
   del consentimiento y firma con el dedo. No requiere iniciar sesión;
   solo puede firmar esa solicitud, una vez y antes de que venza. */
export function FirmarConsentimiento({ solicitudId }) {
  const [info, setInfo] = useState(null);
  const [firma, setFirma] = useState(null);
  const [nombre, setNombre] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    sb("rpc/fn_ver_solicitud_firma", { method: "POST", _sinAviso: true, body: JSON.stringify({ p_id: solicitudId }) })
      .then(r => { setInfo(r || { estado: "no_existe" }); if (r?.paciente_nombre) setNombre(r.paciente_nombre); });
  }, [solicitudId]);

  const enviar = async () => {
    setEnviando(true);
    const r = await sb("rpc/fn_firmar_solicitud", { method: "POST", _sinAviso: true, body: JSON.stringify({ p_id: solicitudId, p_firma: firma, p_nombre: nombre }) });
    setEnviando(false);
    if (r?.ok) setListo(true); else setInfo({ estado: "vencida" });
  };

  const caja = { maxWidth: 480, margin: "0 auto", padding: 20, display: "flex", flexDirection: "column", gap: 14, color: C.text };
  const mensaje = (t) => <div style={caja}><h1 style={{ fontSize: 20, margin: 0 }}>Consentimiento</h1><p style={{ margin: 0, fontSize: 16 }}>{t}</p></div>;
  if (!info) return mensaje("Cargando…");
  if (listo || info.estado === "firmada") return mensaje("Gracias. Tu firma quedó registrada y ya puedes devolver el celular a tu bolsillo.");
  if (info.estado === "vencida") return mensaje("Este código ya venció o se usó. Pídele al profesional uno nuevo.");
  if (info.estado !== "pendiente") return mensaje("No encontramos esta solicitud de firma.");
  return (
    <div style={caja}>
      <h1 style={{ fontSize: 20, margin: 0 }}>Consentimiento para un procedimiento</h1>
      {info.procedimiento && <p style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{info.procedimiento}</p>}
      <p style={{ margin: 0, fontSize: 16, lineHeight: 1.5 }}>{info.texto}</p>
      <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
        Tu nombre
        <input value={nombre} onChange={e => setNombre(e.target.value)} style={{ height: 44, padding: "0 10px", fontSize: 16, border: `1px solid ${C.border}`, borderRadius: 4 }} />
      </label>
      <FirmaPantalla onChange={setFirma} alto={200} />
      <button type="button" disabled={!firma || !nombre.trim() || enviando} onClick={enviar}
        style={{ minHeight: 52, border: "none", borderRadius: 4, background: C.accent, color: "#fff", fontSize: 17, fontWeight: 700, opacity: !firma || !nombre.trim() ? 0.5 : 1 }}>
        {enviando ? "Enviando…" : "Firmar y aceptar"}
      </button>
    </div>
  );
}
