// main.cpp — Philharmonie Luxembourg · Grand Auditorium (portage natif C++17 / Raylib 5.x)
// ÉTAPE 1 : fenêtre, caméra libre + préréglages, architecture de la salle, ~1 900 sièges instanciés.
// ÉTAPE 2 : projecteurs DMX, faisceaux volumétriques additifs, gobos, brume, console à l'écran (lighting.*).
// ÉTAPE 3 : 86 musiciens + chef, instruments, animation procédurale synchronisée sur le tempo (musicians.*).
//
// Commandes : ZQSD / WASD = se déplacer · clic droit maintenu + souris = regarder · Espace / C = monter / descendre
//             Maj = rapide · molette = avancer · 1-5 = préréglages (Parterre, Balcon, Loge, Chef, Scène)
//             Tab / Maj+Tab = tous les préréglages du HTML · F1 = aide · F12 = capture
//             Concert : Entrée = jouer / arrêter · + / - = tempo
//             Console : 6-0 palettes · F3-F10 mémoires · B noir · X strobe · P pulse · F flash · G gobo · M mouvement · F2 console
// Options (tests) : --preset <id> --cue <0-7> --shot <fichier.png> --frames <n> --bench
#include "raylib.h"
#include "raymath.h"
#include "rlgl.h"
#include "scene_data.hpp"
#include "render_utils.hpp"
#include "lighting.hpp"
#include "musicians.hpp"
#include <vector>
#include <string>
#include <cstdio>
#include <cstring>
#include <cstdlib>
#include <cstdint>

using namespace hall;
using gfx::MeshBuilder;

static Color F(Color c) { return gfx::withFlag(c, gfx::LIT); }    // couleur propre éclairée
static Color E(Color c) { return gfx::withFlag(c, gfx::EMIT); }   // émissive (lampes, panneaux)

