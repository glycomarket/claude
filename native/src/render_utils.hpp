// render_utils.hpp — outils de rendu partagés (Étapes 1 à 3)
//  * MeshBuilder : fusionne des milliers de pièces (boîtes, cylindres, tours, sphères) en un seul Mesh
//    statique (1 appel de dessin), couleurs par sommet, normales correctes, winding corrigé automatiquement.
//  * SceneShader : éclairage PBR simplifié (hémisphère + projecteurs à cône doux + gobos + brume
//    exponentielle + tone mapping ACES), version statique et version instanciée (DrawMeshInstanced).
//  Convention de couleur par sommet : alpha = 255 → couleur teintée par la couleur du matériau (sièges,
//  peau…), alpha = 200 → couleur propre éclairée, alpha = 60 → émissif (lampes, panneaux de sortie).
#pragma once
#include "raylib.h"
#include "raymath.h"
#include "rlgl.h"
#include <vector>
#include <cmath>
#include <cstring>
#include <algorithm>

namespace gfx {

constexpr unsigned char LIT = 200, TINT = 255, EMIT = 60;
inline Color withFlag(Color c, unsigned char flag) { c.a = flag; return c; }

// ------------------------------------------------------------------ MeshBuilder
class MeshBuilder {
public:
    std::vector<float> pos, nrm;
    std::vector<unsigned char> col;

    size_t vertexCount() const { return pos.size() / 3; }

    // triangle : ordre des sommets corrigé pour que la face avant regarde vers « expected »
    void tri(Vector3 a, Vector3 b, Vector3 c, Vector3 na, Vector3 nb, Vector3 nc, Color k) {
        Vector3 fn = Vector3CrossProduct(Vector3Subtract(b, a), Vector3Subtract(c, a));
        Vector3 expected = Vector3Add(Vector3Add(na, nb), nc);
        if (Vector3DotProduct(fn, expected) < 0) { std::swap(b, c); std::swap(nb, nc); }
        push(a, na, k); push(b, nb, k); push(c, nc, k);
    }
    void quad(Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector3 n, Color k) {
        tri(a, b, c, n, n, n, k); tri(a, c, d, n, n, n, k);
    }

    // boîte centrée sur l'origine locale, taille s, transformée par m
    void box(const Matrix& m, Vector3 s, Color k) {
        Matrix nm = normalMatrix(m);
        const Vector3 h = {s.x * .5f, s.y * .5f, s.z * .5f};
        const Vector3 axes[3] = {{1, 0, 0}, {0, 1, 0}, {0, 0, 1}};
        for (int ax = 0; ax < 3; ax++) for (int sg = -1; sg <= 1; sg += 2) {
            Vector3 n = Vector3Scale(axes[ax], (float)sg);
            Vector3 u = axes[(ax + 1) % 3], v = axes[(ax + 2) % 3];
            Vector3 c = {n.x * h.x, n.y * h.y, n.z * h.z};
            Vector3 du = {u.x * h.x, u.y * h.y, u.z * h.z}, dv = {v.x * h.x, v.y * h.y, v.z * h.z};
            Vector3 p[4] = {Vector3Subtract(Vector3Subtract(c, du), dv), Vector3Subtract(Vector3Add(c, du), dv),
                            Vector3Add(Vector3Add(c, du), dv), Vector3Add(Vector3Subtract(c, du), dv)};
            for (auto& q : p) q = Vector3Transform(q, m);
            quad(p[0], p[1], p[2], p[3], Vector3Normalize(Vector3Transform(n, nm)), k);
        }
    }
    // pratique : boîte posée par centre / taille / rotation Euler (radians, ordre XYZ comme Three.js)
    void boxAt(Vector3 c, Vector3 s, Color k, Vector3 rot = {0, 0, 0}, const Matrix* parent = nullptr) {
        Matrix m = MatrixMultiply(MatrixRotateXYZ(rot), MatrixTranslate(c.x, c.y, c.z));
        if (parent) m = MatrixMultiply(m, *parent);
        box(m, s, k);
    }

