// scene_data.hpp — données de la salle, extraites du fichier HTML (Philharmonie_Luxembourg_3D.html)
// Repère identique à Three.js : x vers le fond de salle (la scène est côté x < 0), y vers le haut,
// z dans la largeur. Unités : mètres. Les noms entre parenthèses rappellent les variables du HTML.
#pragma once
#include "raylib.h"
#include "raymath.h"
#include <vector>
#include <string>
#include <cmath>
#include <algorithm>

namespace hall {

// ------------------------------------------------------------------ dimensions
constexpr float R_BACK   = -27.0f;   // (Rt) mur derrière l'orgue
constexpr float HP       = 21.0f;    // (hp) fin des murs bas latéraux
constexpr float HALF_W   = 14.0f;    // (ii) demi-largeur du parterre
constexpr float BALC_Y   = 5.4f;     // (gt) niveau des balcons latéraux
constexpr float CEIL_Y   = 24.0f;    // (rt) hauteur sous plafond
constexpr float STAGE_Y  = 1.1f;     // (mt) hauteur du plateau
constexpr float STAGE_FRONT = -10.5f;// (Fi) nez de scène
constexpr float STAGE_BACK  = -21.5f;// (Ft) fond de scène
constexpr float BALC_Z   = HALF_W + 0.3f;   // (_i) bord des balcons latéraux
constexpr float TOWER_Z  = BALC_Z + 3.6f;   // (Us) façade des tours de loges
constexpr float TOWER_W  = 6.6f;            // (Vt) largeur d'une tour
constexpr float ORGAN_X  = STAGE_BACK - 4.6f;// (Oi)
constexpr float TOWERS_X[4] = {-18.5f, -8.2f, 2.0f, 12.0f};   // ($u)
// estrades des pupitres (Ky) : x, hauteur, largeur
constexpr float RISERS[3][3] = {{-17.2f, .25f, 15}, {-19.2f, .5f, 17}, {-21.0f, .75f, 19}};
inline float riserH(float x) { return x < -20.05f ? .75f : x < -18.15f ? .5f : x < -16.2f ? .25f : 0.f; }

// ------------------------------------------------------------------ couleurs (matériaux « re » du HTML)
inline constexpr Color hex(unsigned v) { return Color{(unsigned char)(v >> 16), (unsigned char)(v >> 8), (unsigned char)v, 255}; }
namespace col {
constexpr Color black = hex(0x0B0C0F), ceiling = hex(0x3A322C), stage = hex(0xB98552), darkWood = hex(0x7A4E34),
    slat = hex(0x8E6246), plaster = hex(0xD7B49C), plasterUnder = hex(0x9E6E5E), warm = hex(0xFFD7A0),
    warmSide = hex(0xD09060), warmCeil = hex(0x8A5A30), blueSeat = hex(0x1E3496), greySeat = hex(0x5A5F69),
    seatShell = hex(0x15161B), armWood = hex(0xC09070), stepWood = hex(0x9A7060), carpet = hex(0x3B2622),
    rail = hex(0x8A2A22), steel = hex(0xB0B8BE), chair = hex(0x0A0B0D), stand = hex(0x0E0F12), paper = hex(0x8A857A),
    piano = hex(0x050505), gold = hex(0xC8962A), pipe = hex(0xA8A8A2), organCase = hex(0xA8784E),
    glow = hex(0xFFFFFF), glowWarm = hex(0xFFD8A0), exitSign = hex(0x2BFF7A), window = hex(0x1A2A3A),
    acoustic = hex(0x1C1D22), boxFloor = hex(0x4A2C20);
}

// ------------------------------------------------------------------ gradins
struct Row { float x, y; };
struct Layout {
    std::vector<Row> rows;      // (Bi) 26 rangs du parterre
    float bt = 0;               // (bt) début du balcon du fond
    float backWall = 0;         // (_t) mur du fond
};
inline Layout makeLayout() {
    Layout L;
    float x = STAGE_FRONT + 1.9f, y = 0;
    for (int t = 0; t < 26; t++) {
        if (t == 9) { x += 1.4f; y += .5f; }
        L.rows.push_back({x, y});
        x += .92f; y += t < 9 ? .12f : .34f;
    }
    L.bt = L.rows.back().x + 1.2f;
    L.backWall = L.bt + 6 * .95f + .6f;
    return L;
}
// hauteur du sol à l'abscisse x (pour les panneaux muraux)
inline float floorAt(const Layout& L, float x) {
    if (x < STAGE_FRONT) return STAGE_Y;
    for (auto& r : L.rows) if (r.x > x) return r.y;
    return L.rows.back().y;
}
// les 3 blocs de sièges du parterre (vp)
constexpr float PARTERRE_BLOCKS[3][2] = {{-4.6f, 4.6f}, {5.9f, 11.6f}, {-11.6f, -5.9f}};

// ------------------------------------------------------------------ sièges
struct Seat { Vector3 pos; float rotY; bool blue; };
// transformation d'une tour de loges (groupe Three.js : position (e, 0, side·Us), rotation y)
inline Matrix towerMatrix(int side, int t) {
    float ry = (side > 0 ? 0.f : PI) + (t % 2 ? .035f : -.03f);
    return MatrixMultiply(MatrixRotateY(ry), MatrixTranslate(TOWERS_X[t], 0, side * TOWER_Z));
}
inline float towerRotY(int side, int t) { return (side > 0 ? 0.f : PI) + (t % 2 ? .035f : -.03f); }

inline std::vector<Seat> makeSeats(const Layout& L) {
    std::vector<Seat> s;
    // parterre (Zu) : sièges bleus, quinconce d'un rang sur deux
    for (size_t e = 0; e < L.rows.size(); e++) {
        const Row& r = L.rows[e];
        for (auto& b : PARTERRE_BLOCKS) {
            float off = (e % 2) * .27f;
            for (float z = b[0] + .3f + off; z <= b[1] - .25f; z += .56f) s.push_back({{r.x - .05f, r.y, z}, PI / 2, true});
        }
    }
    // balcon du fond : 6 rangs (Ur)
    for (int i = 0; i < 6; i++) {
        float x = L.bt + i * .95f, y = 6.6f + i * .42f;
        for (auto b : {std::pair<float, float>{-10.5f, -.4f}, {.4f, 10.5f}})
            for (float z = b.first + .3f; z <= b.second - .25f; z += .56f) s.push_back({{x - .05f, y, z}, PI / 2, false});
    }
    // chœur derrière l'orchestre : 4 rangs tournés vers la salle
    for (int i = 0; i < 4; i++) {
        float x = STAGE_BACK - .6f - i * .95f, y = STAGE_Y + 1.2f + i * .5f;
        for (float z = -10.5f; z <= 10.5f; z += .56f) s.push_back({{x + .05f, y, z}, -PI / 2, false});
    }
    // balcons latéraux : 3 rangs par côté, coupés aux deux escaliers
    for (int side : {-1, 1}) for (int e = 0; e < 3; e++) {
        float y = BALC_Y + .4f + e * .42f, z = side * (BALC_Z + .6f + e * .95f);
        for (float x = STAGE_BACK + .5f; x < L.bt - .5f; x += .56f) {
            if (std::fabs(x + 3) < .6f || std::fabs(x - 6) < .6f) continue;
            s.push_back({{x, y, z - side * .05f}, side > 0 ? 0.f : PI, false});
        }
    }
    // tours de loges : 4 tours × 2 côtés × 3 niveaux × 2 rangs × 5 fauteuils
    for (int side : {-1, 1}) for (int t = 0; t < 4; t++) {
        Matrix m = towerMatrix(side, t);
        float base = BALC_Y + 2.4f + (t % 2) * .6f;
        for (int u = 0; u < 3; u++) {
            float f = base + u * 3.6f;
            for (int k = 0; k < 2; k++) for (int y = -2; y <= 2; y++) {
                Vector3 p = Vector3Transform({y * .58f, f + .18f + k * .35f, .3f + k * .95f}, m);
                s.push_back({p, towerRotY(side, t), false});
            }
        }
    }
    return s;
}

// ------------------------------------------------------------------ caméra : préréglages du HTML (wp)
struct CamPreset { const char* id; const char* name; Vector3 p, t; float fov; };
inline std::vector<CamPreset> makePresets(const Layout& L) {
    return {
        {"parterre", "Parterre", {6, 5.4f, -3}, {-17, 3.2f, 1}, 50},
        {"balcon", "Balcon", {20.2f, 11.4f, 0}, {-14, 3.4f, 0}, 50},
        {"loge", "Loge", {2.6f, 13.25f, 18.45f}, {-14, 3, -2}, 56},
        {"chef", "Chef", {-10.4f, 3.75f, .55f}, {-20, 2, 0}, 58},
        {"scene", "Scene (vers la salle)", {-19.5f, 3.4f, 0}, {10, 5.5f, 0}, 55},
        {"rang1", "Premier rang", {-8, 1.3f, 2.2f}, {-14, 2.3f, -.5f}, 58},
        {"galerie", "Galerie", {-6, 7.6f, -15.5f}, {-16, 3, 4}, 50},
        {"regie", "Regie", {L.bt - 1.45f, 14.3f, .6f}, {-16, 4, 0}, 36},
        {"plongee", "Passerelle", {-4, CEIL_Y - 4.7f, 6.5f}, {-15.5f, 1, 0}, 55},
        {"aerien", "Vue d'ensemble", {10, 50, 16}, {-5, 3, 0}, 50},
        {"violon", "Premier violon", {-11.55f, 2.5f, -3.75f}, {-13.3f, 2, -2.2f}, 42},
        {"cuivres", "Cuivres", {-16.2f, 3.3f, 1.8f}, {-21, 2.6f, 0}, 40},
        {"piano", "Piano", {-19.7f, 3.5f, -7.7f}, {-17.7f, 1.8f, -5.5f}, 45},
        {"orgue", "Orgue", {-12, 9.5f, 0}, {-27, 9.5f, 0}, 46},
    };
}

// ------------------------------------------------------------------ projecteurs
// Projecteurs de salle (fonction us() du HTML) : position, cible, intensité (cd), demi-angle (rad), couleur
struct Projector { Vector3 pos, target; float candela, angle; Color color; bool castShadow; };
inline std::vector<Projector> makeHouseProjectors() {
    const float r = CEIL_Y;
    std::vector<Projector> p = {
        {{-6, r - 3, 0}, {-16, STAGE_Y, 0}, 480, .62f, hex(0xFFF0DC), true},    // face orchestre
        {{-6, r - 3, -7}, {-15, STAGE_Y, -4}, 240, .5f, hex(0xFFF4E0), false},
        {{-6, r - 3, 7}, {-15, STAGE_Y, 4}, 240, .5f, hex(0xFFF4E0), false},
        {{0, r - 3, 0}, {6, 2, 0}, 1500, .95f, hex(0xFFF6E6), true},            // parterre
        {{12, r - 3, 0}, {16, 5, 0}, 600, .9f, hex(0xFFF4E0), false},           // fond de salle
        {{-14, r - 3, 0}, {-25, 8, 0}, 380, .6f, hex(0xFFEFD0), false},         // orgue
    };
    for (int i : {-1, 1}) {                                                     // balcons et tours
        p.push_back({{0, r - 2, -i * 8.f}, {-3, 12, i * 18.f}, 900, 1.f, hex(0xFFD5B0), false});
        p.push_back({{0, r - 2, -i * 8.f}, {14, 12, i * 18.f}, 500, .8f, hex(0xFFD5B0), false});
    }
    return p;
}
// Projecteurs de pupitres de la console DMX (s[] du HTML) : cible (x, z), demi-angle
struct SectionDef { const char* id; const char* name; float tx, tz, angle; };
constexpr SectionDef SECTIONS[5] = {
    {"cordes", "Cordes", -14.4f, .2f, .3f}, {"bois", "Bois", -18.2f, 0, .14f}, {"cuivres", "Cuivres", -19.4f, -4.6f, .13f},
    {"timbales", "Timbales", -21.1f, -.3f, .1f}, {"chef", "Chef", -11.5f, 0, .06f}};
inline Vector3 sectionFrom(int w) { return {-4, CEIL_Y - 3.4f, SECTIONS[w].tz * .4f + (w - 2) * 1.2f}; }
inline Vector3 sectionTo(int w) { return {SECTIONS[w].tx, STAGE_Y + riserH(SECTIONS[w].tx), SECTIONS[w].tz}; }
// Projecteurs à gobos (f[] du HTML) : zone « floor » (plateau), « back » (orgue), « room » (salle)
struct GoboFixture { Vector3 from, to; float angle; int zone; };   // zone 0 = plateau, 1 = fond, 2 = salle
inline std::vector<GoboFixture> makeGoboFixtures() {
    const float r = CEIL_Y;
    return {{{-5, r - 3.4f, -5}, {-16, STAGE_Y, -3.5f}, .3f, 0}, {{-5, r - 3.4f, 5}, {-16, STAGE_Y, 3.5f}, .3f, 0},
            {{4, r - 2.4f, -6}, {ORGAN_X + .5f, 9, 3}, .22f, 1}, {{4, r - 2.4f, 6}, {ORGAN_X + .5f, 9, -3}, .22f, 1},
            {{2, r - 2.6f, 0}, {0, 9, -17}, .62f, 2}, {{2, r - 2.6f, 0}, {0, 9, 17}, .62f, 2}};
}
// Douches de face (projecteurs suspendus au-dessus de la salle, faisceaux visibles : bp())
constexpr float WASH_Z[6] = {-7.5f, -4.5f, -1.5f, 1.5f, 4.5f, 7.5f};

// ------------------------------------------------------------------ plateau : chaises et pupitres (Pr)
struct Placement { Vector3 pos; float rotY; };
struct StageLayout { std::vector<Placement> chairs, stands; float cx = -11.8f; };
inline StageLayout makeStageLayout() {
    StageLayout S;
    const float arcs[6][3] = {{2.6f, 8, 0}, {4, 12, 0}, {5.4f, 15, 0}, {6.6f, 17, .25f}, {7.8f, 18, .5f}, {9.4f, 16, .75f}};
    for (auto& a : arcs) {
        float R = a[0]; int n = (int)a[1];
        float span = std::min(2.7f, 1.6f + R * .14f);
        for (int e = 0; e < n; e++) {
            float ang = -span / 2 + span * e / (n - 1);
            float x = S.cx - std::cos(ang) * R, z = std::sin(ang) * R * 1.05f;
            if (x < STAGE_BACK + .6f) continue;
            float rot = std::atan2(-(S.cx - x), -(0 - z));
            float y = STAGE_Y + riserH(x);
            S.chairs.push_back({{x, y, z}, rot});
            if (e % 2 == 0 || R > 6) S.stands.push_back({{x + std::sin(rot) * -.7f, y, z + std::cos(rot) * -.7f}, rot});
        }
    }
    return S;
}

}  // namespace hall