// ====================================================================== architecture
// Reproduit les appels Te(...) / Rn(...) du HTML : toutes les pièces fixes sont fusionnées dans un seul Mesh.
static void buildHall(MeshBuilder& B, MeshBuilder& Ceil, const Layout& L) {
    const float bt = L.bt, tb = L.backWall;
    MeshBuilder* cur = &B;   // le plafond et ses équipements vont dans « Ceil » (masqué en vue aérienne, comme le groupe An du HTML)
    auto box = [&](float sx, float sy, float sz, Color c, float x, float y, float z, Vector3 rot = {0, 0, 0}, const Matrix* parent = nullptr) {
        cur->boxAt({x, y, z}, {sx, sy, sz}, c, rot, parent);
    };

    // --- parterre : gradins, sol, balisage des allées
    for (auto& r : L.rows) box(.92f, r.y + .3f, HALF_W * 2 - .2f, F(col::carpet), r.x, (r.y + .3f) / 2 - .3f, 0);
    for (auto& r : L.rows) for (float z : {-5.25f, 5.25f}) box(.3f, .02f, .06f, E(col::glowWarm), r.x - .44f, r.y + .01f, z);
    box(-STAGE_FRONT + 30, .3f, HALF_W * 2, F(col::carpet), 0, -.45f, 0);
    // accoudoirs de bout de rang (armWood) et rampes en laiton
    for (auto& r : L.rows) for (auto& b : PARTERRE_BLOCKS) for (float z : {b[0] - .02f, b[1] + .02f}) box(.06f, .92f, .78f, F(col::armWood), r.x - .02f, r.y + .46f, z);
    for (float z : {-5.25f, 5.25f}) {
        Vector3 prev{}; bool has = false;
        for (size_t i = 9; i < L.rows.size(); i += 3) {
            Vector3 b{L.rows[i].x - .3f, L.rows[i].y, z}, top{b.x, b.y + .95f, z};
            B.tube(b, top, .022f, .022f, 10, F(col::gold));
            if (has) B.tube(prev, top, .024f, .024f, 10, F(col::gold));
            prev = top; has = true;
        }
    }

    // --- balcon du fond, régie, mur du fond
    for (int i = 0; i < 6; i++) { float x = bt + i * .95f, y = 6.6f + i * .42f; box(.95f, .6f, 22, F(col::carpet), x, y - .3f, 0); }
    box(.3f, 1, 22, F(col::darkWood), bt - .6f, 6.6f, 0);
    box(.08f, .06f, 22, F(col::rail), bt - .62f, 7.65f, 0);
    box(1.5f, 6.4f, HALF_W * 2, F(col::darkWood), bt - .5f, 3, 0);
    box(.6f, CEIL_Y, HALF_W * 2 + 12, F(col::black), tb, CEIL_Y / 2, 0);
    box(tb - bt + 1.5f, .8f, 24, F(col::ceiling), (bt + tb) / 2 - .3f, 12.6f, 0);
    box(.3f, 3.4f, 24, F(col::black), bt - .85f, 14.4f, 0);
    for (int i = -4; i <= 4; i++) box(.05f, 1, 2.3f, E(col::window), bt - 1.02f, 14.6f, i * 2.5f);
    for (int i = -5; i <= 5; i++) for (int e = 0; e < 3; e++) box(.12f, .02f, .12f, E(col::glowWarm), bt + .8f + e * 1.8f, 12.19f, i * 2.f);

    // --- plateau, estrades, chœur
    box(STAGE_FRONT - STAGE_BACK, STAGE_Y, 24, F(col::stage), (STAGE_FRONT + STAGE_BACK) / 2, STAGE_Y / 2, 0);
    box(.05f, STAGE_Y, 24, F(col::darkWood), STAGE_FRONT + .02f, STAGE_Y / 2, 0);
    box(.12f, .08f, 24, F(col::acoustic), STAGE_FRONT + .05f, STAGE_Y, 0);
    for (auto& r : RISERS) box(1.9f, r[1], r[2], F(col::stage), r[0], STAGE_Y + r[1] / 2, 0);
    for (int i = 0; i < 4; i++) { float x = STAGE_BACK - .6f - i * .95f, h = STAGE_Y + 1.2f + i * .5f; box(.95f, h, 24, F(col::darkWood), x, h / 2, 0); }
    box(.15f, .9f, 24, F(col::darkWood), STAGE_BACK - .1f, STAGE_Y + 1.65f, 0);
    for (int d : {-1, 1}) for (int m = 0; m < 5; m++)   // escaliers latéraux de scène
        box(.32f, (m + 1) * STAGE_Y / 5, 1.6f, F(col::stepWood), STAGE_FRONT + .16f + (4 - m) * .32f, (m + 1) * STAGE_Y / 10, d * 12.6f);
    box(1.1f, .25f, 1.1f, F(col::stand), -11.5f, STAGE_Y + .125f, 0);    // podium du chef

    // --- orgue : buffet, tuyaux de façade (5 tourelles), montants
    {
        const float y0 = STAGE_Y + 3.2f, ox = ORGAN_X;
        box(1.6f, 12, 13, F(col::organCase), ox - .6f, y0 + 6, 0);
        box(3, .4f, 14, F(col::organCase), ox - .1f, y0 + 12.2f, 0);
        const float towers[5][3] = {{-5.2f, 1.2f, 9.5f}, {-2.8f, 1.4f, 8}, {0, 2.4f, 10.8f}, {2.8f, 1.4f, 8}, {5.2f, 1.2f, 9.5f}};
        for (auto& t : towers) {
            int n = (int)std::round(t[1] / .22f);
            for (int f = 0; f < n; f++) {
                float p = (float)f / (n - 1) - .5f, h = t[2] * (1 - std::fabs(p) * .55f), r = .07f + .05f * (h / 11);
                float by = y0 + .8f + (t[2] - h) * .15f;
                B.cylinder(MatrixTranslate(ox + .35f, by + h / 2, t[0] + p * t[1]), r, r, h, 14, F(col::pipe), false);
                B.cylinder(MatrixTranslate(ox + .35f, by - .12f, t[0] + p * t[1]), r * .2f, r, .24f, 10, F(col::pipe), false);   // pied conique
            }
            box(.5f, .5f, t[1] + .4f, F(col::organCase), ox + .35f, y0 + .5f, t[0]);
        }
        for (float d : {-6.6f, -4.f, -1.6f, 1.6f, 4.f, 6.6f}) box(.35f, 11.4f, .28f, F(col::organCase), ox + .15f, y0 + 5.9f, d);
        box(.6f, .5f, 14, F(col::organCase), ox + .2f, y0 + 11.6f, 0);
        box(.06f, .18f, 12, F(col::black), ox + .47f, y0 + 2, 0);
    }

    // --- murs latéraux bas : soubassement + lames acoustiques orientées (Lo, ~900 lames)
    {
        const float rx[6] = {.06f, -.04f, .1f, 0, -.08f, .04f}, ry[6] = {.25f, -.15f, .1f, -.3f, .2f, -.05f};
        for (int t : {-1, 1}) {
            box(HP - R_BACK, BALC_Y + .5f, .3f, F(col::darkWood), (R_BACK + HP) / 2 - 2, (BALC_Y + .5f) / 2 - .5f, t * (HALF_W + .2f));
            for (float n = STAGE_BACK; n < bt - .6f; n += .46f) {
                int s = (int)std::lround(n / .46f) % 6; if (s < 0) s += 6;
                float a = floorAt(L, n), l = BALC_Y - a - .1f;
                for (int c = 0; c < 2; c++) {
                    float h = l / 2 - .05f;
                    box(.42f, h, .12f, F(col::slat), n, a + h / 2 + c * (l / 2) + .05f, t * (HALF_W - .06f), {rx[s] * (c ? -1 : 1), ry[s] * (c ? -.6f : 1), 0});
                }
            }
            box(bt - STAGE_BACK, .12f, .5f, F(col::darkWood), (bt + STAGE_BACK) / 2, BALC_Y - .05f, t * (HALF_W - .1f));
            box(bt - STAGE_BACK, .05f, .08f, F(col::darkWood), (bt + STAGE_BACK) / 2, BALC_Y - 2.6f, t * (HALF_W - .2f));
            for (float x : {-3.f, 6.f, bt - 1}) {   // portes de salle et panneaux de sortie
                float y = floorAt(L, x - .8f), z = t * (HALF_W - .14f);
                box(1.5f, 2.45f, .08f, F(col::black), x, y + 1.22f, t * (HALF_W - .03f));
                box(.66f, 2.2f, .05f, F(col::darkWood), x - .35f, y + 1.1f, z); box(.66f, 2.2f, .05f, F(col::darkWood), x + .35f, y + 1.1f, z);
                box(.1f, 2.4f, .14f, F(col::armWood), x - .74f, y + 1.2f, z); box(.1f, 2.4f, .14f, F(col::armWood), x + .74f, y + 1.2f, z);
                box(1.58f, .1f, .14f, F(col::armWood), x, y + 2.42f, z);
                box(.36f, .16f, .03f, E(col::exitSign), x, BALC_Y - .9f, t * (HALF_W - .08f));
            }
        }
    }

    // --- balcons latéraux (3 rangs par côté), garde-corps, potelets
    for (int i : {-1, 1}) {
        box(tb - R_BACK, .4f, 6, F(col::darkWood), (tb + R_BACK) / 2, BALC_Y + .2f, i * (BALC_Z + 3));
        box(tb - STAGE_BACK - 2, .85f, .12f, F(col::darkWood), (bt + STAGE_BACK) / 2, BALC_Y + .82f, i * (BALC_Z - .1f));
        box(bt - STAGE_BACK, .06f, .12f, F(col::rail), (bt + STAGE_BACK) / 2, BALC_Y + 1.28f, i * (BALC_Z - .1f));
        box(bt - STAGE_BACK, .07f, .26f, F(col::armWood), (bt + STAGE_BACK) / 2, BALC_Y + 1.26f, i * (BALC_Z - .1f));
        box(bt - STAGE_BACK - .2f, .025f, .03f, E(col::glowWarm), (bt + STAGE_BACK) / 2, BALC_Y + 1.2f, i * (BALC_Z - .2f));
        for (float e = STAGE_BACK; e < bt; e += 1.5f) box(.03f, .5f, .03f, F(col::steel), e, BALC_Y + 1, i * (BALC_Z - .1f));
        for (int e = 0; e < 3; e++) {
            float z = i * (BALC_Z + .6f + e * .95f);
            box(tb - STAGE_BACK, e ? e * .42f : .01f, .95f, F(col::carpet), (tb + STAGE_BACK) / 2, BALC_Y + .4f + e * .42f / 2, z);
        }
        float zw = i * (BALC_Z + 3.35f);                    // paroi arrière des balcons + appliques
        box(tb - R_BACK, 2.6f, .12f, F(col::darkWood), (tb + R_BACK) / 2, BALC_Y + 1.7f, zw + i * .06f);
        for (float x = R_BACK + 3; x < tb - 2; x += 4.2f) box(.16f, .12f, .06f, E(col::glowWarm), x, BALC_Y + 2.75f, zw - i * .07f);
    }

    // --- tours de loges (4 par côté, 3 niveaux) : la signature de la salle
    for (int i : {-1, 1}) {
        box(tb - R_BACK, CEIL_Y, .5f, F(col::black), (tb + R_BACK) / 2, CEIL_Y / 2, i * (TOWER_Z + 6));
        cur = &Ceil; box(tb - R_BACK, .3f, 10, F(col::black), (tb + R_BACK) / 2, CEIL_Y, i * (TOWER_Z + 1)); cur = &B;
        for (int t = 0; t < 4; t++) {
            Matrix g = towerMatrix(i, t);
            const float s = BALC_Y + 2.4f + (t % 2) * .6f, o = 3.6f, l = 4.6f, Vt = TOWER_W;
            const float a = std::min(s + 3 * o + 1.4f, CEIL_Y - 1);
            box(.7f, a - BALC_Y, l, F(col::plaster), -Vt / 2 + .35f, (a + BALC_Y) / 2, l / 2, {}, &g);
            box(.7f, a - BALC_Y, l, F(col::plaster), Vt / 2 - .35f, (a + BALC_Y) / 2, l / 2, {}, &g);
            box(Vt, s - BALC_Y - .2f, l - 1.2f, F(col::plasterUnder), 0, (s + BALC_Y) / 2 + .3f, l / 2 + .6f, {}, &g);
            box(Vt, a - (s + 3 * o) + .3f, l, F(col::plaster), 0, (a + s + 3 * o) / 2, l / 2, {}, &g);
            box(Vt - .2f, .25f, 2.6f, F(col::plasterUnder), 0, BALC_Y + .6f, 1.2f, {-.45f, 0, 0}, &g);
            box(Vt + .3f, .22f, l + .3f, F(col::plaster), 0, a + .05f, l / 2 - .15f, {}, &g);
            box(Vt - .6f, .03f, .05f, E(col::glowWarm), 0, a - .12f, -.04f, {}, &g);
            for (int u = 0; u < 3; u++) {
                float f = s + u * o, p = .5f + (u % 2) * .25f;
                box(Vt - 1.2f, .35f, l + p, F(col::plaster), 0, f, (l - p) / 2, {}, &g);
                box(Vt - 1.2f, .75f, .16f, F(col::plaster), 0, f + .55f, -p + .08f, {}, &g);
                box(Vt - 1.2f, .05f, .08f, F(col::rail), 0, f + 1.05f, -p + .08f, {}, &g);
                box(Vt - 1.4f, o - .35f, .12f, E(col::warm), 0, f + o / 2, l - .3f, {}, &g);        // fond de loge éclairé
                box(Vt - 1.4f, .06f, l - .4f, F(col::warmCeil), 0, f + o - .22f, l / 2, {}, &g);
                box(.06f, o - .4f, l - .6f, F(col::warmSide), -Vt / 2 + .72f, f + o / 2, l / 2 + .2f, {}, &g);
                box(.06f, o - .4f, l - .6f, F(col::warmSide), Vt / 2 - .72f, f + o / 2, l / 2 + .2f, {}, &g);
                for (float x : {-1.6f, 0.f, 1.6f}) box(.14f, .02f, .14f, E(col::glowWarm), x, f + o - .26f, .6f, {}, &g);
                for (float x : {-Vt / 2 + .35f, Vt / 2 - .35f}) {
                    box(.12f, .2f, .06f, F(col::gold), x, f + 2.1f, -.05f, {}, &g);
                    box(.08f, .05f, .03f, E(col::glowWarm), x, f + 2.24f, -.08f, {}, &g);
                }
            }
            for (int q = 0; q <= 3; q++) box(Vt + .02f, .03f, .02f, F(col::boxFloor), 0, s + q * o - .19f, -.012f, {}, &g);
        }
    }

    // --- lames verticales entre les tours (≈ 600) : rythme vertical des murs
    {
        std::vector<float> xs(std::begin(TOWERS_X), std::end(TOWERS_X)); std::sort(xs.begin(), xs.end());
        std::vector<std::pair<float, float>> gaps;
        for (size_t v = 0; v + 1 < xs.size(); v++) gaps.push_back({xs[v] + TOWER_W / 2 + .15f, xs[v + 1] - TOWER_W / 2 - .15f});
        gaps.push_back({R_BACK + .5f, xs.front() - TOWER_W / 2 - .15f}); gaps.push_back({xs.back() + TOWER_W / 2 + .15f, tb - .6f});
        const float u = BALC_Y + 3, f = CEIL_Y - 1.2f, p = f - u;
        for (int v : {-1, 1}) for (auto& g : gaps) {
            float z = v * (TOWER_Z + 4.2f);
            for (float x = g.first; x <= g.second; x += .32f) box(.05f, p, .3f, F(col::armWood), x, u + p / 2, z, {0, .25f * std::sin(x * 2.1f), 0});
            box(.08f, p, .04f, E(col::glowWarm), (g.first + g.second) / 2, u + p / 2, z + v * .35f);
        }
    }

    // --- diffuseurs acoustiques (≈ 4 200 blocs de profondeur variable) sur les murs hauts et le fond
    for (int d : {-1, 1}) {
        float m = d * (TOWER_Z + 6) - d * .25f;
        for (float v = R_BACK + .5f; v < tb - .5f; v += .9f) for (float x = BALC_Y + 1; x < CEIL_Y - .6f; x += .9f) {
            float S = .06f + std::pow(std::sin(v * 3.1f + x * 1.7f) * .5f + .5f, 2.f) * .32f;
            box(.84f, .84f, S, F(col::acoustic), v, x, m - d * S / 2);
        }
    }
    for (float d = -13.5f; d <= 13.5f; d += .9f) for (float m = 15.4f; m < CEIL_Y - .6f; m += .9f) {
        float v = .06f + std::pow(std::cos(d * 2.3f + m * 1.3f) * .5f + .5f, 2.f) * .3f;
        box(v, .84f, .84f, F(col::acoustic), tb - .3f - v / 2, m, d);
    }

    // --- plafond, poutres techniques, passerelles, réflecteur acoustique au-dessus de l'orchestre
    cur = &Ceil;
    box(tb - R_BACK + 4, .4f, 2 * (TOWER_Z + 7), F(col::ceiling), (tb + R_BACK) / 2, CEIL_Y + .2f, 0);
    for (int z = -12; z <= 12; z += 4) box(tb - R_BACK, .18f, .18f, F(col::stand), (tb + R_BACK) / 2, CEIL_Y - 2.2f, (float)z);
    for (float x = R_BACK + 2; x < tb; x += 3) box(.12f, .12f, 26, F(col::stand), x, CEIL_Y - 2, 0);
    for (float d : {-6.5f, 6.5f}) {
        box(tb - R_BACK - 4, .05f, 1, F(col::steel), (tb + R_BACK) / 2, CEIL_Y - 4.2f, d);
        for (float m : {-.5f, .5f}) { box(tb - R_BACK - 4, .04f, .04f, F(col::stand), (tb + R_BACK) / 2, CEIL_Y - 3.2f, d + m); box(tb - R_BACK - 4, .03f, .03f, F(col::stand), (tb + R_BACK) / 2, CEIL_Y - 3.7f, d + m); }
        for (float x = R_BACK + 3; x < tb - 2; x += 3) for (float v : {-.5f, .5f}) box(.03f, 4.2f, .03f, F(col::stand), x, CEIL_Y - 2.1f, d + v);
    }
    {
        Matrix g = MatrixMultiply(MatrixRotateZ(-.08f), MatrixTranslate(-15.5f, 15.5f, 0));
        for (int e = -6; e <= 6; e++) box(9.5f, .12f, 1.3f, F(col::ceiling), 0, std::sin(e * .7f) * .12f, e * 1.45f, {}, &g);
        for (int e = -5; e <= 5; e += 2) box(.08f, .02f, .08f, E(col::glow), 3.5f, -.08f, e * 1.45f, {}, &g);
    }
    for (float z : WASH_Z) {   // projecteurs de face suspendus (corps + lentille)
        Ceil.cylinder(MatrixTranslate(-2, CEIL_Y - 3, z), .28f, .35f, .5f, 16, F(col::stand));
        Ceil.cylinder(MatrixTranslate(-2, CEIL_Y - 3.26f, z), .26f, .26f, .01f, 16, E(col::glow));
    }
    for (float x : {-9.f, 6.f, 12.f}) for (int e : {-5, -3, -1, 1, 3, 5}) box(.3f, .06f, .3f, E(col::glow), x, CEIL_Y - 2.3f, e * 1.4f);
}

