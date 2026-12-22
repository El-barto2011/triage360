import { C } from "../../config/theme";

/* Colores del isotipo oficial de TRIAGE360 (el mismo archivo de triage360.cl). */
export const COLORES_TRIAJE = { verde: "#22C55E", amarillo: "#FBBF24", rojo: "#EF4444", cruz: "#0E7C6E" };

/** Archivo del isotipo, copiado tal cual desde la página web (img/isotipo-triage360.svg). */
/* Frase de la marca, siempre en dos líneas: "Gestión clínica inteligente" / "donde la necesites" */
export const LEMA_LINEAS = ["Gestión clínica inteligente", "donde la necesites"];
export const LEMA_T360 = LEMA_LINEAS.join(" ");
export const ESTILO_LEMA = { fontSize: 11, color: C.textMuted, lineHeight: 1.3 };
export function LemaT360() {
  return (<>{LEMA_LINEAS.map(l => <span key={l} style={{ display: "block" }}>{l}</span>)}</>);
}
export const ISOTIPO_URL = "/img/isotipo-triage360.svg";

/** Franja fina verde → amarillo → rojo, para dar color a encabezados sin recargar. */
export const FRANJA_TRIAJE = `linear-gradient(90deg, ${COLORES_TRIAJE.verde} 0 33.4%, ${COLORES_TRIAJE.amarillo} 33.4% 66.7%, ${COLORES_TRIAJE.rojo} 66.7% 100%)`;

/** El isotipo oficial: anillo verde, amarillo y rojo con la cruz al centro. */
export function LogoT360({ size = 32, titulo = "TRIAGE360" }) {
  return (
    <img src={ISOTIPO_URL} width={size} height={size} alt={titulo} style={{ flexShrink: 0, display: "block" }} />
  );
}

/** Logo + nombre, para el menú lateral y el encabezado del celular. */
export function MarcaT360({ size = 32, fontSize = 20, subtitulo }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
      <LogoT360 size={size} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize, fontWeight: 900, color: C.text, letterSpacing: 0.5, lineHeight: 1 }}>
          TRIAGE<span style={{ color: C.accent }}>360</span>
        </div>
        {subtitulo && <div style={{ ...ESTILO_LEMA, marginTop: 4 }}>{subtitulo}</div>}
      </div>
    </div>
  );
}
