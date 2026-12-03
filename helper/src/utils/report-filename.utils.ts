/**
 * Calendar date (YYYY-MM-DD) of `date` in `timeZone`; the runtime's zone when
 * omitted (the browser's, in the frontends).
 */
export function dateStamp(date: Date = new Date(), timeZone?: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/**
 * Name of a downloaded casino report: `casino-<name>-emitido-<YYYY-MM-DD>.<ext>`,
 * where the date is when the file was generated (not the period it covers).
 * Shared by the API (Content-Disposition) and the backoffice (link.download)
 * so both agree.
 */
export function casinoReportFilename(
  name: string,
  ext: 'pdf' | 'zip' = 'pdf',
  issuedAt: Date = new Date(),
  timeZone?: string
): string {
  return `casino-${name}-emitido-${dateStamp(issuedAt, timeZone)}.${ext}`;
}
