import { useState, useEffect } from "react";
import { WifiOff, RefreshCw, CheckCircle2, AlertTriangle, Download } from "lucide-react";
import { subscribe } from "../../config/offlineQueue";
import { flushOfflineQueue, reintentarConError, exportarPendientes } from "../../config/supabase";
import { hoyLocal } from "../../config/fechas";

/* ════════════════════════════════════════════════════════════
   Banner de estado de red. Muestra:
   - "Sin conexión" cuando el navegador está offline.
   - Nº de registros pendientes de sincronizar + botón manual.
   - Registros "con error" (el servidor los rechazó): siguen guardados en el dispositivo;
     se pueden descargar y reintentar.
   Se oculta cuando hay conexión y no hay pendientes.
   ════════════════════════════════════════════════════════════ */
export function OfflineBanner() {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [pendientes, setPendientes] = useState(0);
  const [conError, setConError] = useState(0);
  const [sincronizando, setSincronizando] = useState(false);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const unsub = subscribe((n, e) => { setPendientes(n); setConError(e || 0); });
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      unsub();
    };
  }, []);

  if (online && pendientes === 0) return null;

  const sincronizar = async () => {
    setSincronizando(true);
    try { await flushOfflineQueue(); } finally { setSincronizando(false); }
  };

  const reintentar = async () => {
    setSincronizando(true);
    try { await reintentarConError(); } finally { setSincronizando(false); }
  };

  // Copia de lo que el servidor rechazó, para guardarla o enviarla al administrador
  const descargar = async () => {
    const texto = await exportarPendientes({ soloConError: true });
    const url = URL.createObjectURL(new Blob([texto], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `triage360_registros_con_error_${hoyLocal()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const offline = !online;
  const sinSincronizar = pendientes - conError;
  const bg     = offline ? "#7c2d12" : "#1e3a5f";
  const borde  = offline ? "#ea580c" : "#3b82f6";

  return (
    <div style={{
      position: "fixed", bottom: 16, left: "50%", transform: "translateX(-50%)",
      zIndex: 60, display: "flex", alignItems: "center", gap: 12,
      background: bg, border: `1px solid ${borde}`, color: "#fff",
      padding: "10px 16px", borderRadius: 10, fontSize: 13, fontWeight: 500,
      boxShadow: "0 4px 16px rgba(0,0,0,.35)", maxWidth: "92vw",
    }}>
      {offline ? <WifiOff size={16} /> : <CheckCircle2 size={16} />}
      <span>
        {offline ? "Sin conexión · puedes seguir registrando atenciones" : "Conectado"}
        {sinSincronizar > 0 && ` · ${sinSincronizar} registro(s) sin sincronizar`}
      </span>
      {conError > 0 && (
        <span role="alert" style={{ display: "flex", alignItems: "center", gap: 6, color: "#fecaca" }}>
          <AlertTriangle size={14} />
          {conError} con error (guardado{conError === 1 ? "" : "s"} en este dispositivo)
          <button onClick={descargar} style={{ display: "flex", alignItems: "center", gap: 4, background: "rgba(255,255,255,.15)", border: "none", color: "#fff", padding: "4px 10px", borderRadius: 6, fontSize: 12, cursor: "pointer" }}>
            <Download size={13} /> Descargar
          </button>
          {online && (
            <button onClick={reintentar} disabled={sincronizando} style={{ background: "rgba(255,255,255,.15)", border: "none", color: "#fff", padding: "4px 10px", borderRadius: 6, fontSize: 12, cursor: "pointer" }}>
              Reintentar
            </button>
          )}
        </span>
      )}
      {sinSincronizar > 0 && online && (
        <button
          onClick={sincronizar}
          disabled={sincronizando}
          style={{
            display: "flex", alignItems: "center", gap: 6,
            background: "rgba(255,255,255,.15)", border: "none", color: "#fff",
            padding: "4px 10px", borderRadius: 6, fontSize: 12, cursor: "pointer",
          }}
        >
          <RefreshCw size={13} className={sincronizando ? "animate-spin" : ""} />
          {sincronizando ? "Sincronizando..." : "Sincronizar"}
        </button>
      )}
    </div>
  );
}
