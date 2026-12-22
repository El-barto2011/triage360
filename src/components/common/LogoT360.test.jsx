import { render, screen } from "@testing-library/react";
import { LogoT360, MarcaT360, COLORES_TRIAJE, FRANJA_TRIAJE } from "./LogoT360";

test("el logo dibuja el anillo verde, amarillo y rojo con la cruz", () => {
  const { container } = render(<LogoT360 size={40} />);
  const svg = screen.getByRole("img", { name: "TRIAGE360" });
  expect(svg).toHaveAttribute("width", "40");
  const trazos = [...container.querySelectorAll("path")].map(p => p.getAttribute("stroke"));
  expect(trazos).toEqual([COLORES_TRIAJE.verde, COLORES_TRIAJE.amarillo, COLORES_TRIAJE.rojo]);
  expect(container.querySelectorAll("rect")).toHaveLength(2);
});

test("la marca muestra logo, nombre y subtítulo", () => {
  render(<MarcaT360 subtitulo="Gestión clínica" />);
  expect(screen.getByRole("img", { name: "TRIAGE360" })).toBeInTheDocument();
  expect(screen.getByText("Gestión clínica")).toBeInTheDocument();
  expect(screen.getByText("360")).toBeInTheDocument();
});

test("la franja usa los tres colores del triaje", () => {
  Object.values(COLORES_TRIAJE).forEach(c => expect(FRANJA_TRIAJE).toContain(c));
});
