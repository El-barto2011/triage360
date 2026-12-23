/* Migración de lectura para personal clínico y administradores.
   La base real no se usa en las pruebas: se revisa el texto de la migración. */
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "../../supabase/migrations");
const sql = fs.readFileSync(path.join(dir, "20261223130000_lectura_solo_personal_clinico.sql"), "utf8");
const lecturaOriginal = fs.readFileSync(path.join(dir, "20261222220000_fichas_propias_auditoria_y_precios.sql"), "utf8");

const ROLES = ["Médico", "Enfermero/a", "Paramédico", "Kinesiólogo/a", "Masoterapeuta"];
const plano = (t) => t.replace(/--[^\n]*/g, "").replace(/\s+/g, " ").trim();
const politica = (nombre) => {
  const i = sql.indexOf(`create policy ${nombre} `);
  return i < 0 ? "" : plano(sql.slice(i, sql.indexOf(";", i)));
};

const TABLAS_DE_LECTURA = [
  "pacientes", "administracion_medicamentos", "equipos_evento", "asignaciones_evento", "consumos_evento",
  "costos_insumos", "insumos_kinesiologia", "medicamentos", "plantillas_atencion",
  "catalogo_insumos", "catalogo_insumos_kines", "catalogo_alias",
];

describe("lectura solo para perfiles clínicos activos y administradores", () => {
  it.each(TABLAS_DE_LECTURA)("%s: la lectura exige rol clínico o administrador", (t) => {
    const p = politica(`${t}_lee_clinico`);
    expect(p).toContain(`on public.${t} for select to authenticated`);
    expect(p).toContain("fn_tiene_rol(array[");
    for (const r of ROLES) expect(p).toContain(`'${r}'`);
    expect(p).not.toMatch(/using \( ?true ?\)/);
  });

  it("quita cada política anterior que dejaba leer a cualquier sesión", () => {
    for (const vieja of ["pacientes_select", "admin_meds_select", "Usuarios pueden leer equipos", "asig_select", "consumos_select",
      "costos_insumos_select", "insumos_kine_select", "medicamentos_select", "plantillas_select", "alias_select", "perfiles_select",
      "Authenticated users can view catalogo_insumos", "Authenticated users can view catalogo_insumos_kines", "pacientes_insert"]) {
      expect(sql).toMatch(new RegExp(`drop policy if exists "?${vieja}"? on public\\.`));
    }
  });

  it("perfiles: cada usuario lee su propio perfil (por user_id o por id) y el personal clínico, los demás", () => {
    const p = politica("perfiles_lee_propio_o_clinico");
    expect(p).toContain("on public.perfiles for select to authenticated");
    expect(p).toContain("user_id = (select auth.uid())");
    expect(p).toContain("id = (select auth.uid())");
    expect(p).toContain("fn_tiene_rol(array[");
  });

  it("pacientes: el alta también exige rol clínico o administrador", () => {
    const p = politica("pacientes_alta_clinico");
    expect(p).toContain("for insert to authenticated with check");
    expect(p).toContain("fn_tiene_rol(array[");
  });

  it("no toca políticas de escritura de otras tablas ni desactiva RLS", () => {
    expect(sql).not.toMatch(/disable row level security/i);
    expect(sql).not.toMatch(/drop table|delete from|truncate/i);
  });
});

describe("funciones", () => {
  it("fn_registrar_consumos queda sin permiso para usuarios (solo la usan los disparadores)", () => {
    expect(plano(sql)).toContain("revoke all on function public.fn_registrar_consumos(text, bigint, bigint, jsonb, text) from public, anon, authenticated;");
  });

  it("fn_registrar_descarga solo la ejecutan administradores con perfil activo", () => {
    const f = plano(sql.slice(sql.indexOf("function public.fn_registrar_descarga"), sql.indexOf("function public.fn_registrar_lectura_ficha")));
    expect(f).toContain("if not public.fn_tiene_rol(array[]::text[]) then raise exception");
    expect(f).toContain("errcode = '42501'");
    expect(f.indexOf("fn_tiene_rol")).toBeLessThan(f.indexOf("insert into logs_auditoria"));
    expect(f).toContain("grant execute on function public.fn_registrar_descarga(text, text, jsonb) to authenticated");
  });

  it("fn_registrar_lectura_ficha pide rol clínico y lo demás queda igual a la versión anterior", () => {
    const nueva = sql.slice(sql.indexOf("function public.fn_registrar_lectura_ficha"));
    const iniN = nueva.indexOf("$$"); const cuerpoN = nueva.slice(iniN, nueva.indexOf("$$;", iniN + 2));
    const a = lecturaOriginal.indexOf("function public.fn_registrar_lectura_ficha");
    const iniO = lecturaOriginal.indexOf("$$", a); const cuerpoO = lecturaOriginal.slice(iniO, lecturaOriginal.indexOf("$$;", iniO + 2));
    const guarda = /if not public\.fn_tiene_rol\(array\[[^\]]*\]\) then raise exception 'Sin permiso[^']*' using errcode = '42501'; end if;/;
    expect(plano(cuerpoN)).toMatch(guarda);
    for (const r of ROLES) expect(cuerpoN).toContain(`'${r}'`);
    expect(plano(cuerpoN).replace(guarda, "").replace(/\s+/g, " ")).toBe(plano(cuerpoO).replace(/\s+/g, " "));
  });
});

describe("orden y estado", () => {
  it("va después de la migración del historial y queda marcada como aplicada", () => {
    expect("20261223130000_lectura_solo_personal_clinico.sql" > "20261223120000_historial_paciente_solo_personal_clinico.sql").toBe(true);
    expect(sql).toMatch(/APLICADA en producción/);
    expect(sql).toMatch(/begin;[\s\S]*commit;/);
  });
});
