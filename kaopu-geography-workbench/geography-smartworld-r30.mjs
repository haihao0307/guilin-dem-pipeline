// SmartWorld + SmartClouds real-time WebGL2 renderer for Geography Mother R30.
// Upstream: SamG-Coder/SmartCore (MIT License) - https://github.com/SamG-Coder/SmartCore

import {SmartWorldMap, SMARTWORLD_PRESETS} from './geography-smartworld-gen-r30.mjs';
import {FULLSCREEN_VERT, SKY_FRAG, TERRAIN_VERT, TERRAIN_FRAG, MAP_FRAG} from './geography-smartworld-shader-r30.mjs';

const WEATHER_PRESETS = Object.freeze({
  cumulus:   { label: '积云穿影', coverage: 0.48, sunElevDeg: 34, sunAzimDeg: 138, exposure: 0.46 },
  scattered: { label: '疏云晴空', coverage: 0.28, sunElevDeg: 42, sunAzimDeg: 124, exposure: 0.44 },
  overcast:  { label: '低云阴天', coverage: 0.80, sunElevDeg: 26, sunAzimDeg: 148, exposure: 0.60 },
  evening:   { label: '暮光云海', coverage: 0.42, sunElevDeg: 9.5, sunAzimDeg: 106, exposure: 0.72 },
});

const WORLD_SPAN_M = 4800;
const WORLD_GRID_N = 384; // 384 x 384 exact SmartWorld cells (12.5 m spacing, continuous rivers)
const MESH_N = 240;       // 240 x 240 vertex-displaced terrain grid (~115k triangles)

const tileCache = new Map();

function getWorldTile(seedKey) {
  const key = String(seedKey || '7');
  if (tileCache.has(key)) return tileCache.get(key);
  const preset = SMARTWORLD_PRESETS[key] || SMARTWORLD_PRESETS['7'];
  const map = new SmartWorldMap(preset.seed);
  const [cx, cz] = map.findScenicOrigin();
  const tile = map.generateTile(cx, cz, WORLD_SPAN_M, WORLD_GRID_N);
  tileCache.set(key, tile);
  return tile;
}

function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
function unit3(v) {
  const m = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / m, v[1] / m, v[2] / m];
}
function add3(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
function scale3(v, s) { return [v[0] * s, v[1] * s, v[2] * s]; }

function mul4(a, b) {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let s = 0;
      for (let i = 0; i < 4; i++) s += a[i * 4 + row] * b[col * 4 + i];
      out[col * 4 + row] = s;
    }
  }
  return out;
}

function viewMatrix(eye, right, up, forward) {
  return new Float32Array([
    right[0], up[0], -forward[0], 0,
    right[1], up[1], -forward[1], 0,
    right[2], up[2], -forward[2], 0,
    -dot3(eye, right), -dot3(eye, up), dot3(eye, forward), 1,
  ]);
}

function perspectiveMatrix(lensX, lensY, near, far) {
  const z = (far + near) / (near - far);
  const w = (2 * near * far) / (near - far);
  return new Float32Array([
    1 / lensX, 0, 0, 0,
    0, 1 / lensY, 0, 0,
    0, 0, z, -1,
    0, 0, w, 0,
  ]);
}

function sampleTileHeight(tile, wx, wz) {
  const u = Math.max(0, Math.min(1, wx / tile.spanM + 0.5));
  const v = Math.max(0, Math.min(1, wz / tile.spanM + 0.5));
  const x = Math.min(tile.across - 1, Math.round(u * (tile.across - 1)));
  const y = Math.min(tile.across - 1, Math.round(v * (tile.across - 1)));
  const idx = (x + y * tile.across) * 4;
  return tile.geoTex[idx] + tile.geoTex[idx + 1];
}

function cameraPose(canvas) {
  const raw = (canvas.dataset.cameraPose || '0,0,1,0,0,0').split(',').map(Number);
  return raw.length === 6 && raw.every(Number.isFinite) ? raw : [0, 0, 1, 0, 0, 0];
}

function buildCamera(seconds, pose, aspect, tile) {
  const [yaw, pitch, zoom, ox, oy, od] = pose;
  // Smooth scenic sweep over the 4.8 km SmartWorld coastline, valleys, and mountain range
  const angle = -0.78 + seconds * 0.042;
  const radius = 1480 - 180 * Math.sin(seconds * 0.09);
  const baseX = Math.cos(angle) * radius;
  const baseZ = Math.sin(angle) * radius;
  const groundAtBase = sampleTileHeight(tile, baseX, baseZ);
  const baseY = Math.max(groundAtBase + 165, 290) + 38 * Math.sin(seconds * 0.17);

  const targetX = -Math.cos(angle) * 320;
  const targetZ = -Math.sin(angle) * 320;
  const targetY = Math.max(sampleTileHeight(tile, targetX, targetZ) * 0.55 + 45, 50);

  const baseFwd = unit3([targetX - baseX, targetY - baseY, targetZ - baseZ]);
  const baseRight = unit3(cross3(baseFwd, [0, 1, 0]));
  const baseUp = cross3(baseRight, baseFwd);

  const eye = add3([baseX, baseY, baseZ], add3(scale3(baseRight, ox), add3([0, oy, 0], scale3(baseFwd, od))));
  const groundHere = sampleTileHeight(tile, eye[0], eye[2]);
  eye[1] = Math.max(eye[1], groundHere + 24);

  const pan = add3(scale3(baseFwd, Math.cos(yaw)), scale3(baseRight, -Math.sin(yaw)));
  const fwd = unit3(add3(scale3(pan, Math.cos(pitch)), scale3(baseUp, -Math.sin(pitch))));
  const right = unit3(cross3(fwd, [0, 1, 0]));
  const up = cross3(right, fwd);

  const halfFov = 0.52 / Math.max(zoom, 0.4);
  const lens = [halfFov * aspect, halfFov];
  const viewProj = mul4(perspectiveMatrix(lens[0], lens[1], 8, 22000), viewMatrix(eye, right, up, fwd));
  return { eye, right, up, fwd, lens, viewProj };
}

