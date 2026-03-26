import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { Buffer } from 'buffer';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  PermissionsAndroid,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar as NativeStatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BleManager, Device, State } from 'react-native-ble-plx';
import Svg, { Path } from 'react-native-svg';

type Language = 'fr' | 'en' | 'th';
type ConnectionState = 'idle' | 'checking' | 'connected' | 'error';
type DeviceConnectionSnapshot = 'unknown' | 'checking' | 'connected' | 'error';
type WifiFillState = 'idle' | 'loading' | 'success' | 'error';
type QrFillState = 'idle' | 'success' | 'error';
type ProfileSaveState = 'idle' | 'saving';
type OptionsSaveState = 'idle' | 'saving';
type RecoverySaveState = 'idle' | 'saving';
type ScreenState = 'main' | 'options';
type AddDeviceTab = 'new' | 'recovery';
type NoticeTone = 'success' | 'error' | 'info';

type ScheduleItem = {
  id: string;
  time: string;
  enabled: boolean;
  turns: string;
};

type FeedingDevice = {
  id: string;
  name: string;
  host: string;
  apiKey: string;
  timezoneLabel: string;
  timezoneTz: string;
  schedules: ScheduleItem[];
};

type DeviceDraft = {
  name: string;
  host: string;
  apiKey: string;
  timezoneLabel: string;
  timezoneTz: string;
  wifiSsid: string;
  wifiPassword: string;
};

type DeviceOptionsDraft = {
  name: string;
  host: string;
  authApiKey: string;
  apiKey: string;
  timezoneLabel: string;
  timezoneTz: string;
};

type BleDeviceInfo = {
  deviceId?: string;
  deviceName?: string;
  hostname?: string;
  apSsid?: string;
  apiKey?: string;
  timeZoneLabel?: string;
  timeZoneTz?: string;
  wifiConfigured?: boolean;
  wifiSsid?: string;
};

type BleWifiStatus = {
  wifiConfigured?: boolean;
  stationConnected?: boolean;
  wifiSsid?: string;
  staIp?: string;
  hostname?: string;
  deviceName?: string;
};

type TimezoneConfig = {
  label: string;
  tz: string;
};

type ScannedBleDevice = {
  id: string;
  name: string;
  rssi: number | null;
  device: Device;
};

type ParsedQrPayload = {
  name?: string;
  host?: string;
  apiKey?: string;
  wifiSsid?: string;
  wifiPassword?: string;
};

type NetworkDeviceInfo = {
  deviceId?: string;
  deviceName?: string;
  hostname?: string;
  apiKey?: string;
  apiKeyRequired?: boolean;
  recoveryMode?: boolean;
  wifiConfigured?: boolean;
  wifiSsid?: string;
  timeZoneLabel?: string;
  timeZoneTz?: string;
};

type DiscoveredNetworkDevice = {
  id: string;
  name: string;
  host: string;
  detectedIp: string;
  apiKey: string;
  hostname?: string;
  recoveryMode: boolean;
  wifiSsid?: string;
  timeZoneLabel?: string;
  timeZoneTz?: string;
};

type NoticeState = {
  title: string;
  message: string;
  tone: NoticeTone;
};

const STORAGE_KEY = 'fish-feeder-devices-v3';
const BLE_SERVICE_UUID = '6f3c0001-1c59-4c53-98c9-0b7a0f3b1000';
const BLE_DEVICE_INFO_UUID = '6f3c0002-1c59-4c53-98c9-0b7a0f3b1000';
const BLE_WIFI_SSID_UUID = '6f3c0003-1c59-4c53-98c9-0b7a0f3b1000';
const BLE_WIFI_PASSWORD_UUID = '6f3c0004-1c59-4c53-98c9-0b7a0f3b1000';
const BLE_DEVICE_NAME_UUID = '6f3c0005-1c59-4c53-98c9-0b7a0f3b1000';
const BLE_WIFI_APPLY_UUID = '6f3c0006-1c59-4c53-98c9-0b7a0f3b1000';
const BLE_WIFI_STATUS_UUID = '6f3c0007-1c59-4c53-98c9-0b7a0f3b1000';
const BLE_API_KEY_UUID = '6f3c0008-1c59-4c53-98c9-0b7a0f3b1000';
const BLE_TIMEZONE_TZ_UUID = '6f3c0009-1c59-4c53-98c9-0b7a0f3b1000';
const BLE_TIMEZONE_LABEL_UUID = '6f3c0010-1c59-4c53-98c9-0b7a0f3b1000';

const TIMEZONE_POSIX_MAP: Record<string, string> = {
  UTC: 'UTC0',
  'Europe/Paris': 'CET-1CEST,M3.5.0/2,M10.5.0/3',
  'Europe/London': 'GMT0BST,M3.5.0/1,M10.5.0/2',
  'Europe/Berlin': 'CET-1CEST,M3.5.0/2,M10.5.0/3',
  'Europe/Madrid': 'CET-1CEST,M3.5.0/2,M10.5.0/3',
  'Europe/Rome': 'CET-1CEST,M3.5.0/2,M10.5.0/3',
  'Europe/Brussels': 'CET-1CEST,M3.5.0/2,M10.5.0/3',
  'America/New_York': 'EST5EDT,M3.2.0/2,M11.1.0/2',
  'America/Chicago': 'CST6CDT,M3.2.0/2,M11.1.0/2',
  'America/Denver': 'MST7MDT,M3.2.0/2,M11.1.0/2',
  'America/Los_Angeles': 'PST8PDT,M3.2.0/2,M11.1.0/2',
  'America/Phoenix': 'MST7',
  'America/Toronto': 'EST5EDT,M3.2.0/2,M11.1.0/2',
  'America/Montreal': 'EST5EDT,M3.2.0/2,M11.1.0/2',
  'Asia/Tokyo': 'JST-9',
  'Asia/Shanghai': 'CST-8',
  'Asia/Hong_Kong': 'HKT-8',
  'Asia/Singapore': 'SGT-8',
  'Australia/Sydney': 'AEST-10AEDT,M10.1.0/2,M4.1.0/3',
};

const defaultSchedules: ScheduleItem[] = [
  { id: 'morning', time: '08:00', enabled: true, turns: '0.50' },
  { id: 'evening', time: '18:30', enabled: true, turns: '0.50' },
];

