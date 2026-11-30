// Pravila za proxy prema HŽPP-u: dopuštaju se samo poznati parametri s oblikom koji HŽPP stvarno prima,
// a odgovor se prosljeđuje samo ako je JSON. Tako proxy ne može poslužiti tuđi HTML s našeg origina
// niti propustiti proizvoljnu vrijednost u zaglavlje prema HŽPP-u.

const patterns = {
  lang: /^[a-z]{2}$/,
  deviceType: /^[A-Z]{1,12}$/,
  clientUICOperatorCode: /^\d{1,6}$/,
  from: /^\d{1,10}$/,
  to: /^\d{1,10}$/,
  startTime: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/,
  trainClass: /^\d{1,2}$/,
  benefit: /^\d{1,2}$/,
  countForBenefit: /^\d{1,2}$/,
  transportChanges: /^[A-Z_]{1,20}$/
};

export const hzppQueryKeys = Object.keys(patterns);
export const maxHzppResponseBytes = 5 * 1024 * 1024;

/**
 * Vraća `{ query }` s provjerenim parametrima ili `{ error }` ako neki poslani parametar nije valjan.
 * Nepoznati parametri se ignoriraju, a ponovljeni (polja) odbijaju.
 */
export function buildHzppQuery(raw, endpoint) {
  const query = new URLSearchParams();
  for (const [key, pattern] of Object.entries(patterns)) {
    const value = raw?.[key];
    if (value === undefined) continue;
    if (typeof value !== 'string' || !pattern.test(value)) return { error: `Neispravan parametar ${key}.` };
    query.set(key, value);
  }
  if (endpoint.includes('busInfo') && (!query.has('from') || !query.has('to') || !query.has('startTime'))) {
    return { error: 'Neispravan zahtjev za polaske.' };
  }
  return { query };
}

/** Status i tijelo koje smijemo vratiti klijentu; sve što nije JSON postaje generička greška. */
export function hzppReply(status, contentType, contents) {
  const isJson = /^application\/(?:[\w.+-]+\+)?json\b/i.test(contentType || '');
  if (!isJson || contents.length > maxHzppResponseBytes) {
    return { status: status >= 400 && status < 500 ? 400 : 502, json: { error: 'HŽPP je vratio neispravan odgovor.' } };
  }
  return { status: status >= 500 ? 502 : status, body: contents };
}
