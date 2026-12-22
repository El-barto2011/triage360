/* Registrar caja/lote: el código escrito o escaneado llena los campos y se guarda
   con una sola llamada. La base y la cámara se simulan; no se toca ningún dato real. */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ModalRegistrarLote, ModalLotesInsumo } from "./RegistrarLote";
import { VistaBolsosMedicamentos } from "./VistaBolsosMedicamentos";

const GS = String.fromCharCode(29);
const GTIN = "09506000134352";

const mockSb = jest.fn();
jest.mock("../../config/supabase", () => ({ sb: (...args) => mockSb(...args) }));
const mockToast = jest.fn();
jest.mock("../ui/use-toast", () => ({ toast: (...a) => mockToast(...a) }));
jest.mock("../ui/confirm", () => ({ confirmDialog: async () => true }));
// La cámara real no existe en las pruebas: el escáner simulado "lee" un código al abrirse.
jest.mock("./EscanerCamara", () => ({
  EscanerCamara: ({ onDetectado }) => {
    const React = require("react");
    React.useEffect(() => { onDetectado(`01${"09506000134352"}17280630` + `10LOTE7`); }, [onDetectado]);
    return <div>cámara simulada</div>;
  },
}));

const items = [
  { id: "c1", nombre_insumo: "Ondansetrón 4mg", cajon: "Caja 1 · Inyectables", unidad: "amp.", stock: 2, minimo: 2 },
  { id: "c2", nombre_insumo: "Paracetamol 500mg", cajon: "Caja 2 · Orales", unidad: "comp.", stock: 20, minimo: 10 },
];
const usuario = { id: "u-1", rol: "admin", token: "t" };

beforeEach(() => {
  mockSb.mockReset();
  mockToast.mockReset();
});

test("código escrito con GTIN conocido elige el insumo y llena lote y vencimiento", async () => {
  mockSb.mockImplementation(async (ep, opts = {}) => {
    if (String(ep).startsWith("catalogo_gtin")) return [{ nombre_insumo: "Paracetamol 500mg" }];
    if (ep === "rpc/fn_registrar_lote") return { lote_id: "l1", stock: 30 };
    return [];
  });
  const onGuardado = jest.fn();
  render(<ModalRegistrarLote items={items} titulo="Bolso 1" usuario={usuario} onGuardado={onGuardado} onCerrar={() => {}} />);

  fireEvent.change(screen.getByLabelText("Código de la caja escrito a mano"), { target: { value: `01${GTIN}10AB12${GS}17271231` } });
  fireEvent.click(screen.getByText("Leer"));

  await waitFor(() => expect(screen.getByLabelText("Insumo").value).toBe("c2"));
  expect(screen.getByLabelText("Lote").value).toBe("AB12");
  expect(screen.getByLabelText("Vencimiento").value).toBe("2027-12-31");
  expect(screen.getByRole("status").textContent).toMatch(/lote AB12, vence 31-12-2027/);

  fireEvent.change(screen.getByLabelText("Unidades en la caja"), { target: { value: "10" } });
  fireEvent.click(screen.getByText("Guardar caja"));

  await waitFor(() => expect(onGuardado).toHaveBeenCalled());
  const llamada = mockSb.mock.calls.find(c => c[0] === "rpc/fn_registrar_lote");
  const body = JSON.parse(llamada[1].body);
  expect(body).toMatchObject({
    p_contenedor_id: "c2", p_gtin: GTIN, p_lote: "AB12", p_vencimiento: "2027-12-31",
    p_cantidad: 10, p_sumar_stock: true, p_origen: "escaneo",
  });
  expect(body.p_client_uuid).toBeTruthy();
  // Queda en blanco para la siguiente caja
  expect(screen.getByLabelText("Lote").value).toBe("");
});

test("GTIN nuevo pide elegir el insumo y avisa que la próxima vez se llena solo", async () => {
  mockSb.mockResolvedValue([]);
  render(<ModalRegistrarLote items={items} titulo="Carro 1" usuario={usuario} onCerrar={() => {}} />);
  fireEvent.click(screen.getByText("Escanear código de la caja"));
  await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/primera vez/));
  expect(screen.getByLabelText("Insumo").value).toBe("");
  expect(screen.getByLabelText("Lote").value).toBe("LOTE7");
  expect(screen.getByLabelText("Vencimiento").value).toBe("2028-06-30");
});

test("sin código: registro manual por caja; sin insumo no guarda", async () => {
  mockSb.mockResolvedValue({ lote_id: "x" });
  render(<ModalRegistrarLote items={items} titulo="Carro 1" usuario={usuario} onCerrar={() => {}} />);
  fireEvent.click(screen.getByText("Guardar caja"));
  expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Falta información" }));
  expect(mockSb).not.toHaveBeenCalled();

  fireEvent.change(screen.getByLabelText("Insumo"), { target: { value: "c1" } });
  fireEvent.change(screen.getByLabelText("Vencimiento"), { target: { value: "2027-03-01" } });
  fireEvent.change(screen.getByLabelText("Unidades en la caja"), { target: { value: "5" } });
  fireEvent.click(screen.getByLabelText("Sumar al stock", { exact: false }));
  fireEvent.click(screen.getByText("Guardar caja"));
  await waitFor(() => expect(mockSb).toHaveBeenCalled());
  const body = JSON.parse(mockSb.mock.calls[0][1].body);
  expect(body).toMatchObject({ p_contenedor_id: "c1", p_cantidad: 5, p_sumar_stock: false, p_origen: "manual", p_gtin: null });
});

