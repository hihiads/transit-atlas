// Ekran radova prikazuje poruku iz admin panela i, kad je stranica opet otvorena, učitava pravu aplikaciju.
(function () {
  const notice = document.getElementById('notice');

  async function refresh() {
    try {
      const response = await fetch('/api/transit-status', { cache: 'no-store' });
      if (!response.ok) return;
      const status = await response.json();
      if (status.siteClosed === false) {
        window.location.reload();
        return;
      }
      notice.textContent = status.message || '';
      notice.hidden = !status.message;
    } catch {
      // Nema mreže ili servera: ostaje ekran radova, pokušat ćemo ponovo
    }
  }

  void refresh();
  window.setInterval(refresh, 30000);
})();
