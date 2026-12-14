// lighting.cpp — ÉTAPE 2 : éclairage scénique, faisceaux volumétriques additifs, gobos, console DMX
#include "lighting.hpp"
#include "rlgl.h"
#include <cmath>
#include <algorithm>
#include <cstring>

namespace dmx {
using namespace hall;

// ---------------------------------------------------------------- données de la console (HTML : t, n, s)
const Palette PALETTES[10] = {
    {"nuit", "Nuit Bleue", hex(0x38BDF8), hex(0x1D4ED8), "Pianissimo, mysterieux", KEY_SIX},
    {"ambre", "Ambre Dore", hex(0xFBBF24), hex(0xD97706), "Cantabile, lyrique", KEY_SEVEN},
    {"rouge", "Rouge Dramatique", hex(0xEF4444), hex(0x991B1B), "Fortissimo !", KEY_EIGHT},
    {"violet", "Violet Electrique", hex(0xC084FC), hex(0x6B21A8), "Passage fantastique", KEY_NINE},
    {"blanc", "Blanc Scene", hex(0xF8FAFC), hex(0x94A3B8), "Tutti, plein feu", KEY_ZERO},
    {"vert", "Vert Foret", hex(0x22C55E), hex(0x0F766E), "Pastorale, en foret", 0},
    {"cyan", "Cyan Ocean", hex(0x22D3EE), hex(0x1E40AF), "La mer, ondoyant", 0},
    {"rose", "Rose Magenta", hex(0xF472B6), hex(0x7E22CE), "Scherzo, leger", 0},
    {"feu", "Orange Feu", hex(0xFB923C), hex(0xB91C1C), "Furioso, en feu", 0},
    {"libre", "Couleur libre", hex(0xFF4FD8), hex(0x6D1A8A), "Couleur libre", 0},
};
// pupitres : cordes, bois, cuivres, timbales, chef  (masque de bits)
const Cue CUES[8] = {
    {"Ouverture", 1, .85f, .4f, .5f, .55f, .35f, {4, false, true, false, .45f, .2f, FIXE}, -1},
    {"Nuit etoilee", 0, .6f, .65f, .75f, .05f, .7f, {0, true, true, true, .95f, .2f, ROTATION}, -1},
    {"Foret enchantee", 5, .7f, .7f, .65f, .08f, .75f, {1, true, true, true, .9f, .25f, BALAYAGE}, -1},
    {"Cathedrale", 1, .75f, .95f, .25f, .1f, .9f, {2, true, true, false, 1, .1f, FIXE}, 0b10001},
    {"Ocean", 6, .65f, .6f, .8f, .05f, .6f, {3, true, true, true, .95f, .35f, BALLET}, -1},
    {"Feu", 8, .9f, .8f, .55f, .05f, .8f, {5, true, true, true, 1, .85f, ROTATION}, -1},
    {"Galaxie", 3, .7f, .9f, .4f, .03f, .85f, {4, true, true, true, .9f, .55f, BALLET}, -1},
    {"Tutti plein feu", 4, 1, .3f, .6f, .6f, .25f, {0, false, false, false, 0, .2f, FIXE}, -1},
};
static const char* GOBO_NAMES[6] = {"Etoiles", "Feuillage", "Rosace", "Vagues", "Prisme", "Nuages"};
static const char* MODE_NAMES[4] = {"Fixe", "Rotation", "Balayage", "Ballet"};

static Vector3 v3(Color c) { return {c.r / 255.f, c.g / 255.f, c.b / 255.f}; }
static Color toColor(Vector3 v) { return Color{(unsigned char)Clamp(v.x * 255, 0, 255), (unsigned char)Clamp(v.y * 255, 0, 255), (unsigned char)Clamp(v.z * 255, 0, 255), 255}; }
static const Vector3 WARM_WHITE = {1.f, .945f, .86f}, SEC_WHITE = {1.f, .9f, .78f}, FLASH_WHITE = {1, 1, 1};

// ---------------------------------------------------------------- shader des faisceaux (repris du HTML)
static const char* VS_BEAM = R"(#version 330
in vec3 vertexPosition; in vec3 vertexNormal; in vec2 vertexTexCoord;
uniform mat4 mvp; uniform mat4 matModel; uniform vec3 viewPos;
out float vY; out float vA; out vec3 vN; out vec3 vV;
void main(){
  vec4 wp = matModel * vec4(vertexPosition, 1.0);
  vY = vertexTexCoord.y; vA = vertexTexCoord.x;
  vN = normalize(mat3(matModel) * vertexNormal); vV = viewPos - wp.xyz;
  gl_Position = mvp * vec4(vertexPosition, 1.0);
})";
static const char* FS_BEAM = R"(#version 330
in float vY; in float vA; in vec3 vN; in vec3 vV;
uniform vec3 color; uniform float strength; uniform float goboOn; uniform float goboIdx; uniform float rot;
uniform sampler2D goboAtlas;
out vec4 finalColor;
void main(){
  float f = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);   // bords du cône plus transparents
  float y = clamp(vY, 0.0, 1.0);                                       // atténuation douce vers la cible
  float a = f * f * (0.4 + 0.6 * f) * y * sqrt(y) * strength;
  if (goboOn > 0.5) {                                                  // rayons dessinés par le gobo dans la brume
    vec2 cell = vec2(mod(goboIdx, 3.0), floor(goboIdx / 3.0 + 0.01));
    float ang = vA * 6.2831853 + rot, m = 0.0;
    for (int k = 0; k < 3; k++) { float rr = 0.25 + float(k) * 0.22; vec2 p = vec2(cos(ang), sin(ang)) * rr * 0.5 + 0.5; m += texture(goboAtlas, (cell + p * 0.98 + 0.01) / vec2(3.0, 2.0)).r; }
    a *= 0.25 + m * 0.6;
  }
  finalColor = vec4(color * clamp(a, 0.0, 1.0), 1.0);
})";

