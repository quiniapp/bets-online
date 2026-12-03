import { casinoReportFilename, dateStamp } from 'helper';

describe('casinoReportFilename', () => {
  // 02:30 UTC del 3/12 todavía es 2/12 en Buenos Aires (UTC-3)
  const issuedAt = new Date('2026-12-03T02:30:00Z');

  it('agrega el prefijo casino- y la fecha de emisión al final', () => {
    expect(casinoReportFilename('liquidacion-demo_cajero_norte', 'pdf', issuedAt, 'America/Argentina/Buenos_Aires'))
      .toBe('casino-liquidacion-demo_cajero_norte-emitido-2026-12-02.pdf');
  });

  it('mantiene la fecha del período y suma la de emisión', () => {
    expect(casinoReportFilename('parte-diario-2026-11-26', 'pdf', issuedAt, 'America/Argentina/Buenos_Aires'))
      .toBe('casino-parte-diario-2026-11-26-emitido-2026-12-02.pdf');
  });

  it('usa la fecha del huso horario pedido, no la de UTC', () => {
    expect(dateStamp(issuedAt, 'America/Argentina/Buenos_Aires')).toBe('2026-12-02');
    expect(dateStamp(issuedAt, 'UTC')).toBe('2026-12-03');
  });
});