test("código de barras sin lote ni vencimiento lo explica", async () => {
  mockSb.mockResolvedValue([]);
  render(<ModalRegistrarLote items={items} titulo="Carro 1" usuario={usuario} onCerrar={() => {}} />);
  fireEvent.change(screen.getByLabelText("Código de la caja escrito a mano"), { target: { value: "9506000134352" } });
  fireEvent.click(screen.getByText("Leer"));
  await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/no trae lote ni vencimiento/));
});

test("lista de lotes y quitar una caja", async () => {
  mockSb.mockImplementation(async (ep, opts = {}) => {
    if (opts.method === "PATCH") return [{ id: "l1" }];
    return [{ id: "l1", lote: "A1", fecha_vencimiento: "2027-05-31", cantidad: 10, origen: "escaneo" }];
  });
  const onCambio = jest.fn();
  render(<ModalLotesInsumo insumo={items[0]} usuario={usuario} puedeEditar onCambio={onCambio} onAgregar={() => {}} onCerrar={() => {}} />);
  await waitFor(() => expect(screen.getByText("Vence 31-05-2027")).toBeTruthy());
  expect(screen.getByText(/Lote A1 · 10 amp\. · escaneado/)).toBeTruthy();
  fireEvent.click(screen.getByText("Quitar"));
  await waitFor(() => expect(onCambio).toHaveBeenCalled());
  const patch = mockSb.mock.calls.find(c => c[1]?.method === "PATCH");
  expect(patch[0]).toBe("lotes_contenedor?id=eq.l1");
  expect(JSON.parse(patch[1].body).deleted_at).toBeTruthy();
});

test("la pantalla de bolsos muestra el vencimiento y el botón Escanear caja", async () => {
  mockSb.mockImplementation(async (ep) => {
    if (String(ep).startsWith("contenedores_medicamentos")) {
      return [
        { id: "b1", nombre: "Bolso 1", nombre_insumo: "Ondansetrón 4mg", cajon: "Caja 1 · Inyectables", stock: 3, minimo: 2, unidad: "amp.", fecha_vencimiento: "2020-01-31" },
        { id: "b2", nombre: "Bolso 1", nombre_insumo: "Paracetamol 500mg", cajon: "Caja 2 · Orales", stock: 20, minimo: 10, unidad: "comp.", fecha_vencimiento: null },
      ];
    }
    return [];
  });
  render(<VistaBolsosMedicamentos usuario={usuario} />);
  await waitFor(() => expect(screen.getByText("Escanear caja")).toBeTruthy());
  expect(screen.getByText("2 medicamentos")).toBeTruthy();
  fireEvent.click(screen.getByText("Inyectables"));
  expect(screen.getByText(/31-01-2020 · vencido/)).toBeTruthy();
  fireEvent.click(screen.getByText("Escanear caja"));
  expect(screen.getByRole("dialog", { name: "Registrar caja o lote" })).toBeTruthy();
});

test("un médico o cualquier perfil que no sea administrador no ve Escanear caja ni puede quitar lotes", async () => {
  mockSb.mockImplementation(async (ep) => {
    if (String(ep).startsWith("equipos_evento")) return [{ estado: "activo", medicos: ["m-1"], bolsos_asignados: ["Bolso 1"] }];
    if (String(ep).startsWith("contenedores_medicamentos")) {
      return [{ id: "b1", nombre: "Bolso 1", nombre_insumo: "Ondansetrón 4mg", cajon: "Caja 1 · Inyectables", stock: 3, minimo: 2, unidad: "amp.", fecha_vencimiento: "2027-01-31" }];
    }
    if (String(ep).startsWith("lotes_contenedor")) return [{ id: "l1", lote: "A1", fecha_vencimiento: "2027-01-31", cantidad: 3, origen: "escaneo" }];
    return [];
  });
  render(<VistaBolsosMedicamentos usuario={{ id: "m-1", rol: "profesional", profesion: "Médico", token: "t" }} />);
  await waitFor(() => expect(screen.getByText("1 medicamentos")).toBeTruthy());
  expect(screen.queryByText("Escanear caja")).toBeNull();
  fireEvent.click(screen.getByText("Inyectables"));
  fireEvent.click(screen.getByLabelText("Lotes de Ondansetrón 4mg"));
  await waitFor(() => expect(screen.getByText("Vence 31-01-2027")).toBeTruthy());
  expect(screen.queryByText("Quitar")).toBeNull();
  expect(screen.queryByText("+ Registrar caja")).toBeNull();
});

test("bolsos: medicamentos ordenados por nombre y bolsos en orden natural", async () => {
  mockSb.mockImplementation(async (ep) => {
    if (String(ep).startsWith("contenedores_medicamentos")) {
      return [
        { id: "x1", nombre: "Bolso 10", nombre_insumo: "Zinc", cajon: "Caja 2 · Orales", stock: 3, minimo: 1, unidad: "comp." },
        { id: "x2", nombre: "Bolso 2", nombre_insumo: "Paracetamol 500mg", cajon: "Caja 2 · Orales", stock: 3, minimo: 1, unidad: "comp." },
        { id: "x3", nombre: "Bolso 2", nombre_insumo: "Ibuprofeno 600mg", cajon: "Caja 2 · Orales", stock: 3, minimo: 1, unidad: "comp." },
      ];
    }
    return [];
  });
  render(<VistaBolsosMedicamentos usuario={usuario} />);
  await waitFor(() => expect(screen.getAllByText(/💊 Bolso 2/).length).toBeGreaterThan(0));
  const nombres = screen.getAllByText(/💊 Bolso \d+/).map(n => n.textContent.trim());
  expect(nombres.indexOf("💊 Bolso 2")).toBeLessThan(nombres.indexOf("💊 Bolso 10"));
  fireEvent.click(screen.getByText("Orales"));
  const filas = screen.getAllByText(/Ibuprofeno|Paracetamol/).map(n => n.textContent);
  expect(filas[0]).toMatch(/Ibuprofeno/);
});