// cône ouvert le long de -Y (sommet à l'origine), uv.y = 1 à la source, 0 à la cible
Mesh Lighting::buildCone(float rTop, float rBot, float len) {
    const int seg = 48;
    Mesh m = {0};
    m.vertexCount = seg * 6; m.triangleCount = seg * 2;
    m.vertices = (float*)MemAlloc(m.vertexCount * 3 * sizeof(float));
    m.normals = (float*)MemAlloc(m.vertexCount * 3 * sizeof(float));
    m.texcoords = (float*)MemAlloc(m.vertexCount * 2 * sizeof(float));
    float slope = (rBot - rTop) / len; int k = 0;
    auto put = [&](float a, float y, float r, float v) {
        m.vertices[k * 3] = r * std::sin(a); m.vertices[k * 3 + 1] = y; m.vertices[k * 3 + 2] = r * std::cos(a);
        Vector3 n = Vector3Normalize({std::sin(a), slope, std::cos(a)});
        m.normals[k * 3] = n.x; m.normals[k * 3 + 1] = n.y; m.normals[k * 3 + 2] = n.z;
        m.texcoords[k * 2] = a / (2 * PI); m.texcoords[k * 2 + 1] = v; k++;
    };
    for (int i = 0; i < seg; i++) {
        float a0 = 2 * PI * i / seg, a1 = 2 * PI * (i + 1) / seg;
        put(a0, 0, rTop, 1); put(a0, -len, rBot, 0); put(a1, -len, rBot, 0);
        put(a0, 0, rTop, 1); put(a1, -len, rBot, 0); put(a1, 0, rTop, 1);
    }
    UploadMesh(&m, false);
    return m;
}