    // cylindre / tronc de cône le long de +Y, centré (y de -h/2 à +h/2) comme CylinderGeometry
    void cylinder(const Matrix& m, float rTop, float rBot, float h, int seg, Color k, bool caps = true) {
        Matrix nm = normalMatrix(m);
        float slope = (rBot - rTop) / h;
        for (int i = 0; i < seg; i++) {
            float a0 = (float)i / seg * 2 * PI, a1 = (float)(i + 1) / seg * 2 * PI;
            Vector3 b0 = {rBot * sinf(a0), -h / 2, rBot * cosf(a0)}, b1 = {rBot * sinf(a1), -h / 2, rBot * cosf(a1)};
            Vector3 t0 = {rTop * sinf(a0), h / 2, rTop * cosf(a0)}, t1 = {rTop * sinf(a1), h / 2, rTop * cosf(a1)};
            Vector3 n0 = Vector3Normalize({sinf(a0), slope, cosf(a0)}), n1 = Vector3Normalize({sinf(a1), slope, cosf(a1)});
            Vector3 B0 = Vector3Transform(b0, m), B1 = Vector3Transform(b1, m), T0 = Vector3Transform(t0, m), T1 = Vector3Transform(t1, m);
            Vector3 N0 = Vector3Normalize(Vector3Transform(n0, nm)), N1 = Vector3Normalize(Vector3Transform(n1, nm));
            tri(B0, B1, T1, N0, N1, N1, k); tri(B0, T1, T0, N0, N1, N0, k);
            if (caps) {
                Vector3 up = Vector3Normalize(Vector3Transform({0, 1, 0}, nm)), dn = Vector3Negate(up);
                if (rTop > 0) tri(Vector3Transform({0, h / 2, 0}, m), T0, T1, up, up, up, k);
                if (rBot > 0) tri(Vector3Transform({0, -h / 2, 0}, m), B1, B0, dn, dn, dn, k);
            }
        }
    }
    // cylindre entre deux points (bras, jambes, tubes de cuivres…)
    void tube(Vector3 a, Vector3 b, float ra, float rb, int seg, Color k, bool caps = true) {
        Vector3 d = Vector3Subtract(b, a); float len = Vector3Length(d);
        if (len < 1e-5f) return;
        Quaternion q = QuaternionFromVector3ToVector3({0, 1, 0}, Vector3Scale(d, 1.f / len));
        Vector3 mid = Vector3Lerp(a, b, .5f);
        Matrix m = MatrixMultiply(QuaternionToMatrix(q), MatrixTranslate(mid.x, mid.y, mid.z));
        cylinder(m, rb, ra, len, seg, k, caps);
    }
    // sphère (ou ellipsoïde via la matrice), éventuellement partielle (thetaMax < PI)
    void sphere(const Matrix& m, float r, int rings, int seg, Color k, float thetaMax = PI, float thetaMin = 0) {
        Matrix nm = normalMatrix(m);
        auto P = [&](float th, float ph) { return Vector3{r * sinf(th) * sinf(ph), r * cosf(th), r * sinf(th) * cosf(ph)}; };
        for (int i = 0; i < rings; i++) for (int j = 0; j < seg; j++) {
            float t0 = thetaMin + (thetaMax - thetaMin) * i / rings, t1 = thetaMin + (thetaMax - thetaMin) * (i + 1) / rings, p0 = 2 * PI * j / seg, p1 = 2 * PI * (j + 1) / seg;
            Vector3 v[4] = {P(t0, p0), P(t0, p1), P(t1, p1), P(t1, p0)}, w[4], n[4];
            for (int q = 0; q < 4; q++) { n[q] = Vector3Normalize(Vector3Transform(Vector3Normalize(v[q]), nm)); w[q] = Vector3Transform(v[q], m); }
            if (i > 0 || thetaMin > 0) tri(w[0], w[1], w[2], n[0], n[1], n[2], k);
            tri(w[0], w[2], w[3], n[0], n[2], n[3], k);
        }
    }
    void sphereAt(Vector3 c, float r, Vector3 scale, Color k, int rings = 10, int seg = 16) {
        sphere(MatrixMultiply(MatrixScale(scale.x, scale.y, scale.z), MatrixTranslate(c.x, c.y, c.z)), r, rings, seg, k);
    }
    // tour (LatheGeometry) : profil (rayon, hauteur) tourné autour de Y
    void lathe(const Matrix& m, const std::vector<Vector2>& prof, int seg, Color k) {
        Matrix nm = normalMatrix(m);
        for (size_t i = 0; i + 1 < prof.size(); i++) {
            Vector2 p0 = prof[i], p1 = prof[i + 1];
            Vector2 t = Vector2Normalize(Vector2Subtract(p1, p0));
            Vector2 n2 = {t.y, -t.x};                     // normale du profil (vers l'extérieur si le profil monte)
            if (n2.x < 0) n2 = Vector2Negate(n2);
            for (int j = 0; j < seg; j++) {
                float a0 = 2 * PI * j / seg, a1 = 2 * PI * (j + 1) / seg;
                auto V = [&](Vector2 p, float a) { return Vector3Transform({p.x * sinf(a), p.y, p.x * cosf(a)}, m); };
                auto N = [&](float a) { return Vector3Normalize(Vector3Transform({n2.x * sinf(a), n2.y, n2.x * cosf(a)}, nm)); };
                tri(V(p0, a0), V(p0, a1), V(p1, a1), N(a0), N(a1), N(a1), k);
                tri(V(p0, a0), V(p1, a1), V(p1, a0), N(a0), N(a1), N(a0), k);
            }
        }
    }
    // tore partiel (cors, coulisses), dans le plan XY local
    void torus(const Matrix& m, float R, float r, int segR, int segT, float arc, Color k) {
        Matrix nm = normalMatrix(m);
        for (int i = 0; i < segT; i++) for (int j = 0; j < segR; j++) {
            float u0 = arc * i / segT, u1 = arc * (i + 1) / segT, v0 = 2 * PI * j / segR, v1 = 2 * PI * (j + 1) / segR;
            auto P = [&](float u, float v) { return Vector3{(R + r * cosf(v)) * cosf(u), (R + r * cosf(v)) * sinf(u), r * sinf(v)}; };
            auto Nn = [&](float u, float v) { return Vector3{cosf(v) * cosf(u), cosf(v) * sinf(u), sinf(v)}; };
            Vector3 p[4] = {P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)}, n[4] = {Nn(u0, v0), Nn(u1, v0), Nn(u1, v1), Nn(u0, v1)};
            for (int q = 0; q < 4; q++) { p[q] = Vector3Transform(p[q], m); n[q] = Vector3Normalize(Vector3Transform(n[q], nm)); }
            tri(p[0], p[1], p[2], n[0], n[1], n[2], k); tri(p[0], p[2], p[3], n[0], n[2], n[3], k);
        }
    }

