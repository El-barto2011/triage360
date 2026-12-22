/* El aviso inferior muestra los registros "con error" y permite descargarlos o reintentarlos. */
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { OfflineBanner } from "./OfflineBanner";

let notificar;
jest.mock("../../config/offlineQueue", () => ({
  subscribe: (cb) => { notificar = cb; cb(0, 0); return () => {}; },
}));
const mockReintentar = jest.fn(async () => ({ enviados: 0, pendientes: 0 }));
const mockExportar = jest.fn(async () => '{"registros":[]}');
jest.mock("../../config/supabase", () => ({
  flushOfflineQueue: jest.fn(async () => ({})),
  reintentarConError: (...a) => mockReintentar(...a),
  exportarPendientes: (...a) => mockExportar(...a),
}));

beforeEach(() => {
  mockReintentar.mockClear(); mockExportar.mockClear();
  global.URL.createObjectURL = jest.fn(() => "blob:x");
  global.URL.revokeObjectURL = jest.fn();
  jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});   // jsdom no navega
});
afterEach(() => jest.restoreAllMocks());

test("sin pendientes y con red no muestra nada", () => {
  const { container } = render(<OfflineBanner />);
  expect(container).toBeEmptyDOMElement();
});

test("separa los pendientes normales de los que tienen error", async () => {
  render(<OfflineBanner />);
  act(() => notificar(3, 1));
  expect(await screen.findByText(/2 registro\(s\) sin sincronizar/)).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent("1 con error");
});

test("Descargar entrega la copia de los registros con error y Reintentar vuelve a enviarlos", async () => {
  render(<OfflineBanner />);
  act(() => notificar(1, 1));
  fireEvent.click(await screen.findByRole("button", { name: /Descargar/ }));
  await waitFor(() => expect(mockExportar).toHaveBeenCalledWith({ soloConError: true }));
  expect(global.URL.createObjectURL).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /Reintentar/ }));
  await waitFor(() => expect(mockReintentar).toHaveBeenCalled());
});
