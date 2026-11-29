# Philharmonie de Noël — règles du projet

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
| `js/gestures.js` | Gestes (ictus anti-rebond, amplitude → nuance), pointeur, webcam MediaPipe Hands, battue 2D |
| `js/textures.js` | Textures procédurales : couleur, normal maps (Sobel), roughness maps, partitions |
| `js/materials.js` | Bibliothèque de matériaux PBR partagés `M.*` |
| `js/geometry.js` | `P()` / `merge()` : fusion multi-matériaux de pièces (vertex colors + groupes) |
| `js/instruments.js` | Lutherie (violon → contrebasse, archets) et vents/cuivres |
| `js/musicians.js` | Musiciens procéduraux, chef, IK, animation, sélection, chargement `.glb` |
| `js/hall.js` | Salle dorée, parterre, Noël (sapins, boules, guirlandes), neige |
| `js/lighting.js` | HDRI procédurale (PMREM), lumières, projecteurs de pupitre, faisceaux, poussière |
| `js/postprocessing.js` | EffectComposer (MSAA, SSAO, bloom, OutputPass, vignettage), niveaux de qualité |
| `js/cameraRig.js` | Caméra : ouverture, plan du chef, travelling amorti en solo |
| `js/ui.js` | Modale, réglages, HUD, clavier, bilan final |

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
