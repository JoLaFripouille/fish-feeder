# Firmware

Firmware `ESP32` pour le nourrisseur automatique.

Fonctions principales :

- provisioning `BLE`
- connexion `Wi-Fi`
- API HTTP locale
- horaires sauvegardes en memoire
- synchronisation de l'heure par `NTP`
- execution autonome des repas

## Build

```powershell
platformio run
```

## Flash

```powershell
platformio run --target upload
```

