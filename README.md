# Fish Feeder

Projet open source de nourrisseur automatique pour poissons base sur `ESP32`.

Le depot contient trois parties :

- `mobile/` : application mobile `Expo / React Native`
- `firmware/` : firmware `ESP32` avec `PlatformIO`
- `homeassistant/` : future integration `Home Assistant`

## Structure

```text
fish-feeder/
  mobile/
  firmware/
  homeassistant/
  docs/
```

## Demarrage rapide

### Application mobile

```powershell
cd mobile
npm install
npx expo start --dev-client
```

### Firmware ESP32

```powershell
cd firmware
platformio run
platformio run --target upload
```

## Etat du projet

- App mobile : fonctionnelle
- Firmware ESP32 : fonctionnel
- Home Assistant : a demarrer

## Publication GitHub

Ce depot est pense comme un monorepo :

- un seul projet
- une seule doc
- un seul endroit pour les issues et les releases

