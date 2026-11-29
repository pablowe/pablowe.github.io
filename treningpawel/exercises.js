// Exercise guides + simple side/front-view figure drawings (inline SVG, no external images).
(function () {
  'use strict';

  // ---------- figure renderer ----------
  // Pose: j = joints {head, sh, elbow, hand, hip, knee, foot, +optional sh2/elbow2/hand2/hip2/knee2/foot2}
  // p = props: rect {t:'rect',x,y,w,h} · thick bar {t:'bar',a,b} · cable {t:'line',a,b} · dumbbell {t:'db',at,v} · plate {t:'plate',at} · pad {t:'pad',at}
  function pt(j, v) { return typeof v === 'string' ? j[v] : v; }
  function seg(a, b, cls) {
    return a && b ? '<line class="' + cls + '" x1="' + a[0] + '" y1="' + a[1] + '" x2="' + b[0] + '" y2="' + b[1] + '"/>' : '';
  }
  function draw(pose, front) {
    const j = pose.j, props = pose.p || [];
    let back = '', fore = '', body = '';
    props.forEach((p) => {
      if (p.t === 'rect') back += '<rect class="eq" x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '" rx="2"/>';
      if (p.t === 'bar') back += seg(pt(j, p.a), pt(j, p.b), 'eq-bar');
      if (p.t === 'line') back += seg(pt(j, p.a), pt(j, p.b), 'cable');
      if (p.t === 'limb') back += seg(pt(j, p.a), pt(j, p.b), 'limb');
      if (p.t === 'db') {
        const c = pt(j, p.at);
        fore += '<g class="db" transform="translate(' + c[0] + ' ' + c[1] + ')' + (p.v ? ' rotate(90)' : '') + '">' +
          '<line x1="-8" y1="0" x2="8" y2="0"/><rect x="-11" y="-5" width="5" height="10" rx="1"/><rect x="6" y="-5" width="5" height="10" rx="1"/></g>';
      }
      if (p.t === 'plate') { const c = pt(j, p.at); fore += '<circle class="plate" cx="' + c[0] + '" cy="' + c[1] + '" r="11"/><circle class="hub" cx="' + c[0] + '" cy="' + c[1] + '" r="2.5"/>'; }
      if (p.t === 'pad') { const c = pt(j, p.at); fore += '<circle class="pad" cx="' + c[0] + '" cy="' + c[1] + '" r="5"/>'; }
    });
    const far = front ? 'limb' : 'limb far';
    body += seg(j.sh2 || j.sh, j.elbow2, far) + seg(j.elbow2, j.hand2, far);
    body += seg(j.hip2 || j.hip, j.knee2, far) + seg(j.knee2, j.foot2, far);
    if (j.sh2) body += seg(j.sh, j.sh2, 'limb') + seg(j.sh2, j.hip2 || j.hip, 'limb');
    if (j.hip2) body += seg(j.hip, j.hip2, 'limb');
    body += seg(j.sh, j.hip, 'limb torso') + seg(j.hip, j.knee, 'limb') + seg(j.knee, j.foot, 'limb');
    body += seg(j.sh, j.elbow, 'limb') + seg(j.elbow, j.hand, 'limb');
    const neckFrom = j.sh2 ? [(j.sh[0] + j.sh2[0]) / 2, (j.sh[1] + j.sh2[1]) / 2] : j.sh;
    body += seg(neckFrom, j.head, 'limb') + '<circle class="head" cx="' + j.head[0] + '" cy="' + j.head[1] + '" r="9"/>';
    return '<svg viewBox="0 0 200 150" role="img" aria-hidden="true"><line class="floor" x1="4" y1="141" x2="196" y2="141"/>' + back + body + fore + '</svg>';
  }

  // ---------- poses ----------
  const STAND = { head: [100, 26], sh: [100, 40], hip: [100, 84], knee: [100, 112], foot: [100, 140] };
  const S = (o) => Object.assign({}, STAND, o);

  const BENCH_FLAT = [{ t: 'rect', x: 48, y: 108, w: 100, h: 7 }, { t: 'rect', x: 56, y: 115, w: 5, h: 25 }, { t: 'rect', x: 136, y: 115, w: 5, h: 25 }];
  const SEAT_UP = [{ t: 'rect', x: 78, y: 112, w: 34, h: 6 }, { t: 'rect', x: 78, y: 56, w: 6, h: 56 }, { t: 'rect', x: 92, y: 118, w: 4, h: 22 }];

  const rdlStart = S({ elbow: [101, 63], hand: [102, 86] });
  const rdlEnd = { head: [139, 64], sh: [126, 72], elbow: [126, 93], hand: [126, 112], hip: [86, 86], knee: [98, 113], foot: [100, 140] };

  const FIGS = {
    goblet: {
      start: { j: S({ elbow: [108, 56], hand: [110, 44] }), p: [{ t: 'db', at: 'hand', v: 1 }] },
      end: { j: { head: [104, 64], sh: [100, 78], elbow: [110, 95], hand: [113, 82], hip: [88, 118], knee: [114, 116], foot: [100, 140] }, p: [{ t: 'db', at: 'hand', v: 1 }] }
    },
    rdl: {
      start: { j: rdlStart, p: [{ t: 'db', at: 'hand' }] },
      end: { j: rdlEnd, p: [{ t: 'db', at: 'hand' }] }
    },
    rdlbar: {
      start: { j: rdlStart, p: [{ t: 'plate', at: 'hand' }] },
      end: { j: rdlEnd, p: [{ t: 'plate', at: 'hand' }] }
    },
    bench: {
      start: { j: { head: [54, 96], sh: [68, 100], elbow: [70, 80], hand: [70, 60], hip: [110, 102], knee: [136, 100], foot: [140, 140] }, p: BENCH_FLAT.concat([{ t: 'db', at: 'hand' }]) },
      end: { j: { head: [54, 96], sh: [68, 100], elbow: [62, 112], hand: [70, 90], hip: [110, 102], knee: [136, 100], foot: [140, 140] }, p: BENCH_FLAT.concat([{ t: 'db', at: 'hand' }]) }
    },
    cablerow: (function () {
      const base = { head: [78, 52], sh: [80, 66], hip: [80, 108], knee: [108, 98], foot: [128, 110] };
      const eq = [{ t: 'rect', x: 56, y: 112, w: 40, h: 28 }, { t: 'rect', x: 130, y: 98, w: 5, h: 26 }, { t: 'rect', x: 178, y: 60, w: 12, h: 80 }, { t: 'line', a: 'hand', b: [182, 104] }];
      return {
        start: { j: Object.assign({}, base, { elbow: [100, 76], hand: [120, 86] }), p: eq },
        end: { j: Object.assign({}, base, { elbow: [62, 82], hand: [84, 92] }), p: eq }
      };
    })(),
    lunge: {
      start: { j: S({ elbow: [100, 62], hand: [100, 84] }), p: [{ t: 'db', at: 'hand' }] },
      end: { j: { head: [100, 56], sh: [100, 70], elbow: [100, 92], hand: [100, 112], hip: [100, 112], knee: [124, 112], foot: [124, 140], knee2: [88, 136], foot2: [64, 134] }, p: [{ t: 'db', at: 'hand' }] }
    },
    abduction: (function () {
      const up = { head: [100, 40], sh: [88, 56], sh2: [112, 56], elbow: [84, 76], hand: [80, 96], elbow2: [116, 76], hand2: [120, 96], hip: [93, 100], hip2: [107, 100] };
      const eq = [{ t: 'rect', x: 68, y: 100, w: 64, h: 10 }];
      return {
        front: true,
        start: { j: Object.assign({}, up, { knee: [92, 116], foot: [92, 140], knee2: [108, 116], foot2: [108, 140] }), p: eq.concat([{ t: 'pad', at: [86, 116] }, { t: 'pad', at: [114, 116] }]) },
        end: { j: Object.assign({}, up, { knee: [76, 116], foot: [80, 140], knee2: [124, 116], foot2: [120, 140] }), p: eq.concat([{ t: 'pad', at: [70, 116] }, { t: 'pad', at: [130, 116] }]) }
      };
    })(),
    plank: {
      labels: ['Dobrze: linia prosta', 'Błąd: biodra opadają'],
      start: { j: { head: [52, 104], sh: [66, 110], elbow: [66, 138], hand: [88, 138], hip: [112, 124], knee: [136, 131], foot: [160, 138] } },
      end: { j: { head: [52, 104], sh: [66, 110], elbow: [66, 138], hand: [88, 138], hip: [112, 134], knee: [136, 137], foot: [160, 138] } }
    },
    hipthrust: {
      start: { j: { head: [60, 94], sh: [72, 102], elbow: [86, 112], hand: [100, 116], hip: [100, 130], knee: [126, 110], foot: [130, 140] }, p: [{ t: 'rect', x: 30, y: 104, w: 42, h: 36 }, { t: 'plate', at: [100, 119] }] },
      end: { j: { head: [60, 90], sh: [72, 100], elbow: [88, 100], hand: [104, 94], hip: [104, 102], knee: [132, 104], foot: [132, 140] }, p: [{ t: 'rect', x: 30, y: 104, w: 42, h: 36 }, { t: 'plate', at: [104, 91] }] }
    },
    pulldown: (function () {
      const eq = [{ t: 'rect', x: 80, y: 114, w: 30, h: 6 }, { t: 'rect', x: 93, y: 120, w: 4, h: 20 }, { t: 'rect', x: 116, y: 100, w: 14, h: 6 }, { t: 'line', a: 'hand', b: [103, 2] }, { t: 'pad', at: 'hand' }];
      const legs = { hip: [95, 112], knee: [124, 112], foot: [126, 140] };
      return {
        start: { j: Object.assign({ head: [95, 56], sh: [95, 70], elbow: [100, 50], hand: [103, 30] }, legs), p: eq },
        end: { j: Object.assign({ head: [91, 57], sh: [91, 71], elbow: [88, 92], hand: [103, 74] }, legs), p: eq }
      };
    })(),
    bulgarian: {
      start: { j: { head: [102, 30], sh: [102, 44], elbow: [102, 66], hand: [102, 88], hip: [100, 88], knee: [112, 114], foot: [116, 140], knee2: [86, 112], foot2: [62, 108] }, p: [{ t: 'rect', x: 30, y: 110, w: 42, h: 30 }, { t: 'db', at: 'hand' }] },
      end: { j: { head: [108, 60], sh: [104, 74], elbow: [104, 96], hand: [104, 116], hip: [96, 114], knee: [120, 114], foot: [118, 140], knee2: [86, 132], foot2: [64, 108] }, p: [{ t: 'rect', x: 30, y: 110, w: 42, h: 30 }, { t: 'db', at: 'hand' }] }
    },
    ohp: (function () {
      const base = { head: [92, 52], sh: [92, 66], hip: [92, 110], knee: [120, 112], foot: [122, 140] };
      return {
        start: { j: Object.assign({}, base, { elbow: [100, 84], hand: [100, 64] }), p: SEAT_UP.concat([{ t: 'db', at: 'hand' }]) },
        end: { j: Object.assign({}, base, { elbow: [96, 46], hand: [96, 26] }), p: SEAT_UP.concat([{ t: 'db', at: 'hand' }]) }
      };
    })(),
    legcurl: (function () {
      const base = { head: [42, 98], sh: [56, 102], elbow: [50, 112], hand: [40, 114], hip: [98, 103], knee: [126, 103] };
      const eq = [{ t: 'rect', x: 30, y: 108, w: 110, h: 7 }, { t: 'rect', x: 40, y: 115, w: 5, h: 25 }, { t: 'rect', x: 126, y: 115, w: 5, h: 25 }, { t: 'pad', at: 'foot' }];
      return {
        start: { j: Object.assign({}, base, { foot: [154, 104] }), p: eq },
        end: { j: Object.assign({}, base, { foot: [136, 78] }), p: eq }
      };
    })(),
    facepull: (function () {
      const eq = [{ t: 'rect', x: 180, y: 18, w: 12, h: 122 }, { t: 'line', a: 'hand', b: [182, 34] }];
      return {
        start: { j: S({ elbow: [120, 42], hand: [140, 40] }), p: eq },
        end: { j: S({ elbow: [84, 36], hand: [104, 26] }), p: eq }
      };
    })(),
    pallof: (function () {
      const eq = [{ t: 'rect', x: 180, y: 30, w: 12, h: 110 }, { t: 'line', a: 'hand', b: [182, 60] }];
      return {
        labels: ['Start: dłonie przy mostku', 'Wypchnięcie: tułów się nie obraca'],
        start: { j: S({ elbow: [104, 64], hand: [114, 58] }), p: eq },
        end: { j: S({ elbow: [121, 56], hand: [142, 56] }), p: eq }
      };
    })(),
    legpress: (function () {
      const base = { head: [48, 86], sh: [58, 96], elbow: [70, 112], hand: [84, 120], hip: [84, 120] };
      const seat = [{ t: 'bar', a: [38, 82], b: [76, 128] }, { t: 'bar', a: [76, 128], b: [104, 128] }];
      return {
        start: { j: Object.assign({}, base, { knee: [107, 103], foot: [130, 86] }), p: seat.concat([{ t: 'bar', a: [121, 76], b: [140, 96] }]) },
        end: { j: Object.assign({}, base, { knee: [96, 94], foot: [120, 96] }), p: seat.concat([{ t: 'bar', a: [111, 86], b: [130, 106] }]) }
      };
    })(),
    incline: (function () {
      const base = { head: [63, 67], sh: [70, 80], hip: [90, 118], knee: [116, 114], foot: [120, 140] };
      const eq = [{ t: 'bar', a: [58, 126], b: [80, 70] }, { t: 'bar', a: [84, 124], b: [112, 124] }, { t: 'rect', x: 84, y: 126, w: 4, h: 14 }];
      return {
        start: { j: Object.assign({}, base, { elbow: [64, 100], hand: [78, 86] }), p: eq.concat([{ t: 'db', at: 'hand' }]) },
        end: { j: Object.assign({}, base, { elbow: [80, 62], hand: [90, 44] }), p: eq.concat([{ t: 'db', at: 'hand' }]) }
      };
    })(),
    dbrow: (function () {
      const base = { head: [44, 80], sh: [58, 86], hip: [100, 84], knee: [112, 112], foot: [114, 140], knee2: [80, 102], foot2: [104, 102], elbow2: [58, 94], hand2: [58, 102] };
      const eq = [{ t: 'rect', x: 30, y: 104, w: 82, h: 6 }, { t: 'rect', x: 36, y: 110, w: 5, h: 30 }, { t: 'rect', x: 100, y: 110, w: 5, h: 30 }];
      return {
        start: { j: Object.assign({}, base, { elbow: [60, 107], hand: [61, 127] }), p: eq.concat([{ t: 'db', at: 'hand' }]) },
        end: { j: Object.assign({}, base, { elbow: [82, 70], hand: [84, 90] }), p: eq.concat([{ t: 'db', at: 'hand' }]) }
      };
    })(),
    stepup: {
      start: { j: { head: [96, 32], sh: [96, 46], elbow: [96, 68], hand: [96, 90], hip: [95, 90], knee: [120, 98], foot: [124, 116], knee2: [92, 116], foot2: [88, 140] }, p: [{ t: 'rect', x: 108, y: 116, w: 52, h: 24 }, { t: 'db', at: 'hand' }] },
      end: { j: { head: [126, 12], sh: [126, 26], elbow: [126, 48], hand: [126, 70], hip: [126, 70], knee: [126, 94], foot: [126, 116], knee2: [116, 94], foot2: [104, 110] }, p: [{ t: 'rect', x: 108, y: 116, w: 52, h: 24 }, { t: 'db', at: 'hand' }] }
    },
    lateral: (function () {
      const base = { head: [100, 22], sh: [86, 38], sh2: [114, 38], hip: [92, 84], hip2: [108, 84], knee: [91, 112], knee2: [109, 112], foot: [90, 140], foot2: [110, 140] };
      return {
        front: true,
        start: { j: Object.assign({}, base, { elbow: [82, 60], hand: [82, 82], elbow2: [118, 60], hand2: [118, 82] }), p: [{ t: 'db', at: 'hand', v: 1 }, { t: 'db', at: 'hand2', v: 1 }] },
        end: { j: Object.assign({}, base, { elbow: [66, 42], hand: [48, 46], elbow2: [134, 42], hand2: [152, 46] }), p: [{ t: 'db', at: 'hand' }, { t: 'db', at: 'hand2' }] }
      };
    })(),
    deadbug: {
      start: { j: { head: [34, 128], sh: [50, 132], elbow: [52, 112], hand: [54, 92], hip: [98, 132], knee: [100, 106], foot: [126, 106] } },
      end: { j: { head: [34, 128], sh: [50, 132], elbow: [30, 128], hand: [12, 126], elbow2: [52, 112], hand2: [54, 92], hip: [98, 132], knee: [124, 130], foot: [150, 130], knee2: [100, 106], foot2: [126, 106] } }
    }
  };

  // ---------- guides ----------
  const GUIDES = {
    goblet: {
      steps: ['Trzymaj hantlę pionowo przy mostku, łokcie pod nią. Stopy na szerokość bioder lub trochę szerzej, palce lekko na zewnątrz.', 'Zejdź w dół, jakbyś siadała między pięty: biodra w dół i lekko w tył, kolana idą w kierunku palców.', 'Zejdź tak nisko, jak utrzymasz proste plecy (biodra co najmniej do wysokości kolan).', 'Wstań, wypychając podłogę całą stopą; na górze dociśnij pośladki.'],
      focus: ['Klatka piersiowa w górę, hantla blisko ciała.', 'Pięty cały czas na podłodze.', 'Kolana w linii ze stopami — nie uciekają do środka.'],
      mistakes: ['Zaokrąglanie dolnych pleców na dole ruchu.', 'Kolana schodzące do środka przy wstawaniu.']
    },
    rdl: {
      steps: ['Stań prosto, hantle przed udami, stopy na szerokość bioder, kolana lekko ugięte.', 'Wypchnij biodra do tyłu, jakbyś chciała zamknąć biodrami drzwi za sobą; hantle suną blisko ud i goleni.', 'Zejdź do momentu mocnego rozciągnięcia z tyłu ud (zwykle hantle w połowie goleni).', 'Wróć, wypychając biodra do przodu i ściskając pośladki.'],
      focus: ['Plecy proste przez cały ruch, wzrok kilka metrów przed sobą.', 'Kolana ugięte lekko i cały czas tak samo — to nie przysiad.', 'Ciężar na środku stopy i piętach.'],
      mistakes: ['Zaokrąglanie pleców, żeby zejść niżej.', 'Odchylanie się do tyłu na górze ruchu.']
    },
    rdlbar: {
      steps: ['Sztanga przed udami, chwyt na szerokość barków, stopy na szerokość bioder, kolana lekko ugięte.', 'Biodra w tył, sztanga sunie po udach i blisko goleni.', 'Zejdź do mocnego rozciągnięcia tyłu ud (ok. połowa goleni).', 'Wróć, wypychając biodra do przodu; na górze ściśnij pośladki.'],
      focus: ['Łopatki ściągnięte, plecy proste.', 'Sztanga ociera się prawie o nogi — im dalej od ciała, tym ciężej dla pleców.', 'Zacznij od ciężaru, który robiłaś z hantlami (suma obu).'],
      mistakes: ['Zaokrąglone plecy.', 'Zbyt mocne zginanie kolan, zamieniające ruch w martwy ciąg.']
    },
    bench: {
      steps: ['Połóż się na ławce, stopy płasko na podłodze, hantle nad klatką na wyprostowanych rękach.', 'Ściągnij łopatki do siebie i w dół — klatka lekko wypchnięta.', 'Opuść hantle powoli do boków klatki, łokcie ok. 45° od tułowia.', 'Wypchnij hantle w górę, lekko do siebie.'],
      focus: ['Łopatki cały czas „wbite” w ławkę.', 'Nadgarstki proste, nad łokciami.', 'Opuszczanie wolniej (2 s) niż wyciskanie.'],
      mistakes: ['Łokcie rozstawione na 90° (obciąża barki).', 'Odbijanie hantli i odrywanie bioder od ławki.']
    },
    cablerow: {
      steps: ['Usiądź, stopy na podnóżku, kolana lekko ugięte, plecy proste.', 'Chwyć uchwyt, wyprostuj ręce, ale nie garb się do przodu.', 'Przyciągnij uchwyt do brzucha, prowadząc łokcie blisko tułowia i ściągając łopatki.', 'Powoli wróć, prostując ręce.'],
      focus: ['Ruch zaczynaj od ściągnięcia łopatek, dopiero potem ręce.', 'Tułów stabilny — max kilka stopni ruchu.', 'Barki nisko, z dala od uszu.'],
      mistakes: ['Bujanie się tułowiem i ciągnięcie plecami.', 'Podnoszenie barków do uszu.']
    },
    lunge: {
      steps: ['Stań prosto z hantlami wzdłuż ciała.', 'Zrób długi krok do przodu i zejdź w dół, aż tylne kolano prawie dotknie podłogi.', 'Odepchnij się przednią nogą i przejdź od razu w krok drugą nogą.', 'Licz powtórzenia na każdą nogę.'],
      focus: ['Tułów pionowo, brzuch napięty.', 'Przednie kolano nad stopą, nie ucieka do środka.', 'Krok na tyle długi, żeby przednia pięta została na podłodze.'],
      mistakes: ['Za krótki krok — przednie kolano daleko przed palcami, pięta w górze.', 'Chodzenie „po linie” — stopy jedna za drugą; trzymaj je na szerokość bioder.']
    },
    abduction: {
      steps: ['Usiądź w maszynie, plecy przy oparciu, poduszki po zewnętrznej stronie kolan.', 'Rozsuń nogi na zewnątrz, jak najszerzej z kontrolą.', 'Zatrzymaj 1 s na zewnątrz.', 'Powoli wróć, nie pozwalając ciężarom uderzyć.'],
      focus: ['Lekkie pochylenie tułowia do przodu mocniej angażuje pośladki.', 'Ruch płynny, bez szarpania.', 'Ostatnie powtórzenia powinny palić pośladki.'],
      mistakes: ['Zbyt duży ciężar i krótki zakres ruchu.', 'Uderzanie ciężarami na powrocie.']
    },
    plank: {
      steps: ['Oprzyj się na przedramionach, łokcie pod barkami.', 'Wyprostuj nogi, oprzyj się na palcach stóp.', 'Napnij brzuch i pośladki, jakbyś chciała przyciągnąć łokcie do stóp.', 'Trzymaj zadany czas, oddychając spokojnie.'],
      focus: ['Ciało w jednej linii: głowa – biodra – pięty.', 'Lekko podwinięta miednica (pośladki napięte).', 'Lepiej krócej i dobrze niż dłużej z opadniętymi biodrami.'],
      mistakes: ['Biodra opadające w dół (obciążają lędźwie).', 'Biodra wysoko w górze jak „daszek”.']
    },
    hipthrust: {
      steps: ['Usiądź na podłodze plecami do ławki, dolna krawędź łopatek na krawędzi ławki. Sztanga (z gąbką) na zgięciu bioder.', 'Stopy na szerokość bioder, tak by na górze golenie były pionowe.', 'Podbródek do klatki, wypchnij biodra w górę, aż tułów i uda będą w linii.', 'Zatrzymaj 1 s, mocno ściskając pośladki, i powoli opuść.'],
      focus: ['Wzrok przed siebie, nie w sufit — żebra w dół.', 'Pchaj przez pięty.', 'Na górze ruch kończą pośladki, nie wygięcie lędźwi.'],
      mistakes: ['Przeprostowanie lędźwi na górze.', 'Stopy za daleko (praca tyłu ud) lub za blisko (praca czworogłowych).']
    },
    pulldown: {
      steps: ['Usiądź, uda zablokuj pod wałkami, chwyć drążek trochę szerzej niż barki.', 'Lekko odchyl tułów do tyłu (ok. 10–15°), klatka w górę.', 'Ściągnij drążek do górnej części klatki, prowadząc łokcie w dół i do boków.', 'Powoli wypuść drążek do pełnego wyprostu rąk.'],
      focus: ['Myśl „łokcie do kieszeni”, nie „ręce w dół”.', 'Barki nisko na starcie ruchu.', 'Pełny wyprost na górze — rozciągnięcie pleców.'],
      mistakes: ['Ciągnięcie drążka za głowę.', 'Mocne bujanie tułowiem, żeby ruszyć ciężar.']
    },
    bulgarian: {
      steps: ['Stań ok. dużego kroku przed ławką, połóż na niej grzbiet tylnej stopy. Hantle w dłoniach.', 'Zejdź w dół, uginając przednią nogę, aż tylne kolano prawie dotknie podłogi.', 'Lekko pochyl tułów do przodu — mocniej pracuje pośladek.', 'Wstań, wypychając przez całą przednią stopę. Zrób wszystkie powtórzenia, potem zmień nogę.'],
      focus: ['Przednie kolano w linii ze stopą.', 'Ciężar na przedniej nodze — tylna tylko pomaga w równowadze.', 'Na pierwszych treningach możesz bez hantli, trzymając się czegoś.'],
      mistakes: ['Przednia stopa za blisko ławki (pięta odrywa się).', 'Odpychanie się tylną nogą.']
    },
    ohp: {
      steps: ['Usiądź na ławce z pionowym oparciem, hantle na wysokości barków, dłonie do przodu.', 'Napnij brzuch, plecy przy oparciu.', 'Wypchnij hantle nad głowę, lekko je do siebie zbliżając.', 'Powoli opuść do wysokości uszu/barków.'],
      focus: ['Żebra w dół — nie wyginaj pleców w łuk.', 'Przedramiona pionowo w dolnej pozycji.', 'Nie blokuj łokci z trzaskiem na górze.'],
      mistakes: ['Mocne wygięcie lędźwi.', 'Za ciężkie hantle i niepełny zakres ruchu.']
    },
    legcurl: {
      steps: ['Połóż się na maszynie, wałek tuż nad piętami, kolana tuż za krawędzią ławki.', 'Chwyć uchwyty, biodra dociśnij do ławki.', 'Ugnij nogi, przyciągając wałek do pośladków.', 'Opuszczaj powoli, 2–3 sekundy.'],
      focus: ['Biodra nie odrywają się od ławki.', 'Powolne opuszczanie robi tu połowę pracy.', 'Stopy lekko zgięte (palce do siebie).'],
      mistakes: ['Wyrzucanie ciężaru biodrami.', 'Szybkie „opadanie” wałka.']
    },
    facepull: {
      steps: ['Ustaw wyciąg z liną na wysokości czoła lub trochę wyżej. Chwyć linę kciukami do siebie.', 'Cofnij się, aż ręce będą wyprostowane, postawa stabilna.', 'Przyciągnij linę do czoła, rozciągając końce liny na boki; łokcie wysoko.', 'Zatrzymaj 1 s, ściskając łopatki, i powoli wróć.'],
      focus: ['Łokcie na wysokości barków lub wyżej.', 'Na końcu ruchu dłonie obok uszu, jak w pozie „pokazuję bicepsy”.', 'Lekki ciężar — to ćwiczenie na postawę.'],
      mistakes: ['Ciągnięcie do szyi lub klatki z opuszczonymi łokciami.', 'Odchylanie się tułowiem do tyłu.']
    },
    pallof: {
      steps: ['Ustaw wyciąg na wysokości mostka, stań bokiem do niego, uchwyt oburącz przy mostku.', 'Odejdź, aż poczujesz napięcie liny; stopy na szerokość bioder, kolana lekko ugięte.', 'Wypchnij ręce prosto przed siebie i zatrzymaj 2 s.', 'Wróć do mostka. Zrób serię, potem obróć się na drugą stronę.'],
      focus: ['Tułów i biodra nie obracają się w stronę wyciągu.', 'Napięty brzuch i pośladki.', 'Oddychaj spokojnie, nie wstrzymuj powietrza.'],
      mistakes: ['Za duży ciężar — tułów ucieka w stronę wyciągu.', 'Szybkie powtórzenia bez zatrzymania.']
    },
    legpress: {
      steps: ['Usiądź, plecy i pośladki przy oparciu, stopy na środku platformy na szerokość bioder.', 'Odblokuj zabezpieczenia.', 'Opuszczaj platformę, uginając kolana, aż uda będą blisko klatki — bez odrywania pośladków.', 'Wypchnij platformę całą stopą, nie blokując kolan na górze.'],
      focus: ['Lędźwie cały czas przy oparciu.', 'Kolana w linii ze stopami.', 'Wyżej postawione stopy = więcej pośladków i tyłu ud.'],
      mistakes: ['Za głębokie zejście, przy którym pośladki odrywają się i zaokrąglają lędźwie.', 'Zatrzaskiwanie kolan na górze.']
    },
    incline: {
      steps: ['Ustaw ławkę na ok. 30°, usiądź z hantlami na udach, połóż się i unieś je nad klatkę.', 'Ściągnij łopatki, stopy płasko na podłodze.', 'Opuść hantle do boków górnej części klatki, łokcie ok. 45°.', 'Wypchnij w górę, nad barki.'],
      focus: ['Nie za stromo — przy 45° i więcej pracują głównie barki.', 'Łopatki dociśnięte do ławki.', 'Kontrolowane opuszczanie.'],
      mistakes: ['Odbijanie hantli od klatki.', 'Unoszenie barków do przodu na górze.']
    },
    dbrow: {
      steps: ['Oprzyj kolano i dłoń jednej strony o ławkę, druga stopa na podłodze. Plecy równoległe do podłogi.', 'Weź hantlę w wolną rękę, ręka zwisa prosto.', 'Przyciągnij hantlę w stronę biodra, prowadząc łokieć blisko ciała.', 'Opuść powoli do pełnego wyprostu. Zrób serię, zmień stronę.'],
      focus: ['Ciągnij do biodra, nie do barku.', 'Tułów się nie obraca — biodra i barki równolegle do podłogi.', 'Na dole poczuj rozciągnięcie pleców.'],
      mistakes: ['Obracanie tułowia, żeby wyrzucić hantlę.', 'Zaokrąglone plecy.']
    },
    stepup: {
      steps: ['Stań przed skrzynią (wysokość ok. kolana lub niżej) z hantlami w dłoniach.', 'Postaw całą stopę na skrzyni.', 'Wejdź, wypychając piętą nogi na skrzyni — tylna noga tylko lekko pomaga.', 'Zejdź powoli tą samą drogą. Seria jedną nogą, potem druga.'],
      focus: ['Cała stopa na skrzyni, kolano w linii ze stopą.', 'Lekkie pochylenie tułowia do przodu.', 'Kontrolowane schodzenie, bez opadania.'],
      mistakes: ['Odbijanie się z tylnej nogi.', 'Za wysoka skrzynia — biodro „ucieka” w bok.']
    },
    lateral: {
      steps: ['Stań prosto, hantle wzdłuż ciała, łokcie lekko ugięte.', 'Unieś ręce bokiem do wysokości barków, prowadząc ruch łokciami.', 'Zatrzymaj na chwilę na górze.', 'Opuszczaj powoli, 2–3 sekundy.'],
      focus: ['Lekki ciężar — 2–5 kg to normalne.', 'Barki nisko, z dala od uszu.', 'Łokcie minimalnie wyżej niż dłonie.'],
      mistakes: ['Bujanie tułowiem i „wyrzucanie” hantli.', 'Unoszenie powyżej barków z podniesionymi barkami.']
    },
    deadbug: {
      steps: ['Połóż się na plecach, ręce w górę nad barkami, nogi ugięte 90° (kolana nad biodrami).', 'Dociśnij lędźwie do podłogi.', 'Powoli opuść jedną rękę za głowę i przeciwną nogę prosto nad podłogą.', 'Wróć i zmień stronę.'],
      focus: ['Lędźwie cały czas przy podłodze — to jest całe ćwiczenie.', 'Wydech przy wyprostowaniu ręki i nogi.', 'Wolno: 2–3 s na każdy ruch.'],
      mistakes: ['Wyginanie lędźwi, gdy noga idzie nisko — skróć zakres.', 'Pośpiech.']
    }
  };

  // ---------- extra exercises for /treningpawel ----------
  Object.assign(FIGS, {
    squat: {
      start: { j: S({ elbow: [90, 52], hand: [96, 40] }), p: [{ t: 'plate', at: [98, 38] }] },
      end: { j: { head: [114, 67], sh: [108, 80], elbow: [96, 92], hand: [104, 80], hip: [84, 116], knee: [112, 114], foot: [100, 140] }, p: [{ t: 'plate', at: [106, 78] }] }
    },
    benchbar: {
      start: { j: { head: [54, 96], sh: [68, 100], elbow: [70, 80], hand: [70, 60], hip: [110, 102], knee: [136, 100], foot: [140, 140] }, p: BENCH_FLAT.concat([{ t: 'plate', at: 'hand' }]) },
      end: { j: { head: [54, 96], sh: [68, 100], elbow: [62, 112], hand: [72, 92], hip: [110, 102], knee: [136, 100], foot: [140, 140] }, p: BENCH_FLAT.concat([{ t: 'plate', at: 'hand' }]) }
    },
    barrow: (function () {
      const base = { head: [133, 54], sh: [122, 62], hip: [86, 84], knee: [98, 112], foot: [100, 140] };
      return {
        start: { j: Object.assign({}, base, { elbow: [122, 84], hand: [122, 104] }), p: [{ t: 'plate', at: 'hand' }] },
        end: { j: Object.assign({}, base, { elbow: [98, 66], hand: [104, 84] }), p: [{ t: 'plate', at: 'hand' }] }
      };
    })(),
    pullup: {
      start: { j: { head: [104, 38], sh: [100, 50], elbow: [100, 30], hand: [100, 12], hip: [100, 94], knee: [98, 118], foot: [90, 136] }, p: [{ t: 'rect', x: 60, y: 8, w: 80, h: 4 }] },
      end: { j: { head: [102, 16], sh: [96, 30], elbow: [106, 44], hand: [100, 12], hip: [96, 74], knee: [94, 100], foot: [86, 120] }, p: [{ t: 'rect', x: 60, y: 8, w: 80, h: 4 }] }
    },
    calf: {
      labels: ['Pięty w dół (rozciągnięcie)', 'Na palcach, pauza 1 s'],
      start: { j: { head: [100, 20], sh: [100, 34], elbow: [100, 56], hand: [100, 78], hip: [100, 76], knee: [102, 104], foot: [104, 134] }, p: [{ t: 'rect', x: 108, y: 132, w: 40, h: 9 }, { t: 'limb', a: 'foot', b: [116, 132] }, { t: 'db', at: 'hand' }] },
      end: { j: { head: [102, 8], sh: [102, 22], elbow: [102, 44], hand: [102, 66], hip: [102, 64], knee: [104, 92], foot: [106, 120] }, p: [{ t: 'rect', x: 108, y: 132, w: 40, h: 9 }, { t: 'limb', a: 'foot', b: [116, 132] }, { t: 'db', at: 'hand' }] }
    },
    dips: {
      start: { j: { head: [104, 18], sh: [102, 32], elbow: [103, 52], hand: [104, 72], hip: [100, 76], knee: [94, 100], foot: [80, 112] }, p: [{ t: 'rect', x: 86, y: 72, w: 40, h: 5 }, { t: 'rect', x: 120, y: 77, w: 5, h: 64 }] },
      end: { j: { head: [114, 46], sh: [108, 58], elbow: [88, 58], hand: [104, 72], hip: [100, 100], knee: [92, 124], foot: [78, 134] }, p: [{ t: 'rect', x: 86, y: 72, w: 40, h: 5 }, { t: 'rect', x: 120, y: 77, w: 5, h: 64 }] }
    },
    curl: {
      labels: ['Biceps: start', 'Biceps: góra'],
      start: { j: S({ elbow: [100, 62], hand: [102, 84] }), p: [{ t: 'db', at: 'hand' }] },
      end: { j: S({ elbow: [100, 62], hand: [108, 44] }), p: [{ t: 'db', at: 'hand' }] }
    },
    seatedcalf: {
      labels: ['Pięty w dół', 'Pięty w górę, pauza 1 s'],
      start: { j: { head: [86, 50], sh: [86, 64], elbow: [96, 84], hand: [108, 98], hip: [88, 104], knee: [116, 104], foot: [116, 132] }, p: [{ t: 'rect', x: 66, y: 104, w: 36, h: 6 }, { t: 'rect', x: 80, y: 110, w: 5, h: 31 }, { t: 'rect', x: 118, y: 132, w: 24, h: 9 }, { t: 'limb', a: 'foot', b: [130, 132] }, { t: 'db', at: [110, 100] }] },
      end: { j: { head: [86, 50], sh: [86, 64], elbow: [96, 80], hand: [108, 90], hip: [88, 102], knee: [117, 94], foot: [119, 121] }, p: [{ t: 'rect', x: 66, y: 104, w: 36, h: 6 }, { t: 'rect', x: 80, y: 110, w: 5, h: 31 }, { t: 'rect', x: 118, y: 132, w: 24, h: 9 }, { t: 'limb', a: 'foot', b: [130, 132] }, { t: 'db', at: [110, 91] }] }
    },
    sideplank: {
      labels: ['Dobrze: linia prosta', 'Błąd: biodra opadają'],
      start: { j: { head: [54, 104], sh: [66, 112], elbow: [66, 138], hand: [86, 138], elbow2: [88, 104], hand2: [106, 118], hip: [110, 124], knee: [136, 131], foot: [160, 138] } },
      end: { j: { head: [54, 104], sh: [66, 112], elbow: [66, 138], hand: [86, 138], elbow2: [86, 112], hand2: [104, 128], hip: [110, 134], knee: [136, 137], foot: [160, 138] } }
    }
  });

  Object.assign(GUIDES, {
    squat: {
      steps: ['Wejdź pod sztangę: leży na górnej części mięśni czworobocznych (nie na karku), chwyt trochę szerzej niż barki.', 'Zdejmij sztangę, cofnij się 2 kroki, stopy na szerokość barków, palce lekko na zewnątrz.', 'Weź wdech w brzuch, napnij go i zejdź w dół: biodra w tył i w dół, kolana w kierunku palców.', 'Zejdź co najmniej do równoległej (biodra na wysokości kolan) i wstań, pchając podłogę całą stopą.'],
      focus: ['Napięty brzuch przez całe powtórzenie, wydech dopiero na górze.', 'Kolana w linii ze stopami, pięty na podłodze.', 'Sztanga porusza się w pionie nad środkiem stopy.'],
      mistakes: ['Kolana uciekające do środka przy wstawaniu.', 'Biodra wstają szybciej niż klatka (przysiad zamienia się w „dzień dobry”).']
    },
    benchbar: {
      steps: ['Połóż się tak, żeby oczy były pod sztangą. Stopy płasko na podłodze.', 'Ściągnij łopatki i dociśnij je do ławki, lekki łuk w odcinku piersiowym.', 'Chwyt trochę szerzej niż barki; zdejmij sztangę nad barki.', 'Opuść sztangę do dolnej części klatki (okolice mostka) i wypchnij w górę, lekko w stronę twarzy.'],
      focus: ['Łokcie ok. 45–70° od tułowia, nie na boki.', 'Nadgarstki proste, nad łokciami.', 'Na ciężkich seriach zawsze asekuracja albo zabezpieczenia w klatce.'],
      mistakes: ['Odbijanie sztangi od klatki.', 'Odrywanie pośladków od ławki.']
    },
    barrow: {
      steps: ['Stań ze sztangą, stopy na szerokość bioder, chwyt na szerokość barków.', 'Pochyl się z prostymi plecami (biodra w tył), tułów ok. 45° lub niżej, kolana lekko ugięte.', 'Przyciągnij sztangę do dolnej części brzucha, prowadząc łokcie w tył.', 'Opuść kontrolowanie do wyprostu rąk, bez zmiany pozycji tułowia.'],
      focus: ['Tułów nieruchomo — kąt pochylenia ten sam w każdym powtórzeniu.', 'Ściągnij łopatki na górze ruchu.', 'Napięty brzuch, plecy neutralne.'],
      mistakes: ['Prostowanie się tułowiem, żeby szarpnąć ciężar.', 'Zaokrąglone plecy na dole.']
    },
    pullup: {
      steps: ['Chwyć drążek nachwytem, trochę szerzej niż barki. Z gumą: zaczep ją o drążek i włóż w nią kolano lub stopę.', 'Zawiśnij na prostych rękach, ściągnij barki w dół (z dala od uszu).', 'Podciągnij się, prowadząc łokcie w dół do żeber, aż broda będzie nad drążkiem.', 'Opuszczaj się powoli do pełnego wyprostu rąk.'],
      focus: ['Ruch zaczynaj od ściągnięcia łopatek w dół.', 'Bez bujania — nogi lekko z przodu, brzuch napięty.', 'Gdy zrobisz 4×10 z daną gumą, przejdź na cieńszą.'],
      mistakes: ['Połówki ruchu (bez pełnego zwisu).', 'Wyciąganie brody do góry zamiast podciągania ciała.']
    },
    calf: {
      steps: ['Stań przednią częścią stóp na krawędzi stopnia lub płyty, pięty w powietrzu. Możesz trzymać hantlę i się czegoś przytrzymać.', 'Opuść pięty jak najniżej, aż poczujesz rozciągnięcie łydek.', 'Wspnij się jak najwyżej na palce.', 'Zatrzymaj 1 s na górze i powoli opuść (2 s).'],
      focus: ['Pełny zakres: najniżej i najwyżej, jak się da.', 'Kolana proste, ale nie zablokowane.', 'Dla biegacza: rób też wersję na jednej nodze.'],
      mistakes: ['Szybkie „sprężynowanie” bez pauzy.', 'Ciężar na zewnętrznej krawędzi stopy — naciskaj przez duży palec.']
    },
    dips: {
      steps: ['Oprzyj się na poręczach na prostych rękach, barki w dół.', 'Lekko pochyl tułów do przodu, ugnij kolana.', 'Opuść się, uginając łokcie, aż ramię będzie mniej więcej równolegle do podłogi.', 'Wypchnij się do góry do wyprostu rąk. Wersja alternatywna: rozpiętki z hantlami na ławce, 3×10–12.'],
      focus: ['Łokcie idą do tyłu, nie na boki.', 'Barki nisko — nie zapadaj się w nie na dole.', 'Za ciężko? Użyj gumy albo maszyny z odciążeniem.'],
      mistakes: ['Schodzenie za nisko przy bólu barku.', 'Bujanie nogami.']
    },
    curl: {
      steps: ['Superseria: najpierw biceps, od razu potem triceps, dopiero wtedy przerwa.', 'Biceps: stań prosto, hantle w dłoniach, łokcie przy bokach. Uginaj ręce do barków i powoli opuszczaj.', 'Triceps: wyprosty ramion na wyciągu z liną (łokcie przy bokach, prostujesz w dół) albo francuskie wyciskanie hantli nad głową.', 'W dzienniku wpisz oba ciężary, np. 12/20×12.'],
      focus: ['Łokcie nieruchomo — pracuje tylko przedramię.', 'Powolne opuszczanie.', 'Lekki ciężar, pełny zakres.'],
      mistakes: ['Bujanie tułowiem przy uginaniu.', 'Łokcie uciekające do przodu przy wyprostach.']
    },
    seatedcalf: {
      steps: ['Usiądź na ławce, kolana zgięte pod kątem prostym, przednia część stóp na podwyższeniu (płyta, stopień), pięty w powietrzu.', 'Połóż ciężką hantlę (albo talerz) na udach tuż przy kolanach i przytrzymaj ją rękami. Bez ławki: oprzyj się plecami o ścianę w pozycji „krzesełka” z ugiętymi kolanami.', 'Opuść pięty jak najniżej, potem wspnij się jak najwyżej na palce.', 'Zatrzymaj 1 s na górze i opuszczaj powoli (2 s).'],
      focus: ['Kolana zgięte przez cały czas — wtedy pracuje mięsień płaszczkowaty, który na długich biegach męczy się pierwszy.', 'Pełny zakres ruchu, bez sprężynowania.', 'Ciężar tak dobrany, żeby 15. powtórzenie było trudne.'],
      mistakes: ['Odpychanie hantli rękami zamiast pracy łydek.', 'Krótkie, szybkie powtórzenia w połowie zakresu.']
    },
    sideplank: {
      steps: ['Połóż się na boku, łokieć pod barkiem, nogi proste, stopy jedna na drugiej.', 'Unieś biodra, aż ciało będzie w jednej linii od głowy do stóp.', 'Trzymaj zadany czas, potem druga strona.', 'Copenhagen plank: górna noga na ławce (kolano lub stopa), dolna noga w powietrzu — mocno pracują przywodziciele.'],
      focus: ['Biodra wysoko, nie przesuwają się w tył.', 'Bark nad łokciem.', 'Copenhagen zaczynaj od wersji z kolanem na ławce i 15–20 s.'],
      mistakes: ['Opadające biodra.', 'Zbyt długi czas kosztem pozycji — lepiej krócej, ale prosto.']
    }
  });

  window.TRENINGADKA = {
    guide: (key) => GUIDES[key],
    figures: (key) => {
      const f = FIGS[key];
      if (!f) return '';
      const labels = f.labels || ['Start', 'Koniec ruchu'];
      return '<div class="figs">' +
        '<figure>' + draw(f.start, f.front) + '<figcaption>' + labels[0] + '</figcaption></figure>' +
        '<figure>' + draw(f.end, f.front) + '<figcaption>' + labels[1] + '</figcaption></figure></div>';
    }
  };
})();
