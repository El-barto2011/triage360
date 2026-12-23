/* Migración de acciones de descarga en la tabla de auditoría (revisión del texto, sin base de datos). */
const fs = require("fs");
const path = require("path");

const sql = fs.readFileSync(path.join(__dirname, "../../supabase/migrations/20261223140000_auditoria_acepta_descargas.sql"), "utf8");
const plano = (t) => t.replace(/--[^\n]*/g, "").replace(/\s+/g, " ").trim();
const descargaOriginal = fs.readFileSync(path.join(__dirname, "../../supabase/migrations/20261123120000_ficha_clinica_y_auditoria_descargas.sql"), "utf8");

describe("auditoría: acciones de descarga", () => {
  it("mantiene INSERT, UPDATE y DELETE y agrega solo el prefijo DESCARGA_", () => {
    const s = plano(sql);
    expect(s).toContain("check (accion in ('INSERT', 'UPDATE', 'DELETE') or accion like 'DESCARGA\\_%')");
  });

  it("el prefijo coincide con lo que escribe fn_registrar_descarga", () => {
    expect(descargaOriginal).toContain("'DESCARGA_' || upper(");
  });

  it("solo cambia la restricción, dentro de una transacción", () => {
    const s = plano(sql);
    expect(s).toMatch(/^begin; alter table public\.logs_auditoria drop constraint if exists logs_auditoria_accion_check; alter table public\.logs_auditoria add constraint logs_auditoria_accion_check check \(.*\); commit;$/);
    expect(s).not.toMatch(/delete from|update |insert into|drop table|truncate|policy/i);
  });

  it("documenta cómo volver atrás y queda marcada como aplicada", () => {
    expect(sql).toMatch(/Para volver atrás/);
    expect(sql).toMatch(/not valid;/);
    expect(sql).toMatch(/APLICADA en producción/);
  });
});
