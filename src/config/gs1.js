/* ════════════════════════════════════════════════════════════
   LECTOR DE CÓDIGOS GS1 (cajas de medicamentos e insumos)

   Las cajas traen un código cuadrado (DataMatrix o QR) con datos GS1:
     (01) GTIN      → identifica el producto (no trae el nombre)
     (17) vence     → AAMMDD; día 00 = último día del mes
     (10) lote
     (21) serie
     (30) cantidad  → unidades que trae la caja
   Algunas cajas traen solo el código de barras lineal (EAN-13): ahí
   viene únicamente el GTIN, sin lote ni vencimiento.

   Formatos que acepta `leerCodigo`:
   - Crudo de la cámara, con el separador GS (ASCII 29) y con o sin el
     prefijo de simbología (]d2, ]Q3, ]C1, ]e0).
   - Con paréntesis, como viene impreso: (01)0761...(17)271231(10)AB12
   - GS1 Digital Link (QR con URL): https://dominio/01/0761.../10/AB12?17=271231
   - Solo dígitos de un EAN-8 / UPC-A / EAN-13 / GTIN-14.
   ════════════════════════════════════════════════════════════ */

const GS = String.fromCharCode(29);

/** Largo fijo de los AI más comunes en farmacia. Los que no están aquí son de largo variable. */
const AI_FIJOS = {
  "00": 18, "01": 14, "02": 14,
  "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6,
  "20": 2,
};
/** AI de largo variable que se leen (máx. de caracteres según GS1). */
const AI_VARIABLES = {
  "10": 20, "21": 20, "22": 20, "30": 8, "37": 8,
  "240": 30, "241": 30, "250": 30, "7003": 10,
  "710": 20, "711": 20, "712": 20, "713": 20, "714": 20, "715": 20,
};

const NOMBRES_AI = {
  "01": "gtin", "02": "gtin", "10": "lote", "11": "fabricacion",
  "17": "vencimiento", "21": "serie", "30": "cantidad", "37": "cantidad",
};

/** Dígito verificador GS1 (módulo 10) de los primeros n-1 dígitos. */
export function digitoVerificador(sinDigito) {
  const ds = String(sinDigito).split("").map(Number);
  let suma = 0;
  for (let i = ds.length - 1, peso = 3; i >= 0; i--, peso = peso === 3 ? 1 : 3) suma += ds[i] * peso;
  return (10 - (suma % 10)) % 10;
}

/** ¿Es un GTIN válido (8, 12, 13 o 14 dígitos con dígito verificador correcto)? */
export function gtinValido(codigo) {
  const s = String(codigo || "");
  if (!/^\d+$/.test(s) || ![8, 12, 13, 14].includes(s.length)) return false;
  return digitoVerificador(s.slice(0, -1)) === Number(s.slice(-1));
}

/** Lleva un GTIN a 14 dígitos (la forma en que se guarda y se compara). */
export function normalizarGtin(codigo) {
  const s = String(codigo || "").replace(/\D/g, "");
  return s ? s.padStart(14, "0") : "";
}

