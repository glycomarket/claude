// musicians.hpp — ÉTAPE 3 : l'orchestre sur scène (musiciens, instruments, chef) et son animation
// Placement et attribution des instruments repris du HTML (Pr.chairs → ke) : 80 musiciens sur les arcs de
// chaises, 5 contrebasses sur tabourets, 1 pianiste — soit 86 musiciens — plus le chef sur son podium.
// Rendu : instanciation maison (rlgl) avec une teinte par instance (peau, cheveux) → quelques dizaines
// d'appels de dessin pour tout l'orchestre. Décor du plateau (chaises, pupitres, piano, harpe, timbales) fusionné.
#pragma once
#include "raylib.h"
#include "raymath.h"
#include "scene_data.hpp"
#include "render_utils.hpp"
#include <vector>

namespace orch {

enum Type { VIOLIN, VIOLA, CELLO, BASS, FLUTE, CLARINET, TRUMPET, TROMBONE, HORN, TUBA, PIANO, NTYPES };
extern const char* TYPE_NAMES[NTYPES];

struct Musician {
    Vector3 pos; float rotY; Type type;
    bool woman; float phase, amp; int hair; Color skin, hairC; bool stool = false;
    Matrix world{};   // transformation animée de l'image courante
};

class Orchestra {
public:
    void init(const hall::StageLayout& stage);
    // beats : temps musicaux écoulés (horloge commune), playing : le concert joue (sinon pose de repos)
    void update(float beats, bool playing);
    // dessin dans BeginMode3D ; le shader reçoit le même éclairage que la salle
    void draw(const gfx::LightRig& rig, Vector3 viewPos, Shader staticShader);
    void unload();
    int count() const { return (int)mus.size(); }
    int countOf(Type t) const;

private:
    struct Inst { Matrix m; Color tint; };
    struct Batch {
        Mesh mesh{}; unsigned vboXf = 0, vboTint = 0; int cap = 0;
        std::vector<float> xf; std::vector<float> tint; int n = 0;
        void begin() { xf.clear(); tint.clear(); n = 0; }
        void add(const Matrix& m, Color c);
    };
    enum TintMode { NONE, SKIN, HAIR };
    struct Part { int batch; std::vector<int> who; TintMode tint; int bowType = -1; };   // pièce posée sur certains musiciens
    std::vector<Musician> mus;
    std::vector<Batch> batches;
    std::vector<Part> parts;
    int bTube = -1, bHand = -1, bBaton = -1;   // lots dynamiques (bras d'archet, bras du chef, baguette)
    Mesh stageMesh{}, condBody{}; Material stageMat{};
    Shader shader{}; int locTint = -1, locXf = -1, locMvp = -1;
    float beatsNow = 0; bool live = true;
    int addBatch(Mesh m);
    void drawBatch(Batch& b);
    void tube(Vector3 a, Vector3 b, float r, const Matrix& parent, Color tint);
};

}  // namespace orch