const text = {
  fr: {
    eyebrow: 'ESP32 Fish Feeder',
    title: 'Gère le nourrissage de tes poissons',
    subtitle:
      'Ajoute tes distributeurs de nourriture et pilote-les depuis un seul écran.',
    language: 'Langue',
    devices: 'Mes appareils',
    addDevice: 'Ajouter un appareil',
    emptyTitle: 'Aucun appareil enregistré',
    emptyText:
      "Commence par ajouter ton premier nourrisseur. Ensuite tu pourras tester la connexion et le nourrir depuis l'application.",
    draftTitle: 'Nouvel appareil',
    addDeviceTabNew: 'Nouveau',
    addDeviceTabRecovery: 'Récupération',
    networkDiscovery: 'Découverte réseau',
    networkDescription:
      "Recherche les nourrisseurs déjà connectés au Wi-Fi de la maison pour les réimporter dans l'application.",
    scanNetwork: 'Rechercher sur le réseau',
    scanningNetwork: 'Recherche réseau en cours...',
    networkIdle: 'Scanne le sous-réseau Wi-Fi actuel du téléphone.',
    networkNoDevices: 'Aucun nourrisseur trouvé sur le réseau local.',
    networkFoundCount: (count: number) =>
      `${count} nourrisseur${count > 1 ? 's' : ''} trouvé${count > 1 ? 's' : ''} sur le réseau.`,
    networkNeedsWifi:
      "Connecte d'abord le téléphone au Wi-Fi de la maison pour lancer la découverte.",
    networkLegacyKey:
      "Appareil trouvé, mais la clé API n'a pas été récupérée. Mets le firmware à jour pour une restauration complète.",
    networkDetectedInfo: 'Appareil trouvé sur le réseau',
    recoveryModeActive: 'Mode récupération actif',
    recoveryModeInactive: 'Mode récupération inactif',
    recoveryModeRequired:
      "Relie GPIO4 au GND sur l'ESP32 pour activer le mode récupération avant d'envoyer la nouvelle clé API.",
    recoveryGuideTitle: 'Récupération guidée',
    recoveryGuideText:
      "Utilise cette procédure si le nourrisseur existe déjà sur le réseau mais que l'application a perdu sa fiche locale.",
    recoveryStep1:
      'Relie temporairement GPIO4 au GND pour activer le mode récupération pendant 6 minutes.',
    recoveryStep2:
      "Laisse le téléphone connecté au Wi-Fi de la maison, puis lance la découverte réseau.",
    recoveryStep3:
      "Sélectionne l'appareil trouvé pour récupérer son nom, son hôte et sa configuration.",
    recoveryStep4:
      "Génère une nouvelle clé API, puis envoie-la pour recréer la fiche locale dans l'application.",
    recoveryAction: 'Récupérer et envoyer la nouvelle clé',
    recoveringDevice: 'Récupération en cours...',
    recoveryReadyTitle: 'Appareil récupéré',
    recoveryReadyMessage:
      "Le nourrisseur a été réimporté et la nouvelle clé API a été envoyée à l'ESP32.",
    recoveryFailedMessage:
      "Impossible de récupérer l'appareil ou d'envoyer la nouvelle clé API.",
    missingRecoveryDeviceTitle: 'Appareil requis',
    missingRecoveryDeviceMessage:
      'Sélectionne un appareil trouvé sur le réseau avant de lancer la récupération.',
    bleProvisioning: 'Ajout automatique BLE',
    bleDescription:
      "Scanne les ESP32 proches, choisis un appareil, puis envoie-lui le Wi-Fi de la maison pour l'ajouter sans taper l'IP.",
    scanBle: 'Scanner les ESP32',
    stopScanBle: 'Arrêter le scan',
    scanningBle: 'Scan BLE en cours...',
    bleIdle: 'Prêt à scanner des appareils FishFeeder.',
    bleNoDevices: 'Aucun ESP32 trouvé pour le moment.',
    bleConnecting: 'Connexion BLE en cours...',
    bleConnected: 'ESP32 BLE détecté',
    blePair: "Configurer le Wi-Fi et ajouter",
    blePairing: "Configuration de l'appareil...",
    bleWifiSsid: 'Wi-Fi maison',
    bleWifiPassword: 'Mot de passe Wi-Fi',
    currentWifi: 'Wi-Fi du téléphone',
    useCurrentWifi: 'Utiliser le Wi-Fi actuel',
    loadingCurrentWifi: 'Lecture du Wi-Fi en cours...',
    currentWifiLoaded: (ssid: string) => `Wi-Fi détecté : ${ssid}`,
    currentWifiUnavailable:
      'Impossible de lire le Wi-Fi actuel. Active la localisation Android si nécessaire.',
    scanQr: 'Scanner un QR code',
    stopQr: 'Fermer le scan QR',
    qrDescription:
      "Scanne un QR code pour remplir automatiquement le nom, l'adresse, la clé API ou un QR Wi-Fi standard.",
    qrReady: 'Cadre le QR code dans la zone de scan.',
    qrPermissionDenied:
      'La caméra est nécessaire pour scanner un QR code. Autorise la caméra puis réessaie.',
    qrInvalid:
      "QR code non reconnu. Utilise un QR contenant du JSON, une URL, ou un QR Wi-Fi standard.",
    qrRawPrefix: 'Contenu brut',
    qrLoaded: 'QR code lu et champs remplis.',
    showPassword: 'Voir',
    hidePassword: 'Masquer',
    bleDetectedInfo: 'Infos lues via BLE',
    bleProvisioned: (name: string, host: string) =>
      `${name} a été configuré. L'app utilisera ${host} pour le joindre.`,
    bleFailed:
      "Provisioning BLE échoué. Vérifie que l'ESP32 diffuse bien son service BLE et reste allumé.",
    selectedDevice: 'Appareil sélectionné',
    deviceName: 'Nom',
    hostLabel: "Adresse ou nom d'hôte",
    apiKeyLabel: 'Clé API',
    timezoneLabel: 'Fuseau horaire',
    usePhoneTimezone: 'Utiliser le fuseau du téléphone',
    generateApiKey: 'Générer une nouvelle clé',
    options: 'Options',
    saveOptions: 'Envoyer les options',
    savingOptions: 'Mise à jour des options...',
    back: 'Retour',
    deviceSummary: 'Résumé appareil',
    statusLabel: 'État',
    statusOnline: 'En ligne',
    statusOffline: 'Hors ligne',
    statusChecking: 'Vérification',
    statusUnknown: 'Non vérifié',
    optionsSavedTitle: 'Options envoyées',
    optionsSavedMessage: "La clé API et le fuseau horaire ont été mis à jour sur l'ESP32.",
    optionsFailedMessage: "Impossible d'envoyer les options à l'ESP32.",
    saveDevice: "Enregistrer l'appareil",
    cancel: 'Annuler',
    deleteDevice: "Supprimer l'appareil",
    connection: 'Connexion',
    testConnection: 'Tester la connexion',
    checkingConnection: 'Connexion en cours...',
    idleStatus: 'Connexion non vérifiée',
    connectedStatus: 'ESP32 connecté',
    errorStatus: 'Connexion échouée',
    idleMessage: 'Renseigne 192.168.4.1 ou un nom .local puis teste.',
    statusReady: (ip: string, busy: boolean) =>
      `Réponse reçue depuis ${ip}. Moteur ${busy ? 'occupé' : 'prêt'}.`,
    statusFailed: "Impossible de joindre l'ESP32. Vérifie le Wi-Fi et l'adresse.",
    actions: 'Actions',
    feedNow: 'Nourrir maintenant',
    localSave: 'Sauvegarder ce profil',
    schedules: 'Horaires',
    addSchedule: 'Ajouter un repas',
    meal: 'Repas',
    hourLabel: 'Heure (HH:MM)',
    turnsLabel: 'Quantité (tours moteur)',
    removeMeal: 'Supprimer ce repas',
    invalidTime: 'Heure invalide. Exemple valide: 18:30',
    saveReadyTitle: 'Profil sauvegardé',
    saveReadyMessage: "Les horaires et quantités ont été envoyés à l'ESP32 et sauvegardés localement.",
    saveFailedMessage:
      "Le profil a été gardé dans l'application, mais l'envoi vers l'ESP32 a échoué.",
    savingProfile: 'Envoi vers le nourrisseur...',
    missingNameTitle: 'Nom requis',
    missingNameMessage: "Donne un nom à l'appareil avant de l'enregistrer.",
    missingHostTitle: 'Adresse requise',
    missingHostMessage: "Renseigne une adresse IP ou un nom d'hôte.",
    missingWifiTitle: 'Wi-Fi requis',
    missingWifiMessage:
      'Renseigne le SSID et le mot de passe Wi-Fi de la maison pour le provisioning BLE.',
    bleNotReadyTitle: 'BLE indisponible',
    bleNotReadyMessage:
      'Active le Bluetooth et accepte les permissions Android avant de lancer le scan.',
    addedTitle: 'Appareil ajouté',
    addedMessage: (name: string) => `${name} a été ajouté à la liste.`,
    deleteTitle: 'Supprimer cet appareil ?',
    deleteMessage: (name: string) => `Le profil ${name} sera retiré de l'application.`,
    confirmDelete: 'Supprimer',
    errorTitle: 'Erreur',
    invalidTimeAlert: 'Une ou plusieurs heures ne sont pas au format HH:MM.',
    invalidTurnsAlert: 'Chaque quantité doit être supérieure à 0.',
    feedSentTitle: 'Commande envoyée',
    feedSentMessage: 'Le nourrisseur a accepté la commande.',
    feedFailedMessage: 'La commande de nourrissage a échoué.',
    bleNextTitle: 'Étape suivante',
    bleNextText:
      'Le vrai ajout automatique par BLE viendra ensuite. Cette V2 pose déjà la gestion multi-appareils.',
  },
  en: {
    eyebrow: 'ESP32 Fish Feeder',
    title: 'Manage feeding for your fish',
    subtitle: 'Add your food dispensers and control them from one screen.',
    language: 'Language',
    devices: 'My devices',
    addDevice: 'Add device',
    emptyTitle: 'No saved devices',
    emptyText:
      'Start by adding your first feeder. Then you can test the connection and feed it from the app.',
    draftTitle: 'New device',
    addDeviceTabNew: 'New device',
    addDeviceTabRecovery: 'Recovery',
    networkDiscovery: 'Network discovery',
    networkDescription:
      'Search the local Wi-Fi network for feeders that are already configured so they can be added back to the app.',
    scanNetwork: 'Search the network',
    scanningNetwork: 'Network scan in progress...',
    networkIdle: "Scan the phone's current Wi-Fi subnet.",
    networkNoDevices: 'No feeder found on the local network.',
    networkFoundCount: (count: number) =>
      `${count} feeder${count > 1 ? 's' : ''} found on the network.`,
    networkNeedsWifi: 'Connect the phone to the home Wi-Fi before starting discovery.',
    networkLegacyKey:
      'Device found, but the API key could not be recovered. Update the firmware for full restore support.',
    networkDetectedInfo: 'Device found on the network',
    recoveryModeActive: 'Recovery mode active',
    recoveryModeInactive: 'Recovery mode inactive',
    recoveryModeRequired:
      'Tie GPIO4 to GND on the ESP32 to enable recovery mode before sending the new API key.',
    recoveryGuideTitle: 'Guided recovery',
    recoveryGuideText:
      'Use this flow if the feeder is already on the network but the app lost its local profile.',
    recoveryStep1:
      'Temporarily tie GPIO4 to GND to enable recovery mode for 6 minutes.',
    recoveryStep2:
      'Keep the phone on the home Wi-Fi, then start network discovery.',
    recoveryStep3:
      'Select the discovered device to recover its name, host, and configuration.',
    recoveryStep4:
      'Generate a new API key, then send it to recreate the local profile in the app.',
    recoveryAction: 'Recover and send new key',
    recoveringDevice: 'Recovery in progress...',
    recoveryReadyTitle: 'Device recovered',
    recoveryReadyMessage:
      'The feeder was imported again and the new API key was sent to the ESP32.',
    recoveryFailedMessage:
      'Unable to recover the device or send the new API key.',
    missingRecoveryDeviceTitle: 'Device required',
    missingRecoveryDeviceMessage:
      'Select a device found on the network before starting recovery.',
    bleProvisioning: 'Automatic BLE onboarding',
    bleDescription:
      'Scan nearby ESP32 boards, select one, then send your home Wi-Fi so it can be added without typing the IP.',
    scanBle: 'Scan ESP32 devices',
    stopScanBle: 'Stop scan',
    scanningBle: 'BLE scan in progress...',
    bleIdle: 'Ready to scan FishFeeder devices.',
    bleNoDevices: 'No ESP32 found yet.',
    bleConnecting: 'Connecting over BLE...',
    bleConnected: 'BLE ESP32 detected',
    blePair: 'Configure Wi-Fi and add',
    blePairing: 'Configuring device...',
    bleWifiSsid: 'Home Wi-Fi',
    bleWifiPassword: 'Wi-Fi password',
    currentWifi: 'Phone Wi-Fi',
    useCurrentWifi: 'Use current Wi-Fi',
    loadingCurrentWifi: 'Reading current Wi-Fi...',
    currentWifiLoaded: (ssid: string) => `Detected Wi-Fi: ${ssid}`,
    currentWifiUnavailable:
      'Unable to read the current Wi-Fi. Enable Android location if needed.',
    scanQr: 'Scan QR code',
    stopQr: 'Close QR scan',
    qrDescription:
      'Scan a QR code to automatically fill the name, address, API key, or a standard Wi-Fi QR.',
    qrReady: 'Place the QR code inside the scanning area.',
    qrPermissionDenied:
      'Camera access is required to scan a QR code. Allow camera access and try again.',
    qrInvalid:
      'Unrecognized QR code. Use JSON, a URL, or a standard Wi-Fi QR code.',
    qrRawPrefix: 'Raw content',
    qrLoaded: 'QR code read and fields updated.',
    showPassword: 'Show',
    hidePassword: 'Hide',
    bleDetectedInfo: 'Info read over BLE',
    bleProvisioned: (name: string, host: string) =>
      `${name} has been configured. The app will use ${host} to reach it.`,
    bleFailed:
      'BLE provisioning failed. Check that the ESP32 advertises its BLE service and stays powered on.',
    selectedDevice: 'Selected device',
    deviceName: 'Name',
    hostLabel: 'Address or hostname',
    apiKeyLabel: 'API key',
    timezoneLabel: 'Time zone',
    usePhoneTimezone: 'Use phone time zone',
    generateApiKey: 'Generate new key',
    options: 'Options',
    saveOptions: 'Send options',
    savingOptions: 'Updating options...',
    back: 'Back',
    deviceSummary: 'Device summary',
    statusLabel: 'Status',
    statusOnline: 'Online',
    statusOffline: 'Offline',
    statusChecking: 'Checking',
    statusUnknown: 'Unchecked',
    optionsSavedTitle: 'Options sent',
    optionsSavedMessage: 'The API key and time zone were updated on the ESP32.',
    optionsFailedMessage: 'Unable to send the options to the ESP32.',
    saveDevice: 'Save device',
    cancel: 'Cancel',
    deleteDevice: 'Delete device',
    connection: 'Connection',
    testConnection: 'Test connection',
    checkingConnection: 'Checking connection...',
    idleStatus: 'Connection not checked',
    connectedStatus: 'ESP32 connected',
    errorStatus: 'Connection failed',
    idleMessage: 'Enter 192.168.4.1 or a .local hostname and test.',
    statusReady: (ip: string, busy: boolean) =>
      `Response received from ${ip}. Motor is ${busy ? 'busy' : 'ready'}.`,
    statusFailed: 'Unable to reach the ESP32. Check Wi-Fi and address.',
    actions: 'Actions',
    feedNow: 'Feed now',
    localSave: 'Save this profile',
    schedules: 'Schedules',
    addSchedule: 'Add meal',
    meal: 'Meal',
    hourLabel: 'Time (HH:MM)',
    turnsLabel: 'Amount (motor turns)',
    removeMeal: 'Remove this meal',
    invalidTime: 'Invalid time. Valid example: 18:30',
    saveReadyTitle: 'Profile saved',
    saveReadyMessage: 'Schedules and quantities were sent to the ESP32 and saved locally.',
    saveFailedMessage:
      'The profile stayed in the app, but syncing to the ESP32 failed.',
    savingProfile: 'Sending to the feeder...',
    missingNameTitle: 'Name required',
    missingNameMessage: 'Give the device a name before saving it.',
    missingHostTitle: 'Address required',
    missingHostMessage: 'Enter an IP address or hostname.',
    missingWifiTitle: 'Wi-Fi required',
    missingWifiMessage: 'Enter your home Wi-Fi SSID and password for BLE provisioning.',
    bleNotReadyTitle: 'BLE unavailable',
    bleNotReadyMessage:
      'Enable Bluetooth and accept Android permissions before starting the scan.',
    addedTitle: 'Device added',
    addedMessage: (name: string) => `${name} was added to the list.`,
    deleteTitle: 'Delete this device?',
    deleteMessage: (name: string) => `The profile ${name} will be removed from the app.`,
    confirmDelete: 'Delete',
    errorTitle: 'Error',
    invalidTimeAlert: 'One or more times are not in HH:MM format.',
    invalidTurnsAlert: 'Each amount must be greater than 0.',
    feedSentTitle: 'Command sent',
    feedSentMessage: 'The feeder accepted the command.',
    feedFailedMessage: 'The feeding command failed.',
    bleNextTitle: 'Next step',
    bleNextText:
      'Real automatic BLE onboarding comes next. This V2 already sets up multi-device management.',
  },
  th: {
    eyebrow: 'ESP32 Fish Feeder',
    title: 'จัดการการให้อาหารปลา',
    subtitle: 'เพิ่มเครื่องให้อาหารของคุณและควบคุมทั้งหมดได้จากหน้าจอเดียว',
    language: 'ภาษา',
    devices: 'อุปกรณ์ของฉัน',
    addDevice: 'เพิ่มอุปกรณ์',
    emptyTitle: 'ยังไม่มีอุปกรณ์ที่บันทึกไว้',
    emptyText:
      'เริ่มจากเพิ่มเครื่องให้อาหารตัวแรกของคุณ จากนั้นคุณจะสามารถทดสอบการเชื่อมต่อและสั่งให้อาหารได้จากแอป',
    draftTitle: 'เพิ่มอุปกรณ์',
    addDeviceTabNew: 'อุปกรณ์ใหม่',
    addDeviceTabRecovery: 'กู้คืน',
    networkDiscovery: 'ค้นหาในเครือข่าย',
    networkDescription:
      'ค้นหาเครื่องให้อาหารที่เชื่อมต่อกับ Wi‑Fi บ้านอยู่แล้ว เพื่อเพิ่มกลับเข้ามาในแอป',
    scanNetwork: 'ค้นหาในเครือข่าย',
    scanningNetwork: 'กำลังค้นหาในเครือข่าย...',
    networkIdle: 'สแกนเครือข่าย Wi‑Fi ปัจจุบันของโทรศัพท์',
    networkNoDevices: 'ไม่พบเครื่องให้อาหารในเครือข่ายท้องถิ่น',
    networkFoundCount: (count: number) => `พบเครื่องให้อาหาร ${count} เครื่องในเครือข่าย`,
    networkNeedsWifi: 'กรุณาเชื่อมต่อโทรศัพท์กับ Wi‑Fi บ้านก่อนเริ่มการค้นหา',
    networkLegacyKey:
      'พบอุปกรณ์แล้ว แต่ไม่สามารถอ่านคีย์ API ได้ กรุณาอัปเดตเฟิร์มแวร์เพื่อกู้คืนข้อมูลแบบสมบูรณ์',
    networkDetectedInfo: 'พบบนอุปกรณ์ในเครือข่าย',
    recoveryModeActive: 'โหมดกู้คืนเปิดอยู่',
    recoveryModeInactive: 'โหมดกู้คืนยังไม่เปิด',
    recoveryModeRequired:
      'ให้ต่อ GPIO4 ลง GND บน ESP32 เพื่อเปิดโหมดกู้คืนก่อนส่งคีย์ API ใหม่',
    recoveryGuideTitle: 'การกู้คืนแบบมีขั้นตอน',
    recoveryGuideText:
      'ใช้ขั้นตอนนี้เมื่อเครื่องให้อาหารยังอยู่ในเครือข่าย แต่แอปทำข้อมูลอุปกรณ์หาย',
    recoveryStep1:
      'ต่อ GPIO4 เข้ากับ GND ชั่วคราว เพื่อเปิดโหมดกู้คืนเป็นเวลา 6 นาที',
    recoveryStep2:
      'ให้โทรศัพท์เชื่อมต่อกับ Wi‑Fi บ้าน จากนั้นเริ่มค้นหาในเครือข่าย',
    recoveryStep3:
      'เลือกอุปกรณ์ที่พบเพื่อดึงชื่อ โฮสต์ และการตั้งค่ากลับมา',
    recoveryStep4:
      'สร้างคีย์ API ใหม่ แล้วส่งไปยัง ESP32 เพื่อสร้างโปรไฟล์ใหม่ในแอป',
    recoveryAction: 'กู้คืนและส่งคีย์ใหม่',
    recoveringDevice: 'กำลังกู้คืนอุปกรณ์...',
    recoveryReadyTitle: 'กู้คืนอุปกรณ์แล้ว',
    recoveryReadyMessage: 'นำเครื่องให้อาหารกลับเข้าแอปแล้ว และส่งคีย์ API ใหม่ไปยัง ESP32 แล้ว',
    recoveryFailedMessage: 'ไม่สามารถกู้คืนอุปกรณ์หรือส่งคีย์ API ใหม่ได้',
    missingRecoveryDeviceTitle: 'ต้องเลือกอุปกรณ์',
    missingRecoveryDeviceMessage: 'กรุณาเลือกอุปกรณ์ที่พบบนเครือข่ายก่อนเริ่มการกู้คืน',
    bleProvisioning: 'เพิ่มอุปกรณ์อัตโนมัติผ่าน BLE',
    bleDescription:
      'สแกนหา ESP32 ที่อยู่ใกล้ เลือกอุปกรณ์ แล้วส่งค่า Wi‑Fi บ้านไปให้โดยไม่ต้องพิมพ์ IP',
    scanBle: 'สแกนหา ESP32',
    stopScanBle: 'หยุดการสแกน',
    scanningBle: 'กำลังสแกน BLE...',
    bleIdle: 'พร้อมสแกนอุปกรณ์ FishFeeder',
    bleNoDevices: 'ยังไม่พบ ESP32',
    bleConnecting: 'กำลังเชื่อมต่อผ่าน BLE...',
    bleConnected: 'ตรวจพบ ESP32 ผ่าน BLE',
    blePair: 'ตั้งค่า Wi‑Fi และเพิ่มอุปกรณ์',
    blePairing: 'กำลังกำหนดค่าอุปกรณ์...',
    bleWifiSsid: 'Wi‑Fi บ้าน',
    bleWifiPassword: 'รหัสผ่าน Wi‑Fi',
    currentWifi: 'Wi‑Fi ของโทรศัพท์',
    useCurrentWifi: 'ใช้ Wi‑Fi ปัจจุบัน',
    loadingCurrentWifi: 'กำลังอ่าน Wi‑Fi ปัจจุบัน...',
    currentWifiLoaded: (ssid: string) => `ตรวจพบ Wi‑Fi: ${ssid}`,
    currentWifiUnavailable:
      'ไม่สามารถอ่าน Wi‑Fi ปัจจุบันได้ เปิดการเข้าถึงตำแหน่งบน Android หากจำเป็น',
    scanQr: 'สแกน QR code',
    stopQr: 'ปิดการสแกน QR',
    qrDescription: 'สแกน QR เพื่อกรอกชื่อ ที่อยู่ คีย์ API หรือข้อมูล Wi‑Fi โดยอัตโนมัติ',
    qrReady: 'วาง QR code ไว้ในกรอบสแกน',
    qrPermissionDenied:
      'ต้องอนุญาตให้ใช้กล้องเพื่อสแกน QR code กรุณาอนุญาตแล้วลองใหม่',
    qrInvalid: 'ไม่รู้จัก QR code นี้ ใช้ JSON, URL หรือ QR Wi‑Fi มาตรฐาน',
    qrRawPrefix: 'ข้อมูลดิบ',
    qrLoaded: 'อ่าน QR code และกรอกข้อมูลแล้ว',
    showPassword: 'แสดง',
    hidePassword: 'ซ่อน',
    bleDetectedInfo: 'ข้อมูลที่อ่านได้ผ่าน BLE',
    bleProvisioned: (name: string, host: string) =>
      `${name} ถูกตั้งค่าแล้ว แอปจะใช้ ${host} เพื่อเชื่อมต่อ`,
    bleFailed:
      'การตั้งค่าผ่าน BLE ล้มเหลว ตรวจสอบว่า ESP32 เปิดบริการ BLE และยังมีไฟเลี้ยงอยู่',
    selectedDevice: 'อุปกรณ์ที่เลือก',
    deviceName: 'ชื่อ',
    hostLabel: 'ที่อยู่หรือโฮสต์เนม',
    apiKeyLabel: 'คีย์ API',
    timezoneLabel: 'เขตเวลา',
    usePhoneTimezone: 'ใช้เขตเวลาของโทรศัพท์',
    generateApiKey: 'สร้างคีย์ใหม่',
    options: 'ตัวเลือก',
    saveOptions: 'ส่งตัวเลือก',
    savingOptions: 'กำลังอัปเดตตัวเลือก...',
    back: 'ย้อนกลับ',
    deviceSummary: 'สรุปอุปกรณ์',
    statusLabel: 'สถานะ',
    statusOnline: 'ออนไลน์',
    statusOffline: 'ออฟไลน์',
    statusChecking: 'กำลังตรวจสอบ',
    statusUnknown: 'ยังไม่ตรวจสอบ',
    optionsSavedTitle: 'ส่งตัวเลือกแล้ว',
    optionsSavedMessage: 'อัปเดตคีย์ API และเขตเวลาไปยัง ESP32 แล้ว',
    optionsFailedMessage: 'ไม่สามารถส่งตัวเลือกไปยัง ESP32 ได้',
    saveDevice: 'บันทึกอุปกรณ์',
    cancel: 'ยกเลิก',
    deleteDevice: 'ลบอุปกรณ์',
    connection: 'การเชื่อมต่อ',
    testConnection: 'ทดสอบการเชื่อมต่อ',
    checkingConnection: 'กำลังทดสอบการเชื่อมต่อ...',
    idleStatus: 'ยังไม่ได้ทดสอบการเชื่อมต่อ',
    connectedStatus: 'เชื่อมต่อกับ ESP32 แล้ว',
    errorStatus: 'เชื่อมต่อล้มเหลว',
    idleMessage: 'ป้อน 192.168.4.1 หรือชื่อโฮสต์แบบ .local แล้วทดสอบ',
    statusReady: (ip: string, busy: boolean) =>
      `ได้รับคำตอบจาก ${ip} มอเตอร์${busy ? 'กำลังทำงาน' : 'พร้อมใช้งาน'}`,
    statusFailed: 'ไม่สามารถติดต่อ ESP32 ได้ ตรวจสอบ Wi‑Fi และที่อยู่',
    actions: 'การทำงาน',
    feedNow: 'ให้อาหารทันที',
    localSave: 'บันทึกโปรไฟล์นี้',
    schedules: 'ตารางเวลา',
    addSchedule: 'เพิ่มมื้ออาหาร',
    meal: 'มื้ออาหาร',
    hourLabel: 'เวลา (HH:MM)',
    turnsLabel: 'ปริมาณ (รอบมอเตอร์)',
    removeMeal: 'ลบมื้อนี้',
    invalidTime: 'เวลาไม่ถูกต้อง ตัวอย่างที่ถูกต้อง: 18:30',
    saveReadyTitle: 'บันทึกโปรไฟล์แล้ว',
    saveReadyMessage: 'ส่งตารางเวลาและปริมาณไปยัง ESP32 และบันทึกไว้ในเครื่องแล้ว',
    saveFailedMessage: 'ยังเก็บโปรไฟล์ไว้ในแอป แต่ส่งไปยัง ESP32 ไม่สำเร็จ',
    savingProfile: 'กำลังส่งไปยังเครื่องให้อาหาร...',
    missingNameTitle: 'ต้องมีชื่อ',
    missingNameMessage: 'กรุณาตั้งชื่ออุปกรณ์ก่อนบันทึก',
    missingHostTitle: 'ต้องมีที่อยู่',
    missingHostMessage: 'กรุณากรอก IP หรือโฮสต์เนม',
    missingWifiTitle: 'ต้องมี Wi‑Fi',
    missingWifiMessage: 'กรุณากรอก SSID และรหัสผ่าน Wi‑Fi บ้านสำหรับการตั้งค่าผ่าน BLE',
    bleNotReadyTitle: 'BLE ใช้งานไม่ได้',
    bleNotReadyMessage:
      'เปิด Bluetooth และยอมรับสิทธิ์บน Android ก่อนเริ่มสแกน',
    addedTitle: 'เพิ่มอุปกรณ์แล้ว',
    addedMessage: (name: string) => `เพิ่ม ${name} เข้าในรายการแล้ว`,
    deleteTitle: 'ลบอุปกรณ์นี้ใช่ไหม?',
    deleteMessage: (name: string) => `โปรไฟล์ ${name} จะถูกลบออกจากแอป`,
    confirmDelete: 'ลบ',
    errorTitle: 'ข้อผิดพลาด',
    invalidTimeAlert: 'มีเวลาอย่างน้อยหนึ่งรายการที่ไม่ได้อยู่ในรูปแบบ HH:MM',
    invalidTurnsAlert: 'แต่ละปริมาณต้องมากกว่า 0',
    feedSentTitle: 'ส่งคำสั่งแล้ว',
    feedSentMessage: 'เครื่องให้อาหารรับคำสั่งแล้ว',
    feedFailedMessage: 'ส่งคำสั่งให้อาหารไม่สำเร็จ',
    bleNextTitle: 'ขั้นตอนถัดไป',
    bleNextText:
      'การเพิ่มอุปกรณ์อัตโนมัติผ่าน BLE แบบสมบูรณ์จะตามมาในขั้นต่อไป เวอร์ชันนี้รองรับหลายอุปกรณ์แล้ว',
  },
} as const;

