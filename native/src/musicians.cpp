// musicians.cpp — ÉTAPE 3 : musiciens, instruments, chef d'orchestre et animation procédurale
#include "musicians.hpp"
#include "rlgl.h"
#include <cmath>
#include <algorithm>

namespace orch {
using namespace hall;
using gfx::MeshBuilder;

const char* TYPE_NAMES[NTYPES] = {"violon", "alto", "violoncelle", "contrebasse", "flute", "clarinette", "trompette", "trombone", "cor", "tuba", "piano"};

static Color L(Color c) { return gfx::withFlag(c, gfx::LIT); }
static Color T(Color c = WHITE) { return gfx::withFlag(c, gfx::TINT); }
static Color Em(Color c) { return gfx::withFlag(c, gfx::EMIT); }
static Vector3 V(float x, float y, float z) { return {x, y, z}; }
static Matrix TR(Vector3 p) { return MatrixTranslate(p.x, p.y, p.z); }

// couleurs (matériaux du HTML)
namespace c {
const Color suit = hex(0x0F1014), shirt = hex(0xF2F0EA), shoe = hex(0x050505), face = hex(0x1C1210), varnish = hex(0x9A4210),
            ebony = hex(0x0B0A09), string = hex(0xE6E8EC), brass = hex(0xD9A441), silver = hex(0xE6E8EC), bowHair = hex(0xF3EBD8),
            clarinet = hex(0x0C0C0D), chair = hex(0x0A0B0D), stand = hex(0x0E0F12), paper = hex(0xD8D2C2), lamp = hex(0x7A6A50),
            piano = hex(0x050505), pianoIn = hex(0xC89F40), harp = hex(0xA8131C), gold = hex(0xA86A2C);   // cuivre des timbales
}
const Color SKINS[6] = {hex(0xF1C6A8), hex(0xE3B08F), hex(0xC98F6A), hex(0xA86E4A), hex(0x7A4A2E), hex(0x5A3520)};
const Color HAIRS[6] = {hex(0x15100C), hex(0x2A1B12), hex(0x4A2E1C), hex(0x6B4A2A), hex(0xA07A48), hex(0x0C0C0C)};
const Color GREYS[2] = {hex(0x7E7A76), hex(0x9C978F)};
enum Hair { SHORT, BUN, LONG, GREY };

// ---------------------------------------------------------------- shader : instanciation + teinte par instance
static const char* VS_TINT = R"(#version 330
in vec3 vertexPosition; in vec3 vertexNormal; in vec4 vertexColor; in mat4 instanceTransform; in vec4 instanceTint;
uniform mat4 mvp;
out vec3 fragPosition; out vec3 fragNormal; out vec4 fragColor;
void main(){
  vec4 wp = instanceTransform * vec4(vertexPosition, 1.0);
  fragPosition = wp.xyz;
  fragNormal = normalize(transpose(inverse(mat3(instanceTransform))) * vertexNormal);
  bool tinted = vertexColor.a > 0.9;
  fragColor = vec4(tinted ? vertexColor.rgb * instanceTint.rgb : vertexColor.rgb, tinted ? 0.78 : vertexColor.a);
  gl_Position = mvp * wp;
})";

// ---------------------------------------------------------------- bras et instruments (coordonnées locales du HTML)
// repère du musicien : assis, chaise à l'origine, regard vers -z, épaules en (±0.2, 1.13, 0.01)
struct Arms { Vector3 le, lw, re, rw; };
struct Kit { Arms arms; Vector3 bowDir{0, 0, 0}; bool bowArm = false; };
static Kit KITS[NTYPES];

// repère d'instrument (fonction S du HTML) : y local le long de « dir », z local selon « up »
static Matrix frame(Vector3 origin, Vector3 dir, Vector3 up, float s = 1) {
    Vector3 O = Vector3Normalize(dir), H = Vector3Normalize(Vector3Subtract(up, Vector3Scale(O, Vector3DotProduct(up, O)))), Z = Vector3CrossProduct(O, H);
    Matrix m = {Z.x * s, O.x * s, H.x * s, origin.x, Z.y * s, O.y * s, H.y * s, origin.y, Z.z * s, O.z * s, H.z * s, origin.z, 0, 0, 0, 1};
    return m;
}
// caisse de lutherie (violon → contrebasse) : deux bouts arrondis, manche, touche, volute, chevalet, cordes
static void stringBody(MeshBuilder& wood, MeshBuilder& dark, MeshBuilder& str, const Matrix& f, float d) {
    auto ell = [&](MeshBuilder& B, Vector3 c, Vector3 r, Color k) { B.sphere(MatrixMultiply(MatrixMultiply(MatrixScale(r.x, r.y, r.z), TR(c)), f), 1, 10, 18, k); };
    ell(wood, V(0, .09f, 0), V(.112f, .1f, d / 2), L(c::varnish));        // bout inférieur
    ell(wood, V(0, .27f, 0), V(.096f, .09f, d / 2), L(c::varnish));       // bout supérieur
    ell(wood, V(0, .18f, 0), V(.075f, .07f, d / 2), L(c::varnish));       // taille
    dark.box(MatrixMultiply(TR(V(0, .47f, d / 2 + .012f)), f), V(.024f, .27f, .02f), L(c::ebony));   // touche
    dark.box(MatrixMultiply(TR(V(0, .625f, 0)), f), V(.028f, .06f, .03f), L(c::ebony));              // chevillier
    dark.sphere(MatrixMultiply(MatrixMultiply(MatrixScale(.8f, 1.1f, 1.3f), TR(V(0, .665f, 0))), f), .018f, 6, 10, L(c::ebony));   // volute
    dark.box(MatrixMultiply(TR(V(0, .07f, d / 2 + .01f)), f), V(.032f, .07f, .016f), L(c::ebony));   // cordier
    wood.box(MatrixMultiply(TR(V(0, .17f, d / 2 + .02f)), f), V(.05f, .012f, .03f), L(hex(0xD8B080)));   // chevalet
    for (float h : {-.009f, -.003f, .003f, .009f})
        str.tube(Vector3Transform(V(h, .06f, d / 2 + .022f), f), Vector3Transform(V(h * .7f, .6f, d / 2 + .02f), f), .0012f, .0012f, 4, L(c::string), false);
}
static void bowGeom(MeshBuilder& B, Vector3 origin, Vector3 dir, float len) {
    Matrix f = frame(origin, dir, V(0, 1, 0));
    B.tube(Vector3Transform(V(0, 0, 0), f), Vector3Transform(V(0, len, 0), f), .005f, .0035f, 6, L(c::ebony));
    B.box(MatrixMultiply(TR(V(.012f, len * .48f, 0)), f), V(.01f, len * .92f, .004f), L(c::bowHair));
    B.box(MatrixMultiply(TR(V(.006f, .03f, 0)), f), V(.016f, .05f, .022f), L(c::ebony));
}