// ---------------------------------------------------------------------- géométrie d'un fauteuil (Vy + Gy + Wy)
static Mesh buildSeatMesh() {
    MeshBuilder B;
    const Color fabric = gfx::withFlag(WHITE, gfx::TINT);                     // teinté : bleu (parterre) / gris
    B.boxAt({0, .45f, 0}, {.5f, .13f, .48f}, fabric);                         // assise
    B.boxAt({0, .82f, .255f}, {.42f, .56f, .11f}, fabric, {-.18f, 0, 0});      // dossier rembourré
    B.boxAt({0, .82f, .27f}, {.5f, .64f, .1f}, F(col::seatShell), {-.18f, 0, 0});   // coque du dossier
    B.boxAt({-.275f, .3f, .05f}, {.05f, .6f, .5f}, F(col::seatShell));        // flancs
    B.boxAt({.275f, .3f, .05f}, {.05f, .6f, .5f}, F(col::seatShell));
    B.boxAt({0, .8f, .335f}, {.52f, .6f, .025f}, F(col::seatShell), {-.18f, 0, 0});
    B.boxAt({-.275f, .62f, .02f}, {.075f, .035f, .46f}, F(col::armWood));      // accoudoirs bois
    B.boxAt({.275f, .62f, .02f}, {.075f, .035f, .46f}, F(col::armWood));
    return B.upload();
}