function isValidTime(value: string) {
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);
}

function formatTimeInput(value: string) {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

function OptionsIcon({ size = 14, color = '#0f4c81' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 560 560" fill="none">
      <Path
        d="M61.2,341.538c4.9,16.8,11.7,33,20.3,48.2l-24.5,30.9c-8,10.1-7.1,24.5,1.9,33.6l42.2,42.2c9.1,9.1,23.5,9.899,33.6,1.899
		l30.7-24.3c15.8,9.101,32.6,16.2,50.1,21.2l4.6,39.5c1.5,12.8,12.3,22.4,25.1,22.4h59.7c12.8,0,23.6-9.601,25.1-22.4l4.4-38.1
		c18.8-4.9,36.8-12.2,53.7-21.7l29.7,23.5c10.1,8,24.5,7.1,33.6-1.9l42.2-42.2c9.1-9.1,9.9-23.5,1.9-33.6l-23.1-29.3
		c9.6-16.601,17.1-34.3,22.1-52.8l35.6-4.1c12.801-1.5,22.4-12.3,22.4-25.1v-59.7c0-12.8-9.6-23.6-22.4-25.1l-35.1-4.1
		c-4.801-18.3-12-35.8-21.199-52.2l21.6-27.3c8-10.1,7.1-24.5-1.9-33.6l-42.1-42.1c-9.1-9.1-23.5-9.9-33.6-1.9l-26.5,21
		c-17.2-10.1-35.601-17.8-54.9-23l-4-34.3c-1.5-12.8-12.3-22.4-25.1-22.4h-59.7c-12.8,0-23.6,9.6-25.1,22.4l-4,34.3
		c-19.8,5.3-38.7,13.3-56.3,23.8l-27.5-21.8c-10.1-8-24.5-7.1-33.6,1.9l-42.2,42.2c-9.1,9.1-9.9,23.5-1.9,33.6l23,29.1
		c-9.2,16.6-16.2,34.3-20.8,52.7l-36.8,4.2c-12.8,1.5-22.4,12.3-22.4,25.1v59.7c0,12.8,9.6,23.6,22.4,25.1L61.2,341.538z
		 M277.5,180.038c54.4,0,98.7,44.3,98.7,98.7s-44.3,98.7-98.7,98.7c-54.399,0-98.7-44.3-98.7-98.7S223.1,180.038,277.5,180.038z"
        fill={color}
      />
    </Svg>
  );
}

function buildBaseUrl(host: string) {
  const trimmed = host.trim().replace(/\/+$/, '');
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `http://${trimmed}`;
}

function cloneSchedules() {
  return defaultSchedules.map((item) => ({ ...item, id: `${item.id}-${Date.now()}-${Math.random()}` }));
}

function buildTimezoneFallback(offsetMinutes: number) {
  const offsetHours = -offsetMinutes / 60;
  if (offsetHours === 0) return 'UTC0';

  const absolute = Math.abs(offsetHours);
  const wholeHours = Math.trunc(absolute);
  const minutes = Math.round((absolute - wholeHours) * 60);
  const suffix = minutes > 0 ? `:${String(minutes).padStart(2, '0')}` : '';
  const sign = offsetHours > 0 ? '-' : '+';
  return `UTC${sign}${wholeHours}${suffix}`;
}

function getPhoneTimezoneConfig(): TimezoneConfig {
  const label = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const tz = TIMEZONE_POSIX_MAP[label] ?? buildTimezoneFallback(new Date().getTimezoneOffset());
  return { label, tz };
}

function generateApiKey() {
  const bytes = Array.from({ length: 16 }, () =>
    Math.floor(Math.random() * 256)
      .toString(16)
      .padStart(2, '0')
  );
  return bytes.join('');
}

function serializeSchedulesPayload(schedules: ScheduleItem[]) {
  return schedules
    .map((item) => `${item.time},${item.enabled ? '1' : '0'},${Number(item.turns).toFixed(2)}`)
    .join(';');
}

async function fetchDeviceStatusSnapshot(host: string): Promise<DeviceConnectionSnapshot> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3500);

  try {
    const response = await fetch(`${buildBaseUrl(host)}/status`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    return response.ok ? 'connected' : 'error';
  } catch {
    return 'error';
  } finally {
    clearTimeout(timeout);
  }
}

function getEmptyDraft(): DeviceDraft {
  const timezone = getPhoneTimezoneConfig();
  return {
    name: '',
    host: '192.168.4.1',
    apiKey: generateApiKey(),
    timezoneLabel: timezone.label,
    timezoneTz: timezone.tz,
    wifiSsid: '',
    wifiPassword: '',
  };
}

function getOptionsDraft(device: FeedingDevice | null): DeviceOptionsDraft {
  if (!device) {
    const timezone = getPhoneTimezoneConfig();
    const apiKey = generateApiKey();
    return {
      name: '',
      host: '192.168.4.1',
      authApiKey: apiKey,
      apiKey,
      timezoneLabel: timezone.label,
      timezoneTz: timezone.tz,
    };
  }

  return {
    name: device.name,
    host: device.host,
    authApiKey: device.apiKey,
    apiKey: device.apiKey,
    timezoneLabel: device.timezoneLabel,
    timezoneTz: device.timezoneTz,
  };
}

function encodeBleText(value: string) {
  return Buffer.from(value, 'utf8').toString('base64');
}

function decodeBleText(value: string | null | undefined) {
  if (!value) return '';
  return Buffer.from(value, 'base64').toString('utf8');
}

function parseBleJson<T>(value: string | null | undefined): T | null {
  try {
    const decoded = decodeBleText(value);
    if (!decoded) return null;
    return JSON.parse(decoded) as T;
  } catch {
    return null;
  }
}

function normalizeWifiSsid(value: string | null | undefined) {
  const trimmed = (value ?? '').trim().replace(/^"(.*)"$/, '$1');
  if (!trimmed) return '';
  if (trimmed === '<unknown ssid>' || trimmed === 'unknown ssid') return '';
  if (trimmed.toLowerCase().startsWith('fishfeeder-')) return '';
  return trimmed;
}

function normalizeHostForDraft(value: string | null | undefined) {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      return parsed.host || trimmed;
    } catch {
      return trimmed;
    }
  }

  return trimmed;
}