// ---------------------------------------------------------------- atlas des 6 gobos (3 × 2 cases de 256 px)
Texture2D Lighting::buildGoboAtlas() {
    const int C = 256;
    Image atlas = GenImageColor(C * 3, C * 2, BLACK);
    SetRandomSeed(7);
    auto rnd = [] { return GetRandomValue(0, 10000) / 10000.f; };
    for (int g = 0; g < 6; g++) {
        Image im = GenImageColor(C, C, g == 1 ? WHITE : BLACK);
        switch (g) {
        case 0:   // étoiles
            for (int i = 0; i < 160; i++) { int x = (int)(rnd() * C), y = (int)(rnd() * C); float s = 1 + std::pow(rnd(), 3.f) * 5; ImageDrawCircle(&im, x, y, (int)(s * 1.6f), Color{255, 255, 255, 150}); ImageDrawCircle(&im, x, y, (int)s, WHITE); }
            break;
        case 1:   // feuillage (taches sombres sur fond clair)
            for (int i = 0; i < 170; i++) ImageDrawCircle(&im, (int)(rnd() * C), (int)(rnd() * C), 4 + (int)(rnd() * 11), BLACK);
            for (int i = 0; i < 6; i++) ImageDrawLineEx(&im, {rnd() * C, 0}, {rnd() * C, (float)C}, 3, BLACK);
            break;
        case 2: { // rosace : anneaux, rayons, médaillons
            ImageDrawCircle(&im, C / 2, C / 2, (int)(C * .46f), WHITE);
            for (float r : {.11f, .25f, .37f, .46f}) for (int t = -2; t <= 2; t++) ImageDrawCircleLines(&im, C / 2, C / 2, (int)(C * r) + t, BLACK);
            for (int i = 0; i < 16; i++) { float a = i * PI / 8; ImageDrawLineEx(&im, {C / 2 + std::cos(a) * C * .11f, C / 2 + std::sin(a) * C * .11f}, {C / 2 + std::cos(a) * C * .46f, C / 2 + std::sin(a) * C * .46f}, 4, BLACK); }
            for (int i = 0; i < 8; i++) { float a = i * PI / 4 + .2f; ImageDrawCircle(&im, (int)(C / 2 + std::cos(a) * C * .18f), (int)(C / 2 + std::sin(a) * C * .18f), C / 22, BLACK); }
            break; }
        case 3:   // vagues (interférences)
            for (int y = 0; y < C; y++) for (int x = 0; x < C; x++) {
                float I = (float)x / C * 14, P = (float)y / C * 14, R = 0;
                for (int k = 0; k < 4; k++) R += std::sin(I * (1 + k * .37f) + std::sin(P * (.8f + k * .21f) + k) * 1.7f + k * 1.3f);
                unsigned char v = (unsigned char)std::min(255.f, std::pow(1 - std::fabs(std::sin(R * .9f)), 6.f) * 300);
                ImageDrawPixel(&im, x, y, Color{v, v, v, 255});
            }
            break;
        case 4:   // prisme : éclats triangulaires
            for (int i = 0; i < 9; i++) { float a = i * 2 * PI / 9; Vector2 c = {C / 2.f, C / 2.f}; Vector2 p1 = {c.x + std::cos(a) * C * .45f, c.y + std::sin(a) * C * .45f}, p2 = {c.x + std::cos(a + .3f) * C * .45f, c.y + std::sin(a + .3f) * C * .45f}; ImageDrawTriangle(&im, c, p2, p1, WHITE); }
            ImageDrawCircle(&im, C / 2, C / 2, C / 10, BLACK);
            break;
        case 5: { // nuages
            Image n = GenImagePerlinNoise(C, C, 0, 0, 3.f);
            ImageColorContrast(&n, 40); UnloadImage(im); im = n; break; }
        }
        ImageDraw(&atlas, im, {0, 0, (float)C, (float)C}, {(float)(g % 3) * C, (float)(g / 3) * C, (float)C, (float)C}, WHITE);
        UnloadImage(im);
    }
    Texture2D t = LoadTextureFromImage(atlas);
    GenTextureMipmaps(&t); SetTextureFilter(t, TEXTURE_FILTER_TRILINEAR);
    UnloadImage(atlas);
    return t;
}

// ---------------------------------------------------------------- initialisation
void Lighting::init(const Layout&) {
    house = makeHouseProjectors();
    for (int i = 0; i < (int)house.size(); i++) {           // même tri que le HTML : x cible < -20 orgue, < -9 plateau, sinon salle
        float tx = house[i].target.x;
        if (tx < -20) organIdx = i; else if (tx < -9) washIdx.push_back(i); else houseIdx.push_back(i);
    }
    goboFx = makeGoboFixtures();
    goboAtlas = buildGoboAtlas();
    beamShader = LoadShaderFromMemory(VS_BEAM, FS_BEAM);
    locColor = GetShaderLocation(beamShader, "color"); locStrength = GetShaderLocation(beamShader, "strength");
    locGoboOn = GetShaderLocation(beamShader, "goboOn"); locGoboIdx = GetShaderLocation(beamShader, "goboIdx");
    locRot = GetShaderLocation(beamShader, "rot"); locView = GetShaderLocation(beamShader, "viewPos");
    beamShader.locs[SHADER_LOC_MAP_DIFFUSE] = GetShaderLocation(beamShader, "goboAtlas");   // DrawMesh lie la carte diffuse = atlas
    auto addBeam = [&](Vector3 a, Vector3 b, float rTop, float rBot, int kind, int idx) {
        Beam B; B.from = a; B.to = b; B.rTop = rTop; B.rBot = rBot; B.kind = kind; B.index = idx;
        B.mesh = buildCone(rTop, rBot, Vector3Distance(a, b));
        B.mat = LoadMaterialDefault(); B.mat.shader = beamShader; B.mat.maps[MATERIAL_MAP_DIFFUSE].texture = goboAtlas;
        beams.push_back(B);
    };
    for (int w = 0; w < 5; w++) { Vector3 a = sectionFrom(w), b = sectionTo(w); addBeam(a, b, .16f, std::tan(SECTIONS[w].angle) * Vector3Distance(a, b), 0, w); }
    for (float z : WASH_Z) addBeam({-2, CEIL_Y - 3.3f, z}, {-15.5f, STAGE_Y, z * .75f}, .24f, 2.6f, 1, 0);
    for (float z : {-8.f, 0.f, 8.f}) addBeam({-14, CEIL_Y - 2.4f, z}, {-24, STAGE_Y + 3, z * .8f}, .2f, 2.2f, 1, 0);
    for (int g = 0; g < 6; g++) addBeam(goboFx[g].from, goboFx[g].to, .1f, std::tan(goboFx[g].angle) * Vector3Distance(goboFx[g].from, goboFx[g].to), 2, g);
    tgtA = curA = v3(PALETTES[S.palette].a); tgtB = curB = v3(PALETTES[S.palette].b);
}
void Lighting::unload() {
    for (auto& b : beams) { UnloadMesh(b.mesh); MemFree(b.mat.maps); }
    UnloadShader(beamShader); UnloadTexture(goboAtlas);
}

