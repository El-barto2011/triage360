import { useState, useEffect, useRef } from "react";
import QRCode from "qrcode";
import { C } from "../../config/theme";
import { sb } from "../../config/supabase";

/* Para computadores sin pantalla táctil: genera un QR que el paciente
   abre en su celular para firmar. Revisa cada 3 s si ya firmó. */
export function FirmaPorQR({ texto, version, procedimiento, pacienteNombre, eventoId, token, onFirmado }) {
  const [sol, setSol] = useState(null);
  const [qr, setQr] = useState(null);
  const [estado, setEstado] = useState("inicio");
  const timer = useRef(null);

  const crear = async () => {
    setEstado("creando");
    const res = await sb("solicitudes_firma?select=id", {
      method: "POST",
      body: JSON.stringify({ texto, texto_version: version, procedimiento, paciente_nombre: pacienteNombre || null, evento_id: eventoId || null }),
    }, token);
    const s = res?.[0];
    if (!s) { setEstado("error"); return; }
    const url = `${window.location.origin}/?firmar=${s.id}`;
    setSol({ ...s, url });
    setQr(await QRCode.toDataURL(url, { margin: 1, width: 220 }));
    setEstado("esperando");
  };

  useEffect(() => {
    if (estado !== "esperando" || !sol) return undefined;
    timer.current = setInterval(async () => {
      const r = await sb(`solicitudes_firma?id=eq.${sol.id}&select=firma_png,firmado_nombre,firmado_at`, { _silent: true }, token);
      const f = r?.[0];
      if (f?.firmado_at) {
        clearInterval(timer.current); setEstado("firmado");
        onFirmado?.({ solicitud_id: sol.id, firma_png: f.firma_png, firmado_nombre: f.firmado_nombre });
      }
    }, 3000);
    return () => clearInterval(timer.current);
  }, [estado, sol, token, onFirmado]);

  if (estado === "firmado") return <p style={{ margin: 0, fontSize: 14, color: C.green, fontWeight: 600 }}>El paciente firmó desde su celular.</p>;
  if (estado === "esperando") return (
    <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
      {qr && <img src={qr} alt="Código QR para que el paciente firme desde su celular" width={160} height={160} />}
      <div style={{ fontSize: 13, color: C.textMuted, maxWidth: 260 }}>
        <p style={{ margin: 0 }}>Pídele al paciente que escanee el código con la cámara de su celular y firme. El código vence en 30 minutos.</p>
        <p style={{ margin: "6px 0 0" }}>Esperando la firma…</p>
      </div>
    </div>
  );
  return (
    <button type="button" onClick={crear} disabled={estado === "creando" || !texto}
      style={{ minHeight: 40, padding: "0 14px", borderRadius: 4, border: `1px solid ${C.border}`, background: C.surface, color: C.text, fontSize: 14 }}>
      {estado === "error" ? "No se pudo crear el QR. Reintentar" : "Firmar desde el celular del paciente (QR)"}
    </button>
  );
}
