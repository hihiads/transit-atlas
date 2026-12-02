// Ekran radova provjerava je li stranica opet otvorena i tada učitava pravu aplikaciju.
(function () {
  async function reopenWhenReady() {
    try {
      const response = await fetch('/api/transit-status', { cache: 'no-store' });
      if (response.ok && (await response.json()).siteClosed === false) window.location.reload();
    } catch {
      // Nema mreže ili servera: ostaje ekran radova, pokušat ćemo ponovo
    }
  }
  window.setInterval(reopenWhenReady, 30000);
})();
