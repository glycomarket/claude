# Philharmonie de Noël — règles du projet

## FICHIER PRINCIPAL (depuis la V7)
- `index.html` est **généré** : maquette `src/Philharmonie_Luxembourg_3D.html` (fournie par l'utilisateur,
  rendu à ne pas modifier) + couche `maestro/*.js` + musiques embarquées. Construire avec
  `node tools/build-maestro.mjs` (esbuild). Ne jamais éditer `index.html` à la main.
- Seul point d'accroche dans la maquette : `return{update:nt,S:r,` → `window.__ep={beat:$,sections:s,…}`
  (horloge des temps `$.bpm/$.beat0/$.live`, console DMX `r`). La maquette expose aussi `__dmx`, `__goTo`, `__render`.
- La couche Maestro réutilise `js/core.js`, `js/pieces.js`, `js/audio.js`, `js/tracking.js`, `js/network.js`.
- Pistes séparées : déposer les MP3 dans `music/<id>/stems/` (noms d'instruments) puis reconstruire.
- L'ancien moteur complet (salle procédurale, avatars pilotés) reste disponible : `legacy.html`.
- Langue : `js/i18n.js` (`L('français', 'English')`, `?lang=fr|en`) ; textes de la maquette traduits à l'affichage
  par `maestro/i18n-maquette.js`. Tout nouveau texte visible passe par `L()`.
- Paramètres du jeu : `piece`, `role`, `embed=1` (lancé depuis le site : carte de départ seule), `mode=cam|mouse`,
  `battue=temps|mesure`, `niveau=debutant|musicien|maestro`, `lang`, `room`/`host`, `twoscreens`, `display=console`, `q`.
  Caméra : jamais activée d'office ; seulement `?mode=cam` ou le dernier choix enregistré (`maestro-mode`, rôles chef/solo).
- Spectateur (rôle Écouter → `begin('auto')`) : classe `body.m-listen` (plus de battue, score, pupitres ni zone de battue),
  place au parterre, message avec titre, effectif et durée (`PIECES[id].info`). Liens directs du site
  (`embed=1&piece=…&role=listen|solo`) : le menu reprend aux coulisses (Écouter) ou au miroir (Diriger).
- Ingénieur lumière seul (`role=regie` sans code de salle) : l'orchestre joue au tempo écrit (`S.auto`), la console est
  à l'utilisateur ; la ligne d'état affiche « Musique : » (`window.__noChef`, patch sur `#fb1`).
- Webcam (RÉÉCRITE en V27) — `js/tracking.js` = contrôleur (ouverture avec messages selon l'erreur, boucle d'images
  rVFC + pompe 30 Hz, une seule image en vol, cadence du squelette 1/2-4, santé : relance sur le processeur après
  10 erreurs ou 8 s sans résultat, 2 fois au plus, puis repli dans la page) + `js/camera/` :
  `detector.js` (MediaPipe en worker, préchauffé sur une image noire, mains et squelette séparés, repli page),
  `body.js` (PUR : repère du corps crédible = épaules ≥ 7 % de la hauteur ET nez au-dessus, sinon unité = 3,5 paumes ;
  rôles des mains : poignets crédibles > main seule qui bat = baguette > continuité plafonnée ; ordre dans l'image,
  étiquettes et côté du corps remettent les rôles en place ; coordonnées corrigées du format d'image),
  `beat.js` (PUR : temps = point bas confirmé par une remontée ≥ 22 % de l'ampleur habituelle, daté par parabole ;
  positions seulement → marche de 8 à 60 i/s), `link.js` (ictus, nuance, pupitre, coupure, `S.batLost` 0,35-4 s,
  `camStatus()` : ce qui manque, en clair), `overlay.js` (aperçu : jauge de battue, ligne d'état, cadre de zoom).
  ZOOM : quand le buste occupe < 3/4 de l'image, les mains sont cherchées dans un cadre autour du buste découpé en
  pleine définition (personne loin : 0/40 → 40/40 mains vues) ; cadre stable, abandonné 1,5→30 s s'il rate
  (`?zoom=0` pour comparer). Tests : `processResults(hr, pr, ms)` (poses de test avec nez !), `TRACK.stats`.
  Gestes inchangés : battue main droite (ampleur = nuance), main gauche OUVERTE lente = nuance, index tenu 0,45 s =
  pupitre, poing LEVÉ après main ouverte tenu 0,25 s = coupure. Priorité caméra (`__camCap`), point d'orgue retardé
  (`S.camFps`), consigne de départ = état caméra tant qu'il manque quelque chose. Chef : garde la pose 1,5 s.
- Qualité : 4 niveaux (`ultra`, `haute`, `fluide`, `eco`) ; Haute, Fluide et Éco à la définition NATIVE de l'écran
  (devicePixelRatio, ≤ 2) — ils ne diffèrent que par les effets ; Ultra = suréchantillonnage ×1,5 (≤ 8,3 Mpx). Ombres
  recalculées 1 image sur 1/2/3/3 (Ultra/Haute/Fluide/Éco). Bouton « Qualité » : Auto → Ultra → Haute → Fluide → Éco
  (choix mémorisé `maestro-q`) ; un niveau imposé n'est JAMAIS modifié par le gouverneur (`maestro/addon.js`), qui en Auto
  attend 2 mesures lentes de suite et ne descend pas sous 85 % de la définition de l'écran sur ordinateur.
- Lumière automatique (`maestro/lights.js`, touche L) : style « Concert » par défaut (réaliste, piloté par la musique
  entendue : `S.loud`, `S.bright`, `S.onset` calculés dans `readBands`), style « Spectacle » (ancien jeu de gobos).
  En Concert la lumière vit avec la musique : familles de palettes qui alternent toutes les 8 mesures (douce, éclatante,
  sombre, lyrique), gobos activés selon le volume (fond / sol / salle), motif changé toutes les 16 mesures, accent du
  1er temps, poursuites qui balaient les pupitres. Patch maquette `window.__arch` / `__archTint` : en Concert les
  projecteurs d'architecture restent sobres (plus de façades de loges orange saturé).
  Pendant la musique la salle plonge dans le noir (`C.dark`) : `__arch` .28 → .06, `scene.environmentIntensity` ×0,5,
  pas de gobos sur le public, plateau +10 % ; tout revient au salut (contraste scène / salle d'un vrai concert).
- Rendu (`maestro/perf.js`, une seconde après le placement de l'orchestre) : découpage spatial des grands groupes
  d'instances (fauteuils : 5 M des 6,8 M de triangles) en blocs 12×10×12 m pour l'élimination hors champ ; fusion du
  décor fixe par matériau et zone de 16 m (garde-fou : défusion si une pièce bouge ou si un parent est masqué) ;
  précompilation des shaders. `?nochunk=1` / `?nomerge=1` pour comparer. Moteur exposé : `window.__three`.
- Public (`maestro/audience.js`, appelé après `chunkInstances`) : ≈ 4 fauteuils sur 5 occupés (≈ 1 500 personnes), un
  maillage instancié par bloc de fauteuils, sans ombre. Silhouette détaillée (≈ 700 triangles : buste arrondi, membres,
  mains, visage, oreilles, cheveux courts/longs) jusqu'à 18/12/8 m (Ultra/Haute/Fluide, jamais en Éco), simplifiée
  (≈ 250) au-delà (`updateAudience`). Tenue = `instanceColor` ; peau, cheveux, chemise tirés dans le shader (`aMask`,
  `aPart`, `gl_InstanceID`) ; respiration, regards et applaudissements en fin de morceau calculés dans le shader
  (`uTime`, `uClap`). Attention : dans `onBeforeCompile` les `#include` ne sont pas encore développés → remplacer
  les directives elles-mêmes. `?public=0` pour comparer.
- Garde-corps des loges habillés de merisier (`dressBalconies`, `?bois=0` pour comparer) : fond en lames, 4 panneaux
  moulurés, lisse haute, plinthe ; textures canvas (couleur, relief → normal map, rugosité) à l'échelle réelle.
- Estrade du chef (`dressPodium`) : rambarde en U et feutre bordeaux. Chef (`animate.js`, patch `__mCond(…, Ke, Ge)`) :
  buste qui accompagne le temps et la nuance, regard et buste vers le pupitre en solo, inspiration à la levée, demi-tour
  et salut au public à la fin (l'orchestre salue avec lui) ; `window.__bodyTest` pour vérifier une pose.
- Orchestre (`maestro/orchestra.js`) : cordes vernies (clearcoat .85, teinte propre à chaque instrument), laiton
  moins miroir ; ombre du projecteur principal 4096 px en Ultra (2048 sinon). Gestes (`animate.js`) : arc de la phrase
  de 4 mesures, archet plus long dans les forte, appui des cuivres sur le 1er temps, solo plus engagé, tempérament
  individuel. Lumière : ambiance par partie écrite (`PIECE.parts`), levée et point d'orgue resserrés sur le chef,
  finale en plein feu. Public : visage dessiné dans le shader (yeux, sourcils, nez, bouche), carrures variées.
  Loge : plafond mouluré (double cadre, rosettes, rosace).
- Fauteuils sans ombre projetée (61 % du passage d'ombre, invisible) ; `?seatshadow=1` pour comparer.
- Tempo à la mesure : un vrai ralenti n'est plus pris pour des temps intermédiaires (gestes réguliers plus lents qu'une
  mesure acceptés) ; aucun point d'orgue tant que des gestes arrivent (`S.lastGestT`) ; après une coupure ou un arrêt,
  reprise par une levée (`S.ignoreGap`, avant : le silence donnait le tempo ×0,35) ; « Rejouer » repart au tempo écrit.
- Tours de loges (`maestro/boxes.js`) : rampes laiton, rainures de parapet, spots encastrés sous les plafonds de loge,
  filets LED verticaux (4 maillages fusionnés, constructeurs de la maquette r169) ; allumage lié à `house` (`updateBoxes`).
- Diagnostic (`maestro/diag.js`) : carte graphique réelle (logiciel / intégrée / dédiée), touche D ou badge « Image ».
- Répétition guidée (`maestro/rehearsal.js`, `S.rehearsal`) : gestes comptés sans lancer l'orchestre.
- Menu scénarisé 3D (`maestro/scenario.js`, scène three r160 séparée, rendu à la demande, libérée à l'entrée) :
  Acte I loge (rôle) → II bureau du chef (couvertures de partitions cliquables) → III miroir (battue, direction,
  niveau, salle) → IV porte des coulisses → la salle. `?menu=classic` rend l'ancienne carte ; affiches
  `maestro/affiche-*.jpg` (images fournies par l'utilisateur).
- Décor de la loge (`maestro/loge.js`, d'après l'image de référence de l'utilisateur) : damas floqué, point de Hongrie,
  tapis persan, lambris, appliques, coiffeuse à ampoules (Reflector), piano droit, chesterfield, portemanteau… ; géométries
  fusionnées par matériau, textures peintes sur canvas (couleur + normal + métal/rugosité pour les couvertures gaufrées),
  2 ombres recalculées seulement quand un objet bouge. Les partitions sont des livres reliés qui s'ouvrent au choix.
  Clavier du menu : Entrée / Échap / ← → (routées par `window.__scnKey` depuis `addon.js`).
  Post-traitement de la loge (ordinateur, vraie carte graphique, qualité ≠ Éco/Fluide) : MSAA 4×, GTAO (sprites et
  transparents exclus), bloom des ampoules (seuil 1,15), vignettage ; abandonné après 8 images lentes. `?nopost=1` / `?post=1`.
- Battue à la mesure (`js/audio.js`, `ictus`) : seul le 1er temps compte ; les temps intermédiaires du schéma (vus par la
  webcam) sont reconnus par l'écart depuis le dernier 1er temps (< (n−1)/n mesure) puis par la position dans la mesure, et
  ignorés (`S.subN`, évènement `subbeat`) ; levée d'un temps ou d'une mesure acceptée ; geste oublié = intervalle divisé
  (jamais un demi-tempo) ; à la mesure le point d'orgue n'arrive qu'après 2,6 mesures sans geste. Simulateur : voir historique.
- Fluidité : horloge visuelle lissée (`window.__vb`, addon.js) pour musiciens et chef ; fauteuils lointains simplifiés
  (`seatLOD`/`updateLOD` dans `maestro/perf.js`, ≈ 100 triangles au lieu de 2 650 ; bascule 18/12/9/7 m selon la qualité ;
  `?nolod=1` pour comparer). Chef (`maestro/animate.js`) : battue selon la mesure (2/3/4, « à un » en battue à la mesure),
  main gauche expressive, attention / levée / point d'orgue / coupure / salut. `window.__three.controls` exposé.
- Pupitres de l'orchestre (`maestro/sheets.js`) : double page gravée sur la feuille instanciée de la maquette.
- Musiciens : 5 variantes d'apparence (`maestro/variants.inline.js`, recoloration de l'atlas : cheveux / peau),
  injectées dans `<head>` et appelées par le patch `if(!T.length)return;` ; instruments détaillés par patches
  (chevilles, mentonnière, bouton, chevalet vernis, pavillons plus ronds, pistons de trompette).
- Construction : `npm install` puis `npm run build` (esbuild + three 0.160.0 en devDependencies) ;
  `MAESTRO_NODE_PATH` / `ESBUILD` permettent d'utiliser une installation ailleurs.
- Téléphone / tablette (`js/device.js`, `?mobile=1|0`) : profil `m-mobile` — Éco à 90 % ajusté en direct, ombres
  une image sur six, MSAA 2×, plafond 30 i/s en dernier recours (`window.__fcap`), direction au doigt, interface compacte.

Jeu de direction d'orchestre en Three.js (r160, modules ES via import map) : l'utilisateur bat la
mesure (doigt, souris, clavier ou webcam MediaPipe), l'orchestre suit tempo, nuance et pupitre solo.

## Lancement
- Servir la racine en HTTP (les modules ES ne marchent pas en `file://`) :
  `python3 -m http.server 8765` puis ouvrir `http://localhost:8765/`.
- Aucun bundler, aucune étape de build : `index.html` + `js/*.js` + `valse.mp3`.
- Three.js est chargé depuis `cdn.jsdelivr.net/npm/three@0.160.0` (import map dans `index.html`).
  Toujours une version exacte, jamais `three@latest`.

## Architecture (un module = une responsabilité)
| Module | Rôle |
|---|---|
| `js/main.js` | Point d'entrée : renderer, assemblage de la scène, boucle de rendu, accès `window.__app` |
| `js/core.js` | État global `S`, constantes, utilitaires, RNG déterministe (`srnd`/`spick`), bus `on/emit` |
| `js/audio.js` | Moteur audio (enregistrement, orchestre synthétique 4 pistes, stems), tempo, ictus, jugement de précision |
| `js/gestures.js` | Gestes souris/doigt (ictus anti-rebond, amplitude → nuance), battue 2D |
| `js/tracking.js` | Webcam (contrôleur) + `js/camera/` : détecteur MediaPipe en worker, lecture du corps, temps au point bas, liaison au jeu, aperçu |
| `js/textures.js` | Textures procédurales : couleur, normal maps (Sobel), roughness maps, partitions |
| `js/materials.js` | Bibliothèque de matériaux PBR partagés `M.*` |
| `js/geometry.js` | `P()` / `merge()` : fusion multi-matériaux de pièces (vertex colors + groupes) |
| `js/instruments.js` | Lutherie (violon → contrebasse, archets) et vents/cuivres |
| `js/musicians.js` | Musiciens procéduraux, chef, IK, animation, sélection, chargement `.glb` |
| `js/hall.js` | Salle dorée, parterre, Noël (sapins, boules, guirlandes), neige |
| `js/lighting.js` | HDRI procédurale (PMREM), lumières, projecteurs de pupitre, faisceaux, poussière |
| `js/postprocessing.js` | EffectComposer (MSAA, SSAO, bloom, OutputPass, vignettage), niveaux de qualité |
| `js/cameraRig.js` | Vues : chef (1re personne), derrière le chef, balcon, cinéma ; travelling amorti en solo |
| `js/ui.js` | Accueil (choix du morceau/vue/qualité), réglages à onglets, HUD, partition synchronisée, clavier, bilan |
| `js/pieces.js` | Répertoire : enregistrement, grille de temps, mesure, pupitres, effectif, partition |
| `js/venue.js` | Salle du Grand Auditorium (Philharmonie Luxembourg, `assets/hall/luxembourg.glb`), relief de scène `groundAt(x, z)`, fusion par matériau |
| `js/avatars.js` | Avatars riggés (`assets/avatars/*.glb`) pilotés par le rig procédural : colonne, tête, IK des bras sur la vraie longueur, poignets, doigts, jambes assises |
| `js/network.js` | PeerJS : code de salle MAES-XXXX, reconnexion, latence, compression photo 640×360, Wake Lock |
| `js/session.js` | Rôles (pupitre complet / chef / ingénieur lumière), synchro de la musique côté régie, console DMX |

Le moteur audio, la détection webcam et la logique de jeu (ictus, point d'orgue, solo exclusif)
ne doivent pas changer de comportement lors d'un travail graphique.

## Règles de rendu (strictes)
- **Matériaux** : uniquement `MeshStandardMaterial` et `MeshPhysicalMaterial` (PBR complet :
  `roughness`, `metalness`, `normalMap`, `clearcoat`, `sheen`, `envMapIntensity`…).
  `MeshBasicMaterial` est **interdit**, sauf pour les sources lumineuses émissives
  (ampoules, lampes de pupitre, étoiles, environnement HDRI procédural). Les sprites / points
  additifs (halos, poussière, neige) et le `ShaderMaterial` des faisceaux sont des effets lumineux.
- Ajouter un matériau dans `js/materials.js` (`M.nom`) plutôt que d'en créer un inline.
- Les matériaux `M.*` utilisent `vertexColors: true` : construire les maillages avec
  `build(parts)` / `meshOf(merge(parts))` (qui fournissent l'attribut `color`), jamais
  `new THREE.Mesh(BoxGeometry, M.x)` directement (le maillage serait noir).
- Couleurs : r160 gère la colorimétrie (`ColorManagement`) → `new THREE.Color(0xhex)` suffit,
  ne pas appeler `convertSRGBToLinear()`. Textures couleur en `SRGBColorSpace`, normal/roughness
  en `NoColorSpace`.
- Lumières en unités physiques (candela pour spots/points, lux pour la directionnelle).
- Tone mapping `ACESFilmicToneMapping`, exposition `1.15`, ombres `PCFSoftShadowMap`
  (4096² principale en Ultra, 1024² projecteurs, `normalBias` réglé).
- Tout objet additif/transparent qui ne doit pas assombrir l'occlusion : `userData.noAO = true`.
- Qualité : `eco` (sans ombres/post), `high` (ombres 2048, bloom, MSAA), `ultra` (tout).
  Toute nouvelle fonctionnalité coûteuse doit être désactivable par niveau.

## Musiciens
- Procéduraux par défaut (`js/musicians.js`) ; l'aléatoire passe par `srnd/spick/schance`
  (graine fixe) pour que les captures soient reproductibles.
- Compatibilité `.glb` (Mixamo/Sketchfab) obligatoire : `replaceSectionWithGlb(section, url)`
  masque les musiciens procéduraux du pupitre et joue la première animation au tempo.

## Vérification
- Après toute modification visuelle : `/inspect` (voir `.claude/commands/inspect.md`) —
  3 captures 1920×1080, console sans erreur, rien qui flotte, proportions crédibles.
- `node --check` ne suffit pas (imports navigateur) : la vérification se fait dans Chromium.

## Répertoire et tempo
- Un morceau = une entrée de `PIECES` (`js/pieces.js`) : `url`, `beats` (instants des temps, en s),
  `meter`, `oneUnit` (temps par geste en « battue à 1 »), `downbeat`, `layout` (`symphonic`|`brass`),
  libellés de pupitres, bandes d'isolation, et éventuellement `score` (pages + repères mesure→temps).
- Le morceau est choisi par `?piece=<id>` (la scène est reconstruite au rechargement).
- Le tempo n'a pas de plafond fixe : vitesse = durée nominale du geste / intervalle réel entre
  gestes, bornée à `RATE_MIN`–`RATE_MAX` (×0,35–×2,6) dans `js/audio.js`.
- Ajouter un morceau : déposer l'audio (et les pages JPG) dans `music/<id>/`, extraire la grille
  de temps (suivi de pulsation) dans `music/<id>/beats.js`, déclarer l'entrée dans `PIECES`.
