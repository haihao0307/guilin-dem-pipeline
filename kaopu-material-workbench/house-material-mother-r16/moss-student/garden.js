import * as THREE from 'three/webgpu';
import { createTuftGeometry } from './botany.js';
import { createStoneGeometry, surfacePoint, surfaceNormal, STONE_CENTER } from './stone.js';
import { MOSS_SHAPES } from './moss-shape-data.js';
import { randomSeed, noise } from './random.js';
import { createSporophyteGeometry } from './sporophytes.js';
import { ROCK_LAYOUT, groundedRockHeight, updateRockPose, keepOutsideRocks, distanceToRockSurface } from './floating-rocks.js';
import { createRockReaction } from './rock-reaction.js';
import { groundHeight } from './woodland.js';
import { floorColonyAt } from './floor-moss.js';
import { colonyStrength, colonyThreshold } from './moss-coat.js';

const UP = new THREE.Vector3(0, 1, 0);

function growInstances(mesh, items, height, minimum, tint) {
  const matrix = new THREE.Matrix4();
  const stemScale = .14 + .86 * height;
  let count = 0;
  for (const item of items) {
    if (item.strength < minimum) continue;
    matrix.copy(item.matrix);
    const m = matrix.elements;
    if (height !== 1) {
      m[4] *= stemScale; m[5] *= stemScale; m[6] *= stemScale;
      m[12] -= item.lift.x * (1-height);
      m[13] -= item.lift.y * (1-height);
      m[14] -= item.lift.z * (1-height);
    }
    mesh.setMatrixAt(count,matrix);
    if (tint) {
      const {shade,hue} = item;
      mesh.setColorAt(count,tint.setRGB(shade*(.78+hue*.45),shade,shade*(.8+hue*.3)));
    }
    count++;
  }
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  if (tint) mesh.instanceColor.needsUpdate = true;
  if (count) mesh.computeBoundingSphere();
}

function growCushion(rock,height,minimum) {
  const { bed, fullShape, fullNormals, fullTriangles, bedRest, floorShape } = rock;
  bed.visible = height > 0;
  if (!bed.visible) return;
  const geometry = bed.geometry;
  const vertices = geometry.attributes.position;
  const triangles = geometry.index.array;
  if (height === 1) vertices.array.set(fullShape);
  else {
    for (let i = 0; i < fullShape.length; i++)
      vertices.array[i] = floorShape[i]+(fullShape[i]-floorShape[i])*height;
  }
  let count = 0;
  if (minimum === 0) {
    triangles.set(fullTriangles);
    count = fullTriangles.length;
  } else {
    for (let i = 0; i < fullTriangles.length; i += 3) {
      const a=fullTriangles[i], b=fullTriangles[i+1], c=fullTriangles[i+2];
      if (bedRest[a]+bedRest[b]+bedRest[c] < minimum*3) continue;
      triangles[count++]=a; triangles[count++]=b; triangles[count++]=c;
    }
    // The normal builder traverses the index buffer independently of drawRange.
    triangles.fill(0,count);
  }
  bed.visible = count > 0;
  geometry.setDrawRange(0,minimum === 0 ? Infinity : count);
  geometry.index.needsUpdate = vertices.needsUpdate = true;
  if (height === 1 && minimum === 0) {
    geometry.attributes.normal.array.set(fullNormals);
    geometry.attributes.normal.needsUpdate = true;
  } else geometry.computeVertexNormals();
}

