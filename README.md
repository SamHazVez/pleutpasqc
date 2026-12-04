# Pleut pas ?

Est-ce que je peux prendre mon vélo maintenant, et sinon à quelle heure ? Gros verdict
OUI / BRUINE / PLUIE selon la pluie sur la durée du trajet, prévision fine sur les 2 prochaines
heures (un appui sur une case règle l'heure de départ), carte animée (pluie observée puis prévue, agrandissable en plein écran) vue de la suite de la journée et tendance des quatre jours suivants (départ le matin et le soir, aux heures de son choix),
pour un départ maintenant ou à l'heure de son choix (retour du soir, lendemain matin) ;
sous BRUINE ou PLUIE, le temps passé sous la pluie sur le trajet ("5 min sur 25") ;
orage, neige, risque de verglas ou brouillard annoncés par Environnement et Changement climatique Canada et nuit au départ ou pendant le trajet indiqués sous le verdict (lever et coucher calculés localement),
thème sombre ou clair (lisible en plein soleil), automatique ou au choix,
lieux et trajets favoris (étoile à côté du lieu) rappelés d'un appui (et depuis le menu de l'icône sur Android), partage d'un lieu ou d'un trajet par lien, rappel facultatif dans l'agenda (fichier .ics, sans serveur).
Lieu choisi au premier lancement (géolocalisation, recherche de ville ou d'adresse, épingle posée sur la carte, ou URL), mémorisé sur l'appareil,
arrivée facultative (la pluie est alors lue tout le long du trajet, en ligne droite, à
l'heure où l'on passe à chaque endroit, et le vent devient "de face", "de dos" ou "de
travers", la durée proposée suit le mode de déplacement réglé dans les préférences : à pied, à vélo ou en vélo électrique),
zone couverte : Québec

Site 100 % statique, en ligne sur https://samhazvez.github.io/pleutpasqc/

## Données

Trois familles de sources :

1. Radar et extrapolation MSC GeoMet d'Environnement et Changement climatique Canada.
2. Open-Meteo avec le modèle GEM pour les précipitations détaillées et les prévisions
   ponctuelles.
3. La collection City Page Weather d'ECCC fournit les conditions horaires et les alertes.
4. Photon pour la recherche de lieux au Québec, avec des données OpenStreetMap.

Les données radar extrapolées représentent le déplacement des échos existants et ne
constituent pas une prévision complète. La couverture radar et l'horizon d'extrapolation
sont limités. Le flux City Page Weather d'ECCC couvre une sélection de villes; les
précipitations à 15 minutes et la probabilité de pluie viennent d'Open-Meteo, même
lorsque les conditions horaires d'ECCC sont indisponibles.

Le site est une PWA installable (bandeau "Ajoute Pleut pas ? à ton écran d'accueil" à la
première visite), sans serveur ni notification push.

## Architecture

- Front : Vue 3, TypeScript, Vite, Tailwind CSS 4, Leaflet, PWA via vite-plugin-pwa.
  Aucune clé ni secret côté front.
- Pipelines de données : les workflows GitHub Actions téléchargent les données radar
  MSC GeoMet, produisent les frames et un manifeste, puis les publient sur une branche
  de données servie au front par raw.githubusercontent.com. Les prévisions Open-Meteo
  sont appelées directement depuis le front.

## Développement

```bash
npm install
npm run dev
```

`npm run build` inclut le typecheck (vue-tsc). `npm test` lance les tests vitest de la
logique métier (`src/lib/meteo.test.ts`, `src/lib/sun.test.ts`), exécutés aussi par la CI.
Pour générer les frames en local,

## Versions

Le site est déployé sur GitHub Pages à chaque tag `vX.Y.Z` (workflow
[deploy.yml](.github/workflows/deploy.yml)). L'historique est tenu dans
[CHANGELOG.md](CHANGELOG.md), la version courante est affichée dans le pied de page.

## Attributions

Radar et conditions horaires [Environnement et Changement climatique Canada](https://weather.gc.ca/)
(licence de données ouvertes), prévisions [Open-Meteo](https://open-meteo.com/) (CC-BY 4.0),
lieux [Photon](https://photon.komoot.io/) (données OpenStreetMap, ODbL), fond de carte
[OpenStreetMap](https://www.openstreetmap.org/).
