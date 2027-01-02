/* パーツ分けした立ち絵の待機モーション（戦闘とホーム）
 *
 * 1体につき2ファイル。 images/monsters/puppet/名前_v1.json（動きのデータ）と 名前_v1.webp（パーツを並べた画像1枚）
 * パーツを格子に分け、呼吸・揺れ・まばたきに合わせて格子の点を動かし、WebGLで描く。動きの大きさはデータ側で調整済み。
 *
 * IdlePuppet.element() が返す canvas は、待機動画の video と同じ呼び方で使える。
 *   src / play() / pause() / load() / paused / canPlayType() / playing・error イベント
 * 演出は戦闘の乱数(Math.random)を使わない。モンスターの足し方は docs/idle-puppet/README.md
 */
const IDLE_PUPPET_TYPE = 'application/x-idle-puppet+json';
const IdlePuppet = (() => {
  'use strict';
  const TAU = Math.PI * 2,
    ITAU = 1 / TAU,
    HALF = Math.PI / 2,
    RAD = Math.PI / 180;
  const sm = (a, b, x) => {
    x = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
  const breathing = p => {
    p -= Math.floor(p);
    return p < 0.43 ? sm(0, 0.43, p) : 1 - sm(0.43, 1, p);
  };
  const fsin = v => {
    v -= TAU * Math.floor(v * ITAU + 0.5);
    if (v > HALF) v = Math.PI - v;
    else if (v < -HALF) v = -Math.PI - v;
    const s = v * v;
    return v * (1 - s * (0.1666666 - s * (0.008333 - s * 0.000195)));
  }; // 誤差 0.0002 以下
  const fcos = a => {
    const s = a * a;
    return 1 - s * (0.5 - s * (0.04166667 - s * 0.00138889));
  }; // 角度が小さい(1ラジアン以下)とき用
  const ssin = a => {
    const s = a * a;
    return a * (1 - s * (0.16666667 - s * (0.00833333 - s * 0.00019841)));
  };
  /* 揺れものの種類。k かたさ、c おさまりやすさ、wind 風、head 頭の回転、ph 風のずれ(秒)、lag 先端の遅れ(秒)。キャラごとの追加は rig.springs */
  const SPRINGS = {
    hair: {k: 26, c: 3.6, wind: 1, head: -0.55, ph: 0, lag: 0.55},
    front: {k: 70, c: 8, wind: 0.9, head: -0.3, ph: 0.9, lag: 0.28},
    cloth: {k: 48, c: 6, wind: 1, head: -0.12, ph: 0.5, lag: 0.42},
    ribbon: {k: 52, c: 5, wind: 1, head: -0.45, ph: 1.7, lag: 0.3},
    pouch: {k: 60, c: 4.5, wind: 0.55, head: -0.1, ph: 1.2, lag: 0.1}
  };
  const cache = new Map(),
    CACHE_LIMIT = 8; // 同じモンスターが2体出ても、読み込みは1回。最近使った8体ぶんだけ残す

  class IdlePuppet {
    static fetch(url) {
      let job = cache.get(url);
      cache.delete(url);
      if (!job) {
        const image = new Image();
        image.src = url.replace('.json', '.webp'); // 画像は、データと同じ名前の .webp
        const read = fetch(url).then(response => {
          if (!response.ok) throw new Error('idle puppet ' + response.status + ' ' + url);
          return response.json();
        });
        job = Promise.all([read, image.decode()])
          .then(([data]) => ({data, image}))
          .catch(error => {
            cache.delete(url);
            throw error;
          });
      }
      cache.set(url, job);
      if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value);
      return job;
    }

    constructor(canvas, data, image, opt = {}) {
      this.canvas = canvas;
      this.data = data;
      this.rig = data.rig;
      this.u = data.rig.unit || 1;
      this.k = Object.assign(
        {breath: 1, head: 1, hair: 1, cloth: 1, wind: 1, blink: 1, gaze: 1, glow: 1},
        data.motion,
        opt.motion
      );
      this.lost = false;
      this.last = 0;
      this.ease = 1;
      let seed = opt.seed ?? globalThis.crypto?.getRandomValues?.(new Uint32Array(1))[0] ?? (performance.now() * 1000) >>> 0;
      this.rng = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      // 時間で変わる値
      this.t = 0;
      this.burst = 0;
      this.breath = 0;
      this.sway = 0;
      this.roll = 0;
      this.faceX = 0;
      this.faceY = 0;
      this.arm = 0;
      this.wrist = 0;
      this.acc = 0;
      this.lookNow = [0, 0];
      this.lookV = [0, 0];
      this.glance = [0, 0];
      this.nextGlance = 2.5;
      this.blinkAt = 1.6;
      this.blinkT = -1;
      this.blinkN = 1;
      this.shut = 0;
      this.headPrev = 0;
      this.hip = [0, 0];
      this.spot = [0, 0];
      this.trail = [new Float32Array(128), new Float32Array(128)];
      this.late = [0, 0];
      this.trailX = new Float32Array(26);
      this.trailY = new Float32Array(26);
      this.pull = Object.assign({}, SPRINGS, this.rig.springs);
      this.springs = {};
      this.tables = {};
      for (const g in this.pull) {
        this.springs[g] = {
          a: 0,
          v: 0,
          log: new Float32Array(128),
          i: 0,
          next: 1.5 + (this.pull[g].twitch ? this.rng() * 3 : 0)
        };
        this.tables[g] = new Float32Array(26);
      }
      this.names = Object.keys(this.springs);
      // 呼吸の形。rig.cycle があれば機械の呼吸：[吸う, 止める, 吐く]（1周期に対する割合）で動き、残りは止まったまま
      const y = this.rig.cycle;
      this.breathe = y
        ? p => {
            p -= Math.floor(p);
            const h = y[0] + y[1];
            return p < h ? sm(0, y[0], p) : 1 - sm(h, h + y[2], p);
          }
        : breathing;
      this.compile();
      if (canvas) this.gpu(image);
      const lead = 80 + Math.round((opt.lead ?? this.rng() * 3) * 20);
      for (let i = 0; i < lead; i++) this.step(0.05);
      this.blinkAt = this.t + 0.5 + this.rng() * 4; // 最初のまばたきもばらす。同じ間合いにすると、戦闘のはじめに全員が同時にまばたきする
      this.blinkT = -1;
      this.shut = 0; // 揺れている途中から始める。始まりをずらして、同じモンスターが2体いても動きがそろわないようにする
    }

    /* ---- 準備：毎コマ変わらない値を、先に全部計算しておく ---- */
    compile() {
      const D = this.data,
        R = this.rig,
        A = D.atlas;
      let N = 0,
        I = 0;
      const used = new Set(['hair']);
      const P = (this.parts = D.parts.map(d => {
        const [nx, ny] = d.grid || [4, 4],
          n = (nx + 1) * (ny + 1),
          p = {d, nx, ny, a: N, b: N + n, n, op: 1, add: d.glow === 'add'};
        N += n;
        return p;
      }));
      const rest = (this.rest = new Float32Array(N * 2)),
        uv = (this.uv = new Float32Array(N * 2)),
        idx = [];
      this.pos = new Float32Array(N * 2);
      this.N = N;
      for (const p of P) {
        const {d, nx, ny} = p,
          at = new Uint16Array(p.n),
          order = []; // まぶたは、開いている間だけ粗い格子で済ませる
        const cut = n => {
            for (let c = 6; c < n; c++) if (n % c === 0) return n / c;
            return 1;
          },
          sx = d.eye === 'lid' ? cut(nx) : 1,
          sy = d.eye === 'lid' ? cut(ny) : 1;
        for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) if (!(i % sx) && !(j % sy)) order.push([i, j]);
        p.c = p.a + order.length;
        if (p.c < p.b) for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) if (i % sx || j % sy) order.push([i, j]);
        p.cell = new Uint16Array(p.n);
        order.forEach(([i, j], m) => {
          const v = p.a + m,
            o = j * (nx + 1) + i;
          at[o] = v;
          p.cell[m] = o;
          rest[v * 2] = d.x + (d.w * i) / nx;
          rest[v * 2 + 1] = d.y + (d.h * j) / ny;
          uv[v * 2] = (d.ax + ((d.aw ?? d.w) * i) / nx) / A.w; // aw, ah は、画像の中での大きさが view での大きさと違うとき（高精細の絵）だけ書く
          uv[v * 2 + 1] = (d.ay + ((d.ah ?? d.h) * j) / ny) / A.h;
        });
        const quads = (kx, ky) => {
          const s = idx.length;
          for (let j = 0; j < ny; j += ky)
            for (let i = 0; i < nx; i += kx) {
              const q = j * (nx + 1) + i,
                a = at[q],
                b = at[q + kx],
                c = at[q + ky * (nx + 1)],
                e = at[q + ky * (nx + 1) + kx];
              idx.push(a, b, c, b, e, c);
            }
          return [s, idx.length - s];
        };
        p.full = quads(1, 1);
        p.rough = p.c < p.b ? quads(sx, sy) : p.full;
        this.weights(p, used);
      }
      this.idx = new Uint16Array(idx);
      this.use = [...used].filter(g => this.springs[g]);
    }
    weights(p, used) {
      const {d, a, n} = p,
        R = this.rig,
        rest = this.rest,
        st = R.stand,
        X = m => rest[(a + m) * 2],
        Y = m => rest[(a + m) * 2 + 1],
        F32 = f => Float32Array.from({length: n}, (_, m) => f(m));
      if (d.swing && d.spine) throw new Error(d.id + ': swing と spine は同時に使えない');
      if (d.eye === 'lid') {
        // まぶた：下まぶたの線まで下りる向きと長さ
        const u = R.eyeAxis,
          E = R.eyes;
        p.lid = new Float32Array(n * 2);
        for (let m = 0; m < n; m++) {
          const x = X(m),
            y = Y(m),
            e = Math.hypot(x - E[0].c[0], y - E[0].c[1]) < Math.hypot(x - E[1].c[0], y - E[1].c[1]) ? E[0] : E[1],
            dx = x - e.c[0],
            dy = y - e.c[1],
            s = dx * u[0] + dy * u[1],
            q = -dx * u[1] + dy * u[0],
            L = e.top.length - 1,
            f = ((s + e.half) / (2 * e.half)) * L;
          if (f <= 0 || f >= L) continue;
          const i = f | 0,
            r = f - i,
            top = e.top[i] + (e.top[i + 1] - e.top[i]) * r,
            h = e.bot[i] + (e.bot[i + 1] - e.bot[i]) * r - top;
          let v = 0;
          if (q < top) v = h * (1 - sm(9 * this.u, 24 * this.u, top - q));
          else if (q < top + h) v = top + h - q;
          p.lid[m * 2] = -u[1] * v;
          p.lid[m * 2 + 1] = u[0] * v;
        }
      }
      p.swing = (d.swing || []).map((s, no) => {
        // 根元を中心に、先ほど大きく遅れて曲がる
        used.add(s.g);
        if (s.flat) used.add(s.flat.g);
        const pow = s.pow || 1.2,
          w = {s, fixed: no === 0 || s.q != null || !!s.map, look: s.look || [0, 0]};
        if (w.fixed) {
          const q = F32(m => {
            if (s.q != null) return s.q;
            if (s.map) return d.maps[s.map][p.cell[m]] / 255;
            const dx = X(m) - s.at[0],
              dy = Y(m) - s.at[1];
            return Math.min(1.15, s.dir ? Math.max(0, dx * s.dir[0] + dy * s.dir[1]) / s.len : Math.hypot(dx, dy) / s.len);
          });
          w.i = new Uint8Array(n);
          w.f = new Float32Array(n);
          w.g = new Float32Array(n);
          w.p = new Float32Array(n);
          w.q = q;
          for (let m = 0; m < n; m++) {
            const j = Math.min(23.99, q[m] * 20);
            w.i[m] = j | 0;
            w.f[m] = j - (j | 0);
            w.p[m] = Math.pow(q[m], pow);
            w.g[m] = w.p[m] * s.deg * RAD * (s.fan ? this.fan(s.fan, X(m) - s.at[0], Y(m) - s.at[1]) : 1);
          }
        } else {
          w.pow = new Float32Array(132);
          for (let i = 0; i < 132; i++) w.pow[i] = Math.pow(i / 112, pow);
        }
        return w;
      });
      if (d.spine) {
        // 長い尾：背骨の線のどこにぶら下がっているか
        const S = (p.spine = this.line(d.spine.pts, 64)),
          i = new Uint8Array(n),
          f = new Float32Array(n),
          x = new Float32Array(n),
          y = new Float32Array(n);
        S.s = d.spine;
        S.X = S.x.slice();
        S.Y = S.y.slice();
        S.A = new Float32Array(65);
        used.add(d.spine.g);
        for (let m = 0; m < n; m++) {
          let best = 1e12;
          const px = X(m),
            py = Y(m);
          const [from, to] = d.spine.only || [0, S.n]; // 折り返した尾を2つに分けたとき、となりの折り返しにぶら下がらないようにする
          for (let k = from; k < to; k++) {
            const ex = S.x[k + 1] - S.x[k],
              ey = S.y[k + 1] - S.y[k],
              r = Math.min(1, Math.max(0, ((px - S.x[k]) * ex + (py - S.y[k]) * ey) / (ex * ex + ey * ey))),
              dx = px - S.x[k] - ex * r,
              dy = py - S.y[k] - ey * r,
              l = dx * dx + dy * dy;
            if (l < best) {
              best = l;
              i[m] = k;
              f[m] = r;
              x[m] = dx;
              y[m] = dy;
            }
          }
        }
        p.hang = {i, f, x, y};
      }
      p.flick = (d.flick || []).map(h => {
        const L = [];
        for (let m = 0; m < n; m++) {
          const u = (X(m) - h.at[0]) / (h.r[0] + 45),
            v = (Y(m) - h.at[1]) / (h.r[1] + 45);
          if (u * u + v * v < 1) L.push(a + m);
        }
        return {h, L: Uint16Array.from(L)};
      });
      for (const h of d.hem || []) used.add(h.g);
      if (st && d.on === 'legs') {
        const f = st.foot;
        p.foot = F32(m => 1 - sm(st.top, f[0][1] + (f[1][1] - f[0][1]) * sm(f[0][0], f[1][0], X(m)), Y(m)));
      }
      if (d.on === 'arm')
        p.near = F32(m => {
          const e = Math.hypot(X(m) - R.arm[0][0], Y(m) - R.arm[0][1]),
            f = Math.hypot(X(m) - R.arm[1][0], Y(m) - R.arm[1][1]);
          return e / (e + f + 1e-6);
        });
      if (d.on === 'beast') p.paw = F32(m => 1 - sm(st.paws[0], st.paws[1], Y(m)));
    }
    fan(f, dx, dy) {
      // 向き(度)ごとの効き方。翼の指を開いたり閉じたりする
      let p = Math.atan2(dy, dx) / RAD - f.from;
      p -= 360 * Math.round(p / 360);
      const L = f.at;
      if (p <= L[0][0]) return L[0][1];
      for (let i = 1; i < L.length; i++)
        if (p <= L[i][0]) {
          const r = (p - L[i - 1][0]) / (L[i][0] - L[i - 1][0]);
          return L[i - 1][1] + (L[i][1] - L[i - 1][1]) * r;
        }
      return L[L.length - 1][1];
    }
    line(pts, n) {
      // 点をなめらかにつなぎ、等間隔に n 個へ分ける
      const Q = [],
        g = i => pts[Math.min(pts.length - 1, Math.max(0, i))];
      for (let i = 0; i < pts.length - 1; i++)
        for (let j = 0; j < 24; j++) {
          const t = j / 24,
            a = g(i - 1),
            b = g(i),
            c = g(i + 1),
            d = g(i + 2),
            f = m =>
              0.5 *
              (2 * b[m] +
                (c[m] - a[m]) * t +
                (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t +
                (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t);
          Q.push([f(0), f(1)]);
        }
      Q.push(g(pts.length - 1));
      const L = [0];
      for (let i = 1; i < Q.length; i++) L.push(L[i - 1] + Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]));
      const len = L[L.length - 1],
        x = new Float32Array(n + 1),
        y = new Float32Array(n + 1);
      for (let i = 0, j = 0; i <= n; i++) {
        const s = (len * i) / n;
        while (j < L.length - 2 && L[j + 1] < s) j++;
        const r = (s - L[j]) / (L[j + 1] - L[j] || 1);
        x[i] = Q[j][0] + (Q[j + 1][0] - Q[j][0]) * r;
        y[i] = Q[j][1] + (Q[j + 1][1] - Q[j][1]) * r;
      }
      return {n, x, y, len};
    }

    /* ---- 描画の準備。バッファも画像も1つずつなので、毎コマの命令は数個で済む ---- */
    gpu(image) {
      const o = {
          alpha: true,
          premultipliedAlpha: true,
          antialias: false,
          depth: false,
          stencil: false,
          preserveDrawingBuffer: false
        },
        c = this.canvas,
        g = (this.gl = c.getContext('webgl2', o) || c.getContext('webgl', o));
      if (!g) throw new Error('WebGL');
      c.addEventListener(
        'webglcontextlost',
        (this.lostHandler = e => {
          e.preventDefault();
          this.lost = true;
          this.onlost?.();
        })
      );
      // 絵は小さく表示するので、そのままだと静止画よりぼやける。-.75 で、静止画と同じくらいの細かさになる
      const sh = (t, s) => {
          const x = g.createShader(t);
          g.shaderSource(x, s);
          g.compileShader(x);
          return x;
        },
        p = g.createProgram();
      g.attachShader(
        p,
        sh(
          g.VERTEX_SHADER,
          'attribute vec2 a;attribute vec2 b;uniform vec4 v;varying vec2 u;void main(){u=b;gl_Position=vec4(a*v.xy+v.zw,0.,1.);}'
        )
      );
      g.attachShader(
        p,
        sh(
          g.FRAGMENT_SHADER,
          '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 u;uniform sampler2D s;uniform float o;void main(){gl_FragColor=texture2D(s,u,-.75)*o;}'
        )
      );
      g.bindAttribLocation(p, 0, 'a');
      g.bindAttribLocation(p, 1, 'b');
      g.linkProgram(p);
      if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error('shader');
      g.useProgram(p);
      this.loc = {v: g.getUniformLocation(p, 'v'), o: g.getUniformLocation(p, 'o')};
      const buf = (t, d, u) => {
        const b = g.createBuffer();
        g.bindBuffer(t, b);
        g.bufferData(t, d, u);
        return b;
      };
      buf(g.ARRAY_BUFFER, this.uv, g.STATIC_DRAW);
      g.enableVertexAttribArray(1);
      g.vertexAttribPointer(1, 2, g.FLOAT, false, 0, 0);
      buf(g.ELEMENT_ARRAY_BUFFER, this.idx, g.STATIC_DRAW);
      buf(g.ARRAY_BUFFER, this.pos, g.STREAM_DRAW);
      g.enableVertexAttribArray(0);
      g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0); // 以後、位置のバッファはつないだまま
      const two = typeof WebGL2RenderingContext !== 'undefined' && g instanceof WebGL2RenderingContext;
      g.bindTexture(g.TEXTURE_2D, g.createTexture());
      g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, image);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
      if (two) g.generateMipmap(g.TEXTURE_2D);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, two ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.LINEAR);
      g.enable(g.BLEND);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      g.clearColor(0, 0, 0, 0);
      this.state = {op: -1, add: false};
      const V = this.data.view;
      g.uniform4f(this.loc.v, 2 / V[0], -2 / V[1], -1, 1);
    }
    resize(w, h) {
      // 画面での大きさ(CSSピクセル)。大きさが変わったときだけ呼ぶ
      const r = Math.min(3, globalThis.devicePixelRatio || 1),
        W = Math.max(1, Math.round(w * r)),
        H = Math.max(1, Math.round(h * r)),
        c = this.canvas;
      if (c.width === W && c.height === H) return;
      c.width = W;
      c.height = H;
      if (this.gl) {
        this.gl.viewport(0, 0, W, H);
        this.draw();
      }
    }
    dispose() {
      this.disposed = true;
      this.canvas?.removeEventListener('webglcontextlost', this.lostHandler);
      this.gl?.getExtension('WEBGL_lose_context')?.loseContext();
      this.gl = null;
    }

    /* ---- 時間を進める：呼吸・体・ばね・まばたき ---- */
    step(dt) {
      const n = Math.max(1, Math.round(dt * 120));
      for (let i = 0; i < n; i++) this.tick(dt / n);
    }
    tick(dt) {
      const k = this.k,
        S = Math.sin,
        T = TAU,
        R = this.rig,
        st = R.stand,
        B = R.pace || 3.9;
      const t = (this.t += dt);
      this.breath = this.breathe(t / B) * k.breath;
      if (t > this.nextGlance) {
        const far = this.rng() < 0.55;
        this.glance = far ? [(this.rng() * 2 - 1) * 0.55, (this.rng() * 2 - 1) * 0.3] : [0, 0];
        this.nextGlance = t + (far ? 0.9 + this.rng() * 1.3 : 2.2 + this.rng() * 3.4);
      }
      for (let i = 0; i < 2; i++) {
        const a = ((k.gaze ? this.glance[i] : 0) - this.lookNow[i]) * 90 - this.lookV[i] * 17;
        this.lookV[i] += a * dt;
        this.lookNow[i] += this.lookV[i] * dt;
      }
      const f = R.glance ?? 0.35,
        e = Math.min(1, dt * (R.turnRate ?? 5));
      this.faceX += (this.lookNow[0] * f + 0.16 * S((T * t) / 8.3) * k.head - this.faceX) * e;
      this.faceY += (this.lookNow[1] * f - this.faceY) * e;
      let hipV = 0,
        hipY = 0;
      if (st) {
        // 足は地面につけたまま、腰 → 上体 → 頭 → 腕 の順に少しずつ遅れて揺れる
        const q = (T * t) / (B * 2),
          hx = st.shift * (0.85 * S(q) + 0.25 * S((T * t) / 9.1 + 2)) * k.head,
          hy = st.bob * (0.5 - breathing(t / B + 0.07)) * k.breath;
        hipV = (hx - this.hip[0]) / dt;
        hipY = (hy - this.hip[1]) / dt;
        this.hip[0] = hx;
        this.hip[1] = hy;
        this.sway = st.lean * (0.8 * S(q - 0.5) + 0.25 * S((T * t) / 4.3 + 1)) * k.head;
        this.roll = st.roll * (0.8 * S(q - 1.1) + 0.3 * S((T * t) / 4.1 + 0.8)) * k.head + this.faceX * 1.5;
        this.arm = (st.arm * (0.8 * S(q - 1.5) + 0.3 * S((T * t) / 3.7 + 0.4)) - 0.6 * st.lean * S(q - 0.5)) * k.head;
        this.wrist = st.wrist * (0.8 * S(q - 2.2) + 0.35 * S((T * t) / 2.9 + 1.1)) * k.head;
      } else {
        this.sway = (0.3 * S((T * t) / 6.4) + 0.1 * S((T * t) / 3.7 + 1)) * k.head;
        this.roll = (0.85 * S((T * t) / 6.4 - 0.55) + 0.32 * S((T * t) / 4.1 + 0.8)) * k.head + this.faceX * 1.5;
      }
      const o0 = this.spot[0],
        o1 = this.spot[1];
      if (st) {
        this.spot[0] = this.hip[0] + this.sway * RAD * (st.hip[1] - R.neck[1]);
        this.spot[1] = this.hip[1];
      }
      const gust = Math.pow(Math.max(0, S((T * t) / 11.3 + 0.7)), 3),
        ga = (0.75 + 0.45 * gust) * k.wind,
        w =
          (0.58 * S((T * t) / 3.3) + 0.3 * S((T * t) / 1.9 + 1.3) + 0.26 * S((T * t) / 5.3 + 2.1)) * ga + 0.22 * gust * k.wind,
        turn = this.roll + (st ? this.sway : 0),
        hv = (turn - this.headPrev) / dt;
      this.headPrev = turn;
      for (const g of this.names) {
        const s = this.springs[g],
          p = this.pull[g],
          ph = p.ph || 0,
          ww =
            g === 'hair'
              ? w
              : (0.58 * S((T * (t - ph)) / 3.3) + 0.34 * S((T * (t - ph)) / 1.9 + 1.3) + 0.2 * S((T * (t - ph)) / 5.3)) * ga;
        let to = ww * p.wind + hv * p.head - hipV * 0.05 + this.burst;
        if (p.level) to -= this.sway * p.level; // 体が傾いた分を首で打ち消し、頭を水平に保つ
        if (p.bob) to += hipY * p.bob;
        if (p.wag) to += p.wag[0] * (S((T * t) / p.wag[1]) + 0.28 * S((T * t) / p.wag[1] / 2.7 + 1));
        if (p.beat) to += p.beat[0] * (2 * this.breathe(t / B + p.beat[1]) - 1);
        if (p.servo) {
          // 機械の関節：決まった角度まで動いて止まり、[最短, 最長] 秒の間をおいて反対側へ動く
          if (t > (s.turn ??= p.servo[2] || 0)) {
            s.goal = (s.goal > 0 ? -1 : 1) * (0.45 + 0.55 * this.rng());
            s.turn = t + p.servo[0] + this.rng() * (p.servo[1] - p.servo[0]);
          }
          to += s.goal || 0;
        }
        s.v += ((to - s.a) * p.k - s.v * p.c) * dt;
        s.a += s.v * dt;
        if (p.twitch && t > s.next) {
          s.v += p.twitch[2];
          s.next = t + (this.rng() < 0.4 ? 0.17 : p.twitch[0] + this.rng() * (p.twitch[1] - p.twitch[0]));
        }
      }
      this.burst *= Math.exp(-dt * 5);
      this.acc += dt;
      while (this.acc > 1 / 60) {
        this.acc -= 1 / 60;
        for (const g of this.names) {
          const s = this.springs[g];
          s.i = (s.i + 1) & 127;
          s.log[s.i] = s.a - s.v * this.acc;
        }
        if (st) {
          const i = this.springs.hair.i;
          this.trail[0][i] = this.spot[0] - ((this.spot[0] - o0) / dt) * this.acc;
          this.trail[1][i] = this.spot[1] - ((this.spot[1] - o1) / dt) * this.acc;
        }
      }
      if (this.blinkT < 0 && k.blink && t > this.blinkAt) {
        this.blinkT = 0;
        if (this.blinkN < 1) this.blinkN = this.rng() < 0.18 ? 2 : 1;
      }
      if (this.blinkT >= 0) {
        this.blinkT += dt;
        const b = this.blinkT;
        this.shut = b < 0.075 ? sm(0, 0.075, b) : b < 0.12 ? 1 : 1 - sm(0.12, 0.27, b);
        if (b >= 0.27) {
          this.blinkT = -1;
          this.shut = 0;
          this.blinkN--;
          this.blinkAt = t + (this.blinkN > 0 ? 0.08 : (2 + this.rng() * 3.6) / Math.max(0.2, k.blink));
        }
      }
    }
    delay(L, i, now, sec) {
      const q = this.acc,
        f = Math.min(120, (sec - q) * 60);
      if (f <= 0) return q > 1e-9 ? L[i] + (now - L[i]) * Math.min(1, (q - sec) / q) : now;
      const j = f | 0,
        r = f - j;
      return L[(i - j) & 127] * (1 - r) + L[(i - j - 1) & 127] * r;
    }
    behind(n, sec) {
      return this.delay(this.trail[n], this.springs.hair.i, this.spot[n], sec) - this.spot[n];
    } // sec 秒前の体の位置との差
    curve(S) {
      // その瞬間の背骨の形
      const s = S.s,
        n = S.n,
        T = this.tables[s.g],
        k = this.k[s.k] * RAD,
        hold = s.hold || 0,
        X = S.X,
        Y = S.Y;
      let px = S.x[0],
        py = S.y[0],
        A = 0;
      X[0] = px;
      Y[0] = py;
      S.A[0] = 0;
      for (let i = 1; i <= n; i++) {
        const q = Math.max(0, i / n - hold) / (1 - hold),
          j = q * 20,
          m = Math.min(24, j | 0);
        let a = (T[m] + (T[m + 1] - T[m]) * (j - m)) * s.deg * Math.pow(q, s.pow || 1);
        if (s.wave) a += s.wave[0] * Math.pow(q, s.wave[3] || 1) * Math.sin(TAU * (this.t / s.wave[1] - q * s.wave[2]));
        a *= k;
        const e = (A + a) / 2,
          c = Math.cos(e),
          w = Math.sin(e),
          dx = S.x[i] - S.x[i - 1],
          dy = S.y[i] - S.y[i - 1];
        px += dx * c - dy * w;
        py += dx * w + dy * c;
        A = a;
        S.A[i] = a;
        X[i] = px;
        Y[i] = py;
      }
      if (s.trail)
        for (let i = 1; i <= n; i++) {
          const j = Math.max(0, i / n - hold) * 20,
            m = j | 0,
            r = j - m;
          X[i] += s.trail[0] * (this.trailX[m] + (this.trailX[m + 1] - this.trailX[m]) * r);
          Y[i] += s.trail[1] * (this.trailY[m] + (this.trailY[m + 1] - this.trailY[m]) * r);
        }
    }
    light(kind) {
      const G = this.rig.glow || [4.6, 0],
        s = this.breathe(this.t / G[0] + G[1]),
        k = this.k.glow * (1 - this.shut);
      return kind === 'dim' ? Math.min(1, k) * (1 - sm(0.05, 0.5, s)) : k * sm(0.35, 1, s);
    }

    /* ---- その瞬間の、全部の点の位置を決める ---- */
    shape() {
      const R = this.rig;
      for (const g of this.use) {
        const s = this.springs[g],
          lag = this.pull[g].lag,
          T = this.tables[g];
        for (let i = 0; i < 26; i++) T[i] = this.delay(s.log, s.i, s.a, (lag * i) / 20);
      }
      if (R.headLag) {
        const h = R.headLag;
        this.late[0] = this.behind(0, h[0]) * h[1];
        this.late[1] = this.behind(1, h[0]) * h[2];
      }
      if (R.stand)
        for (let i = 0; i < 26; i++) {
          this.trailX[i] = this.behind(0, (0.6 * i) / 20);
          this.trailY[i] = this.behind(1, (0.6 * i) / 20);
        }
      this.pos.set(this.rest);
      for (const p of this.parts) {
        const d = p.d;
        let op = 1;
        if (d.id === 'closed') {
          const c = R.closeAt;
          op = c ? sm(c[0], c[1], this.shut) : sm(0.5, 0.85, this.shut);
        }
        if (d.glow) op *= this.light(d.glow);
        p.op = op;
        if (op <= 0) continue;
        const b = p.lid && !this.shut ? p.c : p.b;
        p.now = b === p.b ? p.full : p.rough;
        if (p.lid && this.shut) this.blinkPass(p);
        for (const w of p.swing)
          if (w.fixed) this.swingFixed(p, w, b);
          else this.swingFree(p, w, b);
        if (p.spine) this.spinePass(p, b);
        for (const f of p.flick) this.flickPass(f);
        if (d.hem) for (const h of d.hem) this.hemPass(p, h, b);
        this.bodyPass(p, b);
      }
    }
    blinkPass(p) {
      const P = this.pos,
        L = p.lid,
        s = this.shut;
      for (let i = p.a * 2, e = p.b * 2, m = 0; i < e; i++, m++) P[i] += L[m] * s;
    }
    swingFixed(p, w, b) {
      const s = w.s,
        P = this.pos,
        k = this.k[s.k],
        T = this.tables[s.g],
        look = (this.faceX * w.look[0] + this.faceY * w.look[1]) * RAD,
        ax = s.at[0],
        ay = s.at[1],
        I = w.i,
        F = w.f,
        G = w.g,
        Q = w.p,
        q = w.q;
      const fl = s.flat,
        H = fl ? this.tables[fl.g] : T,
        fs = fl ? fl.s * k : 0,
        f0 = fl ? fl.dir[0] : 0,
        f1 = fl ? fl.dir[1] : 0,
        cu = s.curl ? s.curl * k * this.k.wind : 0,
        v = this.t * (s.speed || 1),
        m1 = 1 / this.u,
        v1 = v * 2.6,
        v2 = v * 2.1,
        c1 = 0.021 * m1,
        c2 = 0.012 * m1,
        c3 = 0.019 * m1,
        tr = s.trail,
        tX = this.trailX,
        tY = this.trailY;
      for (let n = p.a, m = 0; n < b; n++, m++) {
        const o = n * 2,
          i = I[m],
          f = F[m],
          a = (T[i] + (T[i + 1] - T[i]) * f) * G[m] * k + look * Q[m],
          dx = P[o] - ax,
          dy = P[o + 1] - ay,
          z = a * a,
          c = 1 - z * (0.5 - z * (0.04166667 - z * 0.00138889)),
          r = a * (1 - z * (0.16666667 - z * (0.00833333 - z * 0.00019841)));
        let x = dx * c - dy * r,
          y = dx * r + dy * c;
        if (fl) {
          const l = q[m] * 1.5,
            e = (x * f0 + y * f1) * (H[i] + (H[i + 1] - H[i]) * f) * fs * (l < 1 ? l : 1);
          x += f0 * e;
          y += f1 * e;
        }
        x += ax;
        y += ay;
        if (cu) {
          const e = q[m] * q[m] * cu;
          x += e * fsin(v1 - y * c1 + x * c2);
          y += e * 0.5 * fsin(v2 - x * c3);
        }
        if (tr) {
          x += tr[0] * (tX[i] + (tX[i + 1] - tX[i]) * f);
          y += tr[1] * (tY[i] + (tY[i + 1] - tY[i]) * f);
        }
        P[o] = x;
        P[o + 1] = y;
      }
    }
    swingFree(p, w, b) {
      // 2つ目以降の関節：前の関節で動いたあとの場所で効き方を決める
      const s = w.s,
        P = this.pos,
        k = this.k[s.k],
        T = this.tables[s.g],
        deg = s.deg * RAD * k,
        look = (this.faceX * w.look[0] + this.faceY * w.look[1]) * RAD,
        ax = s.at[0],
        ay = s.at[1],
        il = 1 / s.len,
        W = w.pow,
        dr = s.dir,
        d0 = dr ? dr[0] : 0,
        d1 = dr ? dr[1] : 0;
      const fl = s.flat,
        H = fl ? this.tables[fl.g] : T,
        fs = fl ? fl.s * k : 0,
        f0 = fl ? fl.dir[0] : 0,
        f1 = fl ? fl.dir[1] : 0;
      for (let n = p.a; n < b; n++) {
        const o = n * 2,
          dx = P[o] - ax,
          dy = P[o + 1] - ay;
        let q = dr ? (dx * d0 + dy * d1) * il : Math.sqrt(dx * dx + dy * dy) * il;
        if (q <= 0) continue;
        if (q > 1.15) q = 1.15;
        const j = q * 20,
          i = j < 23.99 ? j | 0 : 23,
          f = j < 23.99 ? j - i : 0.99,
          h = q * 112,
          l = h | 0,
          u = W[l] + (W[l + 1] - W[l]) * (h - l),
          a = ((T[i] + (T[i + 1] - T[i]) * f) * deg + look) * u,
          z = a * a,
          c = 1 - z * (0.5 - z * (0.04166667 - z * 0.00138889)),
          r = a * (1 - z * (0.16666667 - z * (0.00833333 - z * 0.00019841)));
        let x = dx * c - dy * r,
          y = dx * r + dy * c;
        if (fl) {
          const g = q * 1.5,
            e = (x * f0 + y * f1) * (H[i] + (H[i + 1] - H[i]) * f) * fs * (g < 1 ? g : 1);
          x += f0 * e;
          y += f1 * e;
        }
        P[o] = x + ax;
        P[o + 1] = y + ay;
      }
    }
    spinePass(p, b) {
      const S = p.spine;
      this.curve(S);
      const P = this.pos,
        {i: I, f: F, x: X, y: Y} = p.hang,
        SX = S.X,
        SY = S.Y,
        SA = S.A;
      for (let n = p.a, m = 0; n < b; n++, m++) {
        const i = I[m],
          f = F[m],
          a = SA[i] + (SA[i + 1] - SA[i]) * f,
          c = fcos(a),
          r = ssin(a),
          x = X[m],
          y = Y[m],
          o = n * 2;
        P[o] = SX[i] + (SX[i + 1] - SX[i]) * f + x * c - y * r;
        P[o + 1] = SY[i] + (SY[i + 1] - SY[i]) * f + x * r + y * c;
      }
    }
    flickPass(F) {
      // 炎のような毛先が、範囲の中だけでゆらめく
      const h = F.h,
        L = F.L,
        P = this.pos,
        k = h.px * this.k[h.k || 'hair'] * (0.6 + 0.4 * this.k.wind),
        v0 = this.t * h.speed,
        ax = h.at[0],
        ay = h.at[1],
        ia = 1 / h.r[0],
        ib = 1 / h.r[1],
        d0 = h.dir[0],
        d1 = h.dir[1],
        wv = h.wave;
      for (let n = 0; n < L.length; n++) {
        const o = L[n] * 2,
          x = P[o],
          y = P[o + 1],
          a = (x - ax) * ia,
          b = (y - ay) * ib,
          q = 1 - a * a - b * b;
        if (q <= 0) continue;
        const e = q * q * k,
          v = v0 + (x * d1 - y * d0) * wv,
          s1 = fsin(v) * e,
          s2 = fsin(v * 1.7 + 1) * 0.45 * e;
        P[o] = x + d0 * s1 - d1 * s2;
        P[o + 1] = y + d1 * s1 + d0 * s2;
      }
    }
    hemPass(p, h, b) {
      // すそが横に波打つ
      const P = this.pos,
        T = this.tables[h.g],
        y0 = h.y[0],
        iy = 1 / (h.y[1] - y0),
        hx = h.x,
        x0 = hx ? hx[0] : 0,
        ix = hx ? 1 / (hx[1] - x0) : 0,
        xm = hx ? (hx[2] ?? 1) : 0,
        from = h.from,
        is = 20 / h.span,
        k = this.k[h.k] * h.px,
        wv = (h.wave || 0.02) / this.u,
        v = this.t * 1.1,
        tr = h.trail ? h.trail * this.trailY[8] : 0;
      for (let n = p.a; n < b; n++) {
        const o = n * 2;
        let y = P[o + 1],
          q = (y - y0) * iy;
        if (q <= 0) continue;
        let x = P[o];
        q = q >= 1 ? 1 : q * q * (3 - 2 * q);
        if (hx) {
          let e = (x - x0) * ix;
          e = e <= 0 ? 0 : e >= 1 ? 1 : e * e * (3 - 2 * e);
          q *= 1 - e * xm;
          if (q <= 0) continue;
        }
        let j = (x - from) * is;
        j = j < 0 ? 0 : j > 23.99 ? 23.99 : j;
        const i = j | 0,
          a = (T[i] + (T[i + 1] - T[i]) * (j - i)) * k * q;
        x += a;
        P[o] = x;
        P[o + 1] = y + 0.32 * a * fsin(x * wv + v) + q * tr;
      }
    }
    bodyPass(p, b) {
      // 足・頭・腕・剣と、体ぜんたいの呼吸と揺れ
      const d = p.d,
        P = this.pos,
        R = this.rig,
        st = R.stand,
        on = d.on,
        hip0 = this.hip[0],
        hip1 = this.hip[1];
      if (st && on === 'legs') {
        const W = p.foot;
        for (let n = p.a, m = 0; n < b; n++, m++) {
          P[n * 2] += hip0 * W[m];
          P[n * 2 + 1] += hip1 * W[m];
        }
        return;
      }
      const head = on === 'head',
        arm = on === 'arm',
        near = p.near,
        l0 = R.headLag ? this.late[0] : 0,
        l1 = R.headLag ? this.late[1] : 0,
        F0 = R.face[0],
        F1 = R.face[1],
        iF = 1 / (R.face[2] * R.face[2]),
        dep = d.depth ?? 0,
        beh = d.behind || 0,
        tx = this.faceX * R.turn[0],
        ty = this.faceY * R.turn[1],
        N0 = R.neck[0],
        N1 = R.neck[1],
        rc = fcos(this.roll * RAD),
        rs = ssin(this.roll * RAD);
      const bd = d.bend,
        b0 = bd ? bd.at[0] : 0,
        b1 = bd ? bd.at[1] : 0,
        e0 = bd ? bd.dir[0] : 0,
        e1 = bd ? bd.dir[1] : 0,
        is = bd ? 0.5 / bd.soft : 0,
        wr = bd ? this.wrist * RAD * (bd.gain ?? 1) : 0;
      const sw = on === 'sword',
        pv = sw ? d.pivot || R.sword : b0,
        s0 = sw ? pv[0] : 0,
        s1 = sw ? pv[1] : 0,
        sa = sw
          ? (st ? this.arm * (d.gain ?? 1) : this.roll * 0.28 - this.sway * 0.9 - (this.breath - 0.5 * this.k.breath) * 0.35) *
            RAD
          : 0,
        sc = fcos(sa),
        ss = ssin(sa);
      const rigid = !!st && sw,
        br = on === 'legs' ? 0 : this.breath,
        lift = br * R.lift,
        puff = br * (R.puff || 0.0042),
        wide = R.widen,
        w0 = wide ? wide[0] : 330,
        iw = 1 / ((wide ? wide[1] : 480) - w0),
        h0 = R.chest[0],
        ih = 1 / (R.chest[1] - h0),
        B0 = R.base[0],
        bulge = R.bulge && br && !head && !arm && !(R.cycle && d.pivot) ? R.bulge : null; // 機械の翼は、胸がふくらんでも形を変えない
      const O = st ? st.hip : R.base,
        O0 = O[0],
        O1 = O[1],
        c = fcos(this.sway * RAD),
        s = ssin(this.sway * RAD),
        X0 = O0 + hip0,
        Y0 = O1 + hip1,
        paw = p.paw,
        rest = this.rest;
      for (let n = p.a, m = 0; n < b; n++, m++) {
        const o = n * 2;
        let x = P[o],
          y = P[o + 1];
        if (head || arm) {
          x += l0;
          y += l1;
          const fx = x - F0,
            fy = y - F1,
            r2 = (fx * fx + fy * fy) * iF,
            z = (r2 < 1 ? 1 - r2 : 0) * dep - beh,
            ux = x + tx * z - N0,
            uy = y + ty * z - N1,
            hx = N0 + ux * rc - uy * rs,
            hy = N1 + ux * rs + uy * rc;
          if (arm) {
            const w = near[m];
            x += (hx - x) * w;
            y += (hy - y) * w;
          } else {
            x = hx;
            y = hy;
          }
        }
        if (bd) {
          let e = ((x - b0) * e0 + (y - b1) * e1) * is + 0.5;
          if (e > 0) {
            e = e >= 1 ? 1 : e * e * (3 - 2 * e);
            const a = wr * e,
              q = fcos(a),
              r = ssin(a),
              ux = x - b0,
              uy = y - b1;
            x = b0 + ux * q - uy * r;
            y = b1 + ux * r + uy * q;
          }
        }
        if (sw) {
          const ux = x - s0,
            uy = y - s1;
          x = s0 + ux * sc - uy * ss;
          y = s1 + ux * ss + uy * sc;
        }
        if (rigid) y -= lift;
        else {
          // 息を吸うと、胸から上が持ち上がり、肩まわりがわずかに広がる
          let e = (y - h0) * ih;
          const up = e <= 0 ? 1 : e >= 1 ? 0 : 1 - e * e * (3 - 2 * e);
          if (up) {
            y -= lift * up;
            let w = (y - w0) * iw;
            if (w > 0) {
              w = w >= 1 ? 1 : w * w * (3 - 2 * w);
              x += (x - B0) * puff * up * w;
            }
          }
        }
        if (bulge)
          for (let i = 0; i < bulge.length; i++) {
            const g = bulge[i],
              gx = x - g.at[0],
              gy = y - g.at[1],
              a = gx / g.r[0],
              e = gy / g.r[1],
              q = 1 - a * a - e * e;
            if (q > 0) {
              const u = q * q * g.s * br;
              x += gx * u;
              y += gy * u;
            }
          }
        const ux = x - O0,
          uy = y - O1;
        x = X0 + ux * c - uy * s;
        y = Y0 + ux * s + uy * c;
        if (paw) {
          const w = paw[m],
            rx = rest[o],
            ry = rest[o + 1];
          x = rx + (x - rx) * w;
          y = ry + (y - ry) * w;
        } // 四つ足：足先は地面につけたまま
        P[o] = x;
        P[o + 1] = y;
      }
    }

    /* ---- 1コマ描く ---- */
    draw() {
      if (!this.gl || this.lost) return;
      this.shape();
      if (this.ease < 1) this.soften(sm(0, 1, this.ease));
      this.paint();
    }
    soften(e) {
      // 静止画から切り替わった直後は、元の絵の形から少しずつ動かす
      const P = this.pos,
        R = this.rest;
      for (let i = 0; i < P.length; i++) P[i] = R[i] + (P[i] - R[i]) * e;
      for (const p of this.parts) if (p.d.glow) p.op *= e;
    }
    paint() {
      const g = this.gl,
        s = this.state;
      g.clear(g.COLOR_BUFFER_BIT);
      g.bufferData(g.ARRAY_BUFFER, this.pos, g.STREAM_DRAW);
      let from = -1,
        count = 0,
        op = 1,
        add = false;
      const flush = () => {
        if (from < 0) return;
        if (s.op !== op) g.uniform1f(this.loc.o, (s.op = op));
        if (s.add !== add) g.blendFunc(g.ONE, (s.add = add) ? g.ONE : g.ONE_MINUS_SRC_ALPHA);
        g.drawElements(g.TRIANGLES, count, g.UNSIGNED_SHORT, from * 2);
        from = -1;
      };
      for (const p of this.parts) {
        if (p.op <= 0) continue;
        const [a, n] = p.now;
        if (from >= 0 && a === from + count && p.op === op && p.add === add) count += n;
        else {
          flush();
          from = a;
          count = n;
          op = p.op;
          add = p.add;
        }
      }
      flush(); // 続いているパーツは、まとめて1回で描く
    }
    start() {
      this.last = 0;
      this.ease = 0;
    }
    frame(now) {
      const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
      this.last = now;
      if (this.ease < 1) this.ease = Math.min(1, this.ease + dt / 0.6);
      if (dt) this.step(dt);
      this.draw();
    }
  }

  /* 画面に出ている全員を、1つの時計で動かす。120Hzの画面でも、1秒60コマより多くは描かない */
  const stage = {
    units: [],
    gap: 16.7,
    count: 0,
    last: 0,
    running: false,
    add(unit) {
      if (!this.units.includes(unit)) this.units.push(unit);
      if (!this.running) {
        this.running = true;
        this.last = 0;
        requestAnimationFrame(now => this.loop(now));
      }
    },
    remove(unit) {
      this.units = this.units.filter(u => u !== unit);
    },
    loop(now) {
      if (!this.units.length) {
        this.running = false;
        return;
      }
      requestAnimationFrame(t => this.loop(t));
      const d = now - this.last;
      this.last = now;
      if (d > 3 && d < 40) this.gap += (Math.min(d, this.gap * 1.6) - this.gap) * (d < this.gap ? 0.12 : 0.02); // 画面の更新間隔をつかむ
      const every = Math.max(1, Math.round(1000 / this.gap / 60 - 0.01)),
        k = this.count++;
      this.units.forEach((u, i) => {
        if ((k + i) % every === 0) u.frame(now);
      });
    }
  };
  IdlePuppet.stage = stage;

  /* 戦闘のはじめに3体が同時に準備しても画面が止まらないよう、1コマに1体ずつ準備する */
  let queue = Promise.resolve();
  const turn = () => (queue = queue.then(() => new Promise(done => requestAnimationFrame(() => done()))));

  /* video の代わりに置く canvas。play() の約束も video と同じで、始まる前に pause() や load() をすると取り消される */
  IdlePuppet.element = () => {
    const canvas = document.createElement('canvas');
    let unit = null,
      ready = null,
      observer = null,
      paused = true,
      life = 0,
      waiting = [];
    const cancel = () => {
      const list = waiting;
      waiting = [];
      for (const reject of list) reject(new DOMException('stopped', 'AbortError'));
    };
    const fitSize = () => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (unit && w && h) unit.resize(w, h);
    };
    const release = () => {
      life++;
      paused = true;
      ready = null;
      cancel();
      observer?.disconnect();
      observer = null;
      if (unit) {
        stage.remove(unit);
        unit.dispose();
        unit = null;
      }
    };
    const prepare = async () => {
      const mine = life,
        {data, image} = await IdlePuppet.fetch(canvas.src);
      await turn();
      if (mine !== life) return;
      const [x, y, w, h] = data.art,
        [vw, vh] = data.view;
      for (const [name, value] of [
        ['x', -x / w],
        ['y', -y / h],
        ['w', vw / w],
        ['h', vh / h]
      ])
        canvas.style.setProperty('--puppet-' + name, String(value)); // 元の絵に対する、描く範囲の位置と大きさ
      unit = new IdlePuppet(canvas, data, image);
      unit.onlost = lost;
      if (typeof ResizeObserver === 'function') {
        observer = new ResizeObserver(fitSize);
        observer.observe(canvas);
      }
    };
    const lost = () => {
      stage.remove(unit);
      unit.lost = paused = true;
      cancel();
      canvas.contextLost = true;
      canvas.dispatchEvent(new Event('error'));
    }; // 端末が描画の権利を取り上げたとき。呼び出し側が作り直す
    const begin = () => {
      if (unit.lost || unit.gl.isContextLost()) return lost();
      fitSize();
      unit.start();
      unit.draw();
      stage.add(unit);
      canvas.dispatchEvent(new Event('playing'));
    };
    Object.defineProperties(canvas, {
      paused: {get: () => paused},
      src: {get: () => canvas.getAttribute('src') || '', set: value => canvas.setAttribute('src', value)}
    });
    canvas.canPlayType = type => (type === IDLE_PUPPET_TYPE ? 'probably' : '');
    canvas.play = () =>
      new Promise((resolve, reject) => {
        const job = (ready ||= prepare());
        paused = false;
        waiting.push(reject);
        const mine = () => {
          const i = waiting.indexOf(reject);
          if (i >= 0) waiting.splice(i, 1);
          return i >= 0;
        };
        job
          .then(() => {
            if (!waiting.includes(reject)) return;
            begin();
            if (mine()) resolve();
          })
          .catch(error => {
            if (ready === job) ready = null;
            if (mine()) paused = true;
            reject(error);
          });
      });
    canvas.pause = () => {
      if (paused) return;
      paused = true;
      cancel();
      if (unit) stage.remove(unit);
    };
    canvas.load = () => {
      if (!canvas.hasAttribute('src')) release();
    };
    return canvas;
  };
  return IdlePuppet;
})();

/* WebGLをGPUで動かせる端末だけで使う。CPUで代わりに描く環境では重くなるので、今までどおり動画か静止画にする */
let idlePuppetSupport = null;
function idlePuppetSupported() {
  if (idlePuppetSupport !== null) return idlePuppetSupport;
  idlePuppetSupport = false;
  if (typeof WebGLRenderingContext === 'undefined' || typeof HTMLImageElement.prototype.decode !== 'function') return false;
  try {
    const o = {failIfMajorPerformanceCaveat: true},
      c = document.createElement('canvas'),
      g = c.getContext('webgl2', o) || c.getContext('webgl', o);
    if (!g) return false;
    const info = g.getExtension('WEBGL_debug_renderer_info'),
      name = String(g.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : g.RENDERER));
    idlePuppetSupport = !/swiftshader|llvmpipe|software|basic render/i.test(name);
    g.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    /* 静止画か動画で続ける */
  }
  return idlePuppetSupport;
}