void Lighting::tween(float& v, float to, float ms) {
    tweens.erase(std::remove_if(tweens.begin(), tweens.end(), [&](const Tween& t) { return t.v == &v; }), tweens.end());
    if (ms <= 0) { v = to; return; }
    tweens.push_back({&v, v, to, nowMs, ms});
}
void Lighting::setPalette(int i) { S.palette = i; tgtA = v3(PALETTES[i].a); tgtB = v3(PALETTES[i].b); }
void Lighting::applyCue(int i) {
    const Cue& c = CUES[i]; cueIdx = i;
    float ms = S.fadeMs;
    tween(S.master, c.master, ms); tween(S.beam, c.beam, ms); tween(S.width, c.width, ms); tween(S.house, c.house, ms); tween(S.haze, c.haze, ms);
    int pat = S.gobo.pat;
    S.gobo = GoboState{pat, c.gobo.floor, c.gobo.back, c.gobo.room, S.gobo.lvl, S.gobo.speed, c.gobo.mode};
    S.gobo.pat = c.gobo.pat;
    tween(S.gobo.lvl, c.gobo.lvl, ms); tween(S.gobo.speed, c.gobo.speed, ms);
    for (int k = 0; k < 5; k++) S.sec[k].on = c.sections < 0 || (c.sections >> k & 1);
    setPalette(c.palette);
}