/** AAMMDD → "AAAA-MM-DD". Día 00 = último día del mes. Año con la ventana GS1 de ±50 años. */
export function fechaGs1(aammdd, hoy = new Date()) {
  const s = String(aammdd || "");
  if (!/^\d{6}$/.test(s)) return null;
  const yy = +s.slice(0, 2), mm = +s.slice(2, 4);
  let dd = +s.slice(4, 6);
  if (mm < 1 || mm > 12) return null;
  const actual = hoy.getFullYear();
  let siglo = Math.floor(actual / 100) * 100;
  const dif = yy - (actual % 100);
  if (dif >= 51) siglo -= 100;
  else if (dif <= -50) siglo += 100;
  const anio = siglo + yy;
  const ultimo = new Date(Date.UTC(anio, mm, 0)).getUTCDate();
  if (dd === 0) dd = ultimo;
  if (dd > ultimo) return null;
  return `${anio}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

function quitarPrefijo(texto) {
  let t = String(texto || "").replace(/\r|\n/g, "");
  // Prefijo de simbología: ]d2 DataMatrix GS1, ]Q3 QR GS1, ]C1 GS1-128, ]e0 DataBar
  t = t.replace(/^\][A-Za-z]\d/, "");
  // Algunos lectores escriben el separador como texto
  t = t.replace(/<GS>|\{GS\}|\\x1d|\\u001d/gi, GS);
  while (t.startsWith(GS)) t = t.slice(1);
  return t;
}

/** Busca el AI que empieza en la posición i. Devuelve { ai, fijo, max } o null. */
function aiEn(t, i) {
  for (const largo of [2, 3, 4]) {
    const ai = t.slice(i, i + largo);
    if (AI_FIJOS[ai]) return { ai, fijo: AI_FIJOS[ai] };
    if (AI_VARIABLES[ai]) return { ai, max: AI_VARIABLES[ai] };
  }
  // Pesos y medidas (310n–369n): 4 dígitos de AI + 6 fijos
  const ai4 = t.slice(i, i + 4);
  if (/^3[1-6]\d\d$/.test(ai4)) return { ai: ai4, fijo: 6 };
  return null;
}

/** Cadena GS1 cruda (con GS) → { "01": "...", "17": "...", ... }. Lanza error si no se entiende. */
function leerCadena(t) {
  const out = {};
  let i = 0;
  while (i < t.length) {
    if (t[i] === GS) { i++; continue; }
    const def = aiEn(t, i);
    if (!def) throw new Error(`No reconozco el dato que empieza en "${t.slice(i, i + 6)}"`);
    i += def.ai.length;
    if (def.fijo) {
      out[def.ai] = t.slice(i, i + def.fijo);
      i += def.fijo;
    } else {
      let fin = t.indexOf(GS, i);
      if (fin === -1) fin = t.length;
      // Sin separador al final de un campo variable: se toma hasta el máximo permitido
      fin = Math.min(fin, i + def.max);
      out[def.ai] = t.slice(i, fin);
      i = fin;
    }
  }
  return out;
}

function leerParentesis(t) {
  const out = {};
  const re = /\((\d{2,4})\)([^(]*)/g;
  let m;
  while ((m = re.exec(t))) out[m[1]] = m[2].trim();
  return out;
}

function leerDigitalLink(url) {
  let u;
  try { u = new URL(url); } catch (_) { return null; }
  const partes = u.pathname.split("/").filter(Boolean);
  const out = {};
  for (let i = 0; i < partes.length - 1; i++) {
    if (/^\d{2,4}$/.test(partes[i]) && (AI_FIJOS[partes[i]] || AI_VARIABLES[partes[i]])) {
      out[partes[i]] = decodeURIComponent(partes[i + 1]);
      i++;
    }
  }
  u.searchParams.forEach((v, k) => { if (/^\d{2,4}$/.test(k)) out[k] = v; });
  return out["01"] ? out : null;
}

/**
 * Lee el contenido de un código escaneado o escrito.
 * Devuelve { tipo, gtin, lote, vencimiento, serie, cantidad, error }.
 *   tipo: "gs1" (trae datos GS1), "gtin" (solo código de producto) o "desconocido".
 *   vencimiento en formato "AAAA-MM-DD" (o null).
 */
export function leerCodigo(texto, hoy = new Date()) {
  const vacio = { tipo: "desconocido", gtin: "", lote: "", vencimiento: null, serie: "", cantidad: null, error: null };
  const crudo = String(texto || "").trim();
  if (!crudo) return { ...vacio, error: "El código está vacío." };

  let campos = null;
  try {
    if (/^https?:\/\//i.test(crudo)) campos = leerDigitalLink(crudo);
    else if (crudo.includes("(")) campos = leerParentesis(crudo);
    else {
      const t = quitarPrefijo(crudo);
      if (/^\d+$/.test(t) && [8, 12, 13].includes(t.length)) {
        return { ...vacio, tipo: "gtin", gtin: normalizarGtin(t),
          error: gtinValido(t) ? null : "El código de barras no pasa la verificación; revísalo." };
      }
      if (/^\d{14}$/.test(t)) {
        return { ...vacio, tipo: "gtin", gtin: t, error: gtinValido(t) ? null : "El código de barras no pasa la verificación; revísalo." };
      }
      campos = leerCadena(t);
    }
  } catch (e) {
    return { ...vacio, error: e.message };
  }
  if (!campos || !Object.keys(campos).length) {
    return { ...vacio, error: "Este código no trae datos de medicamento (GTIN, lote o vencimiento)." };
  }

  const res = { ...vacio, tipo: "gs1" };
  const gtin = campos["01"] || campos["02"];
  if (gtin) res.gtin = normalizarGtin(gtin);
  if (campos["10"]) res.lote = campos["10"];
  if (campos["21"]) res.serie = campos["21"];
  const cant = campos["30"] || campos["37"];
  if (cant && /^\d+$/.test(cant)) res.cantidad = +cant;
  if (campos["17"]) {
    res.vencimiento = fechaGs1(campos["17"], hoy);
    if (!res.vencimiento) res.error = "La fecha de vencimiento del código no es válida; ingrésala a mano.";
  }
  if (res.gtin && !gtinValido(res.gtin)) res.error = res.error || "El GTIN no pasa la verificación; revisa el código.";
  if (!res.gtin && !res.lote && !res.vencimiento) {
    return { ...vacio, error: "Este código no trae datos de medicamento (GTIN, lote o vencimiento)." };
  }
  return res;
}

export { NOMBRES_AI };
