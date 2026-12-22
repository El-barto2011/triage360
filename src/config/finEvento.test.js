import { finEvento, debeCerrarse, instanteEnZona } from "./finEvento";

const ev = (o) => ({ estado: "activo", deleted_at: null, fecha_evento: "2026-11-22", fecha_fin: "2026-11-22", hora_inicio: "08:30", hora_fin: "17:30", ...o });

describe("fin del evento en hora de Chile", () => {
  test("verano (UTC-3): 22-nov 17:30 Chile = 20:30 UTC", () => {
    expect(finEvento(ev()).toISOString()).toBe("2026-11-22T20:30:00.000Z");
  });
  test("invierno (UTC-4): 2-may 18:00 Chile = 22:00 UTC", () => {
    expect(finEvento(ev({ fecha_evento: "2026-05-02", fecha_fin: "2026-05-02", hora_fin: "18:00:00" })).toISOString()).toBe("2026-05-02T22:00:00.000Z");
  });
  test("sin hora de término: termina a la medianoche del día siguiente", () => {
    expect(finEvento(ev({ hora_fin: null })).toISOString()).toBe("2026-11-23T03:00:00.000Z");
    expect(finEvento(ev({ hora_inicio: "00:00:00", hora_fin: "00:00:00" })).toISOString()).toBe("2026-11-23T03:00:00.000Z");
  });
  test("evento nocturno 20:00 a 02:00 termina al día siguiente", () => {
    expect(finEvento(ev({ fecha_evento: "2027-01-03", fecha_fin: "2027-01-03", hora_inicio: "20:00", hora_fin: "02:00" })).toISOString()).toBe("2027-01-04T05:00:00.000Z");
  });
  test("varios días: usa fecha_fin", () => {
    expect(finEvento(ev({ fecha_evento: "2027-01-08", fecha_fin: "2027-01-10", hora_fin: "20:00" })).toISOString()).toBe("2027-01-10T23:00:00.000Z");
  });
  test("sin fecha_fin usa fecha_evento", () => {
    expect(finEvento(ev({ fecha_fin: null })).toISOString()).toBe("2026-11-22T20:30:00.000Z");
  });
  test("día del cambio de hora (abril) no se corre", () => {
    expect(instanteEnZona("2026-04-05", "12:00").toISOString()).toBe("2026-04-05T16:00:00.000Z");
  });
});

describe("debeCerrarse", () => {
  test("se cierra 15 minutos después de la hora de término, no antes", () => {
    expect(debeCerrarse(ev(), new Date("2026-11-22T20:44:00Z"))).toBe(false);
    expect(debeCerrarse(ev(), new Date("2026-11-22T20:45:00Z"))).toBe(true);
  });
  test("el caso del Enduro: a las 21:00 de Chile ya estaba vencido (antes cerraba a las 05:05)", () => {
    expect(debeCerrarse(ev(), new Date("2026-11-23T00:00:00Z"))).toBe(true);
  });
  test("no toca eventos cerrados ni borrados", () => {
    const tarde = new Date("2026-12-01T00:00:00Z");
    expect(debeCerrarse(ev({ estado: "cerrado" }), tarde)).toBe(false);
    expect(debeCerrarse(ev({ deleted_at: "2026-11-30" }), tarde)).toBe(false);
  });
  test("un evento de hoy que todavía no termina sigue abierto", () => {
    expect(debeCerrarse(ev(), new Date("2026-11-22T15:00:00Z"))).toBe(false);
  });
});
