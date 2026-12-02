# Server pentru istoric (opțional)

Fișierele de aici NU rulează pe GitHub Pages. Se urcă pe hostingul tău PHP/MySQL (ex. lângă aplicația de vânzări).

1. Rulează `schema.sql` în phpMyAdmin (creează tabelul `phone_tests`).
2. Copiază `config.sample.php` ca `config.php` și completează datele bazei + o cheie API lungă.
3. Urcă `phonetest.php` + `config.php` într-un folder, ex. `https://vanzari.team-mobile.ro/phonetest/`.
4. În `core.js` din pagina de test pune: `server: 'https://vanzari.team-mobile.ro/phonetest/phonetest.php'`.

Apare butonul „☁ Salvează pe server”, iar în modul tehnician „🕘 Istoric IMEI” (cere cheia API o singură dată).
