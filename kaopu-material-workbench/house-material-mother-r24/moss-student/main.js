import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { ClusteredLighting } from 'three/addons/lighting/ClusteredLighting.js';
import { MossDrawingPipeline } from './moss-pipeline.js';
import { createMaterials } from './materials.js';
import { createGarden } from './garden.js';
import { MOSS_OBJECTS } from './moss-shape-data.js';
import { createHabitat } from './habitat.js';
import { createPostProcessing } from './post-processing.js';
import { createFireflies, FIREFLY_COUNT } from './fireflies.js';
import { createBackgroundLight } from './background-light.js';
import { groundHeight } from './woodland.js';
import { cameraLiftProgress } from './floating-rocks.js';
import { createSettings, createSettingsPanel } from './settings.js';
import { MOSS_PARAMETERS } from './student-material.js';
import { frameForPrecision } from '../lab-resolution.mjs';
import { normalizeMossCoat } from './moss-coat.js';

export async function startExperiment(signal) {
  const startup = window.mossStartup = { modulesMs: performance.now() };
  let phaseStarted = performance.now();
  const finishPhase = name => {
    const now = performance.now();
    startup[name] = now - phaseStarted;
    phaseStarted = now;
  };
  const canvas = document.querySelector('canvas'), status = document.querySelector('#status');
  const progress = message => { if (!signal?.aborted) status.textContent = message; };
  const abort = new AbortController();
  const listen = (object, name, fn) => object.addEventListener(name, fn, { signal: abort.signal });
  const settings = createSettings(matchMedia('(prefers-reduced-motion: reduce)').matches);
  let lightCount = FIREFLY_COUNT;
  let renderer, garden, habitat, materials, post, controls, gui, meshlets, fireflies, backgroundLight;
  let outputResolution = null;
  let outputPreset = 'native';
  let stopped = false, animation = 0, dirty = true, lastTime = null, manual = false, focusTimer;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, .015, 120);
  const focusPoint = new THREE.Vector3(0, 2.2, 0);
  const metrics = { frames: 0, fps: 0 };
  const changed = () => { dirty = true; };
  function stop(error) {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(animation);
    clearTimeout(focusTimer);
    abort.abort();
    controls?.dispose(); gui?.destroy(); post?.dispose();
    garden?.dispose(); habitat?.dispose(); fireflies?.dispose(); backgroundLight?.dispose(); materials?.dispose();
    renderer?.dispose().catch(error => console.warn('Renderer cleanup:', error));
    if (window.mossStudent?.backend === 'WebGPU') delete window.mossStudent;
    if (error) { status.hidden = false; status.textContent = `Stopped: ${error.message}`; console.error(error); }
  }
  function reportDeviceLoss(info) {
    if (stopped) return;
    if (signal?.aborted) { stop(); return; }
    const snapshot = window.mossStudent?.capturePresentation();
    const detail = window.kaopuRenderLoss = { reason: info.reason || 'webgpu-device-lost', snapshot };
    window.dispatchEvent(new CustomEvent('kaopu-render-lost', {
      detail,
    }));
    stop();
    status.hidden = false;
    status.textContent = '图形设备中断。重新打开场景可恢复。';
  }
  try {
    if (!navigator.gpu) throw new Error('This experiment needs a browser with WebGPU enabled.');
    renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL: false });
    renderer.onDeviceLost = reportDeviceLoss;
    await renderer.init();
    signal?.throwIfAborted();
    finishPhase('deviceMs');
    if (!renderer.backend.isWebGPUBackend) throw new Error('A WebGPU adapter is required for the meshlet experiment.');
    renderer.backend.device.lost.then(info => {
      if (info.reason === 'destroyed') reportDeviceLoss(info);
    });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = settings.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    meshlets = new MossDrawingPipeline({ lodThreshold: settings.lod, shadowLodThreshold: 3, occlusionCulling: true });
    renderer.drawingPipeline = meshlets;
    materials = createMaterials(settings);
    garden = await createGarden(materials, progress);
    signal?.throwIfAborted();
    finishPhase('gardenMs');
    garden.setSporophytes(settings.sporophytes);
    scene.add(garden.group);
    progress('Growing woodland and gathering light…');
    habitat = await createHabitat(scene, renderer, materials, settings);
    signal?.throwIfAborted();
    finishPhase('habitatMs');
    // The static environment capture needs no clusters. Install the light grid
    // before compiling the live scene, with room for every firefly in one cell.
    renderer.lighting.dispose();
    renderer.lighting = new ClusteredLighting(FIREFLY_COUNT + 1, 32, 24, FIREFLY_COUNT + 1);
    fireflies = createFireflies(garden.rocks.map(rock => rock.layout),
      (index, out) => out.copy(garden.rocks[index].reaction.offset));
    scene.add(fireflies.group);
    backgroundLight = createBackgroundLight();
    scene.add(backgroundLight.light);
    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.enablePan = true;
    controls.minDistance = .28;
    controls.maxDistance = 10;
    controls.maxPolarAngle = Math.PI * .8;
    controls.minPolarAngle = .08;
    controls.autoRotateSpeed = -.8;
    controls.zoomSpeed = .65;
    let responsiveScale = Math.max(1, .95 / camera.aspect);
    const heroLayout = garden.rocks[0].layout;
    const openingOffset = () => -(heroLayout.center[1] - heroLayout.groundY) * (1 - cameraLiftProgress(materials.time.value));
    let cameraLiftOffset = openingOffset();
    let focusedRock = null;
    const trackedRockPosition = new THREE.Vector3();
    const trackedRockDelta = new THREE.Vector3();
    function followOpening() {
      if (focusedRock) {
        trackedRockDelta.subVectors(focusedRock.pivot.position, trackedRockPosition);
        trackedRockPosition.copy(focusedRock.pivot.position);
        if (trackedRockDelta.lengthSq() > 0) {
          camera.position.add(trackedRockDelta);
          controls.target.add(trackedRockDelta);
          focusPoint.add(trackedRockDelta);
          changed();
        }
        return;
      }
      const offset = openingOffset(), delta = offset - cameraLiftOffset;
      camera.position.y += delta; controls.target.y += delta; focusPoint.y += delta;
      cameraLiftOffset = offset;
    }
    function resetView() {
      focusedRock = null;
      clearTimeout(focusTimer);
      document.querySelector('#focus-mark').hidden = true;
      const damping = controls.enableDamping;
      controls.enableDamping = false; controls.autoRotate = false; controls.update();
      controls.target.set(0, 2.2, 0);
      camera.position.set(1.2, 3.45, 5).sub(controls.target).multiplyScalar(responsiveScale).add(controls.target);
      cameraLiftOffset = openingOffset();
      controls.target.y += cameraLiftOffset; camera.position.y += cameraLiftOffset;
      focusPoint.copy(controls.target);
      controls.update(); controls.enableDamping = damping;
      changed();
    }
    function focusRock(index) {
      if (index === null) { resetView(); return null; }
      if (!Number.isInteger(index) || index < 0 || index >= garden.rocks.length) {
        throw new RangeError('Unknown Moss rock index.');
      }
      clearTimeout(focusTimer);
      document.querySelector('#focus-mark').hidden = true;
      const direction = camera.position.clone().sub(controls.target).normalize();
      const damping = controls.enableDamping;
      controls.enableDamping = false; controls.autoRotate = false; controls.update();
      focusedRock = garden.rocks[index];
      trackedRockPosition.copy(focusedRock.pivot.position);
      controls.target.copy(trackedRockPosition);
      camera.position.copy(trackedRockPosition).addScaledVector(direction, focusedRock.layout.scale * 6 * responsiveScale);
      focusPoint.copy(controls.target);
      controls.update();
      controls.enableDamping = damping;
      changed();
      return index;
    }
    resetView();
    controls.addEventListener('change', changed);
    post = createPostProcessing(renderer, scene, camera, settings, garden.group, fireflies);
    function rebuildPostProcessing() {
      post.dispose();
      post = createPostProcessing(renderer, scene, camera, settings, garden.group, fireflies);
      if (window.moss?.scene === scene) window.moss.post = post;
      changed();
    }
    function setMSAA(value) {
      settings.msaa = Boolean(value);
      if (post.scenePass.options.samples === (settings.msaa ? 4 : 0)) return;
      // Depth sampling shaders differ for multisampled textures.
      rebuildPostProcessing();
    }
    function setAmbientOcclusion(value) {
      settings.ambientOcclusion = Boolean(value);
      if (Boolean(post.occlusion) === settings.ambientOcclusion) return;
      rebuildPostProcessing();
    }
    function resize() {
      const target = frameForPrecision(outputPreset,innerWidth,innerHeight) || outputResolution;
      camera.aspect = target ? target.width / target.height : innerWidth / innerHeight;
      camera.updateProjectionMatrix();
      const nextScale = Math.max(1, .95 / camera.aspect);
      camera.position.sub(controls.target).multiplyScalar(nextScale / responsiveScale).add(controls.target);
      responsiveScale = nextScale;
      if (target) {
        const { width, height } = target;
        const scale = Math.min(innerWidth / width, innerHeight / height);
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        canvas.style.width = outputPreset === 'native' ? `${width * scale}px` : '100%';
        canvas.style.height = outputPreset === 'native' ? `${height * scale}px` : '100%';
      } else {
        renderer.setPixelRatio(Math.min(devicePixelRatio, 1) * settings.quality);
        renderer.setSize(innerWidth, innerHeight);
      }
      changed();
    }
    function getOutputResolution() {
      const target = frameForPrecision(outputPreset,innerWidth,innerHeight) || outputResolution;
      const { width, height } = canvas;
      return {width,height,preset:outputPreset,fixed:Boolean(target),exact:!target || (target.width === width && target.height === height)};
    }
    function setOutputResolution(width, height) {
      outputPreset = 'native';
      if (width === undefined && height === undefined) outputResolution = null;
      else {
        const limit = renderer.backend.device.limits.maxTextureDimension2D;
        if (!Number.isInteger(width) || !Number.isInteger(height) || Math.min(width, height) < 1 || Math.max(width, height) > limit) {
          throw new RangeError(`Moss output dimensions must be integers between 1 and ${limit} pixels.`);
        }
        outputResolution = { width, height };
      }
      resize();
      return getOutputResolution();
    }
    function setPrecision(preset) {
      const target = frameForPrecision(preset,innerWidth,innerHeight);
      const limit = renderer.backend.device.limits.maxTextureDimension2D;
      if (target && Math.max(target.width,target.height) > limit) throw new RangeError('当前设备无法渲染该分辨率');
      outputResolution = null;
      outputPreset = preset;
      resize();
      return getOutputResolution();
    }
    function zoom(factor) {
      camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
      controls.update();
      changed();
    }
    function getLighting() {
      return Object.fromEntries(Object.keys(lightingLimits).map(name => [name, settings[name]]));
    }
    function setLighting(partial) {
      for (const [name, limit] of Object.entries(lightingLimits)) {
        if (!Object.hasOwn(partial, name)) continue;
        const value = partial[name];
        if (limit === null) settings[name] = Boolean(value);
        else if (Number.isFinite(value)) settings[name] = THREE.MathUtils.clamp(value, 0, limit);
      }
      changed();
      return getLighting();
    }
    function setDensity(value) {
      if (!Number.isFinite(value)) throw new TypeError('Moss density must be finite.');
      return setMossCoat({coverage:value}).coverage;
    }
    let coatHeight = 1;
    function getMossCoat() {
      return {coverage:settings.density,height:coatHeight,paleAmount:materials.paleAmount.value};
    }
    function setMossCoat(patch) {
      const coat = normalizeMossCoat({...getMossCoat(),...patch});
      settings.density = coat.coverage;
      coatHeight = coat.height;
      garden.setCoat(coat.coverage,coatHeight);
      materials.paleAmount.value = coat.paleAmount;
      changed();
      return coat;
    }
    function setWaterFilm(patch) {
      const values = materials.setWaterFilm(patch);
      changed();
      return values;
    }
    function setLightCount(value) {
      if (!Number.isFinite(value)) throw new TypeError('Light count must be finite.');
      lightCount = THREE.MathUtils.clamp(Math.round(value),0,FIREFLY_COUNT);
      changed();
      return lightCount;
    }
    function getFocusRock() {
      return focusedRock ? garden.rocks.indexOf(focusedRock) : null;
    }
    function setBreeze(value) {
      if (Number.isFinite(value)) settings.breeze = Math.min(1.5, Math.max(0, value));
      materials.wind.value = settings.breeze;
      changed();
      return settings.breeze;
    }
    function capturePresentation() {
      return {
        material: materials.getMaterial(), waterFilm:materials.getWaterFilm(), mossCoat:getMossCoat(),lichen:materials.getLichen(),
        density: settings.density, breeze: settings.breeze, lighting: getLighting(), lightCount,
        focusIndex: getFocusRock(), paused: settings.pause, time: materials.time.value,
        camera: { position: camera.position.toArray(), target: controls.target.toArray(),
          focus: focusPoint.toArray(), scale: responsiveScale },
      };
    }
    function restorePresentation(snapshot) {
      setStudentMaterial(snapshot.material);
      if (snapshot.waterFilm) setWaterFilm(snapshot.waterFilm);
      if(snapshot.lichen) materials.setLichen(snapshot.lichen);
      setMossCoat(snapshot.mossCoat ?? {coverage:snapshot.density});
      setLighting(snapshot.lighting);
      setBreeze(snapshot.breeze);
      if (Number.isFinite(snapshot.lightCount)) setLightCount(snapshot.lightCount);
      settings.autoOrbit = false;
      pause(snapshot.paused);
      materials.time.value = snapshot.time;
      garden.update(snapshot.time);
      focusRock(snapshot.focusIndex);
      const { position, target, focus, scale } = snapshot.camera;
      controls.target.fromArray(target);
      focusPoint.fromArray(focus);
      camera.position.fromArray(position).sub(controls.target)
        .multiplyScalar(responsiveScale / scale).add(controls.target);
      controls.update();
      changed();
    }
    resize();
    function updateSun() {
      habitat.updateLighting();
      changed();
    }
    function updateEnvironment() { habitat.refreshEnvironment(); changed(); }
    updateSun();
    function sync() {
      materials.syncMaterial();
      materials.wind.value = settings.breeze;
      materials.moss.translucencyNode.value = settings.translucency;
      renderer.toneMappingExposure = settings.exposure;
      post.enabled.value = settings.depthOfField ? 1 : 0;
      post.depthRange.value = settings.depthRange;
      post.aperture.value = settings.aperture;
      post.saturation.value = settings.saturation;
      post.grading.strength.value = settings.gradeStrength;
      post.grading.contrast.value = settings.gradeContrast;
      post.grading.shadows.value = settings.gradeShadows;
      post.grading.highlights.value = settings.gradeHighlights;
      garden.update(materials.time.value);
      fireflies.update(materials.time.value, settings.fireflies, settings.fireflyBrightness, settings.fireflyLighting, lightCount);
      backgroundLight.update(materials.time.value, settings.backgroundLight, settings.backgroundLightBrightness);
      // Measure the actual nearby rock, not the orbit target: scrolling or
      // panning close to a side colony must also request the detailed leaves.
      const macroDetail = THREE.MathUtils.smoothstep(garden.distanceToSurface(camera.position), .55, 2.3);
      meshlets.lodThreshold = settings.lod * THREE.MathUtils.lerp(.18, 1, macroDetail);
      meshlets.debug = settings.meshlets;
    }
    function pause(value = !settings.pause) { settings.pause = value; lastTime = null; changed(); }
    function advance(dt) {
      if (!Number.isFinite(dt) || dt < 0) throw new Error('advance expects a finite, nonnegative time step.');
      materials.time.value += Math.min(.1, dt);
      changed();
    }
    function keepCameraOutside() {
      const moved = garden.keepCameraOutside(camera.position);
      const floor = groundHeight(camera.position.x, camera.position.z) + .25;
      if (camera.position.y < floor) {
        camera.position.y = floor;
        camera.lookAt(controls.target);
      } else if (moved) camera.lookAt(controls.target);
    }
    function render() { sync(); keepCameraOutside(); post.render(); dirty = false; metrics.frames++; }
    const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
    const focusSurfaces = [...garden.focusSurfaces, ...habitat.woodland.focusSurfaces];
    const hitMatrix = new THREE.Matrix4(), instanceMatrix = new THREE.Matrix4();
    const hitNormalMatrix = new THREE.Matrix3(), hitNormal = new THREE.Vector3();
    function pickSurface(x, y) {
      const rect = canvas.getBoundingClientRect();
      pointer.set((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2);
      camera.updateMatrixWorld();
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObjects(focusSurfaces.filter(object => object.visible), false)[0];
    }
    function nudgeAt(x, y) {
      const hit = pickSurface(x, y);
      if (!hit || !garden.nudge(hit.object, hit.point, raycaster.ray.direction, materials.time.value)) return false;
      changed();
      return true;
    }
    function focusAt(x, y) {
      const hit = pickSurface(x, y);
      // Keep exploration around the subject, even after panning or zooming.
      // Distant woodland and empty sky are a quick way back to the main view.
      if (!hit || hit.point.distanceTo(garden.rocks[0].pivot.position) > controls.maxDistance) return false;
      hitMatrix.copy(hit.object.matrixWorld);
      if (hit.instanceId !== undefined) {
        hit.object.getMatrixAt(hit.instanceId, instanceMatrix);
        hitMatrix.multiply(instanceMatrix);
      }
      hitNormalMatrix.getNormalMatrix(hitMatrix);
      hitNormal.copy(hit.face.normal).applyMatrix3(hitNormalMatrix).normalize();
      focusPoint.copy(hit.point).addScaledVector(hitNormal, hit.object.userData.isMossBed ? .055 : .01);
      const mark = document.querySelector('#focus-mark');
      mark.style.left = `${x}px`; mark.style.top = `${y}px`; mark.hidden = false;
      clearTimeout(focusTimer); focusTimer = setTimeout(() => { mark.hidden = true; }, 650);
      changed();
      return true;
    }
    // React as soon as the primary pointer touches a rock. OrbitControls still
    // handles the same gesture, so dragging remains available after the press.
    listen(canvas, 'pointerdown', event => {
      if (event.isPrimary && event.button === 0) nudgeAt(event.clientX, event.clientY);
    });
    listen(canvas, 'dblclick', event => {
      if (focusAt(event.clientX, event.clientY)) {
        camera.position.lerp(focusPoint, .45);
        controls.target.lerp(focusPoint, .7);
        controls.update(); changed();
      } else resetView();
    });
    listen(window, 'resize', resize);
    listen(window, 'pagehide', () => stop());
    listen(document, 'visibilitychange', () => { lastTime = null; });
    listen(window, 'keydown', event => {
      if (/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement?.tagName)) return;
      if (event.code === 'Space') { event.preventDefault(); pause(); }
      if (event.code === 'KeyR') resetView();
    });
    gui = createSettingsPanel(settings, {
      garden, habitat, changed, resetView, updateSun, updateEnvironment, setMSAA, setAmbientOcclusion, resize, pause
    });
    const studentGuiValues = materials.getMaterial();
    function setStudentMaterial(patch) {
      const values = materials.setMaterial(patch);
      Object.assign(studentGuiValues, values);
      changed();
      return values;
    }
    function resetStudentMaterial() {
      const values = materials.resetMaterial();
      Object.assign(studentGuiValues, values);
      changed();
      return values;
    }
    const studentFolder = gui.addFolder('学生 · 苔层与岩面');
    for (const [key, descriptor] of Object.entries(MOSS_PARAMETERS)) {
      studentFolder.add(studentGuiValues, key, descriptor.min, descriptor.max, descriptor.step)
        .name(descriptor.label).listen().onChange(value => setStudentMaterial({ [key]: value }));
    }
    studentFolder.add({ reset: resetStudentMaterial }, 'reset').name('恢复原场景值');
    studentFolder.close();
    progress('Preparing meshlets and light…');
    finishPhase('setupMs');
    await new Promise(resolve => requestAnimationFrame(resolve));
    await post.compile();
    signal?.throwIfAborted();
    finishPhase('compileMs');
    if (stopped) return;
    render();
    finishPhase('firstRenderMs');
    startup.readyMs = performance.now();
    startup.sceneMs = startup.readyMs - startup.modulesMs;
    status.hidden = true;
    let measuredAt = performance.now(), frameCount = 0;
    function frame(now) {
      if (stopped) return;
      animation = requestAnimationFrame(frame);
      if (document.hidden || manual) { lastTime = null; return; }
      const dt = lastTime === null ? 0 : Math.min((now - lastTime) / 1000, .05);
      lastTime = now;
      controls.autoRotate = settings.autoOrbit && !settings.pause;
      followOpening();
      controls.update(dt);
      try {
        if (!settings.pause) advance(dt);
        if (dirty) { render(); frameCount++; }
      } catch (error) { stop(error); }
      if (now - measuredAt >= 1000) {
        metrics.fps = Math.round(frameCount * 1000 / (now - measuredAt));
        measuredAt = now; frameCount = 0;
      }
    }
    window.moss = {
      renderer, scene, camera, controls, settings, garden, habitat, materials, post, meshlets, fireflies, backgroundLight, metrics, focusPoint,
      pause, advance, render, resetView, focusAt, nudgeAt, setMSAA, setAmbientOcclusion, dispose: stop,
      get manual() { return manual; }, set manual(value) {
        manual = Boolean(value);
        if (!manual) cameraLiftOffset = openingOffset();
        lastTime = null; changed();
      },
      inspect() { return { backend: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL', ...garden.stats, woodland: habitat.woodland.stats,
        meshletClusters: meshlets.info.clusters, meshletTriangles: meshlets.info.triangles,
        lodError: meshlets.lodThreshold, fireflies: settings.fireflies ? lightCount : 0,
        focusDepth: [post.focusNear.value, post.focusFar.value], startup: { ...startup }, ...metrics, time: materials.time.value }; }
    };
    window.mossStudent = {
      backend: 'WebGPU',
      parameters: MOSS_PARAMETERS,
      getMaterial: materials.getMaterial,
      getMossCoat,
      setMossCoat,
      getLichen:materials.getLichen,
      setLichen(patch) {
        const values=materials.setLichen(patch);
        changed();
        return values;
      },
      getWaterFilm: materials.getWaterFilm,
      setWaterFilm,
      setMaterial: setStudentMaterial,
      resetMaterial: resetStudentMaterial,
      rockCount: garden.rocks.length,
      getObjectDefinitions: () => MOSS_OBJECTS,
      focusRock,
      getFocusRock,
      capturePresentation,
      restorePresentation,
      getOutputResolution,
      setOutputResolution,
      setPrecision,
      resetView,
      zoom,
      setAutoOrbit(value) {
        settings.autoOrbit = Boolean(value);
        changed();
        return settings.autoOrbit;
      },
      setDensity,
      getBreeze: () => settings.breeze,
      setBreeze,
      getLighting,
      setLighting,
      getLightCount: () => lightCount,
      getLightCapacity: () => FIREFLY_COUNT,
      setLightCount,
    };
    animation = requestAnimationFrame(frame);
  } catch (error) { stop(); throw error; }
}

const lightingLimits = Object.freeze({
  fireflyBrightness: 3, fireflyLighting: null, fireflies: null,
  backgroundLightBrightness: 2, backgroundLight: null,
});