// ---------------------------------------------------------------- calcul par image (fonction nt du HTML)
void Lighting::update(float dt, float now, float beatPhase, gfx::LightRig& rig) {
    nowMs = now * 1000;
    for (size_t i = 0; i < tweens.size();) {
        Tween& t = tweens[i]; float z = std::min(1.f, (nowMs - t.t0) / t.ms), s = z * z * (3 - 2 * z);
        *t.v = t.a + (t.b - t.a) * s;
        if (z >= 1) tweens.erase(tweens.begin() + i); else i++;
    }
    float kf = S.fadeMs <= 0 ? 1 : 1 - std::exp(-dt * 1000 / (S.fadeMs * .3f));
    curA = Vector3Lerp(curA, tgtA, kf); curB = Vector3Lerp(curB, tgtB, kf);
    flashV *= std::exp(-dt * 1000 / 140); if (flashV < .002f) flashV = 0;

    const float ye = S.blackout ? 0.f : 1.f;
    float Be = S.master * ye;
    if (S.strobe) Be *= ((int)(nowMs / 45) % 2) ? 1.8f : 0.f;
    if (S.pulse) Be *= .45f + .75f * std::exp(-beatPhase * 3.2f);
    const float Ee = flashV * ye, Re = Be + Ee * 1.8f;
    const bool white = !strcmp(PALETTES[S.palette].id, "blanc");
    const float st = .6f + .8f * S.width, hz = .35f + 1.3f * S.haze;
    const float Nt = S.house * ye, ct = (1 - S.house) * S.master * ye;

    rig.spots.clear();
    auto push = [&](Vector3 pos, Vector3 target, float cd, float angle, Vector3 color) {
        rig.spots.push_back({pos, Vector3Normalize(Vector3Subtract(target, pos)), Vector3Scale(color, cd), std::cos(angle), std::cos(angle * .45f)});
    };
    Vector3 washC = Vector3Lerp(Vector3Lerp(WARM_WHITE, curA, white ? .35f : .88f), FLASH_WHITE, Ee * .8f);
    for (int i : washIdx) push(house[i].pos, house[i].target, house[i].candela * Re * 1.15f, house[i].angle, washC);
    if (organIdx >= 0) push(house[organIdx].pos, house[organIdx].target, house[organIdx].candela * Re * 1.6f, house[organIdx].angle, Vector3Lerp(SEC_WHITE, curB, .9f));
    Vector3 secC = Vector3Lerp(Vector3Lerp(SEC_WHITE, curA, .3f), FLASH_WHITE, Ee);
    for (int w = 0; w < 5; w++) {
        float lvl = S.sec[w].on ? S.sec[w].lvl : 0.f;
        push(sectionFrom(w), sectionTo(w), 1150 * lvl * Re, SECTIONS[w].angle * st, secC);
    }
    Vector3 houseC = Vector3Lerp(Vector3Lerp(WARM_WHITE, curB, std::min(1.f, ct * 1.1f)), curA, ct * .25f);
    for (int i : houseIdx) push(house[i].pos, house[i].target, house[i].candela * std::max(Nt, ct * .55f), house[i].angle, houseC);

    rig.hemiInt = 1.4f * (.015f + .335f * Nt) / .35f + .05f;
    rig.fogDensity = .0035f + .0075f * S.haze * (1 - Nt * .6f);
    rig.fogColor = Vector3Scale(curA, .025f * S.haze * Re + .004f);
    rig.exposure = 1.08f + (1 - S.house) * .3f + Ee * .25f;
    rig.emissiveGain = 2.2f * (.15f + .85f * std::max(Nt, .25f));

    // gobos : position animée selon le mode, matrice de projection, couleur de zone
    goboT += dt * (.2f + S.gobo.speed * 1.6f);
    Vector3 zoneC[3] = {Vector3Lerp(curA, SEC_WHITE, white ? .6f : .12f), Vector3Lerp(curB, curA, .25f), Vector3Lerp(curA, curB, .5f)};
    bool zoneOn[3] = {S.gobo.floor, S.gobo.back, S.gobo.room};
    rig.goboCount = 6; rig.goboAtlas = goboAtlas;
    for (int g = 0; g < 6; g++) {
        const auto& fx = goboFx[g];
        Vector3 tgt = fx.to;
        if (S.gobo.mode == BALAYAGE) tgt = Vector3Add(tgt, fx.zone == 2 ? Vector3{std::sin(goboT * 1.1f + g) * 6, 0, 0} : Vector3{0, 0, std::sin(goboT * 1.1f + g) * 3});
        if (S.gobo.mode == BALLET) tgt = Vector3Add(tgt, {std::cos(goboT + g * 1.7f) * 2.5f, fx.zone == 0 ? 0 : std::sin(goboT * .8f + g) * 1.5f, std::sin(goboT * 1.3f + g) * 2.5f});
        if (S.gobo.mode == ROTATION || S.gobo.mode == BALLET) goboRot[g] += dt * (.3f + S.gobo.speed * 2.2f) * (g % 2 ? -1 : 1);
        Matrix view = MatrixLookAt(fx.from, tgt, {0, 1, 0}), proj = MatrixPerspective(fx.angle * 2, 1, .5, 120);
        rig.goboMat[g] = MatrixMultiply(view, proj);
        rig.goboPos[g] = fx.from;
        float on = zoneOn[fx.zone] ? S.gobo.lvl * Re : 0.f;
        rig.goboCol[g] = Vector3Scale(Vector3Lerp(zoneC[fx.zone], FLASH_WHITE, Ee), on * PI * (fx.zone == 2 ? .6f : 1.f));
        rig.goboRot[g] = goboRot[g]; rig.goboIdx[g] = (float)S.gobo.pat;
        // faisceau du gobo : suit la cible animée
        for (auto& b : beams) if (b.kind == 2 && b.index == g) {
            b.to = tgt; b.color = rig.goboCol[g];
            b.strength = (on > 0 ? S.gobo.lvl * Re : 0) * (.5f + S.beam) * (.3f + 1.2f * S.haze) * (fx.zone == 2 ? .12f : .22f);
        }
    }
    for (auto& b : beams) {
        if (b.kind == 0) { float lvl = S.sec[b.index].on ? S.sec[b.index].lvl : 0.f; b.strength = lvl * (.05f + .3f * S.beam) * Re * hz; b.color = secC; }
        if (b.kind == 1) { b.strength = (.015f + .26f * S.beam) * Re * hz; b.color = Vector3Lerp(Vector3Lerp(curA, SEC_WHITE, .3f), FLASH_WHITE, Ee); }
    }
}

