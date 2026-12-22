import { render, screen } from "@testing-library/react";
import { HistorialResumen } from "./HistorialResumen";

test("muestra alergias arriba y las atenciones anteriores", () => {
  render(<HistorialResumen ficha={{ alergias: "AINES" }} items={[{ id: 1, area: "Kinesiología", fecha_atencion: "2026-09-14", evento: "Otro evento", motivo: "Esguince" }]} />);
  expect(screen.getByText("Alergias: AINES")).toBeInTheDocument();
  expect(screen.getByText("Atenciones anteriores (1)")).toBeInTheDocument();
  expect(screen.getByText("Kinesiología · 14-09-2026")).toBeInTheDocument();
});

test("sin alergias ni historial no muestra nada", () => {
  const { container } = render(<HistorialResumen items={[]} ficha={null} />);
  expect(container).toBeEmptyDOMElement();
});
