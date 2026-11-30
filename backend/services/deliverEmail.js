// Slanje emaila traje stotine milisekundi, a samo se za postojeće račune (reset lozinke) ili nove račune
// (registracija) stvarno događa. Ako bi odgovor čekao slanje, trajanje odgovora otkrivalo bi postoji li račun.
// U produkciji se zato šalje u pozadini; greške se bilježe, a zadatak sam poništava svoje stanje (npr. briše token).

/**
 * @param task asinkrona funkcija koja šalje email i pri grešci vraća stanje u početno
 * @param wait true u razvoju: čekamo ishod (treba nam za lokalne tokene) i greške se propagiraju
 */
export function deliverEmail(task, { wait = false, log = console.error } = {}) {
  const running = Promise.resolve().then(task);
  if (wait) return running;
  running.catch(error => log('Email delivery failed:', error?.name));
  return Promise.resolve(undefined);
}
