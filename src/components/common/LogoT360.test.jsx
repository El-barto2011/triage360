import { render, screen } from "@testing-library/react";
import { LogoT360, MarcaT360, COLORES_TRIAJE, FRANJA_TRIAJE, ISOTIPO_URL } from "./LogoT360";

test("el logo usa el archivo oficial del isotipo de la página web", () => {
  render(<LogoT360 size={40} />);
  const img = screen.getByRole("img", { name: "TRIAGE360" });
  expect(img).toHaveAttribute("src", ISOTIPO_URL);
  expect(img).toHaveAttribute("width", "40");
  expect(ISOTIPO_URL).toBe("/img/isotipo-triage360.svg");
});

test("la marca muestra logo, nombre y subtítulo", () => {
  render(<MarcaT360 subtitulo="Gestión clínica" />);
  expect(screen.getByRole("img", { name: "TRIAGE360" })).toBeInTheDocument();
  expect(screen.getByText("Gestión clínica")).toBeInTheDocument();
  expect(screen.getByText("360")).toBeInTheDocument();
});

test("la franja usa los tres colores del isotipo", () => {
  [COLORES_TRIAJE.verde, COLORES_TRIAJE.amarillo, COLORES_TRIAJE.rojo].forEach(c => expect(FRANJA_TRIAJE).toContain(c));
});