static void buildKits() {
    auto K = [](Vector3 le, Vector3 lw, Vector3 re, Vector3 rw) { return Arms{le, lw, re, rw}; };
    Vector3 T0 = V(-.1f, 1.17f, -.09f), k = V(-.29f, 1.24f, -.58f), ve = V(.18f, 1.13f, -.33f);
    Vector3 se = Vector3Lerp(T0, k, .27f), Ue = Vector3Normalize(Vector3Subtract(se, ve));
    Vector3 lw = Vector3Add(Vector3Lerp(k, T0, .12f), V(.02f, -.03f, .02f));
    KITS[VIOLIN] = KITS[VIOLA] = {K(V(-.25f, .97f, -.24f), lw, V(.36f, 1, -.1f), ve), Ue, true};
    for (Type t : {CELLO, BASS}) {
        float W = t == CELLO ? 2.15f : 3.f, Tt = t == CELLO ? 0.f : .05f;
        Vector3 kk = V(0, .02f, -.66f), O = V(-.05f, 1.35f + Tt * 6, -.28f), Z = Vector3Normalize(Vector3Subtract(O, kk));
        Vector3 vb = Vector3Add(kk, Vector3Scale(Z, .12f * W / 2.15f)), Ub = Vector3Add(Vector3Add(vb, Vector3Scale(Z, .17f * W)), V(0, 0, -.06f * W));
        Vector3 Ke = V(.36f, .66f + Tt, -.42f), tt = Vector3Add(Vector3Add(vb, Vector3Scale(Z, .5f * W)), V(-.04f, 0, -.02f));
        KITS[t] = {K(V(-.3f, 1 + Tt, -.18f), tt, V(.34f, .9f + Tt, -.12f), Ke), Vector3Normalize(Vector3Subtract(Ub, Ke)), true};
    }
    Vector3 D = V(.02f, 1.31f, -.1f), W = V(.62f, 1.23f, -.22f);
    KITS[FLUTE] = {K(V(-.14f, .98f, -.22f), Vector3Add(Vector3Lerp(D, W, .16f), V(0, -.03f, 0)), V(.42f, 1, -.06f), Vector3Add(Vector3Lerp(D, W, .62f), V(0, -.03f, 0)))};
    D = V(0, 1.29f, -.11f); W = V(0, .84f, -.48f);
    KITS[CLARINET] = {K(V(-.24f, .95f, -.14f), Vector3Lerp(D, W, .33f), V(.24f, .88f, -.17f), Vector3Lerp(D, W, .62f))};
    KITS[TRUMPET] = {K(V(-.25f, .98f, -.18f), V(-.02f, 1.24f, -.29f), V(.24f, 1, -.17f), V(.02f, 1.33f, -.31f))};
    KITS[TROMBONE] = {K(V(-.25f, 1, -.12f), V(-.04f, 1.24f, -.22f), V(.3f, 1.04f, -.32f), V(.04f, 1.2f, -.62f))};
    KITS[HORN] = {K(V(-.18f, .98f, -.25f), V(.12f, 1.06f, -.25f), V(.36f, 1, -.03f), V(.38f, .88f, .05f))};
    KITS[TUBA] = {K(V(-.27f, .95f, -.2f), V(-.1f, 1.05f, -.3f), V(.3f, .92f, -.15f), V(.1f, 1.08f, -.33f))};
    KITS[PIANO] = {K(V(-.24f, .95f, -.22f), V(-.16f, .92f, -.45f), V(.24f, .95f, -.22f), V(.16f, .92f, -.45f))};
}

