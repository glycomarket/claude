---
description: Inspection visuelle headless du rendu (Playwright, 3 captures 1920×1080)
argument-hint: "[eco|high|ultra] (défaut : ultra)"
---

Vérifie visuellement le rendu de la Philharmonie de Noël dans un Chromium headless.

1. Lance le serveur local en arrière-plan (s'il ne tourne pas déjà) :
   `python3 -m http.server 8765 --bind 127.0.0.1`
2. Si `cdn.jsdelivr.net` est inaccessible depuis la machine, installe Three.js r160 dans un
   dossier temporaire (`npm i three@0.160.0`) et passe `THREE_LOCAL=<dossier>/node_modules/three`.
3. Lance la capture (Playwright est requis ; installe-le brièvement si `require('playwright')` échoue) :
   `node tools/inspect.mjs http://127.0.0.1:8765/ shots ${ARGUMENTS:-ultra}`
   Le script ouvre la page en 1920×1080, clique sur « Écouter le concert », puis enregistre :
   - `shots/1-salle-et-chef.png` — vue générale de la salle et du chef d'orchestre ;
   - `shots/2-violons-gros-plan.png` — violonistes (visages, mains, archets, partitions) ;
   - `shots/3-cuivres-eclairage.png` — cuivres et éclairage.
   Il affiche aussi les statistiques de rendu (appels de dessin, triangles) et la console.
4. Ouvre les trois images avec l'outil de lecture d'images et inspecte-les attentivement :
   - aucune erreur console (`[error]`, `[pageerror]`) ;
   - aucun objet flottant ou décalé (instruments dans les mains, archets sur les cordes au
     chevalet, pieds au sol, partitions sur les pupitres) ;
   - visages et instruments bien proportionnés, pas de maillage noir (attribut `color` manquant) ;
   - l'éclairage met en valeur les musiciens (pas de zones brûlées ni bouchées).
5. Corrige chaque défaut visible puis relance l'inspection jusqu'à ce que tout soit propre.
   Rends compte des défauts trouvés et de ce qui a été corrigé.
