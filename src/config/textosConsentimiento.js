/* ════════════════════════════════════════════════════════════
   TEXTOS DE CONSENTIMIENTO
   ⚠ PENDIENTES DE REVISIÓN POR LA ABOGADA DE SGTRUMAO antes de usar
   en un evento real. Cambiar aquí el texto y subir la versión: cada
   consentimiento guarda el texto exacto y la versión que se mostró.
   ════════════════════════════════════════════════════════════ */
export const VERSION_TEXTOS = "2026-12-22-borrador";

export const TEXTO_VERBAL =
  "El paciente (o su tutor) aceptó verbalmente ser atendido por el equipo de salud del evento " +
  "y que sus datos de salud queden registrados para su atención y seguimiento.";

export const textoEscrito = (procedimiento) =>
  `Autorizo al equipo de salud del evento a realizarme el siguiente procedimiento: ${procedimiento || "[procedimiento]"}. ` +
  "Me explicaron en qué consiste, sus riesgos y alternativas, y pude hacer preguntas. " +
  "Acepto que mis datos de salud queden registrados para mi atención y seguimiento. " +
  "Puedo retirar esta autorización antes de que se realice el procedimiento.";

export const TEXTO_URGENCIA =
  "Atención de urgencia sin consentimiento: el paciente no estaba en condiciones de consentir " +
  "y no había un tutor presente.";
