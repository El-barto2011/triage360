/* ════════════════════════════════════════════════════════════
   LOTES DE INSUMOS — reglas puras (sin React ni red), probadas aparte.

   Un "lote" es una caja (o grupo de cajas iguales) que entra a un carro
   o bolso: un solo registro con su lote, su vencimiento y la cantidad de
   unidades, en vez de anotar unidad por unidad.
   ════════════════════════════════════════════════════════════ */

import { normalizarGtin } from "./gs1";

export const FORM_LOTE_VACIO = {
  contenedorId: "",
  gtin: "",
  lote: "",
  vencimiento: "",
  cantidad: "1",
  sumarStock: true,
  origen: "manual",
};

const hoyIso = (hoy = new Date()) => {
  const d = new Date(hoy.getTime() - hoy.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
};

/** Revisa el formulario. Devuelve la lista de problemas en español (vacía si está bien). */
export function validarLote(form, hoy = new Date()) {
  const errores = [];
  if (!form?.contenedorId) errores.push("Elige el insumo.");
  if (!form?.vencimiento || !/^\d{4}-\d{2}-\d{2}$/.test(form.vencimiento)) errores.push("Falta la fecha de vencimiento.");
  const cant = Number(form?.cantidad);
  if (!Number.isFinite(cant) || cant <= 0) errores.push("La cantidad tiene que ser mayor que cero.");
  else if (cant > 10000) errores.push("La cantidad parece demasiado alta; revísala.");
  if (form?.lote && String(form.lote).length > 40) errores.push("El lote es demasiado largo.");
  return errores;
}

/** Aviso (no bloquea): el lote ya está vencido o vence pronto. */
export function avisoVencimiento(vencimiento, hoy = new Date(), diasAviso = 60) {
  if (!vencimiento) return null;
  const h = hoyIso(hoy);
  if (vencimiento < h) return "Ojo: este lote ya está vencido.";
  const dias = Math.round((new Date(vencimiento + "T00:00:00Z") - new Date(h + "T00:00:00Z")) / 86400000);
  if (dias <= diasAviso) return `Ojo: este lote vence en ${dias} día${dias === 1 ? "" : "s"}.`;
  return null;
}

/** Cuerpo para la función fn_registrar_lote de la base. */
export function payloadLote(form, clientUuid) {
  return {
    p_contenedor_id: form.contenedorId,
    p_gtin: form.gtin ? normalizarGtin(form.gtin) : null,
    p_lote: form.lote ? String(form.lote).trim() : null,
    p_vencimiento: form.vencimiento,
    p_cantidad: Number(form.cantidad),
    p_sumar_stock: !!form.sumarStock,
    p_origen: form.origen === "escaneo" ? "escaneo" : "manual",
    p_client_uuid: clientUuid || null,
  };
}

/** Vencimiento más próximo entre los lotes vigentes (sin borrar), o null. */
export function vencimientoMasProximo(lotes = []) {
  const fechas = lotes.filter(l => !l.deleted_at && l.fecha_vencimiento).map(l => l.fecha_vencimiento).sort();
  return fechas[0] || null;
}

/** Busca, entre los insumos del carro/bolso, el que corresponde a un nombre del catálogo GTIN. */
export function insumoPorNombre(items = [], nombre) {
  if (!nombre) return null;
  const n = normalizarTexto(nombre);
  return items.find(i => normalizarTexto(i.nombre_insumo) === n) || null;
}

/** Filtra insumos por lo que se escribe en el buscador (sin tildes ni mayúsculas). */
export function filtrarInsumos(items = [], texto = "") {
  const t = normalizarTexto(texto);
  if (!t) return items;
  return items.filter(i => normalizarTexto(`${i.nombre_insumo} ${i.cajon || ""}`).includes(t));
}

export function normalizarTexto(s) {
  return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}
