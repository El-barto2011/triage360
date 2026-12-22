import { useEffect, useRef, useState } from "react";
import { C, S, Icon } from "../../config/theme";

/* ════════════════════════════════════════════════════════════
   ESCÁNER CON LA CÁMARA DEL TELÉFONO (dentro de la app, sin otra app)

   - Android Chrome: usa el lector del navegador (BarcodeDetector), rápido.
   - iPhone Safari y el resto: usa ZXing en JavaScript, que también lee
     DataMatrix (el código cuadrado chico de las cajas).
   La librería se carga solo al abrir el escáner, para no pesar en el inicio.
   ════════════════════════════════════════════════════════════ */

const FORMATOS_NATIVOS = ["data_matrix", "qr_code", "ean_13", "ean_8", "code_128", "upc_a"];

export function mensajeErrorCamara(err) {
  const n = err?.name || "";
  if (n === "NotAllowedError" || n === "SecurityError") return "No hay permiso para usar la cámara. Actívalo en los ajustes del navegador para esta página, o escribe el código abajo.";
  if (n === "NotFoundError" || n === "OverconstrainedError") return "No se encontró una cámara en este equipo. Escribe el código abajo.";
  if (n === "NotReadableError") return "La cámara está ocupada por otra app. Ciérrala e intenta de nuevo.";
  if (n === "NoSecure") return "La cámara solo funciona con la app abierta en https.";
  return "No se pudo abrir la cámara. Escribe el código abajo.";
}

async function soportaNativo() {
  try {
    if (typeof window === "undefined" || !("BarcodeDetector" in window)) return false;
    const soportados = await window.BarcodeDetector.getSupportedFormats();
    return soportados.includes("data_matrix");
  } catch (_) {
    return false;
  }
}

export function EscanerCamara({ onDetectado, onCerrar }) {
  const videoRef = useRef(null);
  const [error, setError] = useState(null);
  const [listo, setListo] = useState(false);
  const detenido = useRef(false);

  useEffect(() => {
    let stream = null;
    let controles = null;
    let timer = null;
    detenido.current = false;

    const entregar = (texto) => {
      if (detenido.current || !texto) return;
      detenido.current = true;
      try { navigator.vibrate?.(80); } catch (_) {}
      onDetectado(texto);
    };

    const iniciar = async () => {
      if (typeof window !== "undefined" && window.isSecureContext === false) {
        setError(mensajeErrorCamara({ name: "NoSecure" }));
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(mensajeErrorCamara({ name: "NotFoundError" }));
        return;
      }
      const restricciones = { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };
      try {
        if (await soportaNativo()) {
          stream = await navigator.mediaDevices.getUserMedia(restricciones);
          if (detenido.current) return;
          const video = videoRef.current;
          video.srcObject = stream;
          await video.play();
          setListo(true);
          const detector = new window.BarcodeDetector({ formats: FORMATOS_NATIVOS });
          const ciclo = async () => {
            if (detenido.current) return;
            try {
              const codigos = await detector.detect(video);
              if (codigos?.length) return entregar(codigos[0].rawValue);
            } catch (_) {}
            timer = setTimeout(ciclo, 200);
          };
          ciclo();
        } else {
          const [{ BrowserMultiFormatReader }, { DecodeHintType, BarcodeFormat }] = await Promise.all([
            import("@zxing/browser"),
            import("@zxing/library"),
          ]);
          if (detenido.current) return;
          const hints = new Map();
          hints.set(DecodeHintType.POSSIBLE_FORMATS, [
            BarcodeFormat.DATA_MATRIX, BarcodeFormat.QR_CODE, BarcodeFormat.EAN_13,
            BarcodeFormat.EAN_8, BarcodeFormat.CODE_128, BarcodeFormat.UPC_A,
          ]);
          hints.set(DecodeHintType.TRY_HARDER, true);
          const lector = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 });
          controles = await lector.decodeFromConstraints(restricciones, videoRef.current, (resultado) => {
            if (resultado) entregar(resultado.getText());
          });
          if (detenido.current) controles.stop();
          else setListo(true);
        }
      } catch (e) {
        console.error("Cámara:", e);
        setError(mensajeErrorCamara(e));
      }
    };

    iniciar();
    return () => {
      detenido.current = true;
      if (timer) clearTimeout(timer);
      try { controles?.stop(); } catch (_) {}
      try { stream?.getTracks().forEach(t => t.stop()); } catch (_) {}
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", background: "#0b1520", aspectRatio: "4 / 3", width: "100%" }}>
        <video ref={videoRef} playsInline muted autoPlay aria-label="Vista de la cámara" style={{ width: "100%", height: "100%", objectFit: "cover", display: error ? "none" : "block" }} />
        {!error && (
          <div aria-hidden style={{ position: "absolute", inset: "18% 22%", border: "3px solid rgba(255,255,255,0.9)", borderRadius: 14, boxShadow: "0 0 0 2000px rgba(0,0,0,0.25)" }} />
        )}
        {!error && !listo && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 14 }}>Abriendo cámara…</div>
        )}
        {error && (
          <div role="alert" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 20, textAlign: "center", color: "#fff", fontSize: 14, lineHeight: 1.4 }}>{error}</div>
        )}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 8, gap: 8 }}>
        <span style={{ fontSize: 12, color: C.textMuted }}>Apunta al código cuadrado de la caja y acércalo hasta que se vea nítido.</span>
        <button type="button" style={{ ...S.btn("ghost"), padding: "6px 10px", fontSize: 12 }} onClick={onCerrar}>
          <Icon name="close" size={14} color={C.textMuted} /> Cerrar cámara
        </button>
      </div>
    </div>
  );
}