    // envoi au GPU (le builder peut être réutilisé ensuite)
    Mesh upload() {
        Mesh mesh = {0};
        mesh.vertexCount = (int)vertexCount();
        mesh.triangleCount = mesh.vertexCount / 3;
        mesh.vertices = (float*)MemAlloc((unsigned)(pos.size() * sizeof(float)));
        mesh.normals = (float*)MemAlloc((unsigned)(nrm.size() * sizeof(float)));
        mesh.colors = (unsigned char*)MemAlloc((unsigned)col.size());
        std::memcpy(mesh.vertices, pos.data(), pos.size() * sizeof(float));
        std::memcpy(mesh.normals, nrm.data(), nrm.size() * sizeof(float));
        std::memcpy(mesh.colors, col.data(), col.size());
        UploadMesh(&mesh, false);
        return mesh;
    }
    void clear() { pos.clear(); nrm.clear(); col.clear(); }

private:
    static Matrix normalMatrix(const Matrix& m) {
        Matrix r = m; r.m12 = r.m13 = r.m14 = 0;   // sans translation
        return MatrixTranspose(MatrixInvert(r));
    }
    void push(Vector3 p, Vector3 n, Color k) {
        pos.insert(pos.end(), {p.x, p.y, p.z});
        nrm.insert(nrm.end(), {n.x, n.y, n.z});
        col.insert(col.end(), {k.r, k.g, k.b, k.a});
    }
};

// ------------------------------------------------------------------ shaders
static const char* VS_STATIC = R"(#version 330
in vec3 vertexPosition; in vec3 vertexNormal; in vec4 vertexColor;
uniform mat4 mvp; uniform mat4 matModel; uniform mat4 matNormal;
out vec3 fragPosition; out vec3 fragNormal; out vec4 fragColor;
void main(){
  fragPosition = vec3(matModel * vec4(vertexPosition, 1.0));
  fragNormal = normalize(vec3(matNormal * vec4(vertexNormal, 0.0)));
  fragColor = vertexColor;
  gl_Position = mvp * vec4(vertexPosition, 1.0);
})";

static const char* VS_INSTANCED = R"(#version 330
in vec3 vertexPosition; in vec3 vertexNormal; in vec4 vertexColor; in mat4 instanceTransform;
uniform mat4 mvp;
out vec3 fragPosition; out vec3 fragNormal; out vec4 fragColor;
void main(){
  vec4 wp = instanceTransform * vec4(vertexPosition, 1.0);
  fragPosition = wp.xyz;
  fragNormal = normalize(transpose(inverse(mat3(instanceTransform))) * vertexNormal);
  fragColor = vertexColor;
  gl_Position = mvp * wp;
})";

