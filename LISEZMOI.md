# Météo Maison : installation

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

À savoir : sur iPhone, une appli web ne peut pas se réveiller toute seule. Les alertes sont vérifiées à chaque ouverture puis toutes les 15 minutes tant que l'appli est ouverte. Sur Android (Chrome), elle vérifie aussi en arrière-plan.

## 4. Webcam
L'onglet Webcam affiche le flux en direct de la station (lecteur IPCamLive du site croixdebauzon.com). S'il reste noir, la caméra est en maintenance.

## Contenu
- `index.html` : l'appli
- `alerts.js` : lieux, données et règles d'alerte (coordonnées modifiables ici)
- `sw.js` : fonctionnement hors ligne et notifications
- `manifest.webmanifest` + `icons/` : installation et icône

Données météo : Open-Meteo (gratuit, sans clé). Radar : Windy.
