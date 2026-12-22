import { useRef, useEffect, useState } from "react";
import { C } from "../../config/theme";

/* Firma con el dedo (o el mouse) en la pantalla. Devuelve un PNG en data URL. */
export function FirmaPantalla({ onChange, alto = 160 }) {
  const ref = useRef(null);
  const dibujando = useRef(false);
  const [vacia, setVacia] = useState(true);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !cv.getContext) return;
    const ratio = window.devicePixelRatio || 1;
    cv.width = cv.offsetWidth * ratio;
    cv.height = alto * ratio;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4; ctx.lineCap = "round"; ctx.strokeStyle = "#111";
  }, [alto]);

  const punto = (e) => {
    const r = ref.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const inicio = (e) => {
    e.preventDefault();
    const ctx = ref.current.getContext("2d"); const p = punto(e);
    dibujando.current = true; ctx.beginPath(); ctx.moveTo(p.x, p.y);
    ref.current.setPointerCapture?.(e.pointerId);
  };
  const mover = (e) => {
    if (!dibujando.current) return;
    const ctx = ref.current.getContext("2d"); const p = punto(e);
    ctx.lineTo(p.x, p.y); ctx.stroke();
  };
  const fin = () => {
    if (!dibujando.current) return;
    dibujando.current = false; setVacia(false);
    onChange?.(ref.current.toDataURL("image/png"));
  };
  const borrar = () => {
    const cv = ref.current; cv.getContext("2d").clearRect(0, 0, cv.width, cv.height);
    setVacia(true); onChange?.(null);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <canvas ref={ref} aria-label="Espacio para la firma del paciente" role="img"
        onPointerDown={inicio} onPointerMove={mover} onPointerUp={fin} onPointerLeave={fin}
        style={{ width: "100%", height: alto, background: "#fff", border: `1px solid ${C.border}`, borderRadius: 4, touchAction: "none" }} />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.textMuted }}>
        <span>{vacia ? "El paciente firma aquí con el dedo" : "Firma capturada"}</span>
        <button type="button" onClick={borrar} style={{ border: "none", background: "none", color: C.accent, fontWeight: 600, minHeight: 32 }}>Borrar firma</button>
      </div>
    </div>
  );
}