static const char* FS_SCENE = R"(#version 330
in vec3 fragPosition; in vec3 fragNormal; in vec4 fragColor;
uniform vec4 colDiffuse;
uniform vec3 viewPos;
uniform vec3 hemiSky; uniform vec3 hemiGround; uniform float hemiInt;
#define MAX_SPOTS 24
uniform int spotCount;
uniform vec3 spotPos[MAX_SPOTS]; uniform vec3 spotDir[MAX_SPOTS]; uniform vec3 spotCol[MAX_SPOTS]; uniform vec2 spotCone[MAX_SPOTS];
uniform vec3 fogColor; uniform float fogDensity; uniform float exposure; uniform float emissiveGain;
#define MAX_GOBOS 6
uniform int goboCount; uniform sampler2D goboAtlas;
uniform mat4 goboMat[MAX_GOBOS]; uniform vec3 goboPos[MAX_GOBOS]; uniform vec3 goboCol[MAX_GOBOS];
uniform float goboRot[MAX_GOBOS]; uniform float goboIdx[MAX_GOBOS];
out vec4 finalColor;
vec3 lin(vec3 c){ return pow(c, vec3(2.2)); }
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }
void main(){
  float flag = fragColor.a;
  vec3 base = lin(fragColor.rgb);
  if (flag > 0.9) base *= lin(colDiffuse.rgb);
  vec3 col;
  if (flag < 0.4) {
    col = base * emissiveGain;
  } else {
    vec3 N = normalize(fragNormal); if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(viewPos - fragPosition);
    vec3 E = mix(hemiGround, hemiSky, N.y * 0.5 + 0.5) * hemiInt;
    for (int i = 0; i < MAX_SPOTS; i++) {
      if (i >= spotCount) break;
      vec3 L = spotPos[i] - fragPosition; float d2 = dot(L, L); L *= inversesqrt(d2);
      float cone = smoothstep(spotCone[i].x, spotCone[i].y, dot(-L, spotDir[i]));
      if (cone <= 0.0) continue;
      float ndl = max(dot(N, L), 0.0);
      float spec = pow(max(dot(N, normalize(L + V)), 0.0), 40.0) * 0.25;
      E += spotCol[i] * cone * ndl * (1.0 + spec) / max(d2, 0.25);
    }
    for (int g = 0; g < MAX_GOBOS; g++) {               // projection de gobos (motifs lumineux)
      if (g >= goboCount) break;
      vec4 c = goboMat[g] * vec4(fragPosition, 1.0);
      if (c.w <= 0.0) continue;
      vec2 uv = c.xy / c.w; float r = length(uv);
      if (r > 1.0) continue;
      float cs = cos(goboRot[g]), sn = sin(goboRot[g]);
      uv = vec2(cs * uv.x - sn * uv.y, sn * uv.x + cs * uv.y) * 0.5 + 0.5;
      vec2 cell = vec2(mod(goboIdx[g], 3.0), floor(goboIdx[g] / 3.0 + 0.01));
      float m = texture(goboAtlas, (cell + clamp(uv, 0.01, 0.99)) / vec2(3.0, 2.0)).r;
      vec3 L = goboPos[g] - fragPosition; float d = length(L); L /= d;
      E += goboCol[g] * m * max(dot(N, L), 0.0) * smoothstep(1.0, 0.82, r) * (400.0 / (d * d + 60.0));
    }
    col = base * E / 3.14159;
  }
  col *= exposure;
  float dist = length(viewPos - fragPosition);
  float fog = 1.0 - exp(-pow(fogDensity * dist, 2.0));          // brume exponentielle² (FogExp2 du HTML)
  col = mix(col, fogColor, clamp(fog, 0.0, 1.0));
  col = aces(col);
  finalColor = vec4(pow(col, vec3(1.0 / 2.2)), 1.0);
})";

// ------------------------------------------------------------------ éclairage (données envoyées au shader)
struct SpotLightGPU { Vector3 pos, dir, color; float cosOuter, cosInner; };   // color = couleur × candela
struct LightRig {
    std::vector<SpotLightGPU> spots;
    Vector3 hemiSky{1.0f, .94f, .82f}, hemiGround{.10f, .07f, .06f};
    float hemiInt = 1.4f;
    Vector3 fogColor{.01f, .008f, .007f};
    float fogDensity = .0035f, exposure = 1.15f, emissiveGain = 2.2f;
    // gobos (Étape 2)
    int goboCount = 0; Texture2D goboAtlas{};
    Matrix goboMat[6]{}; Vector3 goboPos[6]{}, goboCol[6]{}; float goboRot[6]{}, goboIdx[6]{};
};

