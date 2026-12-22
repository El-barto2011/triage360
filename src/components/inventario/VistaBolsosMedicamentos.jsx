import { useState, useEffect } from "react";
import { C, S, Icon } from "../../config/theme";
import { sb } from "../../config/supabase";
import { estadoVenc, diasHastaVenc } from "../../config/constants";
import { ModalRegistrarLote, ModalLotesInsumo } from "./RegistrarLote";
import { ScanLine } from "lucide-react";
import { useIsMobile } from "../../hooks/useIsMobile";

const porNombre = (a, b) => String(a).localeCompare(String(b), "es", { numeric: true, sensitivity: "base" });

const fechaCl = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("-") : "");

export function VistaBolsosMedicamentos({ usuario }) {
  const [bolsos, setBolsos] = useState([]);
  const [bolsoSel, setBolsoSel] = useState(null);
  const [cajaAbierta, setCajaAbierta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editando, setEditando] = useState(null);
  const [formEdit, setFormEdit] = useState({});
  const [bolsosPermitidos, setBolsosPermitidos] = useState([]);
  const [registrar, setRegistrar] = useState(null); // { insumo } o {} para elegir
  const [verLotes, setVerLotes] = useState(null);

  const esAdmin = usuario?.rol === 'admin';
  const isMobile = useIsMobile();

  const cargarBolsos = async () => {
    // Si es admin, cargar todos los bolsos
    if (esAdmin) {
      const data = await sb('contenedores_medicamentos?tipo=eq.bolso&select=*', {}, usuario?.token);
      if (data) {
        setBolsos(data);
        setBolsosPermitidos(['Bolso 1', 'Bolso 2', 'Bolso 3']);
        if (data.length > 0 && !bolsoSel) setBolsoSel([...new Set(data.map(b => b.nombre))].sort(porNombre)[0]);
      }
    } else {
      // Si es profesional, obtener eventos donde está asignado
      const eventos = await sb('equipos_evento?estado=eq.activo', {}, usuario?.token);

      let bolsosAsignados = [];
      if (eventos) {
        eventos.forEach(evento => {
          // Verificar si el usuario está en alguna lista de profesionales
          const estaAsignado =
            (evento.medicos || []).includes(usuario.id) ||
            (evento.enfermeros || []).includes(usuario.id) ||
            (evento.paramedicos || []).includes(usuario.id);

          if (estaAsignado && evento.bolsos_asignados) {
            bolsosAsignados = [...bolsosAsignados, ...evento.bolsos_asignados];
          }
        });
      }

      // Eliminar duplicados
      bolsosAsignados = [...new Set(bolsosAsignados)];
      setBolsosPermitidos(bolsosAsignados);

      // Cargar solo los bolsos asignados
      if (bolsosAsignados.length > 0) {
        const data = await sb('contenedores_medicamentos?tipo=eq.bolso&select=*', {}, usuario?.token);
        if (data) {
          const bolsosFiltrados = data.filter(b => bolsosAsignados.includes(b.nombre));
          setBolsos(bolsosFiltrados);
          if (bolsosFiltrados.length > 0 && !bolsoSel) setBolsoSel([...new Set(bolsosFiltrados.map(b => b.nombre))].sort(porNombre)[0]);
        }
      }
    }
    setLoading(false);
  };

  useEffect(() => {
    cargarBolsos();
  }, []);

  const bolsoActual = bolsos.filter(b => b.nombre === bolsoSel).sort((a, b) => porNombre(a.nombre_insumo, b.nombre_insumo));
  const medicamentosBolsoActual = bolsoActual;

  const medicamentosCaja = (cajaId) => medicamentosBolsoActual.filter(m => m.cajon === cajaId);
  const conAlerta = (m) => m.stock <= m.minimo || estadoVenc(m.fecha_vencimiento) !== 'ok';
  const alertasCaja = (cajaId) => medicamentosCaja(cajaId).filter(conAlerta).length;
  const alertasBolso = (nombreBolso) => bolsos.filter(b => b.nombre === nombreBolso && conAlerta(b)).length;

  const toggleCaja = (cajaId) => setCajaAbierta(prev => prev === cajaId ? null : cajaId);

  const iniciarEdicion = (medicamento) => {
    setEditando(medicamento.id);
    setFormEdit({ stock: medicamento.stock, minimo: medicamento.minimo });
  };

  const guardarEdicion = async (medicamento) => {
    const data = await sb(
      `contenedores_medicamentos?id=eq.${medicamento.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ stock: formEdit.stock, minimo: formEdit.minimo })
      },
      usuario?.token
    );
    if (data) {
      await cargarBolsos();
      setEditando(null);
      setFormEdit({});
    }
  };

  const cancelarEdicion = () => {
    setEditando(null);
    setFormEdit({});
  };

  const CAJAS_META = [
    { id: "Caja 1 · Inyectables", emoji: "💉", nombre: "Inyectables", color: C.red },
    { id: "Caja 2 · Orales", emoji: "💊", nombre: "Orales", color: C.blue },
    { id: "Caja 3 · Aerosoles", emoji: "🫁", nombre: "Aerosoles", color: C.purple }
  ];

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center', color: C.textMuted }}>Cargando bolsos...</div>;
  }

  if (!esAdmin && bolsosPermitidos.length === 0) {
    return (
      <div style={{ padding: 40, textAlign: 'center' }}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>💊</div>
        <div style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 8 }}>
          No tienes bolsos asignados
        </div>
        <div style={{ fontSize: 14, color: C.textMuted }}>
          Solicita al administrador que te asigne a un evento con un bolso de medicamentos.
        </div>
      </div>
    );
  }

  const bolsosUnicos = [...new Set(bolsos.map(b => b.nombre))].sort(porNombre);

  return (
    <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', height: '100%' }}>
      {/* SIDEBAR - Lista de bolsos */}
      <div style={isMobile
        ? { paddingBottom: 12, borderBottom: `1px solid ${C.border}` }
        : { width: 280, borderRight: `1px solid ${C.border}`, padding: 20, overflowY: 'auto' }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: C.textMuted, marginBottom: 16, textTransform: 'uppercase', letterSpacing: 1 }}>
          Bolsos de Medicamentos
        </div>
        <div style={isMobile ? { display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 } : undefined}>
        {bolsosUnicos.map(nombreBolso => {
          const alertas = alertasBolso(nombreBolso);
          const activo = bolsoSel === nombreBolso;
          return (
            <div
              key={nombreBolso}
              onClick={() => setBolsoSel(nombreBolso)}
              style={{
                padding: '14px 16px',
                borderRadius: 10,
                marginBottom: isMobile ? 0 : 8,
                flexShrink: 0,
                minWidth: isMobile ? 150 : undefined,
                cursor: 'pointer',
                background: activo ? C.accentDim : C.surface2,
                border: `1px solid ${activo ? C.accent : C.border}`,
                transition: 'all 0.15s'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14, color: activo ? C.accent : C.text }}>
                    💊 {nombreBolso}
                  </div>
                  <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>
                    {bolsos.filter(b => b.nombre === nombreBolso).length} medicamentos
                  </div>
                </div>
                {alertas > 0 && (
                  <div style={{
                    background: C.red,
                    color: '#fff',
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '3px 8px',
                    borderRadius: 12
                  }}>
                    {alertas}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        </div>
      </div>

      {/* MAIN - Cajas del bolso seleccionado */}
      <div style={{ flex: 1, minWidth: 0, padding: isMobile ? '16px 0 0' : 32, overflowY: 'auto' }}>
        {bolsoSel ? (
          <>
            <div style={{ marginBottom: 32, display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={S.title}>💊 {bolsoSel}</div>
                <div style={S.subtitle}>{bolsoActual.length} medicamentos en total · 3 cajas</div>
              </div>
              {esAdmin && (
                <button type="button" onClick={() => setRegistrar({})} style={{ ...S.btn('primary'), display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '12px 16px', fontSize: 14, width: isMobile ? '100%' : undefined }}>
                  <ScanLine size={16} /> Escanear caja
                </button>
              )}
            </div>

            {/* Grid de cajas */}
            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginBottom: 24 }}>
              {CAJAS_META.map(caja => {
                const meds = medicamentosCaja(caja.id);
                const alertas = alertasCaja(caja.id);
                const abierta = cajaAbierta === caja.id;

                return (
                  <div
                    key={caja.id}
                    style={{
                      background: C.surface,
                      border: `1px solid ${C.border}`,
                      borderLeft: `3px solid ${caja.color}`,
                      borderRadius: 12,
                      overflow: 'hidden',
                      transition: 'all 0.2s'
                    }}
                  >
                    {/* Header de la caja */}
                    <div
                      onClick={() => toggleCaja(caja.id)}
                      style={{
                        padding: '18px 20px',
                        cursor: 'pointer',
                        background: abierta ? C.surface2 : 'transparent',
                        borderBottom: abierta ? `1px solid ${C.border}` : 'none'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: 24, marginBottom: 4 }}>{caja.emoji}</div>
                          <div style={{ fontSize: 14, fontWeight: 700, color: caja.color }}>
                            {caja.nombre}
                          </div>
                          <div style={{ fontSize: 12, color: C.textMuted, marginTop: 4 }}>
                            {meds.length} items
                          </div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                          {alertas > 0 ? (
                            <div style={{
                              background: C.redDim,
                              color: C.red,
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '4px 10px',
                              borderRadius: 8,
                              marginBottom: 8
                            }}>
                              ⚠️ {alertas} alertas
                            </div>
                          ) : (
                            <div style={{
                              background: C.greenDim,
                              color: C.green,
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '4px 10px',
                              borderRadius: 8,
                              marginBottom: 8
                            }}>
                              ✓ OK
                            </div>
                          )}
                          <div style={{ fontSize: 20, color: C.textMuted }}>
                            {abierta ? '▼' : '▶'}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Contenido de la caja (medicamentos) */}
                    {abierta && (
                      <div style={{ padding: isMobile ? 12 : 20, overflowX: 'auto' }}>
                        <table style={{ width: '100%', fontSize: 13 }}>
                          <thead>
                            <tr>
                              <th style={{ ...S.th, textAlign: 'left' }}>Medicamento</th>
                              <th style={{ ...S.th, textAlign: 'center' }}>Stock</th>
                              <th style={{ ...S.th, textAlign: 'center' }}>Mín</th>
                              <th style={{ ...S.th, textAlign: 'center' }}>Vence</th>
                              <th style={{ ...S.th, textAlign: 'center' }}>Acciones</th>
                            </tr>
                          </thead>
                          <tbody>
                            {meds.map(med => {
                              const bajo = med.stock <= med.minimo;
                              const editandoEste = editando === med.id;

                              return (
                                <tr key={med.id}>
                                  <td style={{ padding: '10px', fontSize: 13, fontWeight: 600 }}>
                                    {med.nombre_insumo || "Sin nombre"}
                                  </td>
                                  <td style={{ padding: '10px', textAlign: 'center' }}>
                                    {editandoEste ? (
                                      <input
                                        type="number"
                                        value={formEdit.stock}
                                        onChange={e => setFormEdit(f => ({ ...f, stock: parseInt(e.target.value) }))}
                                        style={{ ...S.input, width: 60, padding: '4px 8px', textAlign: 'center' }}
                                      />
                                    ) : (
                                      <span style={{ color: bajo ? C.red : C.text, fontWeight: bajo ? 700 : 400 }}>
                                        {med.stock} {med.unidad}
                                      </span>
                                    )}
                                  </td>
                                  <td style={{ padding: '10px', textAlign: 'center' }}>
                                    {editandoEste ? (
                                      <input
                                        type="number"
                                        value={formEdit.minimo}
                                        onChange={e => setFormEdit(f => ({ ...f, minimo: parseInt(e.target.value) }))}
                                        style={{ ...S.input, width: 60, padding: '4px 8px', textAlign: 'center' }}
                                      />
                                    ) : (
                                      <span style={{ color: C.textMuted }}>{med.minimo}</span>
                                    )}
                                  </td>
                                  <td style={{ padding: '10px', textAlign: 'center', fontSize: 12 }}>
                                    {med.fecha_vencimiento ? (
                                      <span style={{ color: estadoVenc(med.fecha_vencimiento) === 'vencido' ? C.red : estadoVenc(med.fecha_vencimiento) === 'proximo' ? C.yellow : C.text, fontWeight: estadoVenc(med.fecha_vencimiento) === 'ok' ? 400 : 700 }}>
                                        {fechaCl(med.fecha_vencimiento)}
                                        {estadoVenc(med.fecha_vencimiento) === 'vencido' && ' · vencido'}
                                        {estadoVenc(med.fecha_vencimiento) === 'proximo' && ` · ${diasHastaVenc(med.fecha_vencimiento)} días`}
                                      </span>
                                    ) : (
                                      <span style={{ color: C.textFaint }}>Sin fecha</span>
                                    )}
                                  </td>
                                  <td style={{ padding: '10px', textAlign: 'center' }}>
                                    {editandoEste ? (
                                      <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                                        <button onClick={() => guardarEdicion(med)} style={{ ...S.btn('primary'), padding: '4px 12px', fontSize: 12 }}>
                                          Guardar
                                        </button>
                                        <button onClick={cancelarEdicion} style={{ ...S.btn('ghost'), padding: '4px 12px', fontSize: 12 }}>
                                          Cancelar
                                        </button>
                                      </div>
                                    ) : (
                                      <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
                                        <button onClick={() => iniciarEdicion(med)} style={{ ...S.btn('ghost'), padding: '4px 12px', fontSize: 12 }}>
                                          Editar
                                        </button>
                                        <button onClick={() => setVerLotes(med)} aria-label={`Lotes de ${med.nombre_insumo}`} style={{ ...S.btn('ghost'), padding: '4px 12px', fontSize: 12 }}>
                                          Lotes
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
          <div style={{ textAlign: 'center', padding: 60, color: C.textMuted }}>
            Selecciona un bolso para ver su contenido
          </div>
        )}
      </div>
      {registrar && esAdmin && (
        <ModalRegistrarLote
          items={registrar.insumo ? [registrar.insumo] : bolsoActual}
          insumoInicial={registrar.insumo}
          titulo={registrar.insumo ? `${bolsoSel} · ${registrar.insumo.nombre_insumo}` : bolsoSel}
          usuario={usuario}
          onGuardado={cargarBolsos}
          onCerrar={() => setRegistrar(null)}
        />
      )}
      {verLotes && !registrar && (
        <ModalLotesInsumo
          insumo={verLotes}
          usuario={usuario}
          puedeEditar={esAdmin}
          onCambio={cargarBolsos}
          onAgregar={() => setRegistrar({ insumo: verLotes })}
          onCerrar={() => setVerLotes(null)}
        />
      )}
    </div>
  );
}