export async function createGarden(materials, progress) {
  const group = new THREE.Group();
  group.name = 'A floating moss garden and three companion stones';
  const variants = 7, tuftGeometries = [], capsuleGeometries = [];
  for (let i = 0; i < variants; i++) {
    progress(`Growing leaf geometry ${i + 1} / ${variants}…`);
    await new Promise(resolve => setTimeout(resolve, 0));
    tuftGeometries.push(createTuftGeometry(600 + i * 73));
  }
  for (let i = 0; i < 3; i++) capsuleGeometries.push(createSporophyteGeometry(100 + i * 37));
  const geometries = [...tuftGeometries, ...capsuleGeometries];
  const rocks = [], tufts = [], capsules = [], beds = [], stones = [];
  const tuftPatches = [], sporePatches = [];
  const stats = { rocks: ROCK_LAYOUT.length, shoots: 0, leaves: 0, triangles: 0, tufts: 0, sporophytes: 0 };
  const direction = new THREE.Vector3(), object = new THREE.Object3D();
  const orientation = new THREE.Quaternion(), spin = new THREE.Quaternion(), tint = new THREE.Color();
  for (const [rockIndex, placement] of ROCK_LAYOUT.entries()) {
    const shape = MOSS_SHAPES[rockIndex];
    const [sx,sy,sz] = shape.definition.axes;
    const layout = { ...placement, carrierAxes:shape.definition.axes };
    const pivot = new THREE.Group();
    pivot.name = `Floating rock ${rockIndex + 1}`;
    // Sibling bundles share the seven leaf geometries. Local shoot placement
    // stays constant; each changed floating pose invalidates its cached world transforms.
    const bundle = new THREE.BundleGroup();
    bundle.scale.setScalar(layout.scale);
    bundle.position.copy(STONE_CENTER).multiplyScalar(-layout.scale);
    pivot.add(bundle); group.add(pivot);
    const rockGeometry = createStoneGeometry(shape);
    const cushionGeometry = createStoneGeometry(shape,true);
    layout.groundY = groundedRockHeight(rockGeometry, layout, (x, z) => groundHeight(x, z) + floorColonyAt(x, z).height - .004);
    geometries.push(rockGeometry,cushionGeometry);
    const stone = new THREE.Mesh(rockGeometry, materials.floatingStone);
    stone.name = 'Weathered floating stone';
    const bed = new THREE.Mesh(cushionGeometry, materials.substrate);
    bed.name = 'Moss cushion substrate'; bed.userData.isMossBed = true;
    stone.castShadow = stone.receiveShadow = bed.castShadow = bed.receiveShadow = true;
    bundle.add(stone, bed); stones.push(stone); beds.push(bed);
    const rock = {
      pivot,bundle,layout,shape,stone,bed,coatHeight:1,reaction:createRockReaction(layout.scale),
      fullShape:cushionGeometry.attributes.position.array.slice(),
      fullNormals:cushionGeometry.attributes.normal.array.slice(),
      fullTriangles:cushionGeometry.index.array.slice(),
      bedRest:cushionGeometry.userData.colonyStrength,
      floorShape:rockGeometry.attributes.position.array,
    };
    rocks.push(rock);
    updateRockPose(pivot, layout, 0);
    const random = randomSeed(20261105 + rockIndex * 971);
    const buckets = Array.from({ length: variants }, () => []);
    // Keep leaf sizes and root spacing in world units. Smaller stones need
    // proportionally fewer shoots, not four copies of the original million leaves.
    const candidateCount = Math.round(42000 * layout.scale ** 2 * sx / 1.95);
    for (let i = 0; i < candidateCount; i++) {
      const y = 1 - 2 * (i + .5) / candidateCount;
      const r = Math.sqrt(1 - y * y), a = i * 2.399963229728653 + (random() - .5) * .008;
      direction.set(Math.cos(a) * r, y, Math.sin(a) * r);
      if (y < -.12) continue;
      const colony = shape.colonyAt(direction.x,y,direction.z);
      if (colony.coverage < .1 || random() > colony.coverage) continue;
      const jacobian = Math.hypot(direction.x/sx,y/sy,direction.z/sz) * sy;
      if (random() > jacobian) continue;
      const point = surfacePoint(shape,direction,true,undefined,colony);
      const normal = surfaceNormal(shape,direction,true);
      normal.lerp(UP, .23).normalize();
      orientation.setFromUnitVectors(UP, normal);
      spin.setFromAxisAngle(UP, random() * Math.PI * 2);
      object.quaternion.copy(orientation).multiply(spin);
      object.scale.setScalar((.72 + random() * .6) / layout.scale);
      object.position.copy(point).addScaledVector(normal, -.009 / layout.scale);
      object.updateMatrix();
      const shade = .78 + noise(point.x * 4 + 4, point.y * 4, point.z * 4) * .42;
      const hue = noise(point.x * 2.3, point.y * 2.3 + 8, point.z * 2.3);
      const lift = new THREE.Vector3(direction.x/sx,y/sy,direction.z/sz).normalize().multiplyScalar(colony.height);
      const strength = colonyStrength(colony.coverage,colony.height);
      buckets[Math.floor(random() * variants)].push({ matrix: object.matrix.clone(), shade, hue, lift, strength });
    }
    for (let i = 0; i < variants; i++) {
      const geometry = tuftGeometries[i], items = buckets[i];
      for (let j = items.length - 1; j > 0; j--) {
        const k = Math.floor(random() * (j + 1));
        [items[j], items[k]] = [items[k], items[j]];
      }
      const mesh = new THREE.InstancedMesh(geometry, materials.moss, items.length);
      items.forEach((item, j) => {
        mesh.setMatrixAt(j, item.matrix);
        const { shade, hue } = item;
        mesh.setColorAt(j, tint.setRGB(shade * (.78 + hue * .45), shade, shade * (.8 + hue * .3)));
      });
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = `Rock ${rockIndex + 1} moss ${i + 1}`;
      mesh.userData.capacity = items.length;
      mesh.computeBoundingSphere();
      tufts.push(mesh); bundle.add(mesh);
      tuftPatches.push([mesh,items]);
      stats.tufts += items.length;
      stats.shoots += items.length * geometry.userData.shoots;
      stats.leaves += items.length * geometry.userData.leaves;
      stats.triangles += items.length * geometry.userData.triangles;
    }
    for (let i = 0; i < 3; i++) {
      const items = buckets[i].filter((_, index) => index % 49 === 0);
      const mesh = new THREE.InstancedMesh(capsuleGeometries[i], materials.sporophyte, items.length);
      items.forEach((item, j) => mesh.setMatrixAt(j, item.matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = 'Spore capsules';
      bundle.add(mesh); capsules.push(mesh); stats.sporophytes += items.length;
      sporePatches.push([mesh,items]);
    }
  }
  let density = 1, coatHeight = 1, showSporophytes = false, poseTime = 0;
  const invalidate = () => { for (const rock of rocks) rock.bundle.needsUpdate = true; };
  function setCoat(coverage,height) {
    if (density === coverage && coatHeight === height) return;
    density = coverage;
    coatHeight = height;
    const active = coverage > 0 && height > 0;
    const threshold = active ? colonyThreshold(coverage) : Infinity;
    for (const rock of rocks) {
      rock.coatHeight = active ? height : 0;
      growCushion(rock,rock.coatHeight,threshold);
    }
    for (const [mesh,items] of tuftPatches) growInstances(mesh,items,height,threshold,tint);
    for (const [mesh,items] of sporePatches) {
      growInstances(mesh,items,height,threshold);
      mesh.visible = showSporophytes && mesh.count > 0;
    }
    invalidate();
  }
  group.updateMatrixWorld(true);
  return { group, rocks, stones, beds, tufts, capsules, stats,
    focusSurfaces: [...beds, ...stones],
    update(time) {
      if (time === poseTime) return;
      for (const rock of rocks) {
        updateRockPose(rock.pivot, rock.layout, time);
        rock.reaction.apply(rock.pivot, time);
      }
      invalidate();
      group.updateMatrixWorld(true);
      poseTime = time;
    },
    nudge(surface, point, direction, time) {
      const rock = rocks.find(rock => rock.stone === surface || rock.bed === surface);
      if (!rock) return false;
      rock.reaction.kick(point, direction, rock.pivot.position, time);
      poseTime = NaN;
      return true;
    },
    keepCameraOutside(position) { return keepOutsideRocks(position, rocks); },
    distanceToSurface(position) { return distanceToRockSurface(position, rocks); },
    setSporophytes(value) {
      showSporophytes = value;
      for (const mesh of capsules) mesh.visible = value && mesh.count > 0;
      invalidate();
    },
    setCoat,
    setDensity(value) { setCoat(value,coatHeight); },
    dispose() {
      for (const mesh of [...tufts, ...capsules]) mesh.dispose();
      for (const geometry of geometries) geometry.dispose();
    }
  };
}
