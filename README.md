# Test telefon · Team Mobile

Diagnoză completă a telefonului direct din browser + verificare IMEI.
Link: **https://v3ng3ance.github.io/t/** (telefon) · **https://v3ng3ance.github.io/t/pc.html** (laptop / PC, Windows și Mac) · opțional `?id=NR_FISA` · `?tech` cere PIN-ul de tehnician.

## Ce testează (23 de teste)
- **Ecran & touch:** pixeli/uniformitate (inclusiv mura OLED), rată refresh măsurată (60/90/120 Hz), touch cu frecvență de eșantionare și S Pen, multi-touch
- **Audio:** difuzor (bipuri + baleiaj 80 Hz–16 kHz), stereo stânga/dreapta, test automat difuzor→microfon (SNR pe 7 frecvențe + distorsiune THD), microfon cu înregistrare
- **Camere:** toate lentilele (megapixeli reali, zoom, lanternă), autofocus măsurat, detectare automată praf/pete pe senzor
- **Senzori & conectivitate:** accelerometru/giroscop/busolă, GPS (precizie, timp până la fix), NFC, Bluetooth, viteză internet
- **Sistem:** benchmark CPU/GPU, stres termic (throttling + consum baterie), baterie & încărcare, amprentă/Face ID (WebAuthn), vibrație, verificări manuale

## Funcții
- Nume comerciale din codul de model (lista Google Play certificată, ~13.400 coduri) și deducerea modelului de iPhone
- Detectare clone / specificații false (model necertificat, GPU, RAM, nuclee, rezoluție, stocare, scor CPU)
- Notă A/B/C/D, estimare preț de răscumpărare (deduceri configurabile în `core.js` › `CONFIG.price`)
- Mod client / tehnician (atinge logo-ul de 5 ori, PIN în `CONFIG.techPin`)
- Raport PDF tipăribil, QR, JSON, partajare
- PWA: se instalează ca aplicație și merge offline
- Istoric pe server (opțional): vezi `server/`

## Actualizare listă modele
Lista de modele (în `index.html`, blocul `modelsData`) e generată din [androidtrackers/certified-android-devices](https://github.com/androidtrackers/certified-android-devices) (MIT).
