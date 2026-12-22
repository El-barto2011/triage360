import { render, screen, fireEvent } from "@testing-library/react";
import { useState } from "react";
import { CampoConsentimiento, CONSENTIMIENTO_INICIAL } from "./CamposAtencion";

jest.mock("qrcode", () => ({ toDataURL: jest.fn(async () => "data:image/png;base64,QR") }));

function Envoltorio() {
  const [c, setC] = useState(CONSENTIMIENTO_INICIAL);
  return <CampoConsentimiento value={c} onChange={setC} />;
}

test("el aviso se mantiene hasta marcar el consentimiento y cambia a firma en procedimientos", () => {
  render(<Envoltorio />);
  expect(screen.getByRole("alert")).toHaveTextContent("Pregúntale al paciente");
  fireEvent.click(screen.getByRole("checkbox", { name: /aceptó verbalmente/ }));
  expect(screen.getByText("Consentimiento registrado")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Procedimiento con firma" }));
  expect(screen.getByRole("alert")).toHaveTextContent("necesita la firma");
  expect(screen.getByRole("button", { name: /celular del paciente/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Urgencia, sin consentimiento" }));
  expect(screen.getByText("Consentimiento registrado")).toBeInTheDocument();
});