// instrument d'un type : pièces fixes (dans le repère du musicien) + archet séparé (animé)
static void buildInstrument(Type t, MeshBuilder& A, MeshBuilder& Bk, MeshBuilder& S, MeshBuilder& bow) {
    switch (t) {
    case VIOLIN: case VIOLA: {
        float s = t == VIOLA ? 1.12f : 1.f;
        Vector3 T0 = V(-.1f, 1.17f, -.09f), k = V(-.29f, 1.24f, -.58f), H = V(.45f, 1, .1f);
        stringBody(A, Bk, S, MatrixMultiply(MatrixScale(s, s, s), frame(T0, Vector3Subtract(k, T0), H)), .04f);
        Bk.box(MatrixMultiply(TR(V(.052f, .042f, .025f)), frame(T0, Vector3Subtract(k, T0), H)), V(.06f, .03f, .014f), L(c::ebony));   // mentonnière
        Vector3 ve = V(.18f, 1.13f, -.33f); bowGeom(bow, Vector3Add(ve, Vector3Scale(KITS[t].bowDir, -.1f)), KITS[t].bowDir, .74f);
        break; }
    case CELLO: case BASS: {
        float W = t == CELLO ? 2.15f : 3.f, Tt = t == CELLO ? 0.f : .05f;
        Vector3 kk = V(0, .02f, -.66f), O = V(-.05f, 1.35f + Tt * 6, -.28f), Z = Vector3Subtract(O, kk);
        Vector3 vb = Vector3Add(kk, Vector3Scale(Vector3Normalize(Z), .12f * W / 2.15f));
        stringBody(A, Bk, S, MatrixMultiply(MatrixScale(W, W, W), frame(vb, Z, V(0, .25f, -1))), .12f);
        S.tube(kk, vb, .006f, .006f, 6, L(c::silver));   // pique
        Vector3 Ke = V(.36f, .66f + Tt, -.42f); bowGeom(bow, Vector3Add(Ke, Vector3Scale(KITS[t].bowDir, -.08f)), KITS[t].bowDir, t == BASS ? .66f : .72f);
        break; }
    case FLUTE: {
        Vector3 D = V(.02f, 1.31f, -.1f), W = V(.62f, 1.23f, -.22f);
        S.tube(D, W, .0095f, .0095f, 12, L(c::silver));
        for (int i = 0; i < 9; i++) { Vector3 o = Vector3Lerp(D, W, .25f + i * .075f); S.sphereAt(V(o.x, o.y + .012f, o.z), .008f, V(1, 1, 1), L(c::silver), 4, 8); }
        break; }
    case CLARINET: {
        Vector3 D = V(0, 1.29f, -.11f), W = V(0, .84f, -.48f), d = Vector3Normalize(Vector3Subtract(W, D));
        Bk.tube(D, W, .012f, .014f, 14, L(c::clarinet));
        Bk.tube(W, Vector3Add(W, Vector3Scale(d, .07f)), .016f, .034f, 18, L(c::clarinet), false);
        for (int i = 0; i < 7; i++) { Vector3 o = Vector3Lerp(D, W, .2f + i * .09f); S.sphereAt(V(o.x + .01f, o.y, o.z), .006f, V(1, 1, 1), L(c::silver), 4, 8); }
        break; }
    case TRUMPET: {
        Vector3 D = V(0, 1.3f, -.1f), W = V(0, 1.27f, -.3f), T0 = V(0, 1.25f, -.58f);
        A.tube(D, W, .006f, .007f, 10, L(c::brass)); A.tube(W, T0, .007f, .01f, 10, L(c::brass));
        A.tube(T0, Vector3Add(T0, V(0, -.005f, -.12f)), .012f, .062f, 24, L(c::brass), false);
        for (float h : {-.02f, 0.f, .02f}) A.tube(V(0, 1.22f, -.3f + h), V(0, 1.33f, -.3f + h), .009f, .009f, 10, L(c::brass));
        A.torus(MatrixMultiply(MatrixMultiply(MatrixRotateY(PI / 2), MatrixRotateX(PI)), TR(V(0, 1.21f, -.36f))), .06f, .006f, 8, 16, PI, L(c::brass));
        break; }
    case TROMBONE: {
        Vector3 Tb = V(-.12f, 1.33f, -.55f);
        A.tube(V(0, 1.3f, -.1f), V(.03f, 1.28f, -.95f), .007f, .007f, 8, L(c::brass));
        A.tube(V(.03f, 1.2f, -.25f), V(.03f, 1.2f, -.98f), .007f, .007f, 8, L(c::brass));
        A.torus(MatrixMultiply(MatrixMultiply(MatrixRotateY(PI / 2), MatrixRotateX(-PI / 2)), TR(V(.03f, 1.24f, -.97f))), .04f, .007f, 8, 12, PI, L(c::brass));
        A.tube(V(-.12f, 1.33f, -.12f), Tb, .008f, .012f, 10, L(c::brass));
        A.tube(Tb, Vector3Add(Tb, V(0, 0, -.16f)), .014f, .1f, 24, L(c::brass), false);
        A.tube(V(-.12f, 1.33f, -.12f), V(0, 1.3f, -.1f), .008f, .008f, 8, L(c::brass));
        break; }
    case HORN: {
        Vector3 D = V(.22f, 1, -.2f);
        A.torus(MatrixMultiply(MatrixRotateY(PI / 2 - .4f), TR(D)), .15f, .012f, 10, 40, 2 * PI, L(c::brass));
        A.torus(MatrixMultiply(MatrixRotateY(PI / 2 - .4f), TR(D)), .11f, .009f, 8, 32, 2 * PI, L(c::brass));
        A.tube(V(.02f, 1.29f, -.1f), Vector3Add(D, V(-.03f, .12f, -.05f)), .006f, .008f, 8, L(c::brass));
        A.tube(V(.3f, .9f, -.05f), V(.4f, .86f, .12f), .03f, .15f, 28, L(c::brass), false);
        break; }
    case TUBA: {
        Vector3 D = V(0, .68f, -.3f), W = V(.02f, 1.25f, -.3f);
        A.tube(D, W, .1f, .12f, 24, L(c::brass));
        A.tube(W, V(.05f, 1.55f, -.32f), .12f, .27f, 32, L(c::brass), false);
        A.torus(MatrixMultiply(MatrixRotateX(PI / 2), TR(D)), .1f, .03f, 10, 24, 2 * PI, L(c::brass));
        A.tube(V(0, 1.3f, -.1f), V(0, 1.15f, -.25f), .007f, .01f, 8, L(c::brass));
        break; }
    default: break;
    }
}

// ---------------------------------------------------------------- corps (assis) : torse, jambes, tête, cheveux
static std::vector<Vector2> torsoProfile(float waist) {
    std::vector<Vector2> p;
    for (auto q : std::initializer_list<Vector2>{{.001f, 0}, {.15f, 0}, {.16f, .08f}, {.145f, .18f}, {waist, .36f}, {.2f, .47f}, {.17f, .53f}, {.06f, .57f}, {.001f, .57f}}) p.push_back(q);
    return p;
}
static void bodyGeom(MeshBuilder& B, bool woman) {
    Matrix tm = MatrixMultiply(MatrixMultiply(MatrixScale(1.15f, 1, .72f), MatrixRotateX(.07f)), TR(V(0, .62f, .02f)));
    B.lathe(tm, torsoProfile(woman ? .2f : .19f), 24, L(c::suit));
    for (float x : {-.1f, .1f}) {
        B.tube(V(x, .62f, .02f), V(x * 1.05f, .6f, -.38f), .072f, .072f, 12, L(c::suit));
        B.sphereAt(V(x * 1.05f, .58f, -.39f), .066f, V(1, 1, 1), L(c::suit), 6, 12);   // genou
        B.tube(V(x * 1.05f, .56f, -.4f), V(x * 1.1f, .12f, -.44f), .056f, .05f, 12, L(c::suit));
        B.box(TR(V(x * 1.21f, .04f, -.5f)), V(.1f, .08f, .27f), L(c::shoe));
    }
    B.box(TR(V(0, .63f, 0)), V(.34f, .16f, .3f), L(c::suit));
    for (float x : {-.2f, .2f}) B.sphereAt(V(x * (woman ? .95f : 1.f), 1.13f, .01f), woman ? .07f : .075f, V(1, 1, 1), L(c::suit), 8, 12);
    if (woman) B.cylinder(MatrixMultiply(MatrixScale(1, 1, .5f), TR(V(0, .32f, -.42f))), .22f, .27f, .5f, 20, L(c::suit), false);
    else {
        B.box(MatrixMultiply(MatrixRotateX(-.1f), TR(V(0, 1.03f, -.125f))), V(.09f, .26f, .02f), L(c::shirt));   // plastron
        B.tube(V(0, 1.15f, .02f), V(0, 1.2f, .02f), .058f, .052f, 16, L(c::shirt));                        // col
        B.box(TR(V(0, 1.155f, -.04f)), V(.07f, .025f, .02f), L(c::suit));                                  // nœud papillon
        B.box(TR(V(0, .5f, .2f)), V(.3f, .42f, .04f), L(c::suit));                                         // basques
    }
}
static void headGeom(MeshBuilder& B, MeshBuilder& F) {
    B.tube(V(0, 1.17f, .02f), V(0, 1.29f, .02f), .046f, .044f, 12, T());
    B.sphereAt(V(0, 1.37f, .01f), .1f, V(.88f, 1.12f, 1), T(), 14, 20);
    B.sphereAt(V(0, 1.305f, -.02f), .07f, V(.95f, .8f, 1), T(), 10, 16);
    B.cylinder(MatrixMultiply(MatrixRotateX(-PI / 2 - .3f), TR(V(0, 1.352f, -.1f))), .004f, .016f, .045f, 8, T());   // nez
    for (float x : {-.088f, .088f}) B.sphereAt(V(x, 1.36f, .015f), .022f, V(.5f, 1.2f, .9f), T(), 6, 8);
    for (float x : {-.033f, .033f}) { F.sphereAt(V(x, 1.385f, -.083f), .012f, V(1, .8f, .6f), L(c::face), 5, 8); F.box(TR(V(x * 1.03f, 1.408f, -.088f)), V(.036f, .008f, .012f), L(c::face)); }
    F.box(TR(V(0, 1.3f, -.088f)), V(.034f, .007f, .01f), L(hex(0x6A2A28)));
}
static void hairGeom(MeshBuilder& B, Hair h) {
    Matrix m = MatrixMultiply(MatrixMultiply(MatrixScale(.92f, 1.12f, 1.06f), MatrixRotateX(h == GREY ? .5f : .55f)), TR(V(0, h == GREY ? 1.37f : 1.378f, .02f)));
    if (h == GREY) B.sphere(m, .106f, 8, 20, T(), 1.78f, .42f);   // couronne grise, sommet dégarni
    else B.sphere(m, .104f, 10, 20, T(), 1.7f);
    if (h == BUN) B.sphereAt(V(0, 1.43f, .1f), .05f, V(1, 1, 1), T(), 8, 12);
    if (h == LONG) B.box(TR(V(0, 1.25f, .07f)), V(.19f, .3f, .06f), T());
}
static void armGeom(MeshBuilder& S, MeshBuilder& Hd, const Arms& a, bool rightArm) {
    Vector3 sl = V(-.2f, 1.13f, .01f), sr = V(.2f, 1.13f, .01f);
    S.tube(sl, a.le, .052f, .048f, 10, L(c::suit)); S.tube(a.le, a.lw, .048f, .042f, 10, L(c::suit));
    S.sphereAt(a.le, .048f, V(1, 1, 1), L(c::suit), 5, 8);
    Hd.sphereAt(a.lw, .045f, V(.85f, 1.1f, .6f), T(), 8, 10);
    if (rightArm) {
        S.tube(sr, a.re, .052f, .048f, 10, L(c::suit)); S.tube(a.re, a.rw, .048f, .042f, 10, L(c::suit));
        S.sphereAt(a.re, .048f, V(1, 1, 1), L(c::suit), 5, 8);
        Hd.sphereAt(a.rw, .045f, V(.85f, 1.1f, .6f), T(), 8, 10);
    }
}

