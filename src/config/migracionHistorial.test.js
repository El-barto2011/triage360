/* La consulta del historial pide perfil activo con rol clínico (o administrador).
   La base real no se usa en las pruebas: se revisa la migración (orden de las comprobaciones,
   roles, permisos de ejecución y que el resto de la función no cambie). */
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "../../supabase/migrations");
const nueva = fs.readFileSync(path.join(dir, "20261223120000_historial_paciente_solo_personal_clinico.sql"), "utf8");
const original = fs.readFileSync(path.join(dir, "20261222121000_consentimiento_y_registro_de_lecturas.sql"), "utf8");

const cuerpo = (sql) => {
  const ini = sql.indexOf("create or replace function public.fn_historial_paciente");
  return sql.slice(ini, sql.indexOf("$function$;", sql.indexOf("$function$", ini) + 5));
};
const sinEspacios = (t) => t.replace(/\s+/g, " ").trim();

describe("migración: historial para personal clínico y administradores", () => {
  const fn = cuerpo(nueva);

  it("comprueba el rol clínico (con perfil activo) antes de leer o registrar nada", () => {
    const iRol = fn.indexOf("fn_tiene_rol");
    expect(iRol).toBeGreaterThan(-1);
    expect(iRol).toBeLessThan(fn.indexOf("insert into logs_lectura_ficha"));
    expect(iRol).toBeLessThan(fn.indexOf("from atenciones_medicas"));
    for (const rol of ["Médico", "Enfermero/a", "Paramédico", "Kinesiólogo/a", "Masoterapeuta"]) {
      expect(fn).toContain(`'${rol}'`);
    }
  });

  it("sin permiso responde con el código 42501 (la app lo muestra como 'No tienes permiso')", () => {
    expect(fn).toMatch(/raise exception 'Sin permiso[^']*' using errcode = '42501'/);
  });

  it("sigue exigiendo sesión y la comprobación va antes del atajo por identificación vacía", () => {
    expect(fn.indexOf("auth.uid() is null")).toBeLessThan(fn.indexOf("fn_tiene_rol"));
    expect(fn.indexOf("fn_tiene_rol")).toBeLessThan(fn.indexOf("if v_norm = ''"));
  });

  it("el resto de la función es igual a la anterior", () => {
    // Se quitan los comentarios y las tres guardas del inicio (cuyo orden ya se comprueba arriba).
    const sinGuardas = (t) => sinEspacios(t.replace(/--[^\n]*/g, ""))
      .replace(/if auth\.uid\(\) is null then raise exception 'Se requiere sesión'; end if;/, "")
      .replace(/if not public\.fn_tiene_rol\(array\[[^\]]*\]\) then raise exception 'Sin permiso[^']*' using errcode = '42501'; end if;/, "")
      .replace(/if v_norm = '' then return jsonb_build_object\([^;]*\); end if;/, "")
      .replace(/\s+/g, " ");
    expect(sinGuardas(fn)).toBe(sinGuardas(cuerpo(original)));
    expect(sinGuardas(fn)).toContain("insert into logs_lectura_ficha");   // sigue registrando la lectura
  });

  it("mantiene los permisos de ejecución: solo usuarios con sesión, no anónimos", () => {
    expect(nueva).toContain("revoke execute on function public.fn_historial_paciente(text) from anon, public;");
    expect(nueva).toContain("grant execute on function public.fn_historial_paciente(text) to authenticated;");
  });

  it("queda marcada como no aplicada hasta que se apruebe", () => {
    expect(nueva).toMatch(/NO APLICADA/);
  });
});
