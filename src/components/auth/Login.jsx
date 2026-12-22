import { useState, useEffect } from "react";
import { C, S } from "../../config/theme";
import { FRANJA_TRIAJE, LemaT360, ESTILO_LEMA } from "../common/LogoT360";
import { SUPABASE_URL, SUPABASE_KEY, saveSession, clearSession } from "../../config/supabase";
import { solicitarRecuperacion } from "../../config/password";

export function Login({ onLogin, aviso = "" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [anima, setAnima] = useState(false);
  const [modo, setModo] = useState("login");        // "login" | "recuperar"
  const [mensaje, setMensaje] = useState(aviso);    // avisos de éxito (verde)

  const pedirRecuperacion = async () => {
    if (!email) { setError("Ingresa tu email"); return; }
    setLoading(true); setError(""); setMensaje("");
    const r = await solicitarRecuperacion(email, window.location.origin);
    setLoading(false);
    if (!r.ok) { setError(r.error); return; }
    // Mismo mensaje exista o no la cuenta: no revela qué correos están registrados.
    setMensaje("Si el correo está registrado, te enviamos un enlace para crear una nueva contraseña. Revisa tu bandeja (y la carpeta de spam).");
  };

  const cambiarModo = (m) => { setModo(m); setError(""); setMensaje(""); };

  // La animación del logo parte SOLO si el navegador está renderizando frames
  // de verdad (2 rAF seguidos). Si no, el logo queda visible estático.
  useEffect(() => {
    let vivo = true;
    requestAnimationFrame(() => requestAnimationFrame(() => { if (vivo) setAnima(true); }));
    return () => { vivo = false; };
  }, []);

  const handleLogin = async () => {
    if (!email || !password) { setError("Ingresa tu email y contraseña"); return; }
    setLoading(true); setError(""); setMensaje("");
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "apikey": SUPABASE_KEY },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) { setError("Email o contraseña incorrectos"); setLoading(false); return; }
      saveSession(data); // guarda access+refresh token y agenda renovación automática
      const token = data.access_token;
      const userId = data.user?.id;
      // Obtener perfil con rol
      const perfilRes = await fetch(`${SUPABASE_URL}/rest/v1/perfiles?user_id=eq.${userId}`, {
        headers: { "apikey": SUPABASE_KEY, "Authorization": `Bearer ${token}` }
      });
      const perfiles = await perfilRes.json();
      const perfil = perfiles?.[0] || {};
      // Usuario desactivado o eliminado por el administrador: no entra a la app
      if (perfil.activo === false || perfil.deleted_at) {
        clearSession();
        setError("Tu cuenta está desactivada. Contacta al administrador.");
        setLoading(false);
        return;
      }
      onLogin({
        token,
        id: perfil.id,
        email: data.user?.email,
        nombre: perfil.nombre || data.user?.email,
        rol: perfil.rol || 'profesional',
        evento_id: perfil.evento_id || null,
        profesion: perfil.profesion || '',
      });
    } catch (e) { setError("Error de conexión"); }
    setLoading(false);
  };

  return (
    <div style={{ minHeight: "100vh", backgroundImage: `linear-gradient(180deg, ${C.accentDim} 0%, ${C.bg} 45%)`, backgroundColor: C.bg, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "inherit", padding: 16, boxSizing: "border-box" }}>
      <div style={{ width: 420, maxWidth: "100%", boxSizing: "border-box", padding: "clamp(24px, 7vw, 48px)", backgroundColor: C.surface, border: `1px solid ${C.border}`, borderRadius: 20, backgroundImage: FRANJA_TRIAJE, backgroundSize: "100% 5px", backgroundRepeat: "no-repeat", backgroundPosition: "top", overflow: "hidden" }}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          {/* Logo animado: el anillo de triaje se dibuja verde→amarillo→rojo, late la cruz y aparece el nombre */}
          <div className={anima ? "t360-anima" : ""} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14 }}>
          <svg viewBox="8 8 84 84" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style={{ width: 76, height: 76, flexShrink: 0, display: "block" }}>
            <style>{`
              @keyframes t360dibujar { from { stroke-dashoffset: 62.2; } to { stroke-dashoffset: 0; } }
              @keyframes t360pop { from { opacity: 0; transform: scale(.5); } to { opacity: 1; transform: scale(1); } }
              @keyframes t360texto { from { opacity: 0; transform: translateX(-10px); } to { opacity: 1; transform: translateX(0); } }
              /* Estado base = logo visible y estático. La animación solo se activa
                 (clase t360-anima) cuando React confirma que hay frames renderizándose. */
              .t360-arco { stroke-dasharray: 62.2; stroke-dashoffset: 0; }
              .t360-cruz { transform-box: fill-box; transform-origin: center; }
              .t360-anima .t360-arco { animation: t360dibujar .5s ease-out backwards; }
              .t360-anima .t360-a2 { animation-delay: .4s; }
              .t360-anima .t360-a3 { animation-delay: .8s; }
              .t360-anima .t360-cruz { animation: t360pop .35s cubic-bezier(.34,1.56,.64,1) 1.2s backwards; }
              .t360-anima .t360-nombre { animation: t360texto .5s ease-out 1.5s backwards; }
              .t360-anima .t360-tag { animation: t360texto .5s ease-out 1.75s backwards; }
              @media (prefers-reduced-motion: reduce) {
                .t360-anima .t360-arco, .t360-anima .t360-cruz, .t360-anima .t360-nombre, .t360-anima .t360-tag { animation: none; }
              }
            `}</style>
            <g>
              <path className="t360-arco" d="M 50 16 A 34 34 0 0 1 82.92 58.51" fill="none" stroke="#22C55E" strokeWidth="10" strokeLinecap="round"/>
              <path className="t360-arco t360-a2" d="M 79.44 67 A 34 34 0 0 1 26.17 74.25" fill="none" stroke="#FBBF24" strokeWidth="10" strokeLinecap="round"/>
              <path className="t360-arco t360-a3" d="M 20.56 67 A 34 34 0 0 1 40.92 17.24" fill="none" stroke="#EF4444" strokeWidth="10" strokeLinecap="round"/>
            </g>
            <g className="t360-cruz">
              <rect x="37" y="44" width="26" height="13" rx="3.5" fill="#0E7C6E"/>
              <rect x="43.5" y="37.5" width="13" height="26" rx="3.5" fill="#0E7C6E"/>
            </g>
          </svg>
          {/* Nombre y frase juntos, alineados a la izquierda como en el menú de la app */}
          <div style={{ textAlign: "left", minWidth: 0 }}>
            <div className="t360-nombre" style={{ fontSize: 30, fontWeight: 800, letterSpacing: -0.5, lineHeight: 1.05, color: C.text }}>
              TRIAGE<span style={{ color: C.accent }}>360</span>
            </div>
            <p className="t360-tag" style={{ ...ESTILO_LEMA, margin: "4px 0 0" }}>
              <LemaT360 />
            </p>
          </div>
          </div>
        </div>
        {modo === "recuperar" && (
          <div style={{ fontSize: 13, color: C.textMuted, marginBottom: 16 }}>
            Escribe tu email y te enviaremos un enlace para crear una nueva contraseña.
          </div>
        )}
        <div style={{ marginBottom: 16 }}>
          <label htmlFor="login-email" style={{ display: "block", fontSize: 11, fontWeight: 700, color: C.textMuted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Email</label>
          <input id="login-email" style={S.input} type="email" placeholder="tu@email.com" value={email} onChange={e => setEmail(e.target.value)} onKeyDown={e => e.key === "Enter" && (modo === "login" ? handleLogin() : pedirRecuperacion())} />
        </div>
        {modo === "login" && (
          <div style={{ marginBottom: 8 }}>
            <label htmlFor="login-password" style={{ display: "block", fontSize: 11, fontWeight: 700, color: C.textMuted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>Contraseña</label>
            <input id="login-password" style={S.input} type="password" placeholder="••••••••" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === "Enter" && handleLogin()} />
          </div>
        )}
        <div style={{ textAlign: "right", marginBottom: 16 }}>
          <button type="button" onClick={() => cambiarModo(modo === "login" ? "recuperar" : "login")}
            style={{ background: "none", border: "none", padding: 0, color: C.accent, fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
            {modo === "login" ? "¿Olvidaste tu contraseña?" : "← Volver a ingresar"}
          </button>
        </div>
        {mensaje && <div role="status" style={{ background: C.accentDim, border: `1px solid ${C.accent}30`, borderRadius: 8, padding: "10px 14px", fontSize: 13, color: C.accent, marginBottom: 16 }}>{mensaje}</div>}
        {error && <div role="alert" style={{ background: C.redDim, border: `1px solid ${C.red}30`, borderRadius: 8, padding: "10px 14px", fontSize: 13, color: C.red, marginBottom: 16 }}>{error}</div>}
        {modo === "login" ? (
          <button style={{ ...S.btn("primary"), width: "100%", padding: "12px", fontSize: 15, opacity: loading ? 0.7 : 1 }} onClick={handleLogin} disabled={loading}>
            {loading ? "Ingresando..." : "Ingresar"}
          </button>
        ) : (
          <button style={{ ...S.btn("primary"), width: "100%", padding: "12px", fontSize: 15, opacity: loading ? 0.7 : 1 }} onClick={pedirRecuperacion} disabled={loading}>
            {loading ? "Enviando..." : "Enviar enlace"}
          </button>
        )}
        <div style={{ marginTop: 20, padding: "12px 14px", background: C.surface2, borderRadius: 8, fontSize: 12, color: C.textMuted }}>
          <strong>💡 ¿Primera vez?</strong> Pide tu acceso al administrador de tu organización.
        </div>
      </div>
    </div>
  );
}