// ---------------------------------------------------------------- décor du plateau (fusionné)
static void bezier(std::vector<Vector2>& out, Vector2 p0, Vector2 p1, Vector2 p2, Vector2 p3, int n = 12) {
    for (int i = 1; i <= n; i++) { float t = (float)i / n, u = 1 - t; out.push_back(Vector2Add(Vector2Add(Vector2Scale(p0, u * u * u), Vector2Scale(p1, 3 * u * u * t)), Vector2Add(Vector2Scale(p2, 3 * u * t * t), Vector2Scale(p3, t * t * t)))); }
}
// prisme : contour (x, y) extrudé de z0 à z1 puis transformé ; faces pleines en éventail depuis « c »
static void prism(MeshBuilder& B, const std::vector<Vector2>& pts, Vector2 c, float z0, float z1, const Matrix& m, Color k) {
    Matrix r = m; r.m12 = r.m13 = r.m14 = 0; Matrix nm = MatrixTranspose(MatrixInvert(r));
    auto P = [&](Vector2 p, float z) { return Vector3Transform(V(p.x, p.y, z), m); };
    auto N = [&](Vector3 n) { return Vector3Normalize(Vector3Transform(n, nm)); };
    size_t n = pts.size();
    for (size_t i = 0; i < n; i++) {
        Vector2 a = pts[i], b = pts[(i + 1) % n];
        Vector2 e = Vector2Subtract(b, a); Vector3 out = V(e.y, -e.x, 0);
        Vector2 mid = Vector2Scale(Vector2Add(a, b), .5f); if (Vector2DotProduct({out.x, out.y}, Vector2Subtract(mid, c)) < 0) out = Vector3Negate(out);
        B.quad(P(a, z0), P(b, z0), P(b, z1), P(a, z1), N(Vector3Normalize(out)), k);
        B.tri(P(c, z1), P(a, z1), P(b, z1), N(V(0, 0, 1)), N(V(0, 0, 1)), N(V(0, 0, 1)), k);
        B.tri(P(c, z0), P(b, z0), P(a, z0), N(V(0, 0, -1)), N(V(0, 0, -1)), N(V(0, 0, -1)), k);
    }
}
static void buildStage(MeshBuilder& B, const StageLayout& S, const std::vector<Musician>& mus) {
    for (auto& ch : S.chairs) {   // chaises d'orchestre
        Matrix w = MatrixMultiply(MatrixRotateY(ch.rotY), TR(ch.pos));
        B.box(MatrixMultiply(TR(V(0, .5f, 0)), w), V(.44f, .06f, .42f), L(c::chair));
        B.box(MatrixMultiply(MatrixMultiply(MatrixRotateX(-.12f), TR(V(0, .78f, .21f))), w), V(.42f, .34f, .05f), L(c::chair));
        for (float x : {-.19f, .19f}) { for (float z : {-.18f, .18f}) B.cylinder(MatrixMultiply(TR(V(x, .25f, z)), w), .015f, .015f, .5f, 6, L(c::chair), false); B.box(MatrixMultiply(TR(V(x, .7f, .22f)), w), V(.03f, .4f, .03f), L(c::chair)); }
    }
    for (auto& st : S.stands) {   // pupitres + partition + lampe de pupitre
        Matrix w = MatrixMultiply(MatrixRotateY(st.rotY), TR(st.pos));
        B.cylinder(MatrixMultiply(TR(V(0, .52f, 0)), w), .012f, .012f, 1.05f, 6, L(c::stand), false);
        B.cylinder(MatrixMultiply(TR(V(0, .01f, 0)), w), .2f, .2f, .02f, 3, L(c::stand));
        B.box(MatrixMultiply(MatrixMultiply(MatrixRotateX(-.35f), TR(V(0, 1.18f, 0))), w), V(.5f, .36f, .015f), L(c::stand));
        B.box(MatrixMultiply(TR(V(0, 1, -.06f)), w), V(.5f, .03f, .06f), L(c::stand));
        B.box(MatrixMultiply(MatrixMultiply(MatrixRotateX(-.35f), TR(V(0, 1.19f, .012f))), w), V(.42f, .3f, .002f), L(c::paper));
        B.box(MatrixMultiply(TR(V(0, 1.38f, -.05f)), w), V(.34f, .025f, .05f), Em(c::lamp));
        B.box(MatrixMultiply(TR(V(0, 1.4f, -.06f)), w), V(.36f, .05f, .08f), L(c::stand));
    }
    for (auto& m : mus) if (m.stool) {   // tabourets des contrebasses
        Matrix w = MatrixMultiply(MatrixRotateY(m.rotY), TR(V(m.pos.x, m.pos.y - .12f, m.pos.z + std::cos(m.rotY) * .02f)));
        B.tube(Vector3Transform(V(0, 0, 0), w), Vector3Transform(V(0, .62f, 0), w), .02f, .02f, 8, L(c::stand));
        B.cylinder(MatrixMultiply(TR(V(0, .64f, 0)), w), .17f, .17f, .05f, 20, L(c::stand));
        B.torus(MatrixMultiply(MatrixMultiply(MatrixRotateX(PI / 2), TR(V(0, .25f, 0))), w), .15f, .01f, 6, 20, 2 * PI, L(c::stand));
    }
    for (auto& m : mus) if (m.type == PIANO)   // banquette
        B.box(MatrixMultiply(MatrixRotateY(m.rotY), TR(V(m.pos.x + std::sin(m.rotY) * .02f, STAGE_Y + .25f, m.pos.z))), V(.8f, .5f, .36f), L(c::piano));
    {   // piano à queue (contour « c » du HTML)
        std::vector<Vector2> o = {{0, 0}, {1.55f, 0}, {1.55f, .35f}};
        bezier(o, {1.55f, .35f}, {1.55f, 1.1f}, {.9f, 1}, {.75f, 1.6f}); bezier(o, {.75f, 1.6f}, {.6f, 2.3f}, {.55f, 2.7f}, {.3f, 2.75f}); bezier(o, {.3f, 2.75f}, {.05f, 2.78f}, {0, 2.6f}, {0, 2.4f});
        Matrix g = MatrixMultiply(MatrixRotateY(-PI / 2 + .35f), TR(V(-17.6f, STAGE_Y, -6.5f)));
        Matrix flat = MatrixRotateX(-PI / 2);   // contour (x, y) → plan horizontal (x, -y)
        prism(B, o, {.6f, 1.1f}, 0, .32f, MatrixMultiply(MatrixMultiply(flat, TR(V(0, .68f, 0))), g), L(c::piano));
        prism(B, o, {.6f, 1.1f}, 0, .01f, MatrixMultiply(MatrixMultiply(MatrixMultiply(MatrixScale(.92f, .92f, 1), flat), TR(V(.06f, .98f, -.1f))), g), L(c::pianoIn));
        prism(B, o, {.6f, 1.1f}, 0, .02f, MatrixMultiply(MatrixMultiply(MatrixMultiply(flat, MatrixRotateZ(.62f)), TR(V(0, 1.02f, 0))), g), L(c::piano));   // couvercle ouvert
        B.tube(Vector3Transform(V(1.2f, 1.02f, -1.1f), g), Vector3Transform(V(1.45f, 1.85f, -1.1f), g), .012f, .012f, 6, L(c::piano));     // béquille
        B.box(MatrixMultiply(TR(V(.78f, .9f, .14f)), g), V(1.5f, .12f, .3f), L(c::paper));
        for (auto p : {Vector2{.15f, -.2f}, {1.4f, -.2f}, {.35f, -2.4f}}) B.cylinder(MatrixMultiply(TR(V(p.x, .34f, p.y)), g), .06f, .045f, .68f, 10, L(c::piano));
        for (int k = 0; k < 52; k++) B.box(MatrixMultiply(TR(V(.06f + k * .028f, .72f, .1f)), g), V(.026f, .02f, .14f), L(hex(0xF3EEE2)));   // clavier
    }
    {   // harpe (contour « x » du HTML)
        std::vector<Vector2> o = {{0, 0}, {.35f, 0}};
        bezier(o, {.35f, 0}, {.6f, .8f}, {.9f, 1.3f}, {.8f, 1.8f}); bezier(o, {.8f, 1.8f}, {.6f, 1.95f}, {.2f, 1.85f}, {0, 1.7f});
        Matrix g = MatrixMultiply(MatrixRotateY(.9f), TR(V(-15.2f, STAGE_Y, -8.4f)));
        std::vector<Vector2> col = {{0, 0}, {.12f, 0}, {.1f, 1.72f}, {0, 1.7f}};
        prism(B, col, {.05f, .8f}, 0, .1f, g, L(c::harp));
        std::vector<Vector2> neck; bezier(neck, {.06f, 1.66f}, {.3f, 1.95f}, {.6f, 1.95f}, {.8f, 1.8f}); neck.insert(neck.begin(), {.06f, 1.66f});
        for (size_t i = 0; i + 1 < neck.size(); i++) B.tube(Vector3Transform(V(neck[i].x, neck[i].y, .05f), g), Vector3Transform(V(neck[i + 1].x, neck[i + 1].y, .05f), g), .05f, .05f, 8, L(c::harp));
        B.tube(Vector3Transform(V(.35f, .05f, .05f), g), Vector3Transform(V(.8f, 1.78f, .05f), g), .07f, .04f, 12, L(c::harp));   // caisse
        for (int k = 0; k < 14; k++) { float t = (k + .5f) / 14; Vector3 a = Vector3Transform(V(.1f + t * .3f, .1f + t * .9f, .05f), g); Vector3 b = Vector3Transform(V(.1f + t * .45f, 1.7f + std::sin(t * PI) * .2f, .05f), g); B.tube(a, b, .0015f, .0015f, 3, L(c::gold), false); }
    }
    for (int r = 0; r < 4; r++) {   // timbales
        Vector3 p = V(-21.1f, STAGE_Y + .75f + .35f, -1.8f + r * 1.f);
        B.lathe(TR(p), {{.01f, 0}, {.3f, .05f}, {.38f, .3f}, {.36f, .55f}, {.37f, .6f}}, 28, L(c::gold));
        B.cylinder(TR(V(p.x, p.y + .605f, p.z)), .36f, .36f, .01f, 28, L(c::paper));
        for (int k = 0; k < 3; k++) { float a = k * 2 * PI / 3; B.tube(V(p.x + std::cos(a) * .3f, p.y + .05f, p.z + std::sin(a) * .3f), V(p.x + std::cos(a) * .32f, STAGE_Y + .75f, p.z + std::sin(a) * .32f), .015f, .015f, 6, L(c::stand)); }
    }
    {   // pupitre du chef
        Matrix w = MatrixMultiply(MatrixMultiply(MatrixScale(1, .95f, 1), MatrixRotateY(PI / 2)), TR(V(S.cx - .3f, STAGE_Y + .25f, 0)));
        B.cylinder(MatrixMultiply(TR(V(0, .52f, 0)), w), .012f, .012f, 1.05f, 6, L(c::stand), false);
        B.box(MatrixMultiply(MatrixMultiply(MatrixRotateX(-.35f), TR(V(0, 1.18f, 0))), w), V(.5f, .36f, .015f), L(c::stand));
        B.box(MatrixMultiply(MatrixMultiply(MatrixRotateX(-.35f), TR(V(0, 1.19f, .012f))), w), V(.46f, .32f, .002f), L(c::paper));
    }
}
// chef d'orchestre (debout, face à l'orchestre) : corps fixe, bras et baguette animés
static const Vector3 COND_POS = {-11.5f, STAGE_Y + .25f, 0};
static const float COND_ROT = PI / 2;   // regard vers -x
static void buildConductor(MeshBuilder& B) {
    Matrix w = MatrixMultiply(MatrixRotateY(COND_ROT), TR(COND_POS));
    auto P = [&](Vector3 p) { return Vector3Transform(p, w); };
    for (float x : {-.1f, .1f}) { B.tube(P(V(x, .95f, 0)), P(V(x * 1.1f, .08f, 0)), .07f, .055f, 12, L(c::suit)); B.box(MatrixMultiply(TR(V(x * 1.1f, .04f, -.06f)), w), V(.1f, .08f, .27f), L(c::shoe)); }
    B.lathe(MatrixMultiply(MatrixMultiply(MatrixScale(1.15f, 1, .72f), TR(V(0, .95f, 0))), w), torsoProfile(.19f), 24, L(c::suit));
    B.box(MatrixMultiply(TR(V(0, .7f, .1f)), w), V(.3f, .5f, .04f), L(c::suit));   // queue-de-pie
    B.box(MatrixMultiply(MatrixMultiply(MatrixRotateX(-.1f), TR(V(0, 1.36f, -.125f))), w), V(.09f, .26f, .02f), L(c::shirt));
    B.tube(P(V(0, 1.48f, .02f)), P(V(0, 1.53f, .02f)), .058f, .052f, 16, L(c::shirt));
    for (float x : {-.21f, .21f}) B.sphereAt(P(V(x, 1.46f, .01f)), .075f, V(1, 1, 1), L(c::suit), 8, 12);
    MeshBuilder H; headGeom(H, H);   // tête au teint fixe
    for (size_t i = 0; i < H.col.size(); i += 4) if (H.col[i + 3] == 255) { H.col[i] = SKINS[1].r; H.col[i + 1] = SKINS[1].g; H.col[i + 2] = SKINS[1].b; H.col[i + 3] = gfx::LIT; }
    Matrix hw = MatrixMultiply(TR(V(0, .33f, 0)), w);
    for (size_t i = 0; i < H.pos.size(); i += 3) { Vector3 p = Vector3Transform(V(H.pos[i], H.pos[i + 1], H.pos[i + 2]), hw); Vector3 n = Vector3Transform(V(H.nrm[i], H.nrm[i + 1], H.nrm[i + 2]), MatrixRotateY(COND_ROT));
        B.pos.insert(B.pos.end(), {p.x, p.y, p.z}); B.nrm.insert(B.nrm.end(), {n.x, n.y, n.z}); }
    B.col.insert(B.col.end(), H.col.begin(), H.col.end());
    MeshBuilder Hr; hairGeom(Hr, GREY);
    for (size_t i = 0; i < Hr.pos.size(); i += 3) { Vector3 p = Vector3Transform(V(Hr.pos[i], Hr.pos[i + 1], Hr.pos[i + 2]), hw); Vector3 n = Vector3Transform(V(Hr.nrm[i], Hr.nrm[i + 1], Hr.nrm[i + 2]), MatrixRotateY(COND_ROT));
        B.pos.insert(B.pos.end(), {p.x, p.y, p.z}); B.nrm.insert(B.nrm.end(), {n.x, n.y, n.z}); B.col.insert(B.col.end(), {GREYS[1].r, GREYS[1].g, GREYS[1].b, gfx::LIT}); }
}

