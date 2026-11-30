/**
 * Vraća adresu samo ako je običan http(s) link, inače undefined. Vanjske poveznice iz podataka
 * (izvor modela, autor fotografije) tako nikad ne mogu postati javascript: ili data: adresa.
 */
export function safeHttpUrl(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}
