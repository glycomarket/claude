# Philharmonie Luxembourg — version native (C++17 / Raylib 5.5)

Portage du fichier `src/Philharmonie_Luxembourg_3D.html` : mêmes dimensions, mêmes 1 883 sièges, mêmes
préréglages de caméra, mêmes projecteurs. Aucune dépendance autre que Raylib et la bibliothèque standard.

## Compiler

### Avec CMake (Windows, Linux, macOS) — Raylib 5.5 est téléchargé automatiquement
```
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build --config Release
```
Exécutable : `build/philharmonie` (ou `build\Release\philharmonie.exe` avec Visual Studio).

### Windows avec g++ (MinGW-w64) et la version précompilée de Raylib
Télécharger `raylib-5.5_win64_mingw-w64.zip` (page des versions de Raylib), le décompresser dans `C:\raylib`, puis :
```
g++ -std=c++17 -O2 src/*.cpp -o philharmonie.exe -IC:/raylib/include -LC:/raylib/lib -lraylib -lopengl32 -lgdi32 -lwinmm -mwindows
```
(Retirer `-mwindows` pour garder la console et voir les messages.)

## Commandes
| Touche | Action |
|---|---|
| ZQSD / WASD, flèches | se déplacer (Maj = rapide) |
| clic droit + souris | regarder |
| molette | avancer / reculer |
| Espace / C | monter / descendre |
| 1 à 5 | Parterre · Balcon · Loge · Chef · Scène (vol animé comme dans le HTML) |
| Tab / Maj+Tab | les 14 vues du HTML |
| F1 | aide · F12 : capture d'écran |

Options de test : `--preset chef --frames 60 --shot capture.png --bench`.

## Organisation
| Fichier | Rôle |
|---|---|
| `src/scene_data.hpp` | dimensions, couleurs, gradins, sièges, préréglages, projecteurs (extraits du HTML) |
| `src/render_utils.hpp` | fusion de géométrie (1 appel de dessin pour toute l'architecture), shaders d'éclairage |
| `src/main.cpp` | fenêtre, caméra, construction de la salle, boucle de rendu |

Rendu : toute l'architecture fixe (≈ 50 000 triangles, dont 4 200 diffuseurs et 1 500 lames) est fusionnée en
deux maillages statiques ; les sièges sont dessinés avec `DrawMeshInstanced` (6 lots : bleu/gris × 3 nuances).