// ---------------------------------------------------------------- lots instanciés
void Orchestra::Batch::add(const Matrix& m, Color c) {
    float16 f = MatrixToFloatV(m);
    xf.insert(xf.end(), f.v, f.v + 16);
    tint.insert(tint.end(), {c.r / 255.f, c.g / 255.f, c.b / 255.f, 1.f});
    n++;
}
int Orchestra::addBatch(Mesh m) { Batch b; b.mesh = m; batches.push_back(b); return (int)batches.size() - 1; }

void Orchestra::init(const StageLayout& S) {
    buildKits();
    // --- distribution des pupitres (règles du HTML)
    unsigned seed = 1234567u;
    auto rnd = [&] { seed = seed * 1664525u + 1013904223u; return (seed >> 8) / 16777216.f; };
    for (auto& ch : S.chairs) {
        float x = ch.pos.x, z = ch.pos.z, O = std::hypot(x - S.cx, z);
        if (std::fabs(x + 17.6f) < 1.3f && std::fabs(z + 6.5f) < 1.6f) continue;   // emplacement du piano
        Type t;
        if (O < 6) t = z < -.4f ? VIOLIN : (z < 2.6f && O < 4.6f) ? VIOLA : z < 2.6f ? VIOLIN : CELLO;
        else if (O < 7.2f) t = std::fabs(z) < 3.4f ? FLUTE : HORN;
        else if (O < 8.4f) t = std::fabs(z) < 3.4f ? CLARINET : HORN;
        else t = std::fabs(z) < 2.2f ? TRUMPET : z < 0 ? TROMBONE : TUBA;
        mus.push_back({ch.pos, ch.rotY, t});
    }
    for (int d = 0; d < 5; d++) {
        float x = -18.2f + d * 1.1f, z = 8.4f + (d % 2) * .35f;
        Musician m{{x, STAGE_Y + riserH(x) + .12f, z}, std::atan2(x - S.cx, z), BASS}; m.stool = true; mus.push_back(m);
    }
    mus.push_back({{-17.99f, STAGE_Y, -5.53f}, -1.22f, PIANO});
    for (auto& m : mus) {
        m.woman = rnd() < .48f; m.phase = rnd() * 6.28f; m.amp = .6f + rnd() * .6f;
        m.hair = m.woman ? (rnd() < .5f ? BUN : LONG) : (rnd() < .75f ? SHORT : GREY);
        m.skin = SKINS[(int)(rnd() * 6) % 6];
        m.hairC = m.hair == GREY ? GREYS[(int)(rnd() * 2) % 2] : HAIRS[(int)(rnd() * 6) % 6];
    }
    // --- géométries partagées
    auto make = [&](auto fn) { MeshBuilder B; fn(B); return B.vertexCount() ? addBatch(B.upload()) : -1; };
    auto who = [&](auto pred) { std::vector<int> v; for (int i = 0; i < (int)mus.size(); i++) if (pred(mus[i])) v.push_back(i); return v; };
    auto addPart = [&](int b, std::vector<int> w, TintMode tm, int bow = -1) { if (b >= 0 && !w.empty()) parts.push_back({b, w, tm, bow}); };
    addPart(make([](MeshBuilder& B) { bodyGeom(B, false); }), who([](const Musician& m) { return !m.woman; }), NONE);
    addPart(make([](MeshBuilder& B) { bodyGeom(B, true); }), who([](const Musician& m) { return m.woman; }), NONE);
    {
        MeshBuilder H, F; headGeom(H, F);
        addPart(addBatch(H.upload()), who([](const Musician&) { return true; }), SKIN);
        addPart(addBatch(F.upload()), who([](const Musician&) { return true; }), NONE);
    }
    for (int h = 0; h < 4; h++) addPart(make([h](MeshBuilder& B) { hairGeom(B, (Hair)h); }), who([h](const Musician& m) { return m.hair == h; }), HAIR);
    for (int t = 0; t < NTYPES; t++) {
        auto ofType = who([t](const Musician& m) { return m.type == t; });
        if (ofType.empty()) continue;
        MeshBuilder Sl, Hd, A, Bk, St, Bw;
        armGeom(Sl, Hd, KITS[t].arms, !KITS[t].bowArm);   // bras d'archet : dessiné à part (animé)
        buildInstrument((Type)t, A, Bk, St, Bw);
        addPart(Sl.vertexCount() ? addBatch(Sl.upload()) : -1, ofType, NONE);
        addPart(Hd.vertexCount() ? addBatch(Hd.upload()) : -1, ofType, SKIN);
        for (MeshBuilder* P : {&A, &Bk, &St}) addPart(P->vertexCount() ? addBatch(P->upload()) : -1, ofType, NONE);
        addPart(Bw.vertexCount() ? addBatch(Bw.upload()) : -1, ofType, NONE, t);
    }
    bTube = make([](MeshBuilder& B) { B.cylinder(MatrixIdentity(), 1, 1, 1, 10, L(c::suit), true); });
    bHand = make([](MeshBuilder& B) { B.sphere(MatrixIdentity(), 1, 8, 10, T()); });
    bBaton = make([](MeshBuilder& B) { B.cylinder(MatrixIdentity(), 1, 1, 1, 6, L(hex(0xF4F0E4)), true); });
    // --- décor du plateau + corps du chef (fusionnés, shader statique)
    MeshBuilder st; buildStage(st, S, mus); buildConductor(st);
    stageMesh = st.upload();
    // --- shader
    shader = LoadShaderFromMemory(VS_TINT, gfx::FS_SCENE);
    locXf = GetShaderLocationAttrib(shader, "instanceTransform"); locTint = GetShaderLocationAttrib(shader, "instanceTint"); locMvp = GetShaderLocation(shader, "mvp");
    shader.locs[SHADER_LOC_VECTOR_VIEW] = GetShaderLocation(shader, "viewPos");
}
int Orchestra::countOf(Type t) const { int n = 0; for (auto& m : mus) n += m.type == t; return n; }