// ---------------------------------------------------------------- faisceaux additifs
void Lighting::drawBeams(const Camera3D& cam) {
    BeginBlendMode(BLEND_ADDITIVE);
    rlDisableDepthMask(); rlDisableBackfaceCulling();
    SetShaderValue(beamShader, locView, &cam.position, SHADER_UNIFORM_VEC3);
    const float st = .6f + .8f * S.width;
    for (auto& b : beams) {
        if (b.strength < .002f) continue;
        Vector3 d = Vector3Subtract(b.to, b.from); float len = Vector3Length(d), baseLen = Vector3Distance(b.from, b.kind == 2 ? goboFx[b.index].to : b.to);
        if (b.kind != 2) baseLen = len;
        float sxz = (b.kind == 0 ? st : 1.f) * (len / std::max(baseLen, .01f)), sy = len / std::max(baseLen, .01f);
        Quaternion q = QuaternionFromVector3ToVector3({0, -1, 0}, Vector3Scale(d, 1 / len));
        Matrix m = MatrixMultiply(MatrixMultiply(MatrixScale(sxz, sy, sxz), QuaternionToMatrix(q)), MatrixTranslate(b.from.x, b.from.y, b.from.z));
        float on = b.kind == 2 && S.gobo.lvl > .01f ? 1.f : 0.f, idx = (float)S.gobo.pat, rot = b.kind == 2 ? goboRot[b.index] : 0.f;
        SetShaderValue(beamShader, locColor, &b.color, SHADER_UNIFORM_VEC3);
        SetShaderValue(beamShader, locStrength, &b.strength, SHADER_UNIFORM_FLOAT);
        SetShaderValue(beamShader, locGoboOn, &on, SHADER_UNIFORM_FLOAT);
        SetShaderValue(beamShader, locGoboIdx, &idx, SHADER_UNIFORM_FLOAT);
        SetShaderValue(beamShader, locRot, &rot, SHADER_UNIFORM_FLOAT);
        DrawMesh(b.mesh, b.mat, m);
    }
    rlEnableBackfaceCulling(); rlEnableDepthMask();
    EndBlendMode();
}

// ---------------------------------------------------------------- clavier (mêmes touches que le HTML quand c'est possible)
void Lighting::handleKeys() {
    for (int i = 0; i < 10; i++) if (PALETTES[i].key && IsKeyPressed(PALETTES[i].key)) { setPalette(i); cueIdx = -1; }
    if (IsKeyPressed(KEY_B)) S.blackout = !S.blackout;
    if (IsKeyPressed(KEY_X)) S.strobe = !S.strobe;
    if (IsKeyPressed(KEY_P)) S.pulse = !S.pulse;
    if (IsKeyPressed(KEY_F)) flash();
    if (IsKeyPressed(KEY_G)) { S.gobo.pat = (S.gobo.pat + 1) % 6; if (S.gobo.lvl < .2f) S.gobo.lvl = .7f; if (!S.gobo.floor && !S.gobo.back && !S.gobo.room) S.gobo.floor = S.gobo.back = true; }
    if (IsKeyPressed(KEY_M)) S.gobo.mode = (GoboMode)((S.gobo.mode + 1) % 4);
    if (IsKeyPressed(KEY_F2)) visible = !visible;
    for (int i = 0; i < 8; i++) if (IsKeyPressed(KEY_F3 + i)) applyCue(i);
}

