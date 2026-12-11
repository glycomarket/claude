/* NOUVEAUX MUSICIENS — 5 apparences supplémentaires (injecté avant la maquette)
   La maquette charge 5 avatars 3D (3 hommes, 2 femmes). À partir de leur texture (atlas
   2048² peint au chargement), on crée 5 nouveaux personnages : teint de peau et couleur de
   cheveux différents (argentés, ébène, auburn, blonds, châtains). Ils rejoignent la liste des
   avatars : l'orchestre compte alors 10 visages différents au lieu de 5. */
window.__mVariants = function (T, patch) {
  try {
    var men = T.filter(function (a) { return !a.woman; }), women = T.filter(function (a) { return a.woman; });
    var specs = [
      { base: men[0], tag: 'argent', hair: [206, 204, 200], skin: 1.02 },
      { base: men[1] || men[0], tag: 'ebene', hair: [24, 19, 17], skin: .52 },
      { base: women[0], tag: 'auburn', hair: [128, 50, 24], skin: 1.04 },
      { base: women[1] || women[0], tag: 'blond', hair: [212, 172, 102], skin: 1.07 },
      { base: men[2] || men[0], tag: 'chatain', hair: [78, 50, 30], skin: .78 }
    ].filter(function (v) { return v.base && v.base.mat && v.base.mat.map && v.base.mat.map.image; });
    var out = T.slice(), done = [];
    specs.forEach(function (v) {
      var b = v.base, src = b.mat.map.image, c = document.createElement('canvas');
      c.width = src.width; c.height = src.height;
      var g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0);
      var hairDone = false;
      b.meshes.forEach(function (m) {
        var r = m.userData && m.userData.rect; if (!r) return;
        var name = ((m.material && m.material.name) || '') + ' ' + (m.name || '');
        var isHair = /hair|cheveu|brow|beard|lash|scalp/i.test(name), isBody = r[2] === 1024 || /body|skin|head|face/i.test(name);
        if (!isHair && !isBody) return;
        var d = g.getImageData(r[0], r[1], r[2], r[3]), p = d.data;
        for (var i = 0; i < p.length; i += 4) {
          if (p[i + 3] < 8) continue;
          var R = p[i], G = p[i + 1], B = p[i + 2];
          if (isHair) {
            var l = (R * .3 + G * .59 + B * .11) / 255, k = .35 + 1.15 * l;
            p[i] = Math.min(255, v.hair[0] * k); p[i + 1] = Math.min(255, v.hair[1] * k); p[i + 2] = Math.min(255, v.hair[2] * k);
          } else {
            // peau : teintes chaudes (rouge > vert ≥ bleu), ni trop grises ni trop saturées
            var mx = Math.max(R, G, B), mn = Math.min(R, G, B);
            if (R > G && G >= B * .9 && R > 60 && R - B > 18 && (mx - mn) / mx < .7) {
              var f = v.skin, w = f < 1 ? 1.06 : 1;   // peau foncée : légèrement plus chaude
              p[i] = Math.min(255, R * f * w); p[i + 1] = Math.min(255, G * f); p[i + 2] = Math.min(255, B * f * (f < 1 ? .92 : 1));
            }
          }
        }
        g.putImageData(d, r[0], r[1]);
        if (isHair) hairDone = true;
      });
      var mat = b.mat.clone(); mat.map = b.mat.map.clone(); mat.map.image = c; mat.map.needsUpdate = true;
      if (patch) patch(mat);
      var o = {}; for (var k in b) o[k] = b[k];
      o.key = b.key + '_' + v.tag; o.mat = mat;
      out.push(o); done.push(v.tag + (hairDone ? '' : '(peau)'));
    });
    window.__mVariantsInfo = done;
    return out;
  } catch (e) { console.warn('variantes de musiciens', e); return T; }
};