// segment de bras / baguette : cylindre unitaire mis à l'échelle entre a et b (repère local du parent)
void Orchestra::tube(Vector3 a, Vector3 b, float r, const Matrix& parent, Color tint) {
    Vector3 d = Vector3Subtract(b, a); float len = Vector3Length(d); if (len < 1e-4f) return;
    Quaternion q = QuaternionFromVector3ToVector3({0, 1, 0}, Vector3Scale(d, 1 / len)); Vector3 mid = Vector3Lerp(a, b, .5f);
    Matrix m = MatrixMultiply(MatrixMultiply(MatrixMultiply(MatrixScale(r, len, r), QuaternionToMatrix(q)), TR(mid)), parent);
    batches[bTube].add(m, tint);
}

// ---------------------------------------------------------------- animation (fonction ie du HTML + bras d'archet + chef)
void Orchestra::update(float beats, bool playing) {
    beatsNow = beats; live = playing;
    for (auto& b : batches) b.begin();
    for (auto& m : mus) {
        Matrix w = MatrixMultiply(MatrixRotateY(m.rotY), TR(m.pos));
        if (playing) {
            float Ve = std::sin(beats * PI * .5f + m.phase), ut = std::sin(beats * PI + m.phase * 1.3f), k = m.type == PIANO ? .5f : 1.f;
            Matrix sway = MatrixRotateXYZ(V(.035f * Ve * m.amp * k + .02f, .03f * ut * m.amp * k, .02f * ut * m.amp * k));
            w = MatrixMultiply(MatrixMultiply(MatrixMultiply(TR(V(0, -.62f, 0)), sway), TR(V(0, .62f, 0))), w);
        }
        m.world = w;
    }
    for (auto& p : parts) for (int i : p.who) {
        const Musician& m = mus[i];
        Color tint = p.tint == SKIN ? m.skin : p.tint == HAIR ? m.hairC : WHITE;
        Matrix w = m.world;
        if (p.bowType >= 0 && playing) {   // archet : va-et-vient sur sa direction, au rythme de la musique
            float off = std::sin(beats * PI + m.phase * .3f) * .2f;
            w = MatrixMultiply(TR(Vector3Scale(KITS[m.type].bowDir, off)), w);
        }
        batches[p.batch].add(w, tint);
    }
    // bras d'archet animés (cordes) : la main suit l'archet, le coude suit à moitié
    for (auto& m : mus) if (KITS[m.type].bowArm) {
        const Kit& k = KITS[m.type];
        float off = playing ? std::sin(beats * PI + m.phase * .3f) * .2f : 0.f;
        Vector3 d = Vector3Scale(k.bowDir, off), sh = V(.2f, 1.13f, .01f), el = Vector3Add(k.arms.re, Vector3Scale(d, .45f)), wr = Vector3Add(k.arms.rw, d);
        tube(sh, el, .05f, m.world, WHITE); tube(el, wr, .045f, m.world, WHITE);
        batches[bHand].add(MatrixMultiply(MatrixMultiply(MatrixScale(.045f, .05f, .03f), TR(el)), m.world), c::suit);
        batches[bHand].add(MatrixMultiply(MatrixMultiply(MatrixScale(.038f, .05f, .027f), TR(wr)), m.world), m.skin);
    }
    // chef : battue à 4 temps (motif Xt du HTML : bas, gauche, droite, haut), rebond sur chaque temps
    {
        const Vector2 Xt[4] = {{0, -.12f}, {-.32f, .04f}, {.32f, .04f}, {.05f, .3f}};
        Matrix w = MatrixMultiply(MatrixRotateY(COND_ROT), TR(COND_POS));
        Vector3 chest = V(0, 1.42f, 0), fwd = V(0, 0, -1), lat = V(1, 0, 0), up = V(0, 1, 0);
        float yn = playing ? beats : .35f; int Ct = (int)std::floor(yn); float Bt = yn - Ct;
        Vector2 a = Xt[((Ct % 4) + 4) % 4], b = Xt[(((Ct + 1) % 4) + 4) % 4];
        float e = Bt < .5f ? 2 * Bt * Bt : 1 - std::pow(-2 * Bt + 2, 2.f) / 2, nt = std::sin(std::min(Bt * 2.2f, 1.f) * PI) * .1f;
        Vector3 rh = playing ? Vector3Add(Vector3Add(Vector3Add(chest, Vector3Scale(fwd, .42f)), Vector3Scale(lat, .18f + a.x + (b.x - a.x) * e)), Vector3Scale(up, .12f + a.y + (b.y - a.y) * e + nt))
                             : Vector3Add(Vector3Add(Vector3Add(chest, Vector3Scale(fwd, .12f)), Vector3Scale(lat, .24f)), Vector3Scale(up, -.5f));
        Vector3 lh = playing ? Vector3Add(Vector3Add(Vector3Add(chest, Vector3Scale(fwd, .36f)), Vector3Scale(lat, -.26f)), Vector3Scale(up, .05f + .06f * std::sin(beats * PI * .25f)))
                             : Vector3Add(Vector3Add(Vector3Add(chest, Vector3Scale(fwd, .1f)), Vector3Scale(lat, -.24f)), Vector3Scale(up, -.5f));
        for (int side : {1, -1}) {
            Vector3 s = V(.21f * side, 1.46f, .01f), h = side > 0 ? rh : lh;
            Vector3 dv = Vector3Subtract(h, s); float dl = std::min(Vector3Length(dv), .57f); Vector3 dn = Vector3Normalize(dv);
            h = Vector3Add(s, Vector3Scale(dn, dl));
            const float L1 = .3f, L2 = .28f; float aa = (L1 * L1 - L2 * L2 + dl * dl) / (2 * dl), hh = std::sqrt(std::max(0.f, L1 * L1 - aa * aa));
            Vector3 bend = Vector3Add(Vector3Add(V(0, -1, 0), Vector3Scale(lat, .5f * side)), Vector3Scale(fwd, -.2f));
            bend = Vector3Normalize(Vector3Subtract(bend, Vector3Scale(dn, Vector3DotProduct(bend, dn))));
            Vector3 el = Vector3Add(Vector3Add(s, Vector3Scale(dn, aa)), Vector3Scale(bend, hh));
            tube(s, el, .05f, w, WHITE); tube(el, h, .045f, w, WHITE);
            batches[bHand].add(MatrixMultiply(MatrixMultiply(MatrixScale(.045f, .05f, .03f), TR(el)), w), c::suit);
            batches[bHand].add(MatrixMultiply(MatrixMultiply(MatrixScale(.04f, .05f, .028f), TR(h)), w), SKINS[1]);
            if (side > 0) {   // baguette dans le prolongement de l'avant-bras, inclinée vers l'orchestre
                Vector3 dir = Vector3Normalize(Vector3Lerp(Vector3Normalize(Vector3Subtract(h, el)), fwd, .5f));
                Vector3 tip = Vector3Add(h, Vector3Scale(dir, .42f)), mid = Vector3Lerp(h, tip, .5f);
                Quaternion q = QuaternionFromVector3ToVector3({0, 1, 0}, dir);
                batches[bBaton].add(MatrixMultiply(MatrixMultiply(MatrixMultiply(MatrixScale(.004f, .42f, .004f), QuaternionToMatrix(q)), TR(mid)), w), WHITE);
            }
        }
    }
}