// ---------------------------------------------------------------- console à l'écran (UI native Raylib)
namespace {
const Color UI_GOLD = {233, 199, 123, 255}, INK = {244, 236, 225, 255}, MUTE = {150, 138, 124, 255}, PANEL = {12, 10, 12, 225}, LINE = {233, 199, 123, 60};
const void* g_active = nullptr;   // contrôle en cours de glissement
bool hoverFader = false;          // la molette règle le fader survolé au lieu de faire défiler
bool hover(Rectangle r) { return CheckCollisionPointRec(GetMousePosition(), r); }
bool button(Rectangle r, const char* txt, bool on, Color accent = UI_GOLD) {
    bool h = hover(r);
    DrawRectangleRounded(r, .3f, 6, on ? Fade(accent, .3f) : h ? Color{40, 34, 34, 255} : Color{24, 20, 22, 255});
    DrawRectangleRoundedLinesEx(r, .3f, 6, 1, on ? accent : LINE);
    int fs = 10, w = MeasureText(txt, fs);
    DrawText(txt, (int)(r.x + (r.width - w) / 2), (int)(r.y + (r.height - fs) / 2), fs, on ? INK : MUTE);
    return h && IsMouseButtonPressed(MOUSE_BUTTON_LEFT);
}
void vfader(Rectangle r, float* v, const char* label, Color fill = UI_GOLD) {
    Rectangle hit = {r.x - 6, r.y - 6, r.width + 12, r.height + 12};
    if (hover(hit) && IsMouseButtonPressed(MOUSE_BUTTON_LEFT)) g_active = v;
    if (g_active == v) { *v = Clamp(1 - (GetMouseY() - r.y) / r.height, 0, 1); if (!IsMouseButtonDown(MOUSE_BUTTON_LEFT)) g_active = nullptr; }
    if (hover(hit)) { *v = Clamp(*v + GetMouseWheelMove() * .05f, 0, 1); hoverFader = true; }
    Rectangle track = {r.x + r.width / 2 - 3, r.y, 6, r.height};
    DrawRectangleRounded(track, 1, 4, Color{30, 26, 28, 255});
    DrawRectangleRounded({track.x, r.y + r.height * (1 - *v), 6, r.height * *v}, 1, 4, Fade(fill, .85f));
    for (int k = 0; k <= 10; k++) DrawLine((int)r.x, (int)(r.y + r.height * k / 10), (int)(r.x + 6), (int)(r.y + r.height * k / 10), LINE);
    Rectangle knob = {r.x + 2, r.y + r.height * (1 - *v) - 7, r.width - 4, 14};
    DrawRectangleRounded(knob, .4f, 4, Color{210, 200, 186, 255}); DrawLine((int)knob.x + 3, (int)(knob.y + 7), (int)(knob.x + knob.width - 3), (int)(knob.y + 7), BLACK);
    int lw = MeasureText(label, 10); DrawText(label, (int)(r.x + (r.width - lw) / 2), (int)(r.y + r.height + 8), 10, MUTE);
    const char* val = TextFormat("%i", (int)std::lround(*v * 100)); int vw = MeasureText(val, 10);
    DrawText(val, (int)(r.x + (r.width - vw) / 2), (int)(r.y - 16), 10, INK);
}
void hslider(Rectangle r, float* v, const char* label) {
    if (hover(r) && IsMouseButtonPressed(MOUSE_BUTTON_LEFT)) g_active = v;
    if (g_active == v) { *v = Clamp((GetMouseX() - r.x) / r.width, 0, 1); if (!IsMouseButtonDown(MOUSE_BUTTON_LEFT)) g_active = nullptr; }
    DrawText(label, (int)r.x, (int)r.y - 13, 10, MUTE);
    DrawText(TextFormat("%i %%", (int)std::lround(*v * 100)), (int)(r.x + r.width - 30), (int)r.y - 13, 10, INK);
    DrawRectangleRounded({r.x, r.y + r.height / 2 - 3, r.width, 6}, 1, 4, Color{30, 26, 28, 255});
    DrawRectangleRounded({r.x, r.y + r.height / 2 - 3, r.width * *v, 6}, 1, 4, UI_GOLD);
    DrawCircle((int)(r.x + r.width * *v), (int)(r.y + r.height / 2), 7, Color{210, 200, 186, 255});
}
void title(float x, float& y, const char* t) { DrawText(t, (int)x, (int)y, 10, UI_GOLD); DrawLine((int)x, (int)y + 14, (int)x + 316, (int)y + 14, LINE); y += 22; }
}  // namespace

