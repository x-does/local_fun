import * as T from "three";

// Reuse a small set of deterministic, mipmapped surfaces across all districts.
function paint(
  size: number,
  draw: (g: CanvasRenderingContext2D, r: () => number) => void,
) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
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
    if (kind === "road") {
      for (let i = 0; i < 180; i++) {
        g.fillStyle = r() > 0.5 ? "#18212c09" : "#e0cba509";
        g.fillRect(r() * 512, r() * 512 - 90, 1 + r() * 24, 100 + r() * 185);
      }
    }
    for (let i = 0; i < 85000; i++) {
      g.fillStyle = r() < 0.5 ? "#18212c42" : "#fff4dc32";
      g.fillRect(
        r() * 512,
        r() * 512,
        kind === "water" ? r() * 25 : 1 + r() * 2,
        1,
      );
    }
  });
}

export function frontage(style: number) {
  return paint(1024, (g, r) => {
    g.fillStyle = "#9e8d80";
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 96; i++)
      for (let j = -1; j < 24; j++) {
        const l = 27 + Math.floor(r() * 12) + style * 5;
        g.fillStyle = `hsl(${16 + r() * 10} ${style === 1 ? 10 : 29}% ${l}%)`;
        g.fillRect(((j + (i % 2) / 2) * 1024) / 24, (i * 1024) / 96, 41.8, 9.9);
      }
    for (let level = 0; level < 2; level++)
      for (let bay = 0; bay < 2; bay++) {
        const w = [260, 282, 382][style],
          x = bay * 512 + (512 - w) / 2,
          y = level * 512 + 76;
        const trim = style === 2 ? "#42454a" : "#f6efe0";
        g.fillStyle = "#302727";
        g.fillRect(x - 9, y - 9, w + 18, 337);
        g.fillStyle = trim;
        g.fillRect(x, y, w, 320);
        const glass = g.createLinearGradient(0, y, 0, y + 320);
        glass.addColorStop(0, "#2c4151");
        glass.addColorStop(0.38, level ? "#708d9d" : "#9ebacc");
        glass.addColorStop(1, "#24323a");
        g.fillStyle = glass;
        g.fillRect(x + 12, y + 12, w - 24, 296);
        g.fillStyle = "#19253280";
        for (let j = 12; j < w - 20; j += 19)
          g.fillRect(x + j, y + 155 + Math.sin(j * 0.02) * 30, 19, 120);
        if (r() > 0.3) {
          g.fillStyle = "#e2dace85";
          g.fillRect(x + 12, y + 12, w - 24, r() * 160 + 22);
        }
        for (let j = 0; j < 20; j++) {
          g.fillStyle = "#d9ecf410";
          g.fillRect(x + 12 + r() * (w - 48), y + 12, 8, 296);
        }
        g.fillStyle = trim;
        g.fillRect(x + w * 0.5 - 5, y, 10, 320);
        g.fillRect(x, y + 94, w, 10);
        if (style === 0) {
          g.fillRect(x, y + 212, w, 5);
          g.fillStyle = "#ddc5a5";
          g.fillRect(x - 18, y - 28, w + 36, 16);
          g.fillStyle = "#43312e";
          g.fillRect(x - 18, y - 12, w + 36, 5);
        }
        g.fillStyle = "#1e191c80";
        g.fillRect(x - 12, y + 329, w + 24, 14);
        g.fillStyle = "#ccc9bf";
        g.fillRect(x - 12, y + 320, w + 24, 9);
      }
  });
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