function parseWifiQrPayload(raw: string): ParsedQrPayload | null {
  const normalizedRaw = raw.replace(/\r?\n/g, ';').trim();
  const wifiStart = normalizedRaw.toUpperCase().indexOf('WIFI:');
  if (wifiStart < 0) return null;

  const payload = normalizedRaw.slice(wifiStart + 5).trim();
  const fields: string[] = [];
  let current = '';
  let escaped = false;

  for (const char of payload) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }

    if (char === '\\') {
      escaped = true;
      continue;
    }

    if (char === ';') {
      fields.push(current);
      current = '';
      continue;
    }

    current += char;
  }

  if (current) {
    fields.push(current);
  }

  const values = new Map<string, string>();
  for (const field of fields) {
    if (!field) continue;
    const separatorIndex = field.indexOf(':');
    if (separatorIndex <= 0) continue;

    const key = field.slice(0, separatorIndex).trim().toUpperCase();
    const value = field.slice(separatorIndex + 1);
    values.set(key, value);
  }

  const ssid = values.get('S')?.trim() ?? '';
  const password = values.get('P')?.trim() ?? '';
  if (ssid) {
    return {
      wifiSsid: ssid.replace(/\\([;,:\\"])/g, '$1').replace(/^"(.*)"$/, '$1'),
      wifiPassword: password
        ? password.replace(/\\([;,:\\"])/g, '$1').replace(/^"(.*)"$/, '$1')
        : undefined,
    };
  }

  const ssidMatch = payload.match(/(?:^|;)S:((?:\\.|[^;])*)/i);
  if (!ssidMatch?.[1]) return null;

  const passwordMatch = payload.match(/(?:^|;)P:((?:\\.|[^;])*)/i);

  return {
    wifiSsid: ssidMatch[1].replace(/\\([;,:\\"])/g, '$1').replace(/^"(.*)"$/, '$1'),
    wifiPassword: passwordMatch?.[1]
      ? passwordMatch[1].replace(/\\([;,:\\"])/g, '$1').replace(/^"(.*)"$/, '$1')
      : undefined,
  };
}

function parseSimpleWifiTextPayload(raw: string): ParsedQrPayload | null {
  const lines = raw
    .split(/[\r\n\u2028\u2029]+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const parts =
    lines.length >= 2
      ? lines
      : raw
          .trim()
          .split(/\s+/)
          .map((part) => part.trim())
          .filter(Boolean);

  if (parts.length < 2) return null;
  if (parts[0].includes('{') || parts[0].includes('://') || parts[0].startsWith('WIFI:')) {
    return null;
  }

  return {
    wifiSsid: parts[0],
    wifiPassword: parts[1],
  };
}

function buildSubnetCandidates(ipAddress: string) {
  const parts = ipAddress.trim().split('.');
  if (parts.length !== 4) return [];

  const octets = parts.map((part) => Number(part));
  if (octets.some((value) => Number.isNaN(value) || value < 0 || value > 255)) return [];

  const prefix = octets.slice(0, 3).join('.');
  const ownHost = octets[3];

  return Array.from({ length: 254 }, (_, index) => index + 1)
    .filter((hostPart) => hostPart !== ownHost)
    .map((hostPart) => `${prefix}.${hostPart}`);
}

async function fetchNetworkDeviceInfo(host: string): Promise<DiscoveredNetworkDevice | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 900);

  try {
    const response = await fetch(`${buildBaseUrl(host)}/device`, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) return null;

    const data = (await response.json()) as NetworkDeviceInfo;
    if (!data.deviceId && !data.deviceName && !data.hostname) return null;

    return {
      id: data.deviceId || host,
      name: data.deviceName?.trim() || data.hostname?.trim() || host,
      host: data.hostname ? `${data.hostname}.local` : host,
      detectedIp: host,
      apiKey: typeof data.apiKey === 'string' ? data.apiKey.trim() : '',
      hostname: data.hostname?.trim(),
      recoveryMode: Boolean(data.recoveryMode),
      wifiSsid: data.wifiSsid?.trim(),
      timeZoneLabel: data.timeZoneLabel?.trim(),
      timeZoneTz: data.timeZoneTz?.trim(),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function parseQrPayload(rawValue: string): ParsedQrPayload | null {
  const raw = rawValue.trim();
  if (!raw) return null;

  const wifiQr = parseWifiQrPayload(raw);
  if (wifiQr) return wifiQr;

  const simpleWifiPayload = parseSimpleWifiTextPayload(raw);
  if (simpleWifiPayload) return simpleWifiPayload;

  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const hostValue =
      typeof parsed.host === 'string'
        ? parsed.host
        : typeof parsed.hostname === 'string'
          ? parsed.hostname
          : typeof parsed.url === 'string'
            ? parsed.url
            : '';

    return {
      name:
        typeof parsed.name === 'string'
          ? parsed.name
          : typeof parsed.deviceName === 'string'
            ? parsed.deviceName
            : undefined,
      host: normalizeHostForDraft(hostValue),
      apiKey:
        typeof parsed.apiKey === 'string'
          ? parsed.apiKey
          : typeof parsed.key === 'string'
            ? parsed.key
            : undefined,
      wifiSsid:
        typeof parsed.wifiSsid === 'string'
          ? parsed.wifiSsid
          : typeof parsed.ssid === 'string'
            ? parsed.ssid
            : undefined,
      wifiPassword:
        typeof parsed.wifiPassword === 'string'
          ? parsed.wifiPassword
          : typeof parsed.password === 'string'
            ? parsed.password
            : undefined,
    };
  } catch {
    // Ignore and try URL parsing below.
  }

  try {
    const parsedUrl = new URL(raw);
    const host = parsedUrl.searchParams.get('host') || parsedUrl.host;
    const apiKey = parsedUrl.searchParams.get('apiKey') || parsedUrl.searchParams.get('key');
    const name = parsedUrl.searchParams.get('name') || parsedUrl.searchParams.get('deviceName');
    const wifiSsid =
      parsedUrl.searchParams.get('wifiSsid') || parsedUrl.searchParams.get('ssid');
    const wifiPassword =
      parsedUrl.searchParams.get('wifiPassword') || parsedUrl.searchParams.get('password');

    return {
      name: name || undefined,
      host: normalizeHostForDraft(host),
      apiKey: apiKey || undefined,
      wifiSsid: wifiSsid || undefined,
      wifiPassword: wifiPassword || undefined,
    };
  } catch {
    return null;
  }
}

async function requestWifiInfoPermission() {
  if (Platform.OS !== 'android') return true;

  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

async function requestBlePermissions() {
  if (Platform.OS !== 'android') return true;

  const apiLevel = Number(Platform.Version);
  if (apiLevel >= 31) {
    const result = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    ]);

    return Object.values(result).every(
      (value) => value === PermissionsAndroid.RESULTS.GRANTED
    );
  }

  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export default function App() {
  const [language, setLanguage] = useState<Language>('fr');
  const [devices, setDevices] = useState<FeedingDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [draft, setDraft] = useState<DeviceDraft>(getEmptyDraft());
  const [showAddDevice, setShowAddDevice] = useState(false);
  const [connectionState, setConnectionState] = useState<ConnectionState>('idle');
  const [connectionMessage, setConnectionMessage] = useState('');
  const [deviceStatuses, setDeviceStatuses] = useState<Record<string, DeviceConnectionSnapshot>>(
    {}
  );
  const [bleDevices, setBleDevices] = useState<ScannedBleDevice[]>([]);
  const [selectedBleDeviceId, setSelectedBleDeviceId] = useState<string | null>(null);
  const [selectedBleInfo, setSelectedBleInfo] = useState<BleDeviceInfo | null>(null);
  const [bleMessage, setBleMessage] = useState('');
  const [isScanningBle, setIsScanningBle] = useState(false);
  const [isProvisioningBle, setIsProvisioningBle] = useState(false);
  const [networkDevices, setNetworkDevices] = useState<DiscoveredNetworkDevice[]>([]);
  const [selectedNetworkDeviceId, setSelectedNetworkDeviceId] = useState<string | null>(null);
  const [isScanningNetwork, setIsScanningNetwork] = useState(false);
  const [networkMessage, setNetworkMessage] = useState('');
  const [wifiFillState, setWifiFillState] = useState<WifiFillState>('idle');
  const [wifiFillMessage, setWifiFillMessage] = useState('');
  const [qrFillState, setQrFillState] = useState<QrFillState>('idle');
  const [qrMessage, setQrMessage] = useState('');
  const [isQrScannerVisible, setIsQrScannerVisible] = useState(false);
  const [showWifiPassword, setShowWifiPassword] = useState(false);
  const [profileSaveState, setProfileSaveState] = useState<ProfileSaveState>('idle');
  const [optionsSaveState, setOptionsSaveState] = useState<OptionsSaveState>('idle');
  const [recoverySaveState, setRecoverySaveState] = useState<RecoverySaveState>('idle');
  const [screenState, setScreenState] = useState<ScreenState>('main');
  const [addDeviceTab, setAddDeviceTab] = useState<AddDeviceTab>('new');
  const [notice, setNotice] = useState<NoticeState | null>(null);
  const [deviceOptionsDraft, setDeviceOptionsDraft] = useState<DeviceOptionsDraft>(
    getOptionsDraft(null)
  );
  const hasLoadedRef = useRef(false);
  const scheduleAutosaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleAutosaveSnapshotRef = useRef<Record<string, string>>({});
  const scanTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const noticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bleManagerRef = useRef<BleManager | null>(null);
  const bleDeviceMapRef = useRef<Record<string, ScannedBleDevice>>({});
  const qrLockedRef = useRef(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  if (!bleManagerRef.current) {
    bleManagerRef.current = new BleManager();
  }

  const t = text[language];
  const selectedDevice = devices.find((device) => device.id === selectedDeviceId) ?? null;
  const selectedBleDevice =
    bleDevices.find((device) => device.id === selectedBleDeviceId) ?? null;
  const selectedNetworkDevice =
    networkDevices.find((device) => device.id === selectedNetworkDeviceId) ?? null;
  const bleManager = bleManagerRef.current;

  const dismissNotice = () => {
    if (noticeTimeoutRef.current) {
      clearTimeout(noticeTimeoutRef.current);
      noticeTimeoutRef.current = null;
    }
    setNotice(null);
  };

  const showNotice = (tone: NoticeTone, title: string, message: string) => {
    if (noticeTimeoutRef.current) {
      clearTimeout(noticeTimeoutRef.current);
    }

    setNotice({ tone, title, message });
    noticeTimeoutRef.current = setTimeout(() => {
      setNotice(null);
      noticeTimeoutRef.current = null;
    }, 3400);
  };

  useEffect(() => {
    async function loadDevices() {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!raw) {
          hasLoadedRef.current = true;
          return;
        }

        const detectedTimezone = getPhoneTimezoneConfig();
        const parsed = (JSON.parse(raw) as FeedingDevice[]).map((device) => ({
          ...device,
          timezoneLabel: device.timezoneLabel || detectedTimezone.label,
          timezoneTz: device.timezoneTz || detectedTimezone.tz,
        }));
        scheduleAutosaveSnapshotRef.current = Object.fromEntries(
          parsed.map((device) => [device.id, serializeSchedulesPayload(device.schedules)])
        );
        setDevices(parsed);
        if (parsed.length > 0) {
          setSelectedDeviceId(parsed[0].id);
        }
      } catch {
        showNotice('error', 'Storage', 'Impossible de relire les appareils sauvegardés.');
      } finally {
        hasLoadedRef.current = true;
      }
    }

    loadDevices();
  }, []);

  useEffect(() => {
    async function persistDevices() {
      if (!hasLoadedRef.current) return;
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(devices));
    }

    persistDevices();
  }, [devices]);

  useEffect(() => {
    let cancelled = false;

    async function refreshStatuses() {
      if (devices.length === 0) {
        setDeviceStatuses({});
        return;
      }

      setDeviceStatuses((current) => {
        const next: Record<string, DeviceConnectionSnapshot> = {};
        for (const device of devices) {
          next[device.id] = current[device.id] === 'connected' ? 'connected' : 'checking';
        }
        return next;
      });

      const results = await Promise.all(
        devices.map(async (device) => ({
          id: device.id,
          snapshot: await fetchDeviceStatusSnapshot(device.host),
        }))
      );

      if (cancelled) return;

      setDeviceStatuses((current) => {
        const next = { ...current };
        for (const result of results) {
          next[result.id] = result.snapshot;
        }
        return next;
      });
    }

    void refreshStatuses();
    const interval = setInterval(() => {
      void refreshStatuses();
    }, 30000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [devices]);

  useEffect(() => {
    return () => {
      if (scanTimeoutRef.current) {
        clearTimeout(scanTimeoutRef.current);
      }
      if (scheduleAutosaveTimeoutRef.current) {
        clearTimeout(scheduleAutosaveTimeoutRef.current);
      }
      if (noticeTimeoutRef.current) {
        clearTimeout(noticeTimeoutRef.current);
      }
      bleManager.stopDeviceScan();
      bleManager.destroy();
    };
  }, [bleManager]);

  useEffect(() => {
    if (selectedDeviceId && !devices.some((device) => device.id === selectedDeviceId)) {
      setSelectedDeviceId(devices[0]?.id ?? null);
      setConnectionState('idle');
      setConnectionMessage('');
    }
  }, [devices, selectedDeviceId]);

  useEffect(() => {
    setDeviceOptionsDraft(getOptionsDraft(selectedDevice));
    setScreenState('main');
  }, [selectedDeviceId]);

  useEffect(() => {
    setBleMessage(isScanningBle ? t.scanningBle : t.bleIdle);
  }, [isScanningBle, t]);

  useEffect(() => {
    if (!showAddDevice || isScanningNetwork || networkDevices.length > 0 || networkMessage) return;
    setNetworkMessage(t.networkIdle);
  }, [isScanningNetwork, networkDevices.length, networkMessage, showAddDevice, t]);

  useEffect(() => {
    if (!showAddDevice) return;
    if (draft.wifiSsid.trim()) return;

    void fillWifiSsidFromPhone();
  }, [showAddDevice]);

  useEffect(() => {
    if (!hasLoadedRef.current || !selectedDevice || screenState !== 'main') return;

    const currentPayload = serializeSchedulesPayload(selectedDevice.schedules);
    const previousPayload = scheduleAutosaveSnapshotRef.current[selectedDevice.id];
    if (previousPayload === currentPayload) return;

    const hasInvalidTime = selectedDevice.schedules.some((item) => !isValidTime(item.time));
    const hasInvalidTurns = selectedDevice.schedules.some((item) => Number(item.turns) <= 0);
    if (hasInvalidTime || hasInvalidTurns) return;

    if (scheduleAutosaveTimeoutRef.current) {
      clearTimeout(scheduleAutosaveTimeoutRef.current);
    }

    scheduleAutosaveTimeoutRef.current = setTimeout(() => {
      void syncScheduleProfile(selectedDevice, { silent: true });
    }, 700);

    return () => {
      if (scheduleAutosaveTimeoutRef.current) {
        clearTimeout(scheduleAutosaveTimeoutRef.current);
      }
    };
  }, [selectedDevice, screenState]);

  const updateDraft = (patch: Partial<DeviceDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  const applyPhoneTimezoneToDraft = () => {
    const timezone = getPhoneTimezoneConfig();
    updateDraft({
      timezoneLabel: timezone.label,
      timezoneTz: timezone.tz,
    });
  };

  const applyPhoneTimezoneToOptions = () => {
    const timezone = getPhoneTimezoneConfig();
    setDeviceOptionsDraft((current) => ({
      ...current,
      timezoneLabel: timezone.label,
      timezoneTz: timezone.tz,
    }));
  };

  const fillWifiSsidFromPhone = async () => {
    setWifiFillState('loading');
    setWifiFillMessage(t.loadingCurrentWifi);

    try {
      const hasPermission = await requestWifiInfoPermission();
      if (!hasPermission) {
        setWifiFillState('error');
        setWifiFillMessage(t.currentWifiUnavailable);
        return;
      }

      const netState = await NetInfo.fetch();
      const detectedSsid =
        netState.type === 'wifi' ? normalizeWifiSsid(netState.details?.ssid) : '';

      if (!detectedSsid) {
        setWifiFillState('error');
        setWifiFillMessage(t.currentWifiUnavailable);
        return;
      }

      updateDraft({ wifiSsid: detectedSsid });
      setWifiFillState('success');
      setWifiFillMessage(t.currentWifiLoaded(detectedSsid));
    } catch {
      setWifiFillState('error');
      setWifiFillMessage(t.currentWifiUnavailable);
    }
  };

  const applyNetworkDeviceToDraft = (device: DiscoveredNetworkDevice) => {
    setSelectedNetworkDeviceId(device.id);
    setDraft((current) => ({
      ...current,
      name: device.name || current.name,
      host: device.host || current.host,
      apiKey: device.apiKey,
      timezoneLabel: device.timeZoneLabel || current.timezoneLabel,
      timezoneTz: device.timeZoneTz || current.timezoneTz,
    }));

    if (!device.apiKey) {
      showNotice('info', t.networkDetectedInfo, t.networkLegacyKey);
    }
  };

  const updateNetworkDeviceSnapshot = (device: DiscoveredNetworkDevice) => {
    setNetworkDevices((current) => {
      const existingIndex = current.findIndex(
        (item) => item.id === device.id || item.detectedIp === device.detectedIp
      );

      if (existingIndex === -1) {
        return [...current, device].sort((left, right) => left.name.localeCompare(right.name));
      }

      const next = [...current];
      next[existingIndex] = { ...next[existingIndex], ...device };
      return next;
    });
  };

  const handleNetworkDiscovery = async () => {
    const hasPermission = await requestWifiInfoPermission();
    if (!hasPermission) {
      setNetworkMessage(t.currentWifiUnavailable);
      showNotice('error', t.errorTitle, t.currentWifiUnavailable);
      return;
    }

    const netState = await NetInfo.fetch();
    const details = (netState.details ?? null) as { ipAddress?: string; ssid?: string } | null;
    const ipAddress = netState.type === 'wifi' ? details?.ipAddress?.trim() ?? '' : '';
    if (!ipAddress) {
      setNetworkMessage(t.networkNeedsWifi);
      showNotice('error', t.errorTitle, t.networkNeedsWifi);
      return;
    }

    const candidates = buildSubnetCandidates(ipAddress);
    if (candidates.length === 0) {
      setNetworkMessage(t.networkNeedsWifi);
      showNotice('error', t.errorTitle, t.networkNeedsWifi);
      return;
    }

    setIsScanningNetwork(true);
    setNetworkDevices([]);
    setSelectedNetworkDeviceId(null);
    setNetworkMessage(t.scanningNetwork);

    try {
      const found: DiscoveredNetworkDevice[] = [];
      let cursor = 0;
      const workers = Array.from({ length: Math.min(24, candidates.length) }, async () => {
        while (cursor < candidates.length) {
          const index = cursor;
          cursor += 1;
          const candidate = candidates[index];
          const result = await fetchNetworkDeviceInfo(candidate);
          if (result) {
            found.push(result);
          }
        }
      });

      await Promise.all(workers);

      const unique = Array.from(
        new Map(found.map((item) => [item.id || item.detectedIp, item])).values()
      ).sort((left, right) => left.name.localeCompare(right.name));

      setNetworkDevices(unique);

      if (unique.length === 0) {
        setNetworkMessage(t.networkNoDevices);
        return;
      }

      const first = unique[0];
      applyNetworkDeviceToDraft(first);
      setNetworkMessage(t.networkFoundCount(unique.length));
    } catch {
      setNetworkMessage(t.networkNoDevices);
      showNotice('error', t.errorTitle, t.networkNoDevices);
    } finally {
      setIsScanningNetwork(false);
    }
  };

  useEffect(() => {
    if (!showAddDevice || addDeviceTab !== 'recovery' || !selectedNetworkDevice) return;

    let cancelled = false;

    const refreshSelectedNetworkDevice = async () => {
      const refreshed = await fetchNetworkDeviceInfo(selectedNetworkDevice.detectedIp);
      if (!refreshed || cancelled) return;
      updateNetworkDeviceSnapshot(refreshed);
    };

    void refreshSelectedNetworkDevice();
    const interval = setInterval(() => {
      void refreshSelectedNetworkDevice();
    }, 2000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [addDeviceTab, selectedNetworkDevice, showAddDevice]);

  const fetchSchedulesFromDevice = async (host: string) => {
    try {
      const response = await fetch(`${buildBaseUrl(host)}/schedule`, {
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) return null;

      const data = (await response.json()) as {
        items?: Array<{ time?: string; enabled?: boolean; turns?: string | number }>;
      };

      if (!Array.isArray(data.items)) return null;

      return data.items
        .filter((item) => typeof item.time === 'string' && isValidTime(item.time))
        .map((item, index) => ({
          id: `recovered-${index}-${Date.now()}`,
          time: item.time as string,
          enabled: Boolean(item.enabled),
          turns: Number(item.turns ?? 0.5).toFixed(2),
        })) as ScheduleItem[];
    } catch {
      return null;
    }
  };

  const handleRecoverNetworkDevice = async () => {
    if (!selectedNetworkDevice) {
      showNotice('error', t.missingRecoveryDeviceTitle, t.missingRecoveryDeviceMessage);
      return;
    }

    if (!draft.name.trim()) {
      showNotice('error', t.missingNameTitle, t.missingNameMessage);
      return;
    }

    if (!draft.host.trim()) {
      showNotice('error', t.missingHostTitle, t.missingHostMessage);
      return;
    }

    setRecoverySaveState('saving');

    const requestHost = selectedNetworkDevice.detectedIp || draft.host.trim();
    const params = [
      `name=${encodeURIComponent(draft.name.trim())}`,
      `apiKey=${encodeURIComponent(draft.apiKey.trim())}`,
      `timeZoneLabel=${encodeURIComponent(draft.timezoneLabel)}`,
      `timeZoneTz=${encodeURIComponent(draft.timezoneTz)}`,
      selectedNetworkDevice.apiKey
        ? `key=${encodeURIComponent(selectedNetworkDevice.apiKey)}`
        : '',
    ]
      .filter(Boolean)
      .join('&');

    try {
      const response = await fetch(`${buildBaseUrl(requestHost)}/device/config`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: params,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const recoveredSchedules = await fetchSchedulesFromDevice(requestHost);
      const nextDevice: FeedingDevice = {
        id: selectedNetworkDevice.id || `device-${Date.now()}`,
        name: draft.name.trim(),
        host: draft.host.trim(),
        apiKey: draft.apiKey.trim(),
        timezoneLabel: draft.timezoneLabel,
        timezoneTz: draft.timezoneTz,
        schedules: recoveredSchedules ?? cloneSchedules(),
      };

      createOrReplaceDevice(nextDevice);
      setShowAddDevice(false);
      setAddDeviceTab('new');
      setDraft(getEmptyDraft());
      setSelectedBleDeviceId(null);
      setSelectedBleInfo(null);
      setBleDevices([]);
      setSelectedNetworkDeviceId(null);
      setNetworkDevices([]);
      setNetworkMessage(t.networkIdle);
      closeQrScanner();
      setShowWifiPassword(false);
      setConnectionState('idle');
      setConnectionMessage('');
      showNotice('success', t.recoveryReadyTitle, t.recoveryReadyMessage);
    } catch {
      showNotice('error', t.errorTitle, t.recoveryFailedMessage);
    } finally {
      setRecoverySaveState('idle');
    }
  };

  const openQrScanner = async () => {
    const permission = cameraPermission?.granted
      ? cameraPermission
      : await requestCameraPermission();

    if (!permission?.granted) {
      setQrFillState('error');
      setQrMessage(t.qrPermissionDenied);
      return;
    }

    qrLockedRef.current = false;
    setQrFillState('idle');
    setQrMessage(t.qrReady);
    setIsQrScannerVisible(true);
  };

  const closeQrScanner = () => {
    qrLockedRef.current = false;
    setIsQrScannerVisible(false);
  };

  const handleQrScanned = ({ data }: { data: string }) => {
    if (qrLockedRef.current) return;
    qrLockedRef.current = true;

    const parsed = parseQrPayload(data);
    if (!parsed) {
      setQrFillState('error');
      const preview = data.length > 220 ? `${data.slice(0, 220)}…` : data;
      setQrMessage(`${t.qrInvalid}\n${t.qrRawPrefix}: ${preview}`);
      return;
    }

    updateDraft({
      name: parsed.name || draft.name,
      host: parsed.host || draft.host,
      apiKey: parsed.apiKey || draft.apiKey,
      wifiSsid: parsed.wifiSsid || draft.wifiSsid,
      wifiPassword: parsed.wifiPassword || draft.wifiPassword,
    });
    setQrFillState('success');
    setQrMessage(t.qrLoaded);
    setIsQrScannerVisible(false);
  };

  const updateSelectedDevice = (patch: Partial<FeedingDevice>) => {
    if (!selectedDevice) return;

    setDevices((current) =>
      current.map((device) =>
        device.id === selectedDevice.id
          ? {
              ...device,
              ...patch,
            }
          : device
      )
    );
  };

  const getDeviceStatusLabel = (status: DeviceConnectionSnapshot) => {
    if (status === 'connected') return t.statusOnline;
    if (status === 'error') return t.statusOffline;
    if (status === 'checking') return t.statusChecking;
    return t.statusUnknown;
  };

  const updateSelectedSchedule = (scheduleId: string, patch: Partial<ScheduleItem>) => {
    if (!selectedDevice) return;

    setDevices((current) =>
      current.map((device) =>
        device.id === selectedDevice.id
          ? {
              ...device,
              schedules: device.schedules.map((item) =>
                item.id === scheduleId ? { ...item, ...patch } : item
              ),
            }
          : device
      )
    );
  };

  const addScheduleToSelected = () => {
    if (!selectedDevice) return;

    updateSelectedDevice({
      schedules: [
        ...selectedDevice.schedules,
        {
          id: `slot-${Date.now()}`,
          time: '12:00',
          enabled: true,
          turns: '0.50',
        },
      ],
    });
  };

  const removeScheduleFromSelected = (scheduleId: string) => {
    if (!selectedDevice) return;

    updateSelectedDevice({
      schedules: selectedDevice.schedules.filter((item) => item.id !== scheduleId),
    });
  };

  const stopBleScan = () => {
    if (scanTimeoutRef.current) {
      clearTimeout(scanTimeoutRef.current);
      scanTimeoutRef.current = null;
    }
    bleManager.stopDeviceScan();
    setIsScanningBle(false);
  };

  const startBleScan = async () => {
    const hasPermissions = await requestBlePermissions();
    if (!hasPermissions) {
      showNotice('error', t.bleNotReadyTitle, t.bleNotReadyMessage);
      return;
    }

    const state = await bleManager.state();
    if (state !== State.PoweredOn) {
      showNotice('error', t.bleNotReadyTitle, t.bleNotReadyMessage);
      return;
    }

    stopBleScan();
    bleDeviceMapRef.current = {};
    setBleDevices([]);
    setSelectedBleDeviceId(null);
    setSelectedBleInfo(null);
    setIsScanningBle(true);
    setBleMessage(t.scanningBle);

    bleManager.startDeviceScan(null, null, (error, device) => {
      if (error) {
        stopBleScan();
        setBleMessage(error.message);
        return;
      }

      if (!device) return;

      const displayName = device.localName ?? device.name ?? '';
      const lowerName = displayName.toLowerCase();
      const matchesName =
        lowerName.startsWith('fishfeeder-') || lowerName.startsWith('fish feeder');
      const matchesService =
        device.serviceUUIDs?.some(
          (uuid) => uuid.toLowerCase() === BLE_SERVICE_UUID.toLowerCase()
        ) ?? false;

      if (!matchesName && !matchesService) return;

      bleDeviceMapRef.current[device.id] = {
        id: device.id,
        name: displayName || device.id,
        rssi: device.rssi ?? null,
        device,
      };

      const nextDevices = Object.values(bleDeviceMapRef.current).sort((a, b) =>
        a.name.localeCompare(b.name)
      );
      setBleDevices(nextDevices);

      // Auto-select the first matching ESP32 so provisioning can proceed
      // without an extra tap if the user only has one device nearby.
      if (!selectedBleDeviceId && nextDevices.length > 0) {
        setSelectedBleDeviceId(nextDevices[0].id);
      }
    });

    scanTimeoutRef.current = setTimeout(() => {
      stopBleScan();
      setBleMessage(
        Object.keys(bleDeviceMapRef.current).length > 0 ? t.bleIdle : t.bleNoDevices
      );
    }, 10000);
  };

  const connectAndPrepareBleDevice = async (device: Device) => {
    const connected = await device.connect({ timeout: 10000 });
    return connected.discoverAllServicesAndCharacteristics();
  };

  const readBleInfo = async (device: Device) => {
    const characteristic = await device.readCharacteristicForService(
      BLE_SERVICE_UUID,
      BLE_DEVICE_INFO_UUID
    );
    return parseBleJson<BleDeviceInfo>(characteristic.value);
  };

  const readBleWifiStatus = async (device: Device) => {
    const characteristic = await device.readCharacteristicForService(
      BLE_SERVICE_UUID,
      BLE_WIFI_STATUS_UUID
    );
    return parseBleJson<BleWifiStatus>(characteristic.value);
  };

  const writeBleText = async (device: Device, characteristicUuid: string, value: string) => {
    await device.writeCharacteristicWithResponseForService(
      BLE_SERVICE_UUID,
      characteristicUuid,
      encodeBleText(value)
    );
  };

  const inspectBleDevice = async (scanned: ScannedBleDevice) => {
    stopBleScan();
    setSelectedBleDeviceId(scanned.id);
    setSelectedBleInfo(null);
    setBleMessage(t.bleConnecting);

    try {
      const prepared = await connectAndPrepareBleDevice(scanned.device);
      const info = await readBleInfo(prepared);

      if (info) {
        setSelectedBleInfo(info);
        updateDraft({
          name: info.deviceName || draft.name,
          host: info.hostname ? `${info.hostname}.local` : draft.host,
          apiKey: info.apiKey || draft.apiKey,
          timezoneLabel: info.timeZoneLabel || draft.timezoneLabel,
          timezoneTz: info.timeZoneTz || draft.timezoneTz,
        });
        setBleMessage(t.bleConnected);
      } else {
        setBleMessage(t.bleFailed);
      }

      await prepared.cancelConnection();
    } catch {
      setBleMessage(t.bleFailed);
    }
  };

  const createOrReplaceDevice = (nextDevice: FeedingDevice) => {
    setDevices((current) => {
      const existingIndex = current.findIndex((device) => device.host === nextDevice.host);
      if (existingIndex === -1) {
        return [...current, nextDevice];
      }

      const updated = [...current];
      updated[existingIndex] = { ...updated[existingIndex], ...nextDevice };
      return updated;
    });
    setSelectedDeviceId(nextDevice.id);
  };

  const handleProvisionBleDevice = async () => {
    if (!selectedBleDevice) {
      showNotice('error', t.errorTitle, t.bleNoDevices);
      return;
    }

    if (!draft.wifiSsid.trim() || !draft.wifiPassword.trim()) {
      showNotice('error', t.missingWifiTitle, t.missingWifiMessage);
      return;
    }

    setIsProvisioningBle(true);

    try {
      const prepared = await connectAndPrepareBleDevice(selectedBleDevice.device);
      const info = selectedBleInfo ?? (await readBleInfo(prepared));
      const resolvedName =
        draft.name.trim() || info?.deviceName || selectedBleDevice.name;
      const resolvedApiKey = draft.apiKey.trim() || generateApiKey();
      const resolvedTimezoneLabel = draft.timezoneLabel || info?.timeZoneLabel || 'UTC';
      const resolvedTimezoneTz = draft.timezoneTz || info?.timeZoneTz || 'UTC0';

      await writeBleText(prepared, BLE_DEVICE_NAME_UUID, resolvedName);
      await writeBleText(prepared, BLE_API_KEY_UUID, resolvedApiKey);
      await writeBleText(prepared, BLE_TIMEZONE_LABEL_UUID, resolvedTimezoneLabel);
      await writeBleText(prepared, BLE_TIMEZONE_TZ_UUID, resolvedTimezoneTz);
      await writeBleText(prepared, BLE_WIFI_SSID_UUID, draft.wifiSsid.trim());
      await writeBleText(prepared, BLE_WIFI_PASSWORD_UUID, draft.wifiPassword);
      await writeBleText(prepared, BLE_WIFI_APPLY_UUID, '1');

      await new Promise((resolve) => setTimeout(resolve, 3000));

      const wifiStatus = await readBleWifiStatus(prepared);
      const finalInfo = (await readBleInfo(prepared)) ?? info;
      const resolvedHost = finalInfo?.hostname
        ? `${finalInfo.hostname}.local`
        : draft.host.trim();

      const nextDevice: FeedingDevice = {
        id: `device-${Date.now()}`,
        name: resolvedName,
        host: resolvedHost,
        apiKey: finalInfo?.apiKey || resolvedApiKey,
        timezoneLabel: finalInfo?.timeZoneLabel || resolvedTimezoneLabel,
        timezoneTz: finalInfo?.timeZoneTz || resolvedTimezoneTz,
        schedules: cloneSchedules(),
      };

      createOrReplaceDevice(nextDevice);
      setShowAddDevice(false);
      setAddDeviceTab('new');
      setDraft(getEmptyDraft());
      setSelectedBleDeviceId(null);
      setSelectedBleInfo(null);
      setBleDevices([]);
      setSelectedNetworkDeviceId(null);
      setNetworkDevices([]);
      setNetworkMessage(t.networkIdle);
      closeQrScanner();
      setShowWifiPassword(false);
      setConnectionState('idle');
      setConnectionMessage('');
      setBleMessage(
        wifiStatus?.stationConnected
          ? t.bleProvisioned(resolvedName, resolvedHost)
          : t.bleProvisioned(resolvedName, resolvedHost)
      );

      await prepared.cancelConnection();
      showNotice('success', t.addedTitle, t.bleProvisioned(resolvedName, resolvedHost));
    } catch {
      showNotice('error', t.errorTitle, t.bleFailed);
      setBleMessage(t.bleFailed);
    } finally {
      setIsProvisioningBle(false);
    }
  };

  const handleCreateDevice = () => {
    if (!draft.name.trim()) {
      showNotice('error', t.missingNameTitle, t.missingNameMessage);
      return;
    }

    if (!draft.host.trim()) {
      showNotice('error', t.missingHostTitle, t.missingHostMessage);
      return;
    }

    const nextDevice: FeedingDevice = {
      id: `device-${Date.now()}`,
      name: draft.name.trim(),
      host: draft.host.trim(),
      apiKey: draft.apiKey.trim(),
      timezoneLabel: draft.timezoneLabel,
      timezoneTz: draft.timezoneTz,
      schedules: cloneSchedules(),
    };

    setDevices((current) => [...current, nextDevice]);
    setSelectedDeviceId(nextDevice.id);
    setShowAddDevice(false);
    setAddDeviceTab('new');
    setDraft(getEmptyDraft());
    setSelectedNetworkDeviceId(null);
    setNetworkDevices([]);
    setNetworkMessage(t.networkIdle);
    closeQrScanner();
    setShowWifiPassword(false);
    setConnectionState('idle');
    setConnectionMessage('');
    showNotice('success', t.addedTitle, t.addedMessage(nextDevice.name));
  };

  const handleDeleteSelectedDevice = () => {
    if (!selectedDevice) return;

    Alert.alert(t.deleteTitle, t.deleteMessage(selectedDevice.name), [
      { text: t.cancel, style: 'cancel' },
      {
        text: t.confirmDelete,
        style: 'destructive',
        onPress: () => {
          setDevices((current) => current.filter((device) => device.id !== selectedDevice.id));
        },
      },
    ]);
  };

  const syncScheduleProfile = async (
    device: FeedingDevice,
    options?: { silent?: boolean }
  ) => {
    const hasInvalidTime = device.schedules.some((item) => !isValidTime(item.time));
    const hasInvalidTurns = device.schedules.some((item) => Number(item.turns) <= 0);

    if (hasInvalidTime) {
      if (!options?.silent) {
        showNotice('error', t.errorTitle, t.invalidTimeAlert);
      }
      return;
    }

    if (hasInvalidTurns) {
      if (!options?.silent) {
        showNotice('error', t.errorTitle, t.invalidTurnsAlert);
      }
      return;
    }

    const baseUrl = buildBaseUrl(device.host);
    const payload = serializeSchedulesPayload(device.schedules);
    const body = [
      `payload=${encodeURIComponent(payload)}`,
      device.apiKey
        ? `key=${encodeURIComponent(device.apiKey)}`
        : '',
    ]
      .filter(Boolean)
      .join('&');

    setProfileSaveState('saving');

    try {
      const response = await fetch(`${baseUrl}/schedule/config`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      scheduleAutosaveSnapshotRef.current[device.id] = payload;
      setDevices((current) => [...current]);
      if (!options?.silent) {
        showNotice('success', t.saveReadyTitle, t.saveReadyMessage);
      }
    } catch {
      setDevices((current) => [...current]);
      if (!options?.silent) {
        showNotice('error', t.errorTitle, t.saveFailedMessage);
      }
    } finally {
      setProfileSaveState('idle');
    }
  };

  const handleSaveSelectedProfile = async () => {
    if (!selectedDevice) return;
    await syncScheduleProfile(selectedDevice, { silent: false });
  };

  const handleSaveDeviceOptions = async () => {
    if (!selectedDevice) return;

    const baseUrl = buildBaseUrl(deviceOptionsDraft.host);
    const params = [
      `name=${encodeURIComponent(deviceOptionsDraft.name.trim())}`,
      `apiKey=${encodeURIComponent(deviceOptionsDraft.apiKey.trim())}`,
      `timeZoneLabel=${encodeURIComponent(deviceOptionsDraft.timezoneLabel)}`,
      `timeZoneTz=${encodeURIComponent(deviceOptionsDraft.timezoneTz)}`,
      deviceOptionsDraft.authApiKey
        ? `key=${encodeURIComponent(deviceOptionsDraft.authApiKey)}`
        : '',
    ]
      .filter(Boolean)
      .join('&');

    setOptionsSaveState('saving');

    try {
      const response = await fetch(`${baseUrl}/device/config`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: params,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      updateSelectedDevice({
        name: deviceOptionsDraft.name.trim(),
        host: deviceOptionsDraft.host.trim(),
        apiKey: deviceOptionsDraft.apiKey.trim(),
        timezoneLabel: deviceOptionsDraft.timezoneLabel,
        timezoneTz: deviceOptionsDraft.timezoneTz,
      });
      setDeviceOptionsDraft((current) => ({
        ...current,
        authApiKey: current.apiKey.trim(),
        apiKey: current.apiKey.trim(),
      }));
      setScreenState('main');
      showNotice('success', t.optionsSavedTitle, t.optionsSavedMessage);
    } catch {
      showNotice('error', t.errorTitle, t.optionsFailedMessage);
    } finally {
      setOptionsSaveState('idle');
    }
  };

  const handleTestConnection = async (hostOverride?: string) => {
    const resolvedHost = hostOverride?.trim() || selectedDevice?.host || '';
    if (!resolvedHost) return;

    const baseUrl = buildBaseUrl(resolvedHost);
    setConnectionState('checking');
    setConnectionMessage('');

    try {
      const response = await fetch(`${baseUrl}/status`, {
        headers: {
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as { ip?: string; busy?: boolean };
      setConnectionState('connected');
      setConnectionMessage(t.statusReady(data.ip ?? resolvedHost, Boolean(data.busy)));
    } catch {
      setConnectionState('error');
      setConnectionMessage(t.statusFailed);
    }
  };

  const handleFeedNow = async () => {
    if (!selectedDevice) return;

    try {
      const baseUrl = buildBaseUrl(selectedDevice.host);
      const keyParam = selectedDevice.apiKey
        ? `?key=${encodeURIComponent(selectedDevice.apiKey)}`
        : '';

      const response = await fetch(`${baseUrl}/feed${keyParam}`, {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      showNotice('success', t.feedSentTitle, t.feedSentMessage);
      setConnectionState('connected');
      setConnectionMessage(t.statusReady(selectedDevice.host, true));
    } catch {
      showNotice('error', t.errorTitle, t.feedFailedMessage);
      setConnectionState('error');
      setConnectionMessage(t.statusFailed);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      {notice ? (
        <View pointerEvents="box-none" style={styles.noticeOverlay}>
          <View
            style={[
              styles.noticeCard,
              notice.tone === 'success' && styles.noticeCardSuccess,
              notice.tone === 'error' && styles.noticeCardError,
            ]}
          >
            <View style={styles.noticeTextBlock}>
              <Text style={styles.noticeTitle}>{notice.title}</Text>
              <Text style={styles.noticeMessage}>{notice.message}</Text>
            </View>
            <Pressable onPress={dismissNotice} style={styles.noticeCloseButton}>
              <Text style={styles.noticeCloseButtonText}>×</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.heroCard}>
          <View style={styles.rowBetween}>
            <View style={styles.heroTextBlock}>
              <Text style={styles.eyebrow}>{t.eyebrow}</Text>
              <Text style={styles.title}>{t.title}</Text>
              <Text style={styles.subtitle}>{t.subtitle}</Text>
            </View>

            <View style={styles.languageCard}>
              <Text style={styles.languageLabel}>{t.language}</Text>
              <View style={styles.languageButtons}>
                <Pressable
                  onPress={() => setLanguage('fr')}
                  style={[styles.languageButton, language === 'fr' && styles.languageButtonActive]}
                >
                  <Text
                    style={[
                      styles.languageButtonText,
                      language === 'fr' && styles.languageButtonTextActive,
                    ]}
                  >
                    FR
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setLanguage('en')}
                  style={[styles.languageButton, language === 'en' && styles.languageButtonActive]}
                >
                  <Text
                    style={[
                      styles.languageButtonText,
                      language === 'en' && styles.languageButtonTextActive,
                    ]}
                  >
                    EN
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setLanguage('th')}
                  style={[styles.languageButton, language === 'th' && styles.languageButtonActive]}
                >
                  <Text
                    style={[
                      styles.languageButtonText,
                      language === 'th' && styles.languageButtonTextActive,
                    ]}
                  >
                    TH
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <View style={styles.rowCenterBetween}>
            <Text style={styles.sectionTitle}>{t.devices}</Text>
            <Pressable
              onPress={() => {
                setShowAddDevice(true);
                setAddDeviceTab('new');
                setNetworkMessage(t.networkIdle);
              }}
              style={styles.addDeviceAction}
            >
              <Text style={styles.addDeviceActionText}>{t.addDevice}</Text>
              <View style={styles.addDeviceFab}>
                <Text style={styles.addDeviceFabText}>+</Text>
              </View>
            </Pressable>
          </View>

          {devices.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>{t.emptyTitle}</Text>
              <Text style={styles.emptyText}>{t.emptyText}</Text>
            </View>
          ) : (
            <View style={styles.deviceList}>
              {devices.map((device) => (
                <Pressable
                  key={device.id}
                  onPress={() => {
                    setSelectedDeviceId(device.id);
                    setConnectionState('idle');
                    setConnectionMessage('');
                  }}
                  style={[
                    styles.deviceCard,
                    selectedDeviceId === device.id && styles.deviceCardSelected,
                  ]}
                >
                  <View style={styles.rowCenterBetween}>
                    <Text
                      style={[
                        styles.deviceName,
                        selectedDeviceId === device.id && styles.deviceNameSelected,
                      ]}
                    >
                      {device.name}
                    </Text>
                    <View
                      style={[
                        styles.statusBadge,
                        deviceStatuses[device.id] === 'connected' && styles.statusBadgeSuccess,
                        deviceStatuses[device.id] === 'error' && styles.statusBadgeError,
                        deviceStatuses[device.id] === 'checking' && styles.statusBadgeNeutral,
                        selectedDeviceId === device.id && styles.statusBadgeSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          selectedDeviceId === device.id && styles.statusBadgeTextSelected,
                        ]}
                      >
                        {getDeviceStatusLabel(deviceStatuses[device.id] ?? 'unknown')}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {showAddDevice && (
          <View style={styles.card}>
            <View style={styles.rowCenterBetween}>
              <Text style={styles.sectionTitle}>{t.draftTitle}</Text>
              <Pressable
                onPress={() => {
                  stopBleScan();
                  closeQrScanner();
                  setShowAddDevice(false);
                  setAddDeviceTab('new');
                  setDraft(getEmptyDraft());
                  setSelectedBleDeviceId(null);
                  setSelectedBleInfo(null);
                  setBleDevices([]);
                  setSelectedNetworkDeviceId(null);
                  setNetworkDevices([]);
                  setNetworkMessage(t.networkIdle);
                  setShowWifiPassword(false);
                }}
                style={styles.secondaryButton}
              >
                <Text style={styles.secondaryButtonText}>{t.back}</Text>
              </Pressable>
            </View>

            <View style={styles.addDeviceTabs}>
              <Pressable
                onPress={() => setAddDeviceTab('new')}
                style={[
                  styles.addDeviceTab,
                  addDeviceTab === 'new' && styles.addDeviceTabActive,
                ]}
              >
                <Text
                  style={[
                    styles.addDeviceTabText,
                    addDeviceTab === 'new' && styles.addDeviceTabTextActive,
                  ]}
                >
                  {t.addDeviceTabNew}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setAddDeviceTab('recovery')}
                style={[
                  styles.addDeviceTab,
                  addDeviceTab === 'recovery' && styles.addDeviceTabActive,
                ]}
              >
                <Text
                  style={[
                    styles.addDeviceTabText,
                    addDeviceTab === 'recovery' && styles.addDeviceTabTextActive,
                  ]}
                >
                  {t.addDeviceTabRecovery}
                </Text>
              </Pressable>
            </View>

            {addDeviceTab === 'new' ? (
              <>
                <View style={styles.bleCard}>
                  <Text style={styles.bleCardTitle}>{t.bleProvisioning}</Text>
                  <Text style={styles.bleCardText}>{t.bleDescription}</Text>

                  <Pressable
                    onPress={isScanningBle ? stopBleScan : startBleScan}
                    style={[styles.primaryButton, styles.compactTopButton]}
                  >
                    <Text style={styles.primaryButtonText}>
                      {isScanningBle ? t.stopScanBle : t.scanBle}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={isQrScannerVisible ? closeQrScanner : openQrScanner}
                    style={[styles.secondaryButtonWide, styles.compactTopButton]}
                  >
                    <Text style={styles.secondaryButtonText}>
                      {isQrScannerVisible ? t.stopQr : t.scanQr}
                    </Text>
                  </Pressable>

                  <Text style={styles.bleStatusText}>{bleMessage}</Text>
                  <Text style={styles.helperText}>{t.qrDescription}</Text>
                  {!!qrMessage && (
                    <Text
                      style={[
                        styles.helperText,
                        qrFillState === 'error' && styles.helperTextError,
                        qrFillState === 'success' && styles.helperTextSuccess,
                      ]}
                    >
                      {qrMessage}
                    </Text>
                  )}

                  {isQrScannerVisible && (
                    <View style={styles.qrScannerCard}>
                      <CameraView
                        active={isQrScannerVisible}
                        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                        onBarcodeScanned={handleQrScanned}
                        style={styles.qrScanner}
                      />
                    </View>
                  )}

                  {bleDevices.length > 0 && (
                    <View style={styles.bleDeviceList}>
                      {bleDevices.map((item) => (
                        <Pressable
                          key={item.id}
                          onPress={() => inspectBleDevice(item)}
                          style={[
                            styles.bleDeviceCard,
                            selectedBleDeviceId === item.id && styles.bleDeviceCardSelected,
                          ]}
                        >
                          <Text style={styles.bleDeviceName}>{item.name}</Text>
                          <Text style={styles.bleDeviceMeta}>
                            {item.id} {item.rssi !== null ? `• RSSI ${item.rssi}` : ''}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  {selectedBleInfo && (
                    <View style={styles.detectedInfoCard}>
                      <Text style={styles.detectedInfoTitle}>{t.bleDetectedInfo}</Text>
                      <Text style={styles.detectedInfoText}>
                        {selectedBleInfo.deviceName || selectedBleDevice?.name}
                      </Text>
                      <Text style={styles.detectedInfoMeta}>
                        {selectedBleInfo.hostname ? `${selectedBleInfo.hostname}.local` : ''}
                      </Text>
                      <Text style={styles.detectedInfoMeta}>
                        {selectedBleInfo.apSsid || selectedBleInfo.deviceId || ''}
                      </Text>
                    </View>
                  )}

                  <Text style={styles.label}>{t.deviceName}</Text>
                  <TextInput
                    onChangeText={(value) => updateDraft({ name: value })}
                    placeholder="Bac salon"
                    placeholderTextColor="#7e8c8d"
                    style={styles.input}
                    value={draft.name}
                  />

                  <Text style={styles.label}>{t.bleWifiSsid}</Text>
                  <View style={styles.inlineHeader}>
                    <Text style={styles.helperLabel}>{t.currentWifi}</Text>
                    <Pressable onPress={fillWifiSsidFromPhone} style={styles.tinyGhostButton}>
                      <Text style={styles.tinyGhostButtonText}>{t.useCurrentWifi}</Text>
                    </Pressable>
                  </View>
                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    onChangeText={(value) => updateDraft({ wifiSsid: value })}
                    placeholder="MonWiFiMaison"
                    placeholderTextColor="#7e8c8d"
                    style={styles.input}
                    value={draft.wifiSsid}
                  />
                  {!!wifiFillMessage && (
                    <Text
                      style={[
                        styles.helperText,
                        wifiFillState === 'error' && styles.helperTextError,
                        wifiFillState === 'success' && styles.helperTextSuccess,
                      ]}
                    >
                      {wifiFillMessage}
                    </Text>
                  )}

                  <Text style={styles.label}>{t.bleWifiPassword}</Text>
                  <View style={styles.inputRow}>
                    <TextInput
                      autoCapitalize="none"
                      autoCorrect={false}
                      onChangeText={(value) => updateDraft({ wifiPassword: value })}
                      placeholder="motdepasse"
                      placeholderTextColor="#7e8c8d"
                      secureTextEntry={!showWifiPassword}
                      style={[styles.input, styles.inputFlex]}
                      value={draft.wifiPassword}
                    />
                    <Pressable
                      onPress={() => setShowWifiPassword((current) => !current)}
                      style={styles.tinyGhostButton}
                    >
                      <Text style={styles.tinyGhostButtonText}>
                        {showWifiPassword ? t.hidePassword : t.showPassword}
                      </Text>
                    </Pressable>
                  </View>

                  <Pressable
                    disabled={!selectedBleDevice || isProvisioningBle}
                    onPress={handleProvisionBleDevice}
                    style={[
                      styles.primaryButton,
                      styles.compactTopButton,
                      (!selectedBleDevice || isProvisioningBle) && styles.buttonDisabled,
                    ]}
                  >
                    <Text style={styles.primaryButtonText}>
                      {isProvisioningBle ? t.blePairing : t.blePair}
                    </Text>
                  </Pressable>
                </View>

                <Text style={styles.sectionTitle}>{t.saveDevice}</Text>

                <Text style={styles.label}>{t.hostLabel}</Text>
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={(value) => updateDraft({ host: value })}
                  placeholder="192.168.4.1"
                  placeholderTextColor="#7e8c8d"
                  style={styles.input}
                  value={draft.host}
                />

                <Text style={styles.label}>{t.apiKeyLabel}</Text>
                <TextInput
                  autoCapitalize="none"
                  autoCorrect={false}
                  onChangeText={(value) => updateDraft({ apiKey: value })}
                  placeholder="feedme"
                  placeholderTextColor="#7e8c8d"
                  style={styles.input}
                  value={draft.apiKey}
                />

                <View style={styles.inlineActions}>
                  <Pressable onPress={handleCreateDevice} style={styles.primaryButtonCompact}>
                    <Text style={styles.primaryButtonText}>{t.saveDevice}</Text>
                  </Pressable>
                </View>
              </>
            ) : (
              <>
                <View style={styles.bleCard}>
                  <Text style={styles.bleCardTitle}>{t.recoveryGuideTitle}</Text>
                  <Text style={styles.bleCardText}>{t.recoveryGuideText}</Text>

                  <View style={styles.recoverySteps}>
                    <View style={styles.recoveryStepCard}>
                      <Text style={styles.recoveryStepNumber}>1</Text>
                      <Text style={styles.recoveryStepText}>{t.recoveryStep1}</Text>
                    </View>
                    <View style={styles.recoveryStepCard}>
                      <Text style={styles.recoveryStepNumber}>2</Text>
                      <Text style={styles.recoveryStepText}>{t.recoveryStep2}</Text>
                    </View>
                    <View style={styles.recoveryStepCard}>
                      <Text style={styles.recoveryStepNumber}>3</Text>
                      <Text style={styles.recoveryStepText}>{t.recoveryStep3}</Text>
                    </View>
                    <View style={styles.recoveryStepCard}>
                      <Text style={styles.recoveryStepNumber}>4</Text>
                      <Text style={styles.recoveryStepText}>{t.recoveryStep4}</Text>
                    </View>
                  </View>
                </View>

                <View style={styles.bleCard}>
                  <Text style={styles.bleCardTitle}>{t.networkDiscovery}</Text>
                  <Text style={styles.bleCardText}>{t.networkDescription}</Text>

                  <Pressable
                    disabled={isScanningNetwork}
                    onPress={handleNetworkDiscovery}
                    style={[
                      styles.secondaryButtonWide,
                      styles.compactTopButton,
                      isScanningNetwork && styles.buttonDisabled,
                    ]}
                  >
                    <Text style={styles.secondaryButtonText}>
                      {isScanningNetwork ? t.scanningNetwork : t.scanNetwork}
                    </Text>
                  </Pressable>

                  {!!networkMessage && <Text style={styles.bleStatusText}>{networkMessage}</Text>}

                  {networkDevices.length > 0 && (
                    <View style={styles.bleDeviceList}>
                      {networkDevices.map((item) => (
                        <Pressable
                          key={item.id}
                          onPress={() => applyNetworkDeviceToDraft(item)}
                          style={[
                            styles.bleDeviceCard,
                            selectedNetworkDeviceId === item.id && styles.bleDeviceCardSelected,
                          ]}
                        >
                          <Text style={styles.bleDeviceName}>{item.name}</Text>
                          <Text style={styles.bleDeviceMeta}>
                            {item.hostname ? `${item.hostname}.local` : item.host}
                          </Text>
                          <Text style={styles.bleDeviceMeta}>
                            {item.detectedIp}
                            {item.wifiSsid ? ` • ${item.wifiSsid}` : ''}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  )}

                  {selectedNetworkDevice && (
                    <View style={styles.detectedInfoCard}>
                      <Text style={styles.detectedInfoTitle}>{t.networkDetectedInfo}</Text>
                      <Text style={styles.detectedInfoText}>{selectedNetworkDevice.name}</Text>
                      <Text style={styles.detectedInfoMeta}>{selectedNetworkDevice.host}</Text>
                      <Text style={styles.detectedInfoMeta}>
                        {selectedNetworkDevice.detectedIp}
                      </Text>
                      <Text
                        style={[
                          styles.detectedInfoMeta,
                          selectedNetworkDevice.recoveryMode
                            ? styles.helperTextSuccess
                            : styles.helperTextError,
                        ]}
                      >
                        {selectedNetworkDevice.recoveryMode
                          ? t.recoveryModeActive
                          : t.recoveryModeInactive}
                      </Text>
                    </View>
                  )}
                </View>

                <View style={styles.bleCard}>
                  <Text style={styles.bleCardTitle}>{t.options}</Text>

                  <Text style={styles.label}>{t.deviceName}</Text>
                  <TextInput
                    onChangeText={(value) => updateDraft({ name: value })}
                    placeholder="Bac salon"
                    placeholderTextColor="#7e8c8d"
                    style={styles.input}
                    value={draft.name}
                  />

                  <Text style={styles.label}>{t.hostLabel}</Text>
                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    onChangeText={(value) => updateDraft({ host: value })}
                    placeholder="fish-feeder-ABC.local"
                    placeholderTextColor="#7e8c8d"
                    style={styles.input}
                    value={draft.host}
                  />

                  <Text style={styles.label}>{t.apiKeyLabel}</Text>
                  <Text style={styles.technicalValue}>{draft.apiKey}</Text>
                  <Pressable
                    onPress={() => updateDraft({ apiKey: generateApiKey() })}
                    style={styles.secondaryButtonInlineSpaced}
                  >
                    <Text style={styles.secondaryButtonText}>{t.generateApiKey}</Text>
                  </Pressable>

                  <Text style={styles.label}>{t.timezoneLabel}</Text>
                  <Text style={styles.readOnlyValue}>{draft.timezoneLabel}</Text>
                  <Text style={styles.helperText}>{draft.timezoneTz}</Text>
                  <Pressable
                    onPress={applyPhoneTimezoneToDraft}
                    style={styles.secondaryButtonInline}
                  >
                    <Text style={styles.secondaryButtonText}>{t.usePhoneTimezone}</Text>
                  </Pressable>

                  {selectedNetworkDevice && !selectedNetworkDevice.recoveryMode ? (
                    <Text style={[styles.helperText, styles.helperTextError]}>
                      {t.recoveryModeRequired}
                    </Text>
                  ) : null}

                  {selectedNetworkDevice?.recoveryMode ? (
                    <Pressable
                      disabled={recoverySaveState === 'saving'}
                      onPress={handleRecoverNetworkDevice}
                      style={[
                        styles.primaryButton,
                        styles.compactTopButton,
                        recoverySaveState === 'saving' && styles.buttonDisabled,
                      ]}
                    >
                      <Text style={styles.primaryButtonText}>
                        {recoverySaveState === 'saving'
                          ? t.recoveringDevice
                          : t.recoveryAction}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              </>
            )}
          </View>
        )}

        {!showAddDevice && selectedDevice && (
          <>
            {screenState === 'main' ? (
              <View style={styles.deviceHeaderRow}>
                <View style={styles.deviceHeaderTextBlock}>
                  <Text style={styles.deviceHeaderLabel}>{t.selectedDevice}</Text>
                  <Text style={styles.deviceHeaderTitle}>{selectedDevice.name}</Text>
                </View>
                <View style={styles.deviceHeaderActions}>
                  <View
                    style={[
                      styles.statusBadge,
                      deviceStatuses[selectedDevice.id] === 'connected' && styles.statusBadgeSuccess,
                      deviceStatuses[selectedDevice.id] === 'error' && styles.statusBadgeError,
                      deviceStatuses[selectedDevice.id] === 'checking' && styles.statusBadgeNeutral,
                    ]}
                  >
                    <Text style={styles.statusBadgeText}>
                      {getDeviceStatusLabel(deviceStatuses[selectedDevice.id] ?? 'unknown')}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      setDeviceOptionsDraft(getOptionsDraft(selectedDevice));
                      setScreenState('options');
                    }}
                    style={styles.iconButton}
                  >
                    <View style={styles.iconButtonBadge}>
                      <OptionsIcon />
                    </View>
                    <Text style={styles.iconButtonText}>{t.options}</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.card}>
                  <View style={styles.rowCenterBetween}>
                    <Text style={styles.sectionTitle}>{t.options}</Text>
                    <Pressable onPress={() => setScreenState('main')} style={styles.secondaryButton}>
                      <Text style={styles.secondaryButtonText}>{t.back}</Text>
                    </Pressable>
                  </View>

                  <Text style={styles.label}>{t.deviceName}</Text>
                  <TextInput
                    onChangeText={(value) =>
                      setDeviceOptionsDraft((current) => ({ ...current, name: value }))
                    }
                    placeholder="Bac salon"
                    placeholderTextColor="#7e8c8d"
                    style={styles.input}
                    value={deviceOptionsDraft.name}
                  />

                  <Text style={styles.label}>{t.hostLabel}</Text>
                  <TextInput
                    autoCapitalize="none"
                    autoCorrect={false}
                    onChangeText={(value) =>
                      setDeviceOptionsDraft((current) => ({ ...current, host: value }))
                    }
                    placeholder="192.168.4.1"
                    placeholderTextColor="#7e8c8d"
                    style={styles.input}
                    value={deviceOptionsDraft.host}
                  />

                  <Text style={styles.label}>{t.apiKeyLabel}</Text>
                  <Text style={styles.technicalValue}>{deviceOptionsDraft.apiKey}</Text>
                  <Pressable
                    onPress={() =>
                      setDeviceOptionsDraft((current) => ({
                        ...current,
                        apiKey: generateApiKey(),
                      }))
                    }
                    style={styles.secondaryButtonInlineSpaced}
                  >
                    <Text style={styles.secondaryButtonText}>{t.generateApiKey}</Text>
                  </Pressable>

                  <Text style={styles.label}>{t.timezoneLabel}</Text>
                  <Text style={styles.readOnlyValue}>{deviceOptionsDraft.timezoneLabel}</Text>
                  <Text style={styles.helperText}>{deviceOptionsDraft.timezoneTz}</Text>
                  <Pressable
                    onPress={applyPhoneTimezoneToOptions}
                    style={styles.secondaryButtonInline}
                  >
                    <Text style={styles.secondaryButtonText}>{t.usePhoneTimezone}</Text>
                  </Pressable>

                  <Pressable
                    disabled={optionsSaveState === 'saving'}
                    onPress={handleSaveDeviceOptions}
                    style={[
                      styles.darkButton,
                      optionsSaveState === 'saving' && styles.buttonDisabled,
                    ]}
                  >
                    <Text style={styles.darkButtonText}>
                      {optionsSaveState === 'saving' ? t.savingOptions : t.saveOptions}
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>{t.connection}</Text>

                  <Pressable
                    disabled={connectionState === 'checking'}
                    onPress={() => handleTestConnection(deviceOptionsDraft.host)}
                    style={[
                      styles.primaryButton,
                      connectionState === 'checking' && styles.buttonDisabled,
                    ]}
                  >
                    <Text style={styles.primaryButtonText}>
                      {connectionState === 'checking' ? t.checkingConnection : t.testConnection}
                    </Text>
                  </Pressable>

                  <View
                    style={[
                      styles.connectionStatusCard,
                      connectionState === 'connected' && styles.connectionStatusSuccess,
                      connectionState === 'error' && styles.connectionStatusError,
                    ]}
                  >
                    <Text style={styles.connectionStatusTitle}>
                      {connectionState === 'connected' && t.connectedStatus}
                      {connectionState === 'error' && t.errorStatus}
                      {(connectionState === 'idle' || connectionState === 'checking') &&
                        t.idleStatus}
                    </Text>
                    <Text style={styles.connectionStatusText}>
                      {connectionMessage || t.idleMessage}
                    </Text>
                  </View>
                </View>
              </>
            )}

            {screenState === 'main' && (
              <>
                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>{t.schedules}</Text>
                  <Pressable onPress={addScheduleToSelected} style={styles.secondaryButtonInline}>
                    <Text style={styles.secondaryButtonText}>{t.addSchedule}</Text>
                  </Pressable>

                  {selectedDevice.schedules.map((item, index) => {
                    const validTime = isValidTime(item.time);

                    return (
                      <View key={item.id} style={styles.scheduleCard}>
                        <View style={styles.rowCenterBetween}>
                          <Text style={styles.scheduleTitle}>
                            {t.meal} {index + 1}
                          </Text>
                          <View style={styles.scheduleToggleGroup}>
                            <Pressable
                              onPress={() => updateSelectedSchedule(item.id, { enabled: true })}
                              style={[
                                styles.scheduleToggleOption,
                                item.enabled && styles.scheduleToggleOptionActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.scheduleToggleOptionText,
                                  item.enabled && styles.scheduleToggleOptionTextActive,
                                ]}
                              >
                                ON
                              </Text>
                            </Pressable>
                            <Pressable
                              onPress={() => updateSelectedSchedule(item.id, { enabled: false })}
                              style={[
                                styles.scheduleToggleOption,
                                !item.enabled && styles.scheduleToggleOptionActive,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.scheduleToggleOptionText,
                                  !item.enabled && styles.scheduleToggleOptionTextActive,
                                ]}
                              >
                                OFF
                              </Text>
                            </Pressable>
                          </View>
                        </View>

                        <Text style={styles.label}>{t.hourLabel}</Text>
                        <TextInput
                          onChangeText={(value) =>
                            updateSelectedSchedule(item.id, { time: formatTimeInput(value) })
                          }
                          keyboardType="number-pad"
                          maxLength={5}
                          placeholder="08:00"
                          placeholderTextColor="#7e8c8d"
                          style={[styles.input, !validTime && styles.inputError]}
                          value={item.time}
                        />

                        <Text style={styles.label}>{t.turnsLabel}</Text>
                        <TextInput
                          keyboardType="decimal-pad"
                          onChangeText={(value) =>
                            updateSelectedSchedule(item.id, { turns: value })
                          }
                          placeholder="0.50"
                          placeholderTextColor="#7e8c8d"
                          style={styles.input}
                          value={item.turns}
                        />

                        {!validTime && <Text style={styles.errorText}>{t.invalidTime}</Text>}

                        <Pressable
                          onPress={() => removeScheduleFromSelected(item.id)}
                          style={styles.removeButton}
                        >
                          <Text style={styles.removeButtonText}>{t.removeMeal}</Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>

                <View style={styles.card}>
                  <Text style={styles.sectionTitle}>{t.actions}</Text>
                  <Pressable onPress={handleFeedNow} style={styles.primaryButton}>
                    <Text style={styles.primaryButtonText}>{t.feedNow}</Text>
                  </Pressable>
                  <Pressable
                    disabled={profileSaveState === 'saving'}
                    onPress={handleSaveSelectedProfile}
                    style={[
                      styles.darkButton,
                      profileSaveState === 'saving' && styles.buttonDisabled,
                    ]}
                  >
                    <Text style={styles.darkButtonText}>
                      {profileSaveState === 'saving' ? t.savingProfile : t.localSave}
                    </Text>
                  </Pressable>
                  <Pressable onPress={handleDeleteSelectedDevice} style={styles.deleteButton}>
                    <Text style={styles.deleteButtonText}>{t.deleteDevice}</Text>
                  </Pressable>
                </View>
              </>
            )}
          </>
        )}

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#dbeafe',
  },
  content: {
    paddingBottom: 18,
    paddingHorizontal: 18,
    paddingTop: Platform.OS === 'android' ? (NativeStatusBar.currentHeight ?? 0) + 18 : 18,
    gap: 16,
  },
  heroCard: {
    backgroundColor: '#0f4c81',
    borderRadius: 28,
    padding: 24,
    shadowColor: '#16322f',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 20,
  },
  heroTextBlock: {
    flex: 1,
    paddingRight: 14,
  },
  eyebrow: {
    color: '#9fd2ff',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  title: {
    color: '#f4f7f4',
    fontSize: 31,
    fontWeight: '800',
    lineHeight: 38,
    marginBottom: 10,
  },
  subtitle: {
    color: '#d7e9fb',
    fontSize: 15,
    lineHeight: 22,
  },
  languageCard: {
    alignItems: 'flex-end',
  },
  languageLabel: {
    color: '#d7e9fb',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 8,
  },
  languageButtons: {
    backgroundColor: '#0b3a62',
    borderRadius: 999,
    flexDirection: 'row',
    padding: 4,
  },
  languageButton: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  languageButtonActive: {
    backgroundColor: '#f4f9ff',
  },
  languageButtonText: {
    color: '#bddcff',
    fontSize: 12,
    fontWeight: '800',
  },
  languageButtonTextActive: {
    color: '#0f4c81',
  },
  card: {
    backgroundColor: '#f8fbff',
    borderRadius: 24,
    padding: 18,
    shadowColor: '#16322f',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
  },
  noticeOverlay: {
    left: 18,
    position: 'absolute',
    right: 18,
    top: Platform.OS === 'android' ? (NativeStatusBar.currentHeight ?? 0) + 12 : 12,
    zIndex: 20,
  },
  noticeCard: {
    alignItems: 'flex-start',
    backgroundColor: '#edf5ff',
    borderColor: '#b9d7f3',
    borderRadius: 22,
    borderWidth: 1,
    elevation: 8,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    shadowColor: '#16322f',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 18,
  },
  noticeCardSuccess: {
    backgroundColor: '#e8f5ee',
    borderColor: '#b9e3c7',
  },
  noticeCardError: {
    backgroundColor: '#fbebeb',
    borderColor: '#efc6c6',
  },
  noticeTextBlock: {
    flex: 1,
  },
  noticeTitle: {
    color: '#123c63',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 4,
  },
  noticeMessage: {
    color: '#46627f',
    fontSize: 13,
    lineHeight: 20,
  },
  noticeCloseButton: {
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 999,
    height: 26,
    justifyContent: 'center',
    marginTop: 1,
    width: 26,
  },
  noticeCloseButtonText: {
    color: '#46627f',
    fontSize: 18,
    lineHeight: 18,
  },
  bleCard: {
    backgroundColor: '#edf5ff',
    borderRadius: 20,
    marginBottom: 20,
    padding: 16,
  },
  bleCardTitle: {
    color: '#1b4369',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 8,
  },
  bleCardText: {
    color: '#36536d',
    fontSize: 14,
    lineHeight: 21,
  },
  addDeviceTabs: {
    backgroundColor: '#e6f0fb',
    borderRadius: 999,
    flexDirection: 'row',
    marginTop: 14,
    padding: 4,
  },
  addDeviceTab: {
    borderRadius: 999,
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  addDeviceTabActive: {
    backgroundColor: '#ffffff',
  },
  addDeviceTabText: {
    color: '#5f7994',
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  addDeviceTabTextActive: {
    color: '#0f4c81',
  },
  compactTopButton: {
    marginTop: 14,
  },
  bleStatusText: {
    color: '#36536d',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 12,
  },
  bleDeviceList: {
    gap: 10,
    marginTop: 12,
  },
  bleDeviceCard: {
    backgroundColor: '#ffffff',
    borderColor: '#cad9ea',
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  bleDeviceCardSelected: {
    borderColor: '#2b7bbb',
    borderWidth: 2,
  },
  bleDeviceName: {
    color: '#123c63',
    fontSize: 15,
    fontWeight: '800',
  },
  bleDeviceMeta: {
    color: '#6a8198',
    fontSize: 12,
    marginTop: 4,
  },
  qrScannerCard: {
    backgroundColor: '#dbeafe',
    borderRadius: 18,
    marginTop: 12,
    overflow: 'hidden',
    padding: 10,
  },
  qrScanner: {
    borderRadius: 14,
    height: 240,
    overflow: 'hidden',
    width: '100%',
  },
  detectedInfoCard: {
    backgroundColor: '#ffffff',
    borderRadius: 16,
    marginTop: 12,
    padding: 12,
  },
  detectedInfoTitle: {
    color: '#1b4369',
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 6,
  },
  detectedInfoText: {
    color: '#123c63',
    fontSize: 14,
    fontWeight: '700',
  },
  detectedInfoMeta: {
    color: '#6a8198',
    fontSize: 12,
    marginTop: 4,
  },
  recoverySteps: {
    gap: 10,
    marginTop: 14,
  },
  recoveryStepCard: {
    alignItems: 'flex-start',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    columnGap: 12,
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  recoveryStepNumber: {
    backgroundColor: '#d7e9fb',
    borderRadius: 999,
    color: '#0f4c81',
    fontSize: 12,
    fontWeight: '800',
    minWidth: 22,
    overflow: 'hidden',
    paddingHorizontal: 7,
    paddingVertical: 4,
    textAlign: 'center',
  },
  recoveryStepText: {
    color: '#36536d',
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 20,
  },
  inlineHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  helperLabel: {
    color: '#6a8198',
    fontSize: 12,
    fontWeight: '700',
  },
  tinyGhostButton: {
    backgroundColor: '#e5f0ff',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tinyGhostButtonText: {
    color: '#1b5f99',
    fontSize: 12,
    fontWeight: '800',
  },
  tipCard: {
    backgroundColor: '#f2eddc',
    borderRadius: 22,
    padding: 18,
  },
  tipTitle: {
    color: '#534621',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 8,
  },
  tipText: {
    color: '#675830',
    fontSize: 14,
    lineHeight: 21,
  },
  sectionTitle: {
    color: '#123c63',
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 14,
  },
  rowBetween: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  rowCenterBetween: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  deviceHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  deviceHeaderTextBlock: {
    flex: 1,
    paddingRight: 12,
  },
  deviceHeaderLabel: {
    color: '#6a8198',
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  deviceHeaderTitle: {
    color: '#123c63',
    fontSize: 24,
    fontWeight: '800',
  },
  deviceHeaderActions: {
    alignItems: 'flex-end',
    gap: 8,
  },
  emptyState: {
    backgroundColor: '#eef6fd',
    borderRadius: 18,
    padding: 16,
  },
  emptyTitle: {
    color: '#123c63',
    fontSize: 17,
    fontWeight: '800',
    marginBottom: 6,
  },
  emptyText: {
    color: '#46627f',
    fontSize: 14,
    lineHeight: 21,
  },
  deviceList: {
    gap: 10,
  },
  deviceCard: {
    backgroundColor: '#edf5ff',
    borderRadius: 18,
    padding: 14,
  },
  deviceCardSelected: {
    backgroundColor: '#0f4c81',
  },
  deviceName: {
    color: '#123c63',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 4,
  },
  deviceNameSelected: {
    color: '#f4f7f4',
  },
  statusBadge: {
    backgroundColor: '#e4edf8',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusBadgeNeutral: {
    backgroundColor: '#e8edf1',
  },
  statusBadgeSuccess: {
    backgroundColor: '#dff2e5',
  },
  statusBadgeError: {
    backgroundColor: '#f6e2e2',
  },
  statusBadgeSelected: {
    backgroundColor: '#f4f7f4',
  },
  statusBadgeText: {
    color: '#1b4f7c',
    fontSize: 12,
    fontWeight: '800',
  },
  statusBadgeTextSelected: {
    color: '#123c63',
  },
  iconButton: {
    alignItems: 'center',
    backgroundColor: '#d7e9fb',
    borderRadius: 999,
    columnGap: 8,
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  iconButtonBadge: {
    alignItems: 'center',
    backgroundColor: '#f4f9ff',
    borderRadius: 999,
    height: 24,
    justifyContent: 'center',
    width: 24,
  },
  iconButtonText: {
    color: '#0f4c81',
    fontSize: 13,
    fontWeight: '800',
  },
  addDeviceAction: {
    alignItems: 'center',
    columnGap: 8,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: -4,
  },
  addDeviceFab: {
    alignItems: 'center',
    backgroundColor: '#0f4c81',
    borderRadius: 999,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  addDeviceFabText: {
    color: '#f4f8fc',
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
    marginTop: -1,
  },
  addDeviceActionText: {
    color: '#46627f',
    fontSize: 11,
    fontWeight: '700',
  },
  label: {
    color: '#1b4f7c',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 6,
    marginTop: 10,
  },
  helperText: {
    color: '#6a8198',
    fontSize: 12,
    marginTop: 8,
  },
  helperTextError: {
    color: '#a94747',
  },
  helperTextSuccess: {
    color: '#2563eb',
  },
  readOnlyLabel: {
    color: '#6a8198',
    fontSize: 12,
    fontWeight: '700',
    marginTop: 10,
  },
  readOnlyValue: {
    color: '#123c63',
    fontSize: 15,
    fontWeight: '700',
    marginTop: 4,
  },
  technicalValue: {
    backgroundColor: '#eef4fb',
    borderRadius: 16,
    color: '#123c63',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  input: {
    backgroundColor: '#ffffff',
    borderColor: '#cdddf2',
    borderRadius: 16,
    borderWidth: 1,
    color: '#163a5f',
    fontSize: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  inputRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
  },
  inputFlex: {
    flex: 1,
  },
  inputError: {
    borderColor: '#ca5b5b',
  },
  inlineActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#2563eb',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  primaryButtonCompact: {
    alignItems: 'center',
    backgroundColor: '#2563eb',
    borderRadius: 18,
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  primaryButtonText: {
    color: '#f7fffb',
    fontSize: 16,
    fontWeight: '800',
  },
  darkButton: {
    alignItems: 'center',
    backgroundColor: '#123c63',
    borderRadius: 18,
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  darkButtonText: {
    color: '#f7fffb',
    fontSize: 16,
    fontWeight: '800',
  },
  ghostButton: {
    alignItems: 'center',
    borderColor: '#cdddf2',
    borderRadius: 18,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  ghostButtonText: {
    color: '#1b4f7c',
    fontSize: 16,
    fontWeight: '800',
  },
  deleteButton: {
    alignItems: 'center',
    marginTop: 16,
    paddingVertical: 8,
  },
  deleteButtonText: {
    color: '#b04646',
    fontSize: 14,
    fontWeight: '800',
  },
  secondaryButton: {
    backgroundColor: '#d7e9fb',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  secondaryButtonInline: {
    alignSelf: 'flex-start',
    backgroundColor: '#d7e9fb',
    borderRadius: 999,
    marginBottom: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  secondaryButtonInlineSpaced: {
    alignSelf: 'flex-start',
    backgroundColor: '#d7e9fb',
    borderRadius: 999,
    marginBottom: 10,
    marginTop: 14,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  secondaryButtonWide: {
    alignItems: 'center',
    backgroundColor: '#d7e9fb',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  secondaryButtonText: {
    color: '#0f4c81',
    fontSize: 13,
    fontWeight: '800',
  },
  connectionStatusCard: {
    backgroundColor: '#eef4fb',
    borderRadius: 18,
    marginTop: 12,
    padding: 14,
  },
  connectionStatusSuccess: {
    backgroundColor: '#e2efff',
  },
  connectionStatusError: {
    backgroundColor: '#f6e2e2',
  },
  connectionStatusTitle: {
    color: '#123c63',
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 6,
  },
  connectionStatusText: {
    color: '#4a6481',
    fontSize: 13,
    lineHeight: 19,
  },
  scheduleCard: {
    backgroundColor: '#edf5ff',
    borderRadius: 20,
    marginTop: 12,
    padding: 14,
  },
  scheduleTitle: {
    color: '#123c63',
    fontSize: 17,
    fontWeight: '800',
  },
  scheduleToggleGroup: {
    backgroundColor: '#d7e9fb',
    borderRadius: 999,
    flexDirection: 'row',
    padding: 3,
  },
  scheduleToggleOption: {
    borderRadius: 999,
    minWidth: 46,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  scheduleToggleOptionActive: {
    backgroundColor: '#ffffff',
  },
  scheduleToggleOptionText: {
    color: '#6d8fb0',
    fontSize: 11,
    fontWeight: '800',
    textAlign: 'center',
  },
  scheduleToggleOptionTextActive: {
    color: '#0f4c81',
  },
  errorText: {
    color: '#b04646',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
  },
  removeButton: {
    alignSelf: 'flex-start',
    marginTop: 12,
    paddingVertical: 4,
  },
  removeButtonText: {
    color: '#b04646',
    fontSize: 13,
    fontWeight: '700',
  },
});