// ---------------------------------------------------------------------- caméra
struct FreeCamera {
    Camera3D cam{};
    float yaw = 0, pitch = 0;
    // transition entre préréglages : courbe de Bézier relevée au milieu (fonction Fo du HTML)
    bool moving = false; float t0 = 0, dur = 0;
    Vector3 fromP{}, fromT{}, ctrl{}, toP{}, toT{}; float fromFov = 50, toFov = 50;

    void lookAtTarget() {
        Vector3 d = Vector3Normalize(Vector3Subtract(cam.target, cam.position));
        yaw = std::atan2(d.x, d.z); pitch = std::asin(Clamp(d.y, -1.f, 1.f));
    }
    void jump(const CamPreset& p) { cam.position = p.p; cam.target = p.t; cam.fovy = p.fov; moving = false; lookAtTarget(); }
    void flyTo(const CamPreset& p, float now) {
        fromP = cam.position; fromT = cam.target; fromFov = cam.fovy; toP = p.p; toT = p.t; toFov = p.fov;
        float dist = Vector3Distance(fromP, toP);
        ctrl = Vector3Scale(Vector3Add(fromP, toP), .5f); ctrl.z *= .35f;
        ctrl.y = std::min(CEIL_Y - 5, std::max(fromP.y, toP.y) + dist * .12f);
        dur = std::max(1.8f, .9f + dist * .045f); t0 = now; moving = true;
    }
    void update(float dt, float now, bool mouseFree = true) {
        if (moving) {
            float k = std::min(1.f, (now - t0) / dur), e = k < .5f ? 4 * k * k * k : 1 - std::pow(-2 * k + 2, 3.f) / 2;
            float u = 1 - e;
            cam.position = Vector3Add(Vector3Add(Vector3Scale(fromP, u * u), Vector3Scale(ctrl, 2 * u * e)), Vector3Scale(toP, e * e));
            cam.target = Vector3Lerp(fromT, toT, e); cam.fovy = Lerp(fromFov, toFov, e);
            if (k >= 1) { moving = false; lookAtTarget(); }
        }
        // souris : regard libre avec le clic droit
        bool look = mouseFree && IsMouseButtonDown(MOUSE_BUTTON_RIGHT);
        Vector2 md = GetMouseDelta();
        if (look && (md.x != 0 || md.y != 0)) { if (moving) { moving = false; lookAtTarget(); } yaw -= md.x * .0035f; pitch = Clamp(pitch - md.y * .0035f, -1.45f, 1.45f); }
        // clavier : ZQSD (AZERTY) ou WASD (QWERTY) — les deux sont acceptés
        Vector3 fwd = {std::sin(yaw) * std::cos(pitch), std::sin(pitch), std::cos(yaw) * std::cos(pitch)};
        Vector3 right = Vector3Normalize(Vector3CrossProduct(fwd, {0, 1, 0}));
        Vector3 mv = {0, 0, 0};
        if (IsKeyDown(KEY_W) || IsKeyDown(KEY_Z) || IsKeyDown(KEY_UP)) mv = Vector3Add(mv, fwd);
        if (IsKeyDown(KEY_S) || IsKeyDown(KEY_DOWN)) mv = Vector3Subtract(mv, fwd);
        if (IsKeyDown(KEY_D) || IsKeyDown(KEY_RIGHT)) mv = Vector3Add(mv, right);
        if (IsKeyDown(KEY_A) || IsKeyDown(KEY_Q) || IsKeyDown(KEY_LEFT)) mv = Vector3Subtract(mv, right);
        if (IsKeyDown(KEY_SPACE) || IsKeyDown(KEY_E)) mv.y += 1;
        if (IsKeyDown(KEY_C) || IsKeyDown(KEY_LEFT_CONTROL)) mv.y -= 1;
        float wheel = mouseFree ? GetMouseWheelMove() : 0.f;
        float speed = (IsKeyDown(KEY_LEFT_SHIFT) ? 18.f : 6.f) * dt;
        if (Vector3LengthSqr(mv) > 0 || wheel != 0) {
            if (moving) { moving = false; lookAtTarget(); }
            if (Vector3LengthSqr(mv) > 0) cam.position = Vector3Add(cam.position, Vector3Scale(Vector3Normalize(mv), speed));
            cam.position = Vector3Add(cam.position, Vector3Scale(fwd, wheel * 1.2f));
        }
        if (!moving) {
            fwd = {std::sin(yaw) * std::cos(pitch), std::sin(pitch), std::cos(yaw) * std::cos(pitch)};
            cam.target = Vector3Add(cam.position, Vector3Scale(fwd, 10));
        }
    }
};