// ---------------------------------------------------------------- dessin
void Orchestra::drawBatch(Batch& b) {
    if (!b.n) return;
    if (b.n > b.cap) {
        if (b.vboXf) { rlUnloadVertexBuffer(b.vboXf); rlUnloadVertexBuffer(b.vboTint); }
        b.cap = b.n * 2;
        b.vboXf = rlLoadVertexBuffer(nullptr, b.cap * 64, true);
        b.vboTint = rlLoadVertexBuffer(nullptr, b.cap * 16, true);
    }
    rlUpdateVertexBuffer(b.vboXf, b.xf.data(), b.n * 64, 0);
    rlUpdateVertexBuffer(b.vboTint, b.tint.data(), b.n * 16, 0);
    rlEnableVertexArray(b.mesh.vaoId);
    rlEnableVertexBuffer(b.vboXf);
    for (int i = 0; i < 4; i++) { rlEnableVertexAttribute(locXf + i); rlSetVertexAttribute(locXf + i, 4, RL_FLOAT, false, 64, i * 16); rlSetVertexAttributeDivisor(locXf + i, 1); }
    rlEnableVertexBuffer(b.vboTint);
    rlEnableVertexAttribute(locTint); rlSetVertexAttribute(locTint, 4, RL_FLOAT, false, 16, 0); rlSetVertexAttributeDivisor(locTint, 1);
    rlDrawVertexArrayInstanced(0, b.mesh.vertexCount, b.n);
    rlDisableVertexBuffer(); rlDisableVertexArray();
}