function compileProgram(gl, vsSrc, fsSrc) {
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vsSrc], [gl.FRAGMENT_SHADER, fsSrc]]) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh) || 'shader compile error';
      gl.deleteShader(sh);
      gl.deleteProgram(prog);
      throw new Error(log);
    }
    gl.attachShader(prog, sh);
    gl.deleteShader(sh);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog) || 'program link error';
    gl.deleteProgram(prog);
    throw new Error(log);
  }
  const cache = new Map();
  return {
    program: prog,
    u(name) {
      if (!cache.has(name)) cache.set(name, gl.getUniformLocation(prog, name));
      return cache.get(name);
    },
  };
}

function buildGridMesh(gl, n) {
  const verts = new Float32Array(n * n * 2);
  let p = 0;
  for (let z = 0; z < n; z++) {
    const v = z / (n - 1);
    for (let x = 0; x < n; x++) {
      verts[p++] = x / (n - 1);
      verts[p++] = v;
    }
  }
  const indices = new Uint32Array((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let z = 0; z < n - 1; z++) {
    for (let x = 0; x < n - 1; x++) {
      const a = z * n + x;
      const b = a + 1;
      const c = a + n;
      const d = c + 1;
      indices[k++] = a; indices[k++] = c; indices[k++] = b;
      indices[k++] = b; indices[k++] = c; indices[k++] = d;
    }
  }
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  const ebo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {
    vao,
    count: indices.length,
    dispose() { gl.deleteVertexArray(vao); gl.deleteBuffer(vbo); gl.deleteBuffer(ebo); },
  };
}

function createSmartWorldRenderer(gl) {
  const skyProg = compileProgram(gl, FULLSCREEN_VERT, SKY_FRAG);
  const terrainProg = compileProgram(gl, TERRAIN_VERT, TERRAIN_FRAG);
  const mapProg = compileProgram(gl, FULLSCREEN_VERT, MAP_FRAG);
  const emptyVao = gl.createVertexArray();
  const mesh = buildGridMesh(gl, MESH_N);

  const geoTex = gl.createTexture();
  const colTex = gl.createTexture();
  const auxTex = gl.createTexture();

  let depthRb = gl.createRenderbuffer();
  let offFbo = gl.createFramebuffer();
  let offColor = gl.createTexture();
  let fboW = 0, fboH = 0;

  let activeSeed = null;
  let activeTile = null;

  function ensureOffscreen(w, h) {
    if (w === fboW && h === fboH) return;
    fboW = w; fboH = h;
    gl.bindTexture(gl.TEXTURE_2D, offColor);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.bindRenderbuffer(gl.RENDERBUFFER, depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, offFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, offColor, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depthRb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  function uploadTile(seedKey) {
    if (activeSeed === seedKey && activeTile) return;
    const tile = getWorldTile(seedKey);
    activeSeed = seedKey;
    activeTile = tile;

    gl.bindTexture(gl.TEXTURE_2D, geoTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, tile.across, tile.across, 0, gl.RGBA, gl.FLOAT, tile.geoTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    for (const [tex, data] of [[colTex, tile.colTex], [auxTex, tile.auxTex]]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, tile.across, tile.across, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  function paint(target, seconds, canvas, options = {}) {
    const { framebuffer, width, height } = target;
    const seedKey = String(options?.seed || '7');
    const weatherKey = String(options?.weather || 'cumulus');
    const viewMode = String(options?.view || 'flight');

    uploadTile(seedKey);
    const tile = activeTile;
    const weather = WEATHER_PRESETS[weatherKey] || WEATHER_PRESETS.cumulus;

    // Gentle diurnal drift of sun azimuth/elevation with playback clock
    const elevRad = ((weather.sunElevDeg + 2.5 * Math.sin(seconds * 0.08)) * Math.PI) / 180;
    const azimRad = ((weather.sunAzimDeg + seconds * 0.35) * Math.PI) / 180;
    const sunDir = unit3([
      Math.cos(elevRad) * Math.cos(azimRad),
      Math.sin(elevRad),
      Math.cos(elevRad) * Math.sin(azimRad),
    ]);
    const sunIllum = [19.0, 18.2, 17.2];
    const pose = cameraPose(canvas);

    if (viewMode === 'map') {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(mapProg.program);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, geoTex); gl.uniform1i(mapProg.u('uGeoTex'), 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, colTex); gl.uniform1i(mapProg.u('uColTex'), 1);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, auxTex); gl.uniform1i(mapProg.u('uAuxTex'), 2);
      gl.uniform2f(mapProg.u('uTexSize'), tile.across, tile.across);
      gl.uniform1f(mapProg.u('uSpanM'), tile.spanM);
      gl.uniform1f(mapProg.u('uAspect'), width / Math.max(height, 1));
      gl.uniform3fv(mapProg.u('uSunDir'), sunDir);
      gl.uniform1f(mapProg.u('uTime'), seconds);
      gl.uniform1f(mapProg.u('uCoverage'), weather.coverage);
      const panX = Math.max(-0.35, Math.min(0.35, pose[3] / tile.spanM));
      const panY = Math.max(-0.35, Math.min(0.35, pose[5] / tile.spanM));
      const mapZoom = Math.max(0.65, Math.min(3.5, pose[2]));
      gl.uniform3f(mapProg.u('uMapPanZoom'), panX, panY, mapZoom);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindVertexArray(null);
      return;
    }

    // 3D Flight Mode: render into depth-attached offscreen FBO, then blit into sampling framebuffer
    ensureOffscreen(width, height);
    const cam = buildCamera(seconds, pose, width / Math.max(height, 1), tile);

    gl.bindFramebuffer(gl.FRAMEBUFFER, offFbo);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);

    // 1. SmartClouds sky + volumetric clouds pass
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(skyProg.program);
    gl.uniform3fv(skyProg.u('uCamPos'), cam.eye);
    gl.uniform3fv(skyProg.u('uCamRight'), cam.right);
    gl.uniform3fv(skyProg.u('uCamUp'), cam.up);
    gl.uniform3fv(skyProg.u('uCamFwd'), cam.fwd);
    gl.uniform2fv(skyProg.u('uLens'), cam.lens);
    gl.uniform3fv(skyProg.u('uSunDir'), sunDir);
    gl.uniform3fv(skyProg.u('uSunIllum'), sunIllum);
    gl.uniform1f(skyProg.u('uTime'), seconds);
    gl.uniform1f(skyProg.u('uCoverage'), weather.coverage);
    gl.uniform1f(skyProg.u('uExposure'), weather.exposure);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. SmartWorld displaced terrain + connected rivers + sea + cloud shadows
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.useProgram(terrainProg.program);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, geoTex); gl.uniform1i(terrainProg.u('uGeoTex'), 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, colTex); gl.uniform1i(terrainProg.u('uColTex'), 1);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, auxTex); gl.uniform1i(terrainProg.u('uAuxTex'), 2);
    gl.uniform2f(terrainProg.u('uTexSize'), tile.across, tile.across);
    gl.uniform1f(terrainProg.u('uSpanM'), tile.spanM);
    gl.uniformMatrix4fv(terrainProg.u('uViewProj'), false, cam.viewProj);
    gl.uniform3fv(terrainProg.u('uCamPos'), cam.eye);
    gl.uniform3fv(terrainProg.u('uSunDir'), sunDir);
    gl.uniform3fv(terrainProg.u('uSunIllum'), sunIllum);
    gl.uniform1f(terrainProg.u('uTime'), seconds);
    gl.uniform1f(terrainProg.u('uCoverage'), weather.coverage);
    gl.uniform1f(terrainProg.u('uExposure'), weather.exposure);
    gl.bindVertexArray(mesh.vao);
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);

    // Blit offscreen color to sampling target framebuffer
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, offFbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, framebuffer);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  }

  function telemetry() {
    if (!activeTile) return '';
    const s = activeTile.stats;
    return `Seed ${activeTile.seed} · 4.8 km · 海拔 ${s.minHeight.toFixed(0)}~${s.maxHeight.toFixed(0)} m · 河段 ${s.riverReaches} · ${s.topBiomes.slice(0, 3).join('/')}`;
  }

  return {
    paint,
    telemetry,
    dispose() {
      mesh.dispose();
      gl.deleteVertexArray(emptyVao);
      for (const t of [geoTex, colTex, auxTex, offColor]) gl.deleteTexture(t);
      gl.deleteRenderbuffer(depthRb);
      gl.deleteFramebuffer(offFbo);
      for (const p of [skyProg, terrainProg, mapProg]) gl.deleteProgram(p.program);
    },
  };
}

export const smartWorldStudy = {
  name: '程序地貌与云天',
  english: 'SmartWorld & Clouds',
  high: true,
  initialWidth: 960,
  travel: [1800, 650, 1800],
  stride: 95,
  smartWorldControls: true,
  sourceNote: '移植自 SamG-Coder/SmartCore (MIT) · SmartWorld 5层地形/连通水系/Whittaker群落 + SmartClouds 物理大气与体积云影',
  sourceHref: 'https://github.com/SamG-Coder/SmartCore',
  sourceLabel: 'SamG-Coder/SmartCore (MIT)',
  createRenderer: createSmartWorldRenderer,
};