// ====================================================================== programme
int main(int argc, char** argv) {
    std::string shot, presetArg; int frames = 0, cueArg = -1; bool bench = false;
    for (int i = 1; i < argc; i++) {
        if (!strcmp(argv[i], "--shot") && i + 1 < argc) shot = argv[++i];
        else if (!strcmp(argv[i], "--preset") && i + 1 < argc) presetArg = argv[++i];
        else if (!strcmp(argv[i], "--frames") && i + 1 < argc) frames = atoi(argv[++i]);
        else if (!strcmp(argv[i], "--bench")) bench = true;
        else if (!strcmp(argv[i], "--cue") && i + 1 < argc) cueArg = atoi(argv[++i]);
    }

    SetConfigFlags(FLAG_MSAA_4X_HINT | FLAG_WINDOW_RESIZABLE | FLAG_VSYNC_HINT);
    InitWindow(1600, 900, "Philharmonie Luxembourg - Grand Auditorium");
    SetTargetFPS(bench ? 0 : 60);
    rlSetClipPlanes(.1, 400.0);

    // --- données et géométrie (construites une fois)
    const Layout layout = makeLayout();
    const auto presets = makePresets(layout);
    const auto seats = makeSeats(layout);

    gfx::SceneShader shader; shader.load();
    MeshBuilder hb, cb; buildHall(hb, cb, layout);
    const int hallTris = (int)(hb.vertexCount() + cb.vertexCount()) / 3;
    Mesh hallMesh = hb.upload(), ceilMesh = cb.upload(); hb.clear(); cb.clear();
    Material hallMat = gfx::makeMaterial(shader.stat);

    // sièges : 1 mesh, 6 lots instanciés (bleu/gris × 3 nuances, comme setColorAt 0,86–1,06 du HTML)
    Mesh seatMesh = buildSeatMesh();
    std::vector<Matrix> seatXf[6];
    for (size_t k = 0; k < seats.size(); k++) {
        const Seat& s = seats[k];
        int shade = (int)(((uint32_t)k * 2654435761u) >> 7 & 0xFFFF) % 3;   // nuance pseudo-aléatoire stable (0..2)
        seatXf[(s.blue ? 0 : 3) + shade].push_back(MatrixMultiply(MatrixRotateY(s.rotY), MatrixTranslate(s.pos.x, s.pos.y, s.pos.z)));
    }
    Material seatMat[6];
    for (int k = 0; k < 6; k++) {
        Color base = k < 3 ? col::blueSeat : col::greySeat; float f = .88f + .08f * (k % 3);
        seatMat[k] = gfx::makeMaterial(shader.inst, Color{(unsigned char)(base.r * f), (unsigned char)(base.g * f), (unsigned char)(base.b * f), 255});
    }

    // --- ÉTAPE 2 : éclairage scénique et console DMX
    gfx::LightRig rig;
    dmx::Lighting lighting; lighting.init(layout);
    gfx::bindGoboAtlas(shader.stat, hallMat, lighting.atlas());
    for (auto& m : seatMat) gfx::bindGoboAtlas(shader.inst, m, lighting.atlas());
    if (cueArg >= 0 && cueArg < 8) { lighting.S.fadeMs = 0; lighting.applyCue(cueArg); lighting.S.fadeMs = 1000; }
    // --- ÉTAPE 3 : orchestre (positions et pupitres repris du HTML)
    orch::Orchestra orchestra; orchestra.init(makeStageLayout());
    float bpm = 100, beats = 0;   // horloge musicale commune : musiciens, chef, effets lumineux
    bool playing = true;
    bool uiCapture = false;

    FreeCamera fc; fc.cam.up = {0, 1, 0}; fc.cam.projection = CAMERA_PERSPECTIVE;
    int current = 0;
    for (size_t i = 0; i < presets.size(); i++) if (presetArg == presets[i].id) current = (int)i;
    fc.jump(presets[current]);
    bool help = true; double fpsAcc = 0; int fpsN = 0;

    for (int frame = 0; !WindowShouldClose(); frame++) {
        float dt = GetFrameTime(), now = (float)GetTime();
        // préréglages 1–5 (Parterre, Balcon, Loge, Chef, Scène) et Tab pour les 14 vues du HTML
        for (int k = 0; k < 5; k++) if (IsKeyPressed(KEY_ONE + k)) { current = k; fc.flyTo(presets[k], now); }
        if (IsKeyPressed(KEY_TAB)) { current = (current + (IsKeyDown(KEY_LEFT_SHIFT) ? (int)presets.size() - 1 : 1)) % (int)presets.size(); fc.flyTo(presets[current], now); }
        if (IsKeyPressed(KEY_F1)) help = !help;
        lighting.handleKeys();
        fc.update(dt, now, !uiCapture);
        if (IsKeyPressed(KEY_ENTER) || IsKeyPressed(KEY_KP_ENTER)) playing = !playing;
        if (IsKeyPressed(KEY_EQUAL) || IsKeyPressed(KEY_KP_ADD)) bpm = std::min(200.f, bpm + 5);
        if (IsKeyPressed(KEY_MINUS) || IsKeyPressed(KEY_KP_SUBTRACT)) bpm = std::max(40.f, bpm - 5);
        if (playing) beats += dt * bpm / 60.f;
        orchestra.update(beats, playing);
        lighting.update(dt, now, beats - std::floor(beats), rig);

        BeginDrawing();
        ClearBackground(Color{4, 4, 6, 255});
        BeginMode3D(fc.cam);
        shader.apply(rig, fc.cam.position);
        DrawMesh(hallMesh, hallMat, MatrixIdentity());
        if (fc.cam.position.y < CEIL_Y - .3f) DrawMesh(ceilMesh, hallMat, MatrixIdentity());   // vue aérienne : toit ôté
        for (int k = 0; k < 6; k++) if (!seatXf[k].empty()) DrawMeshInstanced(seatMesh, seatMat[k], seatXf[k].data(), (int)seatXf[k].size());
        orchestra.draw(rig, fc.cam.position, shader.stat);
        lighting.drawBeams(fc.cam);   // faisceaux additifs après l'opaque
        EndMode3D();

        // --- HUD
        DrawRectangle(14, 14, 520, help ? 150 : 56, Color{8, 8, 12, 190});
        DrawText("Philharmonie Luxembourg - Grand Auditorium", 26, 22, 18, Color{233, 199, 123, 255});
        DrawText(TextFormat("%i FPS  |  %i sieges  |  %i musiciens  |  %s", GetFPS(), (int)seats.size(), orchestra.count(), presets[current].name), 26, 44, 14, RAYWHITE);
        if (help) {
            DrawText("ZQSD / WASD : se deplacer   Maj : rapide", 26, 70, 14, LIGHTGRAY);
            DrawText("Clic droit + souris : regarder   Molette : avancer", 26, 88, 14, LIGHTGRAY);
            DrawText(TextFormat("Espace / C : monter / descendre   Entree : %s   +/- : %i bpm", playing ? "pause" : "jouer", (int)bpm), 26, 106, 14, LIGHTGRAY);
            DrawText("1-5 : Parterre Balcon Loge Chef Scene   Tab : 14 vues", 26, 124, 14, LIGHTGRAY);
            DrawText(TextFormat("F1 : aide   F12 : capture (raylib)   %i triangles fixes", hallTris), 26, 142, 14, GRAY);
        }
        uiCapture = lighting.drawConsole(GetScreenWidth(), GetScreenHeight());
        bool last = frames && frame >= frames;
        if (last && !shot.empty()) TakeScreenshot(shot.c_str());   // avant l'échange des tampons
        EndDrawing();

        if (frame > 30) { fpsAcc += GetFrameTime(); fpsN++; }
        if (last) break;
    }
    if (bench && fpsN) printf("frames=%d avg_ms=%.2f fps=%.1f seats=%zu hall_tris=%d\n", fpsN, 1000 * fpsAcc / fpsN, fpsN / fpsAcc, seats.size(), hallTris);

    lighting.unload();
    orchestra.unload();
    UnloadMesh(hallMesh); UnloadMesh(ceilMesh); UnloadMesh(seatMesh);
    MemFree(hallMat.maps); for (auto& m : seatMat) MemFree(m.maps);   // shaders partagés : libérés une seule fois ci-dessous
    shader.unload();
    CloseWindow();
    return 0;
}
