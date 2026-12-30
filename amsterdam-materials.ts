import * as T from "three";

// Reuse a small set of deterministic, mipmapped surfaces across all districts.
function paint(
  size: number,
  draw: (g: CanvasRenderingContext2D, r: () => number) => void,
  height = size,
) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = height;
  let seed = 1021;
  draw(
    c.getContext("2d")!,
    () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296,
  );
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.anisotropy = 4;
  return map;
}

export function streetSurface(
  kind: "road" | "pavers" | "walk" | "water" | "grass",
) {
  return paint(512, (g, r) => {
    g.fillStyle = {
      road: "#55585a",
      walk: "#797675",
      pavers: "#605d58",
      grass: "#687855",
      water: "#254d58",
    }[kind];
    g.fillRect(0, 0, 512, 512);
    if (kind === "pavers" || kind === "walk") {
      const brick = kind === "pavers",
        w = brick ? 32 : 64,
        h = brick ? 16 : 64;
      if (brick) {
        // Alternating courses of two-to-one bricks in a repeating herringbone.
        for (let y = -2; y < 33; y++)
          for (let x = -2; x < 33; x++) {
            const phase = (x - y + 36) % 4;
            if (phase !== 0 && phase !== 3) continue;
            const k = 112 + Math.floor(r() * 47);
            g.fillStyle = `rgb(${k + 19},${k},${k - 9})`;
            g.fillRect(
              x * h,
              y * h,
              (phase === 0 ? w : h) - 1.65,
              (phase === 0 ? h : w) - 1.65,
            );
          }
      } else
        for (let y = 0; y < 512; y += h)
          for (let x = -w; x < 512; x += w) {
            const k = (brick ? 117 : 161) + Math.floor(r() * 22);
            g.fillStyle = `rgb(${k + 5},${k},${k - 5})`;
            g.fillRect(x + (((y / h) % 2) * w) / 2, y, w - 1, h - 1);
            g.fillStyle = "#fffbec40";
            g.fillRect(x + (((y / h) % 2) * w) / 2, y, w - 1, 1);
          }
    }
    if (kind === "grass") {
      for (let i = 0; i < 2400; i++) {
        g.fillStyle = r() < 0.5 ? "#26362221" : "#c3c39721";
        g.beginPath();
        g.ellipse(
          r() * 512,
          r() * 512,
          3 + r() * 8,
          2 + r() * 5,
          r() * Math.PI,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      return;
    }
    // Continue flecks across the tile. Clipping every water ripple at the
    // canvas edge otherwise leaves a dark grid at twelve-metre intervals.
    const fleck = (x: number, y: number, w: number, h: number) => {
      g.fillRect(x, y, w, h);
      const dx = x + w > 512 ? -512 : 0,
        dy = y < 0 ? 512 : y + h > 512 ? -512 : 0;
      if (dx) g.fillRect(x + dx, y, w, h);
      if (dy) g.fillRect(x, y + dy, w, h);
      if (dx && dy) g.fillRect(x + dx, y + dy, w, h);
    };
    if (kind === "road") {
      for (let i = 0; i < 180; i++) {
        g.fillStyle = r() > 0.5 ? "#18212c09" : "#e0cba509";
        fleck(r() * 512, r() * 512 - 90, 1 + r() * 24, 100 + r() * 185);
      }
    }
    for (let i = 0; i < 85000; i++) {
      g.fillStyle = r() < 0.5 ? "#18212c42" : "#fff4dc32";
      fleck(r() * 512, r() * 512, kind === "water" ? r() * 25 : 1 + r() * 2, 1);
    }
  });
}

export function frontage(style: number) {
  return paint(1024, (g, r) => {
    // Four bays by four storeys in the original 1024² texture. Continuous
    // brick courses and whole-bay UV offsets avoid seams between addresses.
    const rect = (
      color: string | CanvasGradient,
      x: number,
      y: number,
      w: number,
      h: number,
    ) => {
      g.fillStyle = color;
      g.fillRect(x, y, w, h);
    };
    rect(["#94776b", "#a89d90", "#b9967e"][style], 0, 0, 1024, 1024);
    for (let i = 0; i < 160; i++)
      for (let j = -1; j < 48; j++) {
        const l = [32, 44, 40][style] + r() * 9;
        rect(
          `hsl(${12 + r() * 16} ${[34, 12, 30][style]}% ${l}%)`,
          ((j + (i % 2) / 2) * 1024) / 48,
          i * 6.4,
          20.5,
          5.75,
        );
      }
    for (let level = 0; level < 4; level++)
      for (let bay = 0; bay < 4; bay++) {
        g.save();
        g.translate(bay * 256, level * 256);
        const w = [136, 148, 194][style],
          x = (256 - w) / 2,
          y = 39,
          h = 158;
        const trim = ["#eee8d8", "#dfd8c6", "#35393b"][style];
        const shadow = g.createLinearGradient(0, y + h + 6, 0, y + h + 29);
        shadow.addColorStop(0, "#1c110b77");
        shadow.addColorStop(1, "#21130b00");
        if (style !== 2)
          for (let k = -6; k <= 6; k++)
            rect(k % 2 ? "#845948" : "#93624b", 122 + k * 12, y - 19, 11, 16);
        else rect("#8c7564", 0, 219, 256, 7);
        rect("#352b26", x - 6, y - 5, w + 12, h + 10);
        rect("#191c21", x - 3, y - 2, w + 6, h + 5);
        rect(trim, x, y, w, h);
        const glass = g.createLinearGradient(0, y, 0, y + h);
        const warm = r() < 0.13;
        glass.addColorStop(0, "#243444");
        glass.addColorStop(
          0.28,
          warm
            ? "#bfa37e"
            : ["#728893", "#607581", "#86989c", "#526473"][Math.floor(r() * 4)],
        );
        glass.addColorStop(1, warm ? "#655043" : "#24303a");
        rect(glass, x + 6, y + 6, w - 12, h - 12);
        const skyline = y + 58 + r() * 48;
        for (let j = x + 6; j < x + w - 6; j += 18) {
          const top = skyline + r() * 19;
          rect(
            "#11202a66",
            j,
            top,
            Math.min(18, x + w - 6 - j),
            y + h - 6 - top,
          );
        }
        if (r() < 0.48) {
          const drop = 12 + r() * 88;
          rect("#d9ceafab", x + 6, y + 6, w - 12, drop);
          for (let l = 8; l < drop; l += 5)
            rect("#33332a44", x + 6, y + l, w - 12, 1);
        } else if (r() < 0.72) {
          for (const edge of [x + 6, x + w - 27])
            for (let j = 0; j < 21; j += 3)
              rect(
                j % 2 ? "#e7decb65" : "#c6c3b548",
                edge + j,
                y + 6,
                3,
                h - 12,
              );
        }
        rect("#151a2355", x + 6, y + 6, w - 12, 7);
        rect("#1a1f2538", x + 6, y + 13, 5, h - 19);
        rect(trim, x, y + 43, w, 5);
        if (style === 0) {
          rect(trim, x, y + 102, w, 4);
          rect(trim, 126, y, 4, h);
        } else if (style === 2) {
          for (const dx of [-35, 35]) rect(trim, 125 + dx, y, 6, h);
        } else rect(trim, 125, y + 44, 6, h - 44);
        rect(shadow, x - 9, y + h + 6, w + 18, 23);
        rect("#74665a", x - 8, y + h + 5, w + 16, 4);
        rect("#c9c4b8", x - 9, y + h, w + 18, 6);
        rect("#ebe8da", x - 9, y + h, w + 18, 2);
        g.restore();
      }
  });
}

// Reuse a single atlas for entrances, service buildings and narrow brick piers.
export function entrances() {
  return paint(
    512,
    (g, r) => {
      g.fillStyle = "white";
      g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4; i++) {
        g.save();
        g.translate(i * 128 + 4, 8);
        const rect = (
          x: number,
          y: number,
          w: number,
          h: number,
          c: string | CanvasGradient,
        ) => {
          g.fillStyle = c;
          g.fillRect(x, y, w, h);
        };
        const paint = ["#204239", "#612f27", "#243440", "#3f474a"][i];
        const trim = i === 3 ? "#424949" : "#ddd6c3";
        rect(0, 0, 120, 240, "#48403b");
        rect(3, 3, 114, 234, trim);
        rect(8, 9, 104, 224, "#151d24");
        rect(11, 12, 98, 220, paint);
        const glass = g.createLinearGradient(0, 14, 0, 168);
        glass.addColorStop(0, "#39495a");
        glass.addColorStop(0.4, "#83949f");
        glass.addColorStop(1, "#21313a");
        rect(10, 9, 100, 34, glass);
        rect(7, 43, 106, 7, trim);
        for (const x of [34, 59, 84]) rect(x, 8, 2, 36, trim);
        const count = i === 3 ? 2 : 1;
        const width = 98 / count;
        for (let j = 0; j < count; j++) {
          const x = 11 + j * width;
          for (const y of [59, 166]) {
            rect(x + 6, y, width - 12, y === 59 ? 90 : 54, "#ffffff3b");
            rect(x + 6, y, width - 13, y === 59 ? 88 : 52, "#182326");
            rect(
              x + 9,
              y + 3,
              width - 18,
              y === 59 ? 82 : 46,
              y === 59 ? glass : paint,
            );
          }
          if (i !== 3) {
            for (let k = 0; k < 8; k++)
              rect(x + 10 + k * 10, 95 + r() * 16, 10, 32, "#1c2a354a");
            rect(58, 59, 4, 89, paint);
            rect(18, 98, 84, 5, paint);
            rect(43, 153, 34, 7, "#c7af79");
            rect(45, 155, 30, 3, "#212323");
          }
          rect(x + (j ? 4 : width - 9), 137, 5, 17, "#c9b788");
        }
        rect(2, 3, 116, 7, "#1e131343");
        rect(0, 232, 120, 8, "#928d82");
        g.restore();
      }
      // Brick, metal cladding, a roll-up shutter and vertical timber boards.
      for (let i = 0; i < 4; i++) {
        g.save();
        g.translate(i * 128, 256);
        g.fillStyle = ["#a28575", "#999c9d", "#505459", "#55493c"][i];
        g.fillRect(0, 0, 128, 256);
        if (i === 0) {
          for (let y = 0; y < 40; y++)
            for (let x = -1; x < 6; x++) {
              g.fillStyle = `hsl(${12 + r() * 16} 27% ${32 + r() * 12}%)`;
              g.fillRect(((x + (y % 2) / 2) * 128) / 6, y * 6.4, 20.5, 5.75);
            }
        } else if (i === 2) {
          for (let y = 8; y < 248; y += 8) {
            g.fillStyle = "#889094";
            g.fillRect(6, y, 116, 7);
            g.fillStyle = "#bbc3c2";
            g.fillRect(6, y, 116, 1);
          }
          for (let x = 14; x < 110; x += 26) {
            g.fillStyle = "#39454a";
            g.fillRect(x, 73, 21, 14);
            g.fillStyle = "#82939a";
            g.fillRect(x + 1, 74, 19, 6);
          }
        } else
          for (let x = 0; x < 128; x += 8) {
            g.fillStyle = i === 1 ? "#adb1b0" : `hsl(26 18% ${35 + r() * 12}%)`;
            g.fillRect(x, 0, 7, 256);
            g.fillStyle = "#ffffff33";
            g.fillRect(x, 0, 2, 256);
          }
        g.restore();
      }
      // Four display windows and recessed entrances in the same texture as
      // residential doors. No extra material or network request per district.
      for (let i = 0; i < 4; i++) {
        g.save();
        g.translate((i % 2) * 256, 512 + Math.floor(i / 2) * 256);
        const wood = ["#214c47", "#712f27", "#243846", "#645039"][i];
        const box = (
          x: number,
          y: number,
          w: number,
          h: number,
          c: string | CanvasGradient,
        ) => {
          g.fillStyle = c;
          g.fillRect(x, y, w, h);
        };
        box(0, 0, 256, 256, wood);
        const glass = g.createLinearGradient(0, 47, 0, 222);
        glass.addColorStop(0, "#1c2931");
        glass.addColorStop(0.28, "#79939d");
        glass.addColorStop(0.55, "#35404a");
        glass.addColorStop(1, "#141e23");
        box(9, 46, 238, 180, glass);
        for (let j = 0; j < 12; j++) {
          const y = 95 + r() * 32;
          box(9 + j * 20, y, 19, 220 - y, "#162a34a6");
        }
        for (let j = 0; j < 3; j++) {
          const x = 38 + j * 52;
          box(x, 50, 2, 34, "#222622");
          box(x - 9, 83, 20, 7, "#e5bf7d");
          box(x - 5, 90, 12, 4, "#ffe9b6");
        }
        for (let j = 0; j < 2; j++) {
          const y = 174 + j * 36;
          for (let x = 14; x < 162; x += 10) {
            const h = 9 + r() * 20;
            box(
              x,
              y - h,
              8,
              h,
              ["#af7e54", "#878c76", "#c9b191", "#815143"][Math.floor(r() * 4)],
            );
          }
          box(10, y, 159, 5, "#aa8e69");
        }
        box(168, 42, 10, 199, wood);
        box(85, 42, 6, 181, wood);
        box(5, 77, 245, 6, wood);
        box(178, 215, 69, 34, wood);
        box(184, 221, 56, 22, "#1c2424");
        box(181, 142, 3, 28, "#dcc598");
        box(0, 0, 256, 6, "#211d19");
        box(5, 8, 246, 2, "#efe0b3");
        box(5, 36, 246, 2, "#efe0b3");
        box(0, 41, 256, 8, "#0a111592");
        box(0, 245, 256, 11, "#746b61");
        if (i % 2 === 0) {
          for (let x = 0; x < 256; x += 16)
            box(x, 42, 16, 19, x % 32 ? "#eee0be" : wood);
          box(0, 61, 256, 9, "#06131e50");
        }
        g.restore();
      }
    },
    1024,
  );
}

export function roofTiles() {
  return paint(256, (g, r) => {
    g.fillStyle = "#484a4d";
    g.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 16; i++) {
        const k = 108 + Math.floor(r() * 40);
        g.fillStyle = `rgb(${k + 4},${k + 4},${k})`;
        g.fillRect(i * 16, j * 32, 15, 30);
        g.fillStyle = "#ffffff38";
        g.fillRect(i * 16 + 2, j * 32, 4, 29);
      }
  });
}
export function bark() {
  return paint(256, (g, r) => {
    g.fillStyle = "#383931";
    g.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 4400; j++) {
      g.fillStyle = r() < 0.5 ? "#151b1959" : "#b7b28e42";
      g.fillRect(r() * 256, r() * 256, r() * 6, 2 + r() * 12);
    }
  });
}
// Small transparent decal shared by nearby verges. No extra shadow pass.
export function canopyShade() {
  return paint(256, (g, r) => {
    for (let i = 0; i < 58; i++) {
      const a = r() * Math.PI * 2,
        d = Math.sqrt(r()) * 94,
        x = 128 + Math.cos(a) * d,
        y = 128 + Math.sin(a) * d;
      for (let j = 0; j < 90; j++) {
        const b = r() * Math.PI * 2,
          s = Math.sqrt(r()) * 29;
        g.fillStyle = "rgba(12,29,44,.16)";
        g.beginPath();
        g.ellipse(
          x + Math.cos(b) * s,
          y + Math.sin(b) * s,
          2 + r() * 5,
          1 + r() * 3,
          b,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
    }
  });
}
export function streetGarden() {
  return paint(512, (g, r) => {
    g.scale(1, 2);
    g.lineCap = "round";
    g.strokeStyle = "#20272a";
    g.lineWidth = 7;
    for (const x of [75, 248]) {
      g.beginPath();
      g.arc(x, 188, 57, 0, Math.PI * 2);
      g.stroke();
      g.lineWidth = 1;
      g.strokeStyle = "#8c9699";
      for (let j = 0; j < 12; j++) {
        g.beginPath();
        g.moveTo(x, 188);
        g.lineTo(x + 55 * Math.cos(j * 0.524), 188 + 55 * Math.sin(j * 0.524));
        g.stroke();
      }
      g.strokeStyle = "#20272a";
      g.lineWidth = 7;
    }
    g.stroke(
      new Path2D(
        "M75 188 L139 102 L161 190 Z M161 190 L221 109 L141 118 M248 188 L214 72 L186 68 M116 100 H151 M12 121 H104 L75 188",
      ),
    );
    g.fillStyle = "#704033";
    g.fillRect(325, 191, 145, 60);
    g.fillStyle = "#ae6c50";
    g.fillRect(317, 181, 160, 20);
    for (let i = 0; i < 38; i++) {
      const x = 387 + (r() - 0.5) * 170,
        y = 52 + r() * 129;
      g.strokeStyle = "#495536";
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(398, 192);
      g.lineTo(x, y);
      g.stroke();
      for (let j = 0; j < 62; j++) {
        g.fillStyle = `hsl(${75 + r() * 55} 39% ${17 + r() * 27}%)`;
        g.beginPath();
        g.ellipse(
          x + r() * 48 - 24,
          y + r() * 48 - 24,
          3 + r() * 7,
          4,
          r() * 3,
          0,
          7,
        );
        g.fill();
      }
      if (i % 3 === 0) {
        g.fillStyle = "#d99395";
        g.beginPath();
        g.arc(x, y, 6, 0, 7);
        g.fill();
      }
    }
  });
}
export function crown() {
  return paint(512, (g, r) => {
    g.lineCap = "round";
    for (let i = 0; i < 43; i++) {
      const a = i * 2.4,
        radius = 24 + Math.sqrt(r()) * 167;
      const x = 256 + Math.cos(a) * radius,
        y = 252 + Math.sin(a) * radius * 0.85;
      g.strokeStyle = "#51493b";
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(256, 470);
      g.quadraticCurveTo(256, 320, x, y);
      g.stroke();
      for (let j = 0; j < 790; j++) {
        const angle = r() * 6.28,
          d = Math.sqrt(r()) * 63,
          dy = Math.sin(angle) * d;
        g.fillStyle = `hsl(${80 + Math.floor(r() * 48)} 30% ${Math.floor(15 + r() * 26 - dy * 0.24 + (300 - y) * 0.05)}%)`;
        g.beginPath();
        g.ellipse(
          x + Math.cos(angle) * d,
          y + dy,
          1 + r() * 4,
          1 + r() * 3,
          angle,
          0,
          6.29,
        );
        g.fill();
      }
    }
  });
}

export function skyDome() {
  const map = new T.TextureLoader().load(
    new URL("./assets/clouds.webp", import.meta.url).href,
  );
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.MirroredRepeatWrapping;
  const geo = new T.SphereGeometry(620, 64, 32),
    uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, 2 * uv.getX(i), 0.18 + (uv.getY(i) - 0.5) * 3);
  return new T.Mesh(
    geo,
    new T.MeshBasicMaterial({
      map,
      side: T.BackSide,
      fog: false,
      depthWrite: false,
      color: new T.Color(1.35, 1.52, 1.68),
    }),
  );
}

export function contactShadow() {
  return paint(128, (g) => {
    g.filter = "blur(8px)";
    g.fillStyle = "#0c1521";
    g.fillRect(18, 16, 92, 96);
  });
}
