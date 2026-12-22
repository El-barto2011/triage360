import { describirFicha, camposCambiados, describir } from "./LogsAuditoria";
import { mensajeError } from "../../config/supabase";

const base = { tabla: "atenciones_kinesiologia", registro_id: 12, descripcion: "Pac A" };

test("una ficha creada dice el tipo, el número y el paciente", () => {
  expect(describirFicha({ ...base, accion: "INSERT", datos_nuevos: { id: 12 } })).toBe("Ficha creada: Kinesiología #12 — Pac A");
});

test("una modificación lista solo los campos que cambiaron", () => {
  const log = { ...base, accion: "UPDATE", datos_anteriores: { observaciones: null, updated_at: "a" }, datos_nuevos: { observaciones: "ok", updated_at: "b" } };
  expect(camposCambiados(log)).toEqual(["observaciones"]);
  expect(describir(log)).toBe("Ficha modificada: Kinesiología #12 — Pac A (observaciones)");
});

test("una anulación se distingue de una modificación", () => {
  const log = { ...base, tabla: "atenciones_medicas", accion: "UPDATE", datos_anteriores: { deleted_at: null }, datos_nuevos: { deleted_at: "2026-12-22" } };
  expect(describir(log)).toBe("Ficha anulada: Atenciones Médicas #12 — Pac A");
});

test("la regla de fichas propias y de precios muestra el texto de la base", () => {
  const ficha = JSON.stringify({ code: "42501", message: "Esta ficha la registró otro profesional. Solo quien la creó o el administrador puede modificarla." });
  expect(mensajeError(400, ficha, "PATCH")).toMatch(/otro profesional/);
  const precio = JSON.stringify({ code: "42501", message: "Solo el administrador puede cambiar precios." });
  expect(mensajeError(400, precio, "PATCH")).toBe("Solo el administrador puede cambiar precios.");
  expect(mensajeError(403, JSON.stringify({ code: "42501", message: "permission denied for table x" }), "PATCH")).toBe("No tienes permiso para realizar esta acción.");
});
