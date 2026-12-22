/* Carros clínicos: insumos ordenados, textos con "insumos" y botón de escanear solo para admin.
   La base se simula; no se toca ningún dato real. */
import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { VistaCarrosClinicosDB } from "./VistaCarrosClinicosDB";

const mockSb = jest.fn();
jest.mock("../../config/supabase", () => ({ sb: (...args) => mockSb(...args) }));
jest.mock("../ui/use-toast", () => ({ toast: () => {} }));

const filas = [
  { id: "c1", nombre: "Carro 10", nombre_insumo: "Gasa", cajon: "Cajón 1", stock: 5, minimo: 2, unidad: "unid." },
  { id: "c2", nombre: "Carro 2", nombre_insumo: "Suero fisiológico", cajon: "Cajón 1", stock: 5, minimo: 2, unidad: "unid." },
  { id: "c3", nombre: "Carro 2", nombre_insumo: "Apósito", cajon: "Cajón 1", stock: 5, minimo: 2, unidad: "unid." },
  { id: "c4", nombre: "Carro 2", nombre_insumo: "Cánula 14", cajon: "Cajón 1", stock: 5, minimo: 2, unidad: "unid." },
];

beforeEach(() => mockSb.mockReset());

test("admin: carros en orden natural, insumos por nombre, textos con 'insumos' y botón Escanear caja", async () => {
  mockSb.mockResolvedValue(filas);
  render(<VistaCarrosClinicosDB usuario={{ id: "a", rol: "admin", token: "t" }} />);
  // El primero en orden natural es Carro 2 (no Carro 10)
  await waitFor(() => expect(screen.getByRole("heading", { name: "Carro 2" })).toBeTruthy());
  expect(screen.getByText("3 insumos en total · 5 cajones")).toBeTruthy();
  expect(screen.queryByText(/meds\./)).toBeNull();
  expect(screen.getByText("Escanear caja")).toBeTruthy();
  fireEvent.click(screen.getAllByText("Cajón 1")[0]);
  const nombres = screen.getAllByText(/Apósito|Cánula 14|Suero fisiológico/).map(n => n.textContent);
  expect(nombres).toEqual(["Apósito", "Cánula 14", "Suero fisiológico"]);
});

test("no admin: no ve Escanear caja", async () => {
  mockSb.mockImplementation(async (ep) => {
    if (String(ep).startsWith("equipos_evento")) return [{ estado: "activo", enfermeros: ["e"], carros_asignados: ["Carro 2"] }];
    return filas;
  });
  render(<VistaCarrosClinicosDB usuario={{ id: "e", rol: "profesional", profesion: "Enfermero/a", token: "t" }} />);
  await waitFor(() => expect(screen.getByRole("heading", { name: "Carro 2" })).toBeTruthy());
  expect(screen.queryByText("Escanear caja")).toBeNull();
});
