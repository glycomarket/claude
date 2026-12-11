// lighting.hpp — ÉTAPE 2 : éclairage scénique, faisceaux volumétriques, gobos et console DMX
// Logique reprise de la console du HTML (objet Ep) : palettes, mémoires (cues) avec fondus, pupitres,
// projecteurs à gobos (6 motifs, 4 modes de mouvement), brume, salle, noir, stroboscope, flash.
#pragma once
#include "raylib.h"
#include "raymath.h"
#include "scene_data.hpp"
#include "render_utils.hpp"
#include <vector>
#include <string>

namespace dmx {

struct Palette { const char* id; const char* name; Color a, b; const char* mood; int key; };
extern const Palette PALETTES[10];

enum GoboMode { FIXE = 0, ROTATION, BALAYAGE, BALLET };
struct GoboState { int pat = 4; bool floor = false, back = true, room = false; float lvl = .45f, speed = .3f; GoboMode mode = FIXE; };
struct SectionState { bool on = true; float lvl = .75f; };

struct State {
    float master = .85f, beam = .5f, width = .5f, house = 1.f, haze = .45f;   // faders (0..1)
    int palette = 1;                                                          // « Ambre Doré »
    SectionState sec[5];
    GoboState gobo;
    bool strobe = false, pulse = false, blackout = false;
    float fadeMs = 1000;                                                       // durée des fondus de mémoire
};

struct Cue {
    const char* name; int palette; float master, beam, width, house, haze;
    GoboState gobo; int sections;   // masque des pupitres allumés (bit 0 = cordes … bit 4 = chef), -1 = tous
};
extern const Cue CUES[8];

class Lighting {
public:
    State S;
    void init(const hall::Layout& L);
    void unload();
    // calcule projecteurs, gobos, brume, exposition → envoyés au shader de scène
    void update(float dt, float now, float beatPhase, gfx::LightRig& rig);
    // faisceaux additifs (à appeler dans BeginMode3D après la géométrie opaque)
    void drawBeams(const Camera3D& cam);
    // console à l'écran ; renvoie true si la souris est au-dessus (la caméra ignore alors la souris)
    bool drawConsole(int screenW, int screenH);
    void handleKeys();
    void applyCue(int i);
    void setPalette(int i);
    void flash() { flashV = 1; }
    bool visible = true;
    Texture2D atlas() const { return goboAtlas; }
    const char* cueName() const { return cueIdx >= 0 ? CUES[cueIdx].name : "Libre"; }

private:
    struct Beam { Vector3 from, to; float rTop, rBot; Mesh mesh{}; Material mat{}; int kind = 0, index = 0; float strength = 0; Vector3 color{}; };
    std::vector<hall::Projector> house;   // projecteurs de salle (classés comme dans le HTML)
    std::vector<int> washIdx, houseIdx; int organIdx = -1;
    std::vector<Beam> beams;              // 5 pupitres + 6 douches de face + 3 orgue + 6 gobos
    std::vector<hall::GoboFixture> goboFx;
    Shader beamShader{}; int locColor = -1, locStrength = -1, locGoboOn = -1, locGoboIdx = -1, locRot = -1, locView = -1;
    Texture2D goboAtlas{};
    Vector3 curA{}, curB{}, tgtA{}, tgtB{};   // couleurs de palette (fondu)
    float flashV = 0, goboRot[6]{}, goboT = 0, scroll = 0, contentH = 0;
    int cueIdx = 0;
    struct Tween { float* v; float a, b, t0, ms; };
    std::vector<Tween> tweens;
    float nowMs = 0;
    void tween(float& v, float to, float ms);
    Mesh buildCone(float rTop, float rBot, float len);
    Texture2D buildGoboAtlas();
};

}  // namespace dmx
