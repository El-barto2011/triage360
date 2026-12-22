import { C } from "../../config/theme";

/* Colores del triaje del logo de TRIAGE360 (los mismos del ícono de la app y del login). */
export const COLORES_TRIAJE = { verde: "#34D88B", amarillo: "#FCD34D", rojo: "#F87171" };

/** Franja fina verde → amarillo → rojo, para dar color a encabezados sin recargar. */
export const FRANJA_TRIAJE = `linear-gradient(90deg, ${COLORES_TRIAJE.verde} 0 33.4%, ${COLORES_TRIAJE.amarillo} 33.4% 66.7%, ${COLORES_TRIAJE.rojo} 66.7% 100%)`;

/** La "pelotita": anillo de triaje (verde, amarillo, rojo) con la cruz al centro. */
export function LogoT360({ size = 32, titulo = "TRIAGE360" }) {
  return (
    <svg width={size} height={size} viewBox="8 8 84 84" role="img" aria-label={titulo} style={{ flexShrink: 0, display: "block" }}>
      <path d="M 50 16 A 34 34 0 0 1 82.92 58.51" fill="none" stroke={COLORES_TRIAJE.verde} strokeWidth="10" strokeLinecap="round" />
      <path d="M 79.44 67 A 34 34 0 0 1 26.17 74.25" fill="none" stroke={COLORES_TRIAJE.amarillo} strokeWidth="10" strokeLinecap="round" />
      <path d="M 20.56 67 A 34 34 0 0 1 40.92 17.24" fill="none" stroke={COLORES_TRIAJE.rojo} strokeWidth="10" strokeLinecap="round" />
      <rect x="37" y="44" width="26" height="13" rx="3.5" fill={C.text} />
      <rect x="43.5" y="37.5" width="13" height="26" rx="3.5" fill={C.text} />
    </svg>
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
        {subtitulo && <div style={{ fontSize: 11, color: C.textMuted, marginTop: 4, lineHeight: 1.3 }}>{subtitulo}</div>}
      </div>
    </div>
  );
}
