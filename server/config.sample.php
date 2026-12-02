<?php
// Copiază ca config.php și completează. NU urca config.php pe GitHub.
return [
  'db_host' => 'localhost',
  'db_name' => 'NUME_BAZA',
  'db_user' => 'UTILIZATOR',
  'db_pass' => 'PAROLA',
  // cheie lungă, aleatoare: tehnicianul o introduce o singură dată în modul tehnician (Istoric IMEI)
  'api_key' => 'SCHIMBA-MA-cu-o-cheie-lunga-aleatoare',
  // de unde are voie pagina de test să trimită rapoarte
  'origins' => ['https://v3ng3ance.github.io', 'https://team-mobile.ro'],
  // limită anti-spam: câte rapoarte pe oră de pe același IP
  'max_per_hour' => 30,
];