void Orchestra::draw(const gfx::LightRig& rig, Vector3 viewPos, Shader staticShader) {
    // décor du plateau : shader statique de la salle (éclairage déjà renseigné)
    if (!stageMat.maps) { stageMat = LoadMaterialDefault(); stageMat.shader = staticShader; }
    stageMat.maps[MATERIAL_MAP_DIFFUSE].texture = rig.goboAtlas.id ? rig.goboAtlas : stageMat.maps[MATERIAL_MAP_DIFFUSE].texture;
    DrawMesh(stageMesh, stageMat, MatrixIdentity());
    // musiciens : instanciation maison avec teinte par instance
    gfx::SceneShader::set(shader, rig, viewPos);
    rlDrawRenderBatchActive();
    rlEnableShader(shader.id);
    rlSetUniformMatrix(locMvp, MatrixMultiply(rlGetMatrixModelview(), rlGetMatrixProjection()));
    if (rig.goboCount > 0) { rlActiveTextureSlot(0); rlEnableTexture(rig.goboAtlas.id); int z = 0; rlSetUniform(GetShaderLocation(shader, "goboAtlas"), &z, RL_SHADER_UNIFORM_INT, 1); }
    for (auto& b : batches) drawBatch(b);
    if (rig.goboCount > 0) { rlActiveTextureSlot(0); rlDisableTexture(); }
    rlDisableShader();
}

void Orchestra::unload() {
    for (auto& b : batches) { UnloadMesh(b.mesh); if (b.vboXf) { rlUnloadVertexBuffer(b.vboXf); rlUnloadVertexBuffer(b.vboTint); } }
    UnloadMesh(stageMesh); if (stageMat.maps) MemFree(stageMat.maps);
    UnloadShader(shader);
}

}  // namespace orch