class SceneShader {
public:
    Shader stat{}, inst{};
    void load() {
        stat = LoadShaderFromMemory(VS_STATIC, FS_SCENE);
        inst = LoadShaderFromMemory(VS_INSTANCED, FS_SCENE);
        inst.locs[SHADER_LOC_MATRIX_MODEL] = GetShaderLocationAttrib(inst, "instanceTransform");
        for (Shader* s : {&stat, &inst}) s->locs[SHADER_LOC_VECTOR_VIEW] = GetShaderLocation(*s, "viewPos");
    }
    void unload() { UnloadShader(stat); UnloadShader(inst); }
    void apply(const LightRig& L, Vector3 viewPos) {
        for (Shader* s : {&stat, &inst}) set(*s, L, viewPos);
    }
    // même éclairage pour un shader supplémentaire (ex. musiciens, Étape 3)
    static void set(Shader& s, const LightRig& L, Vector3 vp) {
        auto loc = [&](const char* n) { return GetShaderLocation(s, n); };
        SetShaderValue(s, s.locs[SHADER_LOC_VECTOR_VIEW], &vp, SHADER_UNIFORM_VEC3);
        SetShaderValue(s, loc("hemiSky"), &L.hemiSky, SHADER_UNIFORM_VEC3);
        SetShaderValue(s, loc("hemiGround"), &L.hemiGround, SHADER_UNIFORM_VEC3);
        SetShaderValue(s, loc("hemiInt"), &L.hemiInt, SHADER_UNIFORM_FLOAT);
        SetShaderValue(s, loc("fogColor"), &L.fogColor, SHADER_UNIFORM_VEC3);
        SetShaderValue(s, loc("fogDensity"), &L.fogDensity, SHADER_UNIFORM_FLOAT);
        SetShaderValue(s, loc("exposure"), &L.exposure, SHADER_UNIFORM_FLOAT);
        SetShaderValue(s, loc("emissiveGain"), &L.emissiveGain, SHADER_UNIFORM_FLOAT);
        int n = (int)std::min<size_t>(L.spots.size(), 24);
        SetShaderValue(s, loc("spotCount"), &n, SHADER_UNIFORM_INT);
        std::vector<Vector3> P(n), D(n), C(n); std::vector<Vector2> K(n);
        for (int i = 0; i < n; i++) { P[i] = L.spots[i].pos; D[i] = L.spots[i].dir; C[i] = L.spots[i].color; K[i] = {L.spots[i].cosOuter, L.spots[i].cosInner}; }
        if (n) {
            SetShaderValueV(s, loc("spotPos"), P.data(), SHADER_UNIFORM_VEC3, n);
            SetShaderValueV(s, loc("spotDir"), D.data(), SHADER_UNIFORM_VEC3, n);
            SetShaderValueV(s, loc("spotCol"), C.data(), SHADER_UNIFORM_VEC3, n);
            SetShaderValueV(s, loc("spotCone"), K.data(), SHADER_UNIFORM_VEC2, n);
        }
        SetShaderValue(s, loc("goboCount"), &L.goboCount, SHADER_UNIFORM_INT);
        if (L.goboCount > 0) {
            for (int g = 0; g < L.goboCount; g++) SetShaderValueMatrix(s, GetShaderLocation(s, TextFormat("goboMat[%i]", g)), L.goboMat[g]);
            SetShaderValueV(s, loc("goboPos"), L.goboPos, SHADER_UNIFORM_VEC3, L.goboCount);
            SetShaderValueV(s, loc("goboCol"), L.goboCol, SHADER_UNIFORM_VEC3, L.goboCount);
            SetShaderValueV(s, loc("goboRot"), L.goboRot, SHADER_UNIFORM_FLOAT, L.goboCount);
            SetShaderValueV(s, loc("goboIdx"), L.goboIdx, SHADER_UNIFORM_FLOAT, L.goboCount);
        }
    }
};

// L'atlas des gobos est lié comme « carte diffuse » du matériau : DrawMesh / DrawMeshInstanced l'attachent
// à l'unité de texture 0 et renseignent l'uniforme goboAtlas.
inline void bindGoboAtlas(Shader& sh, Material& m, Texture2D atlas) {
    sh.locs[SHADER_LOC_MAP_DIFFUSE] = GetShaderLocation(sh, "goboAtlas");
    m.shader = sh; m.maps[MATERIAL_MAP_DIFFUSE].texture = atlas;
}
// Material simple pointant sur un shader, avec couleur de teinte
inline Material makeMaterial(Shader sh, Color tint = WHITE) {
    Material m = LoadMaterialDefault();
    m.shader = sh;
    m.maps[MATERIAL_MAP_DIFFUSE].color = tint;
    return m;
}

}  // namespace gfx
