import * as THREE from "three/webgpu";
import { bakeSurface, createCorrosion } from "./corrosion.js";
import { createAtmosphere } from "./atmosphere.js";
import { createBreakingChain } from "./breaking-chain.js";
import { BreakingJourney, cameraFov } from "./journey.js";
import { createDebris } from "./debris.js";
import { createDust, createSparks } from "./dust.js";
import { createSettings, createSettingsPanel } from "./settings.js";
import { createPostProcessing } from "./post-processing.js";
import { renderPixelRatio } from "./render-resolution.js";
import { loadRockAssets, rockAssemblies, TENSION_OBJECTS } from "./rock-assets.js";
import { createRockAnchors } from "./rock-anchors.js";
import { createMountSteel } from "./mount-steel.js";
import { defaultTensionMaterial, readTensionMaterial, updateTensionMaterial } from "./student-material.js";
import { frameForPrecision } from "../lab-resolution.mjs";
import { createWaterFilmNodes } from "../moss-student/water-film-nodes.js";

export async function startExperiment() {
  if (!navigator.gpu)
    throw new Error("This experiment needs a browser with WebGPU.");
  const canvas = document.querySelector("canvas");
  const status = document.querySelector("#status");
  const viewport = canvas.parentElement;
  const toolbar = document.querySelector("#controls");
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
  renderer._getFallback = null;
  await renderer.init();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(),
    dustScene = new THREE.Scene();
  const initialAspect = Math.max(1, viewport.clientWidth) / Math.max(1, viewport.clientHeight);
  const camera = new THREE.PerspectiveCamera(46, initialAspect, 0.018, 70);
  camera.position.set(0, 0, 3.15);
  const stressMatrix = new THREE.Matrix4(),
    stressPosition = new THREE.Vector3();
  const film = createWaterFilmNodes();
  const rockAssets = loadRockAssets(0,film);
  const assemblies = new Map([[0, rockAssets]]);
  const orbitTarget = new THREE.Vector3();
  const orbitPosition = new THREE.Spherical();
  const viewpoint = { yaw: 0, pitch: 0, distance: 1 };
  const surface = bakeSurface(renderer),
    corrosion = createCorrosion(surface),
    mountSteel = createMountSteel(surface, corrosion),
    atmosphere = createAtmosphere(renderer, scene, rockAssets);
  const post = createPostProcessing(renderer, scene, camera, dustScene);
  const dust = createDust(dustScene, post.dustDepth, post.focus),
    sparks = createSparks(dustScene, post.dustDepth, post.focus),
    debris = createDebris(scene);
  const settings = createSettings();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let paused = reduced.matches,
    pulling = false,
    rotating = false,
    pointer = null,
    interaction = "orbit",
    assemblyIndex = 0,
    precision = "native",
    manual = false,
    disposed = false;
  let last = null,
    lastDpr = devicePixelRatio,
    frame = 0,
    dirty = true,
    settle = 3;
  const abort = new AbortController(),
    events = { signal: abort.signal };
  let journey, journeySeed;
  function makeJourney(seed = Math.floor(Math.random() * 4294967296)) {
    journeySeed = seed;
    const carriers = assemblies.get(assemblyIndex);
    return new BreakingJourney({
      seed,
      rockShapes: carriers.shapes,
      linkCount: 13,
      branchLinkCount: 6,
      rockTethers: true,
      getAspect: () => camera.aspect,
      onCreate(shot) {
        shot.visual = createBreakingChain(
          scene,
          shot.simulation,
          corrosion.material,
          shot.z,
          shot.index,
        );
        shot.rockVisual = createRockAnchors(
          scene,
          shot.simulation,
          carriers,
          shot.z,
          corrosion.material,
          mountSteel.material,
        );
      },
      onCrack(shot) {
        const p = shot.simulation.fracture.position;
        const point = new THREE.Vector3(p[0], p[1], p[2] + shot.z);
        dust.burst(point, 0.35);
      },
      onBreak(shot) {
        const p = shot.simulation.fracture.position;
        const point = new THREE.Vector3(p[0], p[1], p[2] + shot.z);
        debris.burst(point, shot.index * 3 + shot.simulation.fracture.order);
        sparks.burst(point);
        dust.burst(point, shot.simulation.fractureMode === "shatter" ? 1.4 : 1);
      },
      onRemove(shot) {
        shot.visual.dispose();
        shot.rockVisual.dispose();
      },
      onAdvance(dt) {
        debris.update(dt);
        sparks.update(dt);
        dust.advance(dt);
      },
    });
  }
  journey = makeJourney();
  function changed() {
    dirty = true;
    settle = 3;
  }
  function pause(value = !paused) {
    paused = Boolean(value);
    if (paused && pulling) releasePull();
    last = null;
    changed();
    updateControls();
    return paused;
  }
  function setAuto(value = !settings.auto) {
    settings.auto = Boolean(value);
    changed();
    updateControls();
    return settings.auto;
  }
  function setPull(value) {
    pulling = Boolean(value);
    document.body.classList.toggle("pulling", pulling);
    if (pulling) {
      setAuto(false);
      pause(false);
    }
    changed();
    return pulling;
  }
  function reset(seed) {
    releasePull();
    journey.dispose();
    debris.clear();
    sparks.clear();
    dust.clear();
    journey = makeJourney(seed);
    last = null;
    changed();
    sync();
  }
  function sceneState() {
    return { ...rockAssemblies[assemblyIndex], index: assemblyIndex, count: rockAssemblies.length };
  }
  function selectScene(index, seed) {
    if (typeof index === "string") index = rockAssemblies.findIndex((entry) => entry.id === index);
    if (!Number.isInteger(index) || !rockAssemblies[index])
      throw new RangeError("未知岩组");
    if (!assemblies.has(index)) assemblies.set(index, loadRockAssets(index,film));
    assemblyIndex = index;
    reset(Number.isSafeInteger(seed) ? seed : rockAssemblies[index].seed);
    updateControls();
    return sceneState();
  }
  function nextScene() {
    return selectScene((assemblyIndex + 1) % rockAssemblies.length);
  }
  function maxCanvasSize() {
    return renderer.backend.device?.limits.maxTextureDimension2D ?? 8192;
  }
  function precisionState() {
    const target = frameForPrecision(precision,viewport.clientWidth,viewport.clientHeight);
    const { width, height } = canvas;
    return {
      preset: precision, width, height,
      exact: !target || (width === target.width && height === target.height),
    };
  }
  function setPrecision(value) {
    const target = frameForPrecision(value,viewport.clientWidth,viewport.clientHeight);
    if (target && Math.max(target.width,target.height) > maxCanvasSize())
      throw new RangeError("当前设备无法渲染该分辨率");
    precision = value;
    resize();
    return precisionState();
  }
  function resize() {
    const fixed = frameForPrecision(precision,viewport.clientWidth,viewport.clientHeight);
    const {width,height} = fixed ?? {width:Math.max(1,viewport.clientWidth),height:Math.max(1,viewport.clientHeight)};
    const ratio = fixed ? 1 : renderPixelRatio(
      width, height, devicePixelRatio, settings.resolution, maxCanvasSize(),
    );
    camera.aspect = width / height;
    camera.fov = cameraFov(camera.aspect);
    camera.updateProjectionMatrix();
    atmosphere.aspect.value = camera.aspect;
    lastDpr = devicePixelRatio;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    updateControls();
    changed();
  }
  const gui = createSettingsPanel(settings, { setAuto, resize, changed });
  function sync() {
    const shot = journey.current,
      simulation = shot.simulation,
      pose = journey.cameraPose(camera.aspect);
    if (camera.fov !== pose.fov) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    orbitTarget.set(...pose.target);
    orbitPosition.set(
      pose.focus * viewpoint.distance,
      Math.PI / 2 - viewpoint.pitch,
      viewpoint.yaw,
    );
    if (viewpoint.yaw || viewpoint.pitch || viewpoint.distance !== 1)
      camera.position.setFromSpherical(orbitPosition).add(orbitTarget);
    else
      camera.position.set(pose.x, pose.y, pose.z);
    camera.lookAt(orbitTarget);
    camera.updateMatrixWorld();
    for (const shot of journey.shots) {
      shot.visual.update(!paused);
      shot.rockVisual.update(!paused);
    }
    corrosion.age.value = settings.rust;
    corrosion.relief.value = settings.relief;
    corrosion.steelRoughness.value = settings.steelRoughness;
    corrosion.rustTone.value = settings.rustTone;
    mountSteel.mountAge.value = settings.mountAge;
    renderer.toneMappingExposure = settings.exposure;
    scene.environmentIntensity = settings.environment;
    atmosphere.fractureLightStrength = settings.fractureLight;
    let fracture = simulation.fracture?.position;
    const warning = shot.stressLink !== null && !simulation.pendingFracture;
    if (warning) {
      shot.visual.meshes[0].getMatrixAt(shot.stressLink, stressMatrix);
      fracture = stressPosition.setFromMatrixPosition(stressMatrix).toArray();
    }
    const loading = simulation.loadedComponents.find((component) =>
      component.links.has(shot.stressLink),
    );
    atmosphere.update(
      journey.time,
      pose.target[2],
      warning || simulation.pendingFracture ? -1 : journey.fractureAge,
      [pose.x, pose.y],
      fracture && [fracture[0], fracture[1], fracture[2] + shot.z],
      simulation.pendingFracture
        ? 1
        : (settings.auto || pulling) && warning
          ? Math.min(1, (loading?.load ?? 0) / simulation.strength)
          : 0,
      camera.position,
      camera.fov,
    );
    dust.clock.value = journey.physicsTime;
    dust.strength.value = settings.dust;
    post.focus.value = orbitPosition.radius;
    post.focusRange.value = 0.5 + orbitPosition.radius * 0.16;
    post.lensBlur.value = settings.lensBlur;
    post.glow.strength.value = settings.bloom;
    post.vignette.value = settings.vignette;
    post.grading.update(settings);
  }
  function advance(dt) {
    if (paused || disposed) return;
    journey.advance(dt, {
      auto: settings.auto,
      pulling,
      speed: settings.speed,
      strength: settings.strength,
    });
    changed();
  }
  function render() {
    if (disposed) return;
    sync();
    dust.update(renderer, journey, camera);
    post.render();
    dirty = false;
  }
  function updateControls() {
    toolbar.querySelector("[data-auto]").setAttribute("aria-pressed", String(settings.auto));
    toolbar.querySelector("[data-rotate]").setAttribute("aria-pressed", String(rotating));
    toolbar.querySelector("[data-pause]").textContent = paused ? "播放" : "暂停";
    toolbar.querySelector("[data-mode]").value = interaction;
    toolbar.querySelector("[data-scene]").value = assemblyIndex;
    toolbar.querySelector("[data-precision]").value = precision;
    toolbar.querySelector("[data-size]").value = `${canvas.width} × ${canvas.height}`;
  }
  function setInteraction(mode) {
    if (mode !== "orbit" && mode !== "pull") throw new RangeError("未知交互模式");
    releasePull();
    interaction = mode;
    canvas.dataset.interaction = mode;
    updateControls();
    return interaction;
  }
  function orbit(dx, dy) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    viewpoint.yaw = THREE.MathUtils.euclideanModulo(viewpoint.yaw - dx * 0.008 + Math.PI, Math.PI * 2) - Math.PI;
    viewpoint.pitch = THREE.MathUtils.clamp(viewpoint.pitch + dy * 0.008, -1.25, 1.25);
    changed();
  }
  function setRotate(value = !rotating) {
    rotating = Boolean(value);
    last = null;
    changed();
    updateControls();
    return rotating;
  }
  function zoom(factor) {
    if (!Number.isFinite(factor) || factor <= 0) return;
    viewpoint.distance = THREE.MathUtils.clamp(viewpoint.distance * factor, 0.48, 2.2);
    changed();
  }
  function resetView() {
    Object.assign(viewpoint, { yaw: 0, pitch: 0, distance: 1 });
    changed();
  }
  function beginPointer(e) {
    if ((e.button !== 0 && e.button !== 2) || pointer || !e.isPrimary) return;
    e.preventDefault();
    canvas.focus({ preventScroll: true });
    const pulls = interaction === "pull" || e.shiftKey || e.button === 2;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, pulls };
    canvas.setPointerCapture(e.pointerId);
    if (pulls) setPull(true);
    else canvas.classList.add("orbiting");
  }
  function movePointer(e) {
    if (pointer?.id !== e.pointerId || pointer.pulls) return;
    orbit(e.clientX - pointer.x, e.clientY - pointer.y);
    pointer.x = e.clientX;
    pointer.y = e.clientY;
  }
  function releasePull() {
    const id = pointer?.id;
    pointer = null;
    canvas.classList.remove("orbiting");
    if (id !== undefined && canvas.hasPointerCapture(id))
      canvas.releasePointerCapture(id);
    if (pulling) setPull(false);
  }
  function endPointer(e) {
    if (pointer?.id === e.pointerId) releasePull();
  }
  canvas.addEventListener("pointerdown", beginPointer, events);
  canvas.addEventListener("pointermove", movePointer, events);
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    canvas.addEventListener(type, endPointer, events);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault(), events);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewport.clientHeight : 1);
    zoom(Math.exp(THREE.MathUtils.clamp(delta * 0.0015, -1, 1)));
  }, { ...events, passive: false });
  const sizeObserver = new ResizeObserver(resize);
  sizeObserver.observe(viewport);
  window.addEventListener("blur", releasePull, events);
  document.addEventListener(
    "visibilitychange",
    () => {
      last = null;
      if (document.hidden) releasePull();
      changed();
    },
    events,
  );
  reduced.addEventListener(
    "change",
    (e) => {
      if (e.matches) {
        pause(true);
        setRotate(false);
      }
    },
    events,
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (
        e.target.matches("input,select,textarea,button") ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        pause();
      }
      if (e.code === "KeyA") setAuto();
      if (e.code === "KeyR") resetView();
      if (e.code === "KeyH") document.body.classList.toggle("ui-hidden");
      if (e.target === canvas) {
        const direction = {
          ArrowLeft: [-20, 0], ArrowRight: [20, 0],
          ArrowUp: [0, -20], ArrowDown: [0, 20],
        }[e.key];
        if (direction) {
          e.preventDefault();
          orbit(...direction);
        }
        if (e.key === "+" || e.key === "=") zoom(0.9);
        if (e.key === "-") zoom(1.1);
      }
    },
    events,
  );
  const sceneMenu = toolbar.querySelector("[data-scene]");
  for (const [index, { title }] of rockAssemblies.entries())
    sceneMenu.add(new Option(title, index));
  sceneMenu.addEventListener("change", (e) => selectScene(Number(e.target.value)), events);
  toolbar.querySelector("[data-auto]").addEventListener("click", () => setAuto(), events);
  toolbar.querySelector("[data-rotate]").addEventListener("click", () => setRotate(), events);
  toolbar.querySelector("[data-pause]").addEventListener("click", () => pause(), events);
  toolbar.querySelector("[data-reset]").addEventListener("click", resetView, events);
  toolbar.querySelector("[data-closer]").addEventListener("click", () => zoom(0.87), events);
  toolbar.querySelector("[data-farther]").addEventListener("click", () => zoom(1.15), events);
  toolbar.querySelector("[data-mode]").addEventListener("change", (e) => setInteraction(e.target.value), events);
  toolbar.querySelector("[data-precision]").addEventListener("change", (e) => {
    try {
      setPrecision(e.target.value);
    } catch (error) {
      updateControls();
      toolbar.querySelector("[data-size]").value = error.message;
    }
  }, events);
  function loop(now) {
    if (disposed) return;
    if (devicePixelRatio !== lastDpr) resize();
    frame = requestAnimationFrame(loop);
    if (document.hidden || manual) {
      last = null;
      return;
    }
    const dt = last === null ? 0 : Math.min(0.05, (now - last) / 1000);
    last = now;
    advance(dt);
    if (rotating && !pointer) orbit(-dt * 29, 0);
    if (!paused || dirty || settle > 0) {
      render();
      settle--;
    }
  }
  resize();
  pause(paused);
  setAuto(settings.auto);
  render();
  status.hidden = true;
  window.tension = {
    renderer,
    scene,
    camera,
    settings,
    corrosion,
    mountSteel,
    atmosphere,
    rockAssets,
    post,
    dust,
    sparks,
    debris,
    gui,
    get journey() {
      return journey;
    },
    get time() {
      return journey.time;
    },
    get paused() {
      return paused;
    },
    get pulling() {
      return pulling;
    },
    get manual() {
      return manual;
    },
    set manual(value) {
      manual = value;
      last = null;
      changed();
    },
    advance,
    render,
    pause,
    reset,
    setPull,
    setAuto,
    inspect() {
      const state = journey.inspect();
      return {
        ...state,
        backend: renderer.backend.constructor.name,
        revision: THREE.REVISION,
        paused,
        pulling,
        auto: settings.auto,
        rotating,
        interaction,
        scene: sceneState(),
        camera: {
          ...state.camera,
          x: camera.position.x,
          y: camera.position.y,
          z: camera.position.z,
          position: camera.position.toArray(),
          target: orbitTarget.toArray(),
          fov: camera.fov,
          focus: orbitPosition.radius,
          aspect: camera.aspect,
          ...viewpoint,
        },
        precision: precisionState(),
        resolution: renderer.getPixelRatio(),
        debris: debris.count,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      abort.abort();
      sizeObserver.disconnect();
      gui.destroy();
      journey.dispose();
      debris.dispose();
      dust.dispose();
      sparks.dispose();
      post.dispose();
      atmosphere.dispose();
      for (const assets of assemblies.values()) assets.dispose();
      assemblies.clear();
      corrosion.dispose();
      mountSteel.dispose();
      surface.dispose();
      renderer.dispose().catch(error => console.warn("Renderer cleanup:", error));
      delete window.kaopuTension;
    },
  };
  const setMaterial = (patch) => {
    const values = updateTensionMaterial(settings, patch);
    for (const control of gui.controllersRecursive()) control.updateDisplay();
    changed();
    return values;
  };
  function setWaterFilm(patch) {
    const values = film.setWaterFilm(patch);
    changed();
    return values;
  }
  function capturePresentation() {
    return {
      groupIndex: assemblyIndex, seed: journeySeed, interaction, viewpoint: { ...viewpoint },
      material: readTensionMaterial(settings), waterFilm:film.getWaterFilm(), paused, auto: settings.auto,
    };
  }
  function restorePresentation(snapshot) {
    selectScene(snapshot.groupIndex, snapshot.seed);
    Object.assign(viewpoint, snapshot.viewpoint);
    setInteraction(snapshot.interaction);
    setMaterial(snapshot.material);
    if (snapshot.waterFilm) setWaterFilm(snapshot.waterFilm);
    setAuto(snapshot.auto);
    pause(snapshot.paused);
    setRotate(false);
  }
  function reportDeviceLoss(info) {
    if (disposed) return;
    const snapshot = capturePresentation();
    const detail = window.kaopuRenderLoss = { reason: info.reason || "webgpu-device-lost", snapshot };
    window.dispatchEvent(new CustomEvent("kaopu-render-lost", {
      detail,
    }));
    window.tension.dispose();
    status.hidden = false;
    status.textContent = "图形设备中断。重新打开场景可恢复。";
  }
  window.kaopuTension = Object.freeze({
    materialState: () => readTensionMaterial(settings),
    setMaterial,
    resetMaterial: () => setMaterial(defaultTensionMaterial()),
    getWaterFilm:film.getWaterFilm,
    setWaterFilm,
    pause,
    setInteraction,
    orbit,
    zoom,
    resetView,
    setAuto,
    setRotate,
    setPull,
    selectScene,
    nextScene,
    getScenes: () => rockAssemblies,
    getObjectDefinitions: () => TENSION_OBJECTS,
    getActiveRockRelations: () => assemblies.get(assemblyIndex).variants.map(({id,shapeSeed,socket,normal,ports}) =>
      structuredClone({id,shapeSeed,socket,normal,ports})),
    capturePresentation,
    restorePresentation,
    setPrecision,
    restart: (seed) => reset(Number.isSafeInteger(seed) ? seed : undefined),
    inspect: () => ({ ...window.tension.inspect(), material: readTensionMaterial(settings), waterFilm:film.getWaterFilm() }),
  });
  renderer.onDeviceLost = reportDeviceLoss;
  renderer.backend.device.lost.then(info => {
    if (info.reason === "destroyed") reportDeviceLoss(info);
  });
  window.addEventListener("pagehide", () => window.tension.dispose(), events);
  frame = requestAnimationFrame(loop);
}
