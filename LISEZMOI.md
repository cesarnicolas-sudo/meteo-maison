# Météo Maison : installation

Chaque téléphone choisit ses communes au premier lancement. Le bouton Réglages (roue dentée) sert à les supprimer, les réordonner et régler les alertes ; les deux premières ont une grande carte et des notifications.

## 1. Mettre l'appli en ligne (une seule fois)
Une appli web (PWA) doit être hébergée en **https** pour s'installer sur iPhone. Deux options gratuites :

**Netlify Drop (le plus simple, 2 minutes)**
1. Décompressez le zip.
2. Allez sur https://app.netlify.com/drop et créez un compte gratuit.
3. Glissez le dossier `meteo-maison` dans la page.
4. Vous obtenez une adresse du type `https://xxxx.netlify.app` (renommable dans « Site settings »).

**GitHub Pages**
Créez un dépôt `meteo-maison`, envoyez-y le contenu du dossier, puis activez Settings › Pages › branche `main`.
Adresse : `https://<votre-compte>.github.io/meteo-maison/`.

## 2. L'installer sur iPhone (pour vous et votre épouse)
1. Ouvrez l'adresse dans **Safari**.
2. Bouton **Partager** › **Sur l'écran d'accueil** › **Ajouter**.
3. L'icône « Météo Maison » apparaît : l'appli s'ouvre en plein écran, sans barre Safari.

## 3. Activer les alertes gel / neige
Dans l'appli installée : cloche en haut à droite › **Activer les notifications** › Autoriser.
Vous pouvez choisir lieu par lieu (gel, neige) et envoyer une notification test.

Chaque soir à 18 h 30, le serveur (Supabase) croise trois modèles météo et envoie au plus une notification, seulement s'il y a du gel prévu, une nuit propice au gel (2 °C ou moins, ciel dégagé, peu de vent) ou au moins 0,5 cm de neige d'ici le lendemain soir, des rafales de 80 km/h (90 à Bauzon), 30 mm de pluie en 24 h (80 à Bauzon) ou un orage. Si la météo ne répond pas, il réessaie toutes les 10 minutes jusqu'à 20 h, puis prévient qu'il n'a pas pu vérifier.

## 4. Webcam
L'onglet Webcam affiche le flux en direct de la station (lecteur IPCamLive du site croixdebauzon.com). S'il reste noir, la caméra est en maintenance.

## Contenu
- `index.html` : l'appli
- `alerts.js` : lieux, données et règles d'alerte (coordonnées modifiables ici)
- `chalet.js` : calculs de la fiche « Je monte au chalet »
- `vigilance.js` : vigilance Météo-France par département (copie dans `daily-alerts`)
- `lieux.js` : recherche de lieux (communes de France, Open-Meteo)
- `jardin.js` : calculs de « Faut-il arroser ? »
- `sw.js` : fonctionnement hors ligne et notifications
- `manifest.webmanifest` + `icons/` : installation et icône

- `supabase/functions/` : copie du code serveur (`daily-alerts`, `suivi`, `subscribe`)
- `tests/` : `node --test tests/*.test.mjs` avant chaque mise en ligne

Prévisions : Open-Meteo (Météo-France, ECMWF, DWD). Relevés de pluie et de température : Météo-France (data.gouv.fr). Radar : RainViewer.