bool Lighting::drawConsole(int sw, int sh) {
    if (!visible) { DrawText("F2 : console DMX", sw - 130, sh - 24, 10, MUTE); return false; }
    const float W = 348; Rectangle panel = {(float)sw - W - 10, 10, W, (float)sh - 20};
    bool over = hover(panel);
    if (over && !g_active && !hoverFader) scroll = Clamp(scroll - GetMouseWheelMove() * 40, 0, std::max(0.f, contentH - panel.height + 20));
    hoverFader = false;
    DrawRectangleRounded(panel, .02f, 6, PANEL); DrawRectangleRoundedLinesEx(panel, .02f, 6, 1, LINE);
    BeginScissorMode((int)panel.x, (int)panel.y, (int)panel.width, (int)panel.height);
    float x = panel.x + 16, y = panel.y + 14 - scroll;
    DrawText("CONSOLE DMX", (int)x, (int)y, 16, UI_GOLD);
    DrawText(TextFormat("Cue : %s", cueName()), (int)x + 150, (int)y + 3, 10, INK); y += 24;
    DrawText(TextFormat("%s  -  %s", PALETTES[S.palette].name, PALETTES[S.palette].mood), (int)x, (int)y, 10, MUTE); y += 22;

    title(x, y, "FADERS");
    y += 16;
    float* fv[5] = {&S.master, &S.beam, &S.width, &S.house, &S.haze};
    const char* fl[5] = {"Master", "Faisceaux", "Ouverture", "Salle", "Brume"};
    for (int i = 0; i < 5; i++) vfader({x + 8 + i * 62, y, 30, 120}, fv[i], fl[i], i == 3 ? Color{255, 214, 160, 255} : UI_GOLD);
    y += 150;

    title(x, y, "PUPITRES");
    y += 14;
    for (int i = 0; i < 5; i++) {
        vfader({x + 8 + i * 62, y, 30, 70}, &S.sec[i].lvl, "", toColor(Vector3Lerp(curA, SEC_WHITE, .3f)));
        if (button({x + i * 62, y + 80, 52, 20}, SECTIONS[i].name, S.sec[i].on)) S.sec[i].on = !S.sec[i].on;
    }
    y += 110;

    title(x, y, "PALETTES  (6 7 8 9 0)");
    for (int i = 0; i < 10; i++) {
        Rectangle r = {x + (i % 5) * 63, y + (i / 5) * 30, 56, 24};
        bool h = hover(r);
        DrawRectangleGradientH((int)r.x, (int)r.y, (int)r.width, (int)r.height, PALETTES[i].a, PALETTES[i].b);
        DrawRectangleLinesEx(r, S.palette == i ? 2.f : 1.f, S.palette == i ? WHITE : h ? UI_GOLD : Color{0, 0, 0, 120});
        if (h && IsMouseButtonPressed(MOUSE_BUTTON_LEFT)) { setPalette(i); cueIdx = -1; }
    }
    y += 68;

    title(x, y, "GOBOS  (G motif, M mouvement)");
    for (int i = 0; i < 6; i++) {
        Rectangle r = {x + i * 53, y, 46, 46};
        DrawTexturePro(goboAtlas, {(float)(i % 3) * 256, (float)(i / 3) * 256, 256, 256}, r, {0, 0}, 0, WHITE);
        bool sel = S.gobo.pat == i && S.gobo.lvl > .01f;
        DrawRectangleLinesEx(r, sel ? 2.f : 1.f, sel ? UI_GOLD : LINE);
        if (hover(r)) { DrawText(GOBO_NAMES[i], (int)r.x, (int)(r.y + 48), 10, INK); if (IsMouseButtonPressed(MOUSE_BUTTON_LEFT)) { S.gobo.pat = i; if (S.gobo.lvl < .2f) S.gobo.lvl = .7f; if (!S.gobo.floor && !S.gobo.back && !S.gobo.room) S.gobo.back = S.gobo.floor = true; } }
    }
    y += 64;
    for (int m = 0; m < 4; m++) if (button({x + m * 79, y, 72, 22}, MODE_NAMES[m], S.gobo.mode == m)) S.gobo.mode = (GoboMode)m;
    y += 30;
    if (button({x, y, 100, 22}, "Plateau", S.gobo.floor)) S.gobo.floor = !S.gobo.floor;
    if (button({x + 106, y, 100, 22}, "Fond (orgue)", S.gobo.back)) S.gobo.back = !S.gobo.back;
    if (button({x + 212, y, 104, 22}, "Salle", S.gobo.room)) S.gobo.room = !S.gobo.room;
    y += 44;
    hslider({x, y, 150, 16}, &S.gobo.lvl, "Niveau gobo"); hslider({x + 166, y, 150, 16}, &S.gobo.speed, "Vitesse");
    y += 30;

    title(x, y, "MEMOIRES  (F3 a F10)");
    for (int i = 0; i < 8; i++) if (button({x + (i % 2) * 160, y + (i / 2) * 26, 154, 22}, CUES[i].name, cueIdx == i)) applyCue(i);
    y += 112;

    title(x, y, "EFFETS");
    if (button({x, y, 74, 26}, "Noir (B)", S.blackout, Color{239, 68, 68, 255})) S.blackout = !S.blackout;
    if (button({x + 80, y, 74, 26}, "Strobe (X)", S.strobe)) S.strobe = !S.strobe;
    if (button({x + 160, y, 74, 26}, "Pulse (P)", S.pulse)) S.pulse = !S.pulse;
    if (button({x + 240, y, 76, 26}, "Flash (F)", flashV > .05f)) flash();
    y += 40;
    DrawText("F2 : masquer la console", (int)x, (int)y, 10, MUTE);
    contentH = y + 24 + scroll - panel.y;
    EndScissorMode();
    return over || g_active != nullptr;
}

}  // namespace dmx
