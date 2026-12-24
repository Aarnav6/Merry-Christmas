import * as THREE from 'three';
import type { AvatarAppearance, CatId } from '../shared/types.ts';
import { createAvatarFaceTexture, createNameTagTexture, createSoftGlowTexture } from './textures.ts';

// Reusable helpers
function setShadow(obj: THREE.Object3D, cast = true, receive = true) {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

// ---------------------------------------------------------------------------
// 1. ROSE FLOWER POT (composite terracotta/ceramic pot + layered velvety roses)
// ---------------------------------------------------------------------------
export function createRosePot(scale = 1, potColor = '#a85a44'): THREE.Group {
  const group = new THREE.Group();
  const potProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.155, 0.24),
    new THREE.Vector2(0.172, 0.255),
    new THREE.Vector2(0.172, 0.295),
    new THREE.Vector2(0.148, 0.295),
    new THREE.Vector2(0.135, 0.25),
    new THREE.Vector2(0.0, 0.25),
  ];
  const potGeo = new THREE.LatheGeometry(potProfile, 24);
  const potMat = new THREE.MeshStandardMaterial({ color: potColor, roughness: 0.72, metalness: 0.04 });
  const pot = new THREE.Mesh(potGeo, potMat);
  group.add(pot);

  // Brass rim saucer at bottom
  const saucer = new THREE.Mesh(
    new THREE.CylinderGeometry(0.135, 0.125, 0.02, 24),
    new THREE.MeshStandardMaterial({ color: '#c8a36d', roughness: 0.32, metalness: 0.75 }),
  );
  saucer.position.y = 0.01;
  group.add(saucer);

  // Dark soil disc
  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.135, 0.025, 20),
    new THREE.MeshStandardMaterial({ color: '#33241a', roughness: 0.96 }),
  );
  soil.position.y = 0.255;
  group.add(soil);

  const stemMat = new THREE.MeshStandardMaterial({ color: '#2e5936', roughness: 0.78 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#386e3f', roughness: 0.68 });
  const leafGeo = new THREE.SphereGeometry(0.045, 8, 6);
  leafGeo.scale(1.6, 0.22, 0.85);

  const roseColors = ['#b8293d', '#d13c52', '#e06c7f', '#9e1f32', '#e88b98', '#c73447'];

  const roseConfigs = [
    { x: 0.0, y: 0.56, z: 0.0, s: 1.08, c: roseColors[0] },
    { x: 0.085, y: 0.49, z: 0.055, s: 0.92, c: roseColors[1] },
    { x: -0.085, y: 0.51, z: 0.04, s: 0.95, c: roseColors[2] },
    { x: 0.055, y: 0.48, z: -0.075, s: 0.88, c: roseColors[3] },
    { x: -0.06, y: 0.47, z: -0.065, s: 0.9, c: roseColors[4] },
    { x: 0.015, y: 0.44, z: 0.105, s: 0.82, c: roseColors[5] },
  ];

  roseConfigs.forEach((rc, idx) => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(rc.x * 0.22, 0.25, rc.z * 0.22),
      new THREE.Vector3(rc.x * 0.65, 0.36, rc.z * 0.65),
      new THREE.Vector3(rc.x, rc.y - 0.035, rc.z),
    ]);
    const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.009, 6, false), stemMat);
    group.add(stem);

    // Pair of green leaves
    const leaf = new THREE.Mesh(leafGeo, leafMat);
    leaf.position.set(rc.x * 0.72, 0.36 + (idx % 2) * 0.03, rc.z * 0.72);
    leaf.rotation.set(0.35, idx * 1.15, 0.4);
    group.add(leaf);

    // Sculpted layered rose bloom (outer petals + inner bud)
    const bloom = new THREE.Group();
    bloom.position.set(rc.x, rc.y, rc.z);
    bloom.rotation.set(rc.z * 1.6, idx * 0.9, -rc.x * 1.6);
    const petalMat = new THREE.MeshStandardMaterial({ color: rc.c, roughness: 0.55 });
    const innerMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(rc.c).offsetHSL(0, 0.04, -0.06),
      roughness: 0.5,
    });

    const core = new THREE.Mesh(new THREE.SphereGeometry(0.026 * rc.s, 10, 8), innerMat);
    bloom.add(core);

    const petalGeo = new THREE.SphereGeometry(0.028 * rc.s, 8, 8);
    petalGeo.scale(1.0, 1.15, 0.42);
    for (let p = 0; p < 5; p++) {
      const ang = (p * Math.PI * 2) / 5;
      const petal = new THREE.Mesh(petalGeo, petalMat);
      petal.position.set(Math.cos(ang) * 0.028 * rc.s, 0.004, Math.sin(ang) * 0.028 * rc.s);
      petal.rotation.y = -ang + Math.PI / 2;
      petal.rotation.x = 0.35;
      bloom.add(petal);
    }
    for (let p = 0; p < 6; p++) {
      const ang = (p * Math.PI * 2) / 6 + 0.3;
      const petal = new THREE.Mesh(petalGeo, petalMat);
      petal.position.set(Math.cos(ang) * 0.043 * rc.s, -0.006, Math.sin(ang) * 0.043 * rc.s);
      petal.rotation.y = -ang + Math.PI / 2;
      petal.rotation.x = 0.65;
      bloom.add(petal);
    }

    group.add(bloom);
  });

  group.scale.setScalar(scale);
  setShadow(group, true, true);
  return group;
}

// ---------------------------------------------------------------------------
// 2. TULIP FLOWER POT (ceramic pot + arching leaves + cupped tulips)
// ---------------------------------------------------------------------------
export function createTulipPot(scale = 1, potColor = '#dfd6c9'): THREE.Group {
  const group = new THREE.Group();
  const potProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.11, 0.0),
    new THREE.Vector2(0.145, 0.12),
    new THREE.Vector2(0.16, 0.25),
    new THREE.Vector2(0.168, 0.265),
    new THREE.Vector2(0.145, 0.285),
    new THREE.Vector2(0.132, 0.245),
    new THREE.Vector2(0.0, 0.245),
  ];
  const pot = new THREE.Mesh(
    new THREE.LatheGeometry(potProfile, 24),
    new THREE.MeshStandardMaterial({ color: potColor, roughness: 0.38, metalness: 0.05 }),
  );
  group.add(pot);

  // Subtle decorative gold stripe
  const band = new THREE.Mesh(
    new THREE.TorusGeometry(0.157, 0.007, 8, 28),
    new THREE.MeshStandardMaterial({ color: '#cfa76e', roughness: 0.28, metalness: 0.85 }),
  );
  band.rotation.x = Math.PI / 2;
  band.position.y = 0.205;
  group.add(band);

  const soil = new THREE.Mesh(
    new THREE.CylinderGeometry(0.136, 0.132, 0.024, 20),
    new THREE.MeshStandardMaterial({ color: '#33241a', roughness: 0.96 }),
  );
  soil.position.y = 0.25;
  group.add(soil);

  const stemMat = new THREE.MeshStandardMaterial({ color: '#457c4b', roughness: 0.7 });
  const leafMat = new THREE.MeshStandardMaterial({ color: '#4d8751', roughness: 0.62 });

  // Tall strap-like arching tulip leaves
  for (let i = 0; i < 6; i++) {
    const ang = (i * Math.PI * 2) / 6;
    const leafCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ang) * 0.04, 0.25, Math.sin(ang) * 0.04),
      new THREE.Vector3(Math.cos(ang) * 0.095, 0.38, Math.sin(ang) * 0.095),
      new THREE.Vector3(Math.cos(ang) * 0.145, 0.46, Math.sin(ang) * 0.145),
    ]);
    const leaf = new THREE.Mesh(new THREE.TubeGeometry(leafCurve, 8, 0.017, 6, false), leafMat);
    leaf.scale.set(1, 1, 0.55);
    group.add(leaf);
  }

  // Cupped tulip blossoms (LatheGeometry profile!)
  const tulipProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.024, 0.008),
    new THREE.Vector2(0.04, 0.036),
    new THREE.Vector2(0.038, 0.072),
    new THREE.Vector2(0.024, 0.092),
    new THREE.Vector2(0.016, 0.078),
    new THREE.Vector2(0.0, 0.055),
  ];
  const tulipGeo = new THREE.LatheGeometry(tulipProfile, 14);
  const tulipColors = ['#ec8fa2', '#f5e6d8', '#e86f7c', '#f2a990', '#e37796', '#f7cbd4'];
  const configs = [
    { x: 0.0, y: 0.57, z: 0.0, c: tulipColors[0] },
    { x: 0.08, y: 0.53, z: 0.04, c: tulipColors[1] },
    { x: -0.075, y: 0.54, z: 0.045, c: tulipColors[2] },
    { x: 0.05, y: 0.51, z: -0.075, c: tulipColors[3] },
    { x: -0.06, y: 0.5, z: -0.06, c: tulipColors[4] },
    { x: 0.01, y: 0.47, z: 0.095, c: tulipColors[5] },
  ];

  configs.forEach((tc, i) => {
    const stemCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(tc.x * 0.25, 0.25, tc.z * 0.25),
      new THREE.Vector3(tc.x * 0.65, 0.41, tc.z * 0.65),
      new THREE.Vector3(tc.x, tc.y, tc.z),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 8, 0.0085, 6, false), stemMat));

    const cupMat = new THREE.MeshStandardMaterial({
      color: tc.c,
      roughness: 0.44,
      emissive: new THREE.Color(tc.c),
      emissiveIntensity: 0.08,
    });
    const cup = new THREE.Mesh(tulipGeo, cupMat);
    cup.position.set(tc.x, tc.y - 0.005, tc.z);
    cup.rotation.set(tc.z * 1.4, i * 0.6, -tc.x * 1.4);
    group.add(cup);
  });

  group.scale.setScalar(scale);
  setShadow(group, true, true);
  return group;
}

// ---------------------------------------------------------------------------
// 3. GRAND CHRISTMAS TREE (multi-tier pines, instanced fairy lights, star, gifts)
// ---------------------------------------------------------------------------
export interface ChristmasTreeHandle {
  group: THREE.Group;
  bulbMaterials: THREE.MeshStandardMaterial[];
  lightHalos: THREE.Sprite[];
  starMat: THREE.MeshStandardMaterial;
  treeGlowA: THREE.PointLight;
  treeGlowB: THREE.PointLight;
  starLight: THREE.PointLight;
  updateLights: (time: number, lightsOffMode: boolean) => void;
}

export function createChristmasTree(): ChristmasTreeHandle {
  const group = new THREE.Group();

  // Quilted crimson tree skirt
  const skirt = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.96, 0.05, 32),
    new THREE.MeshStandardMaterial({ color: '#8f2c33', roughness: 0.88 }),
  );
  skirt.position.y = 0.025;
  group.add(skirt);

  // Gold embroidered skirt rim
  const skirtRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.955, 0.02, 8, 40),
    new THREE.MeshStandardMaterial({ color: '#d7af6d', roughness: 0.4, metalness: 0.65 }),
  );
  skirtRim.rotation.x = Math.PI / 2;
  skirtRim.position.y = 0.03;
  group.add(skirtRim);

  // Trunk
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.11, 0.16, 0.62, 12),
    new THREE.MeshStandardMaterial({ color: '#4d3221', roughness: 0.9 }),
  );
  trunk.position.y = 0.31;
  group.add(trunk);

  // 6 tiered lush pine branch cones
  const tiers = [
    { y: 0.82, r: 0.98, h: 0.82, c: '#1f4933' },
    { y: 1.24, r: 0.83, h: 0.78, c: '#235239' },
    { y: 1.64, r: 0.68, h: 0.72, c: '#1e4b34' },
    { y: 2.02, r: 0.53, h: 0.66, c: '#275a3e' },
    { y: 2.38, r: 0.39, h: 0.58, c: '#215037' },
    { y: 2.68, r: 0.25, h: 0.48, c: '#2a6042' },
  ];
  tiers.forEach((t, idx) => {
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(t.r, t.h, 11, 2),
      new THREE.MeshStandardMaterial({ color: t.c, roughness: 0.86, flatShading: true }),
    );
    cone.position.y = t.y;
    cone.rotation.y = idx * 0.45;
    group.add(cone);
  });

  // Spiral gold ribbon garland
  const garlandPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 70; i++) {
    const u = i / 70;
    const y = 0.52 + u * 2.15;
    const rad = THREE.MathUtils.lerp(0.95, 0.16, u) + Math.sin(u * 18) * 0.02;
    const ang = u * Math.PI * 10;
    garlandPts.push(new THREE.Vector3(Math.cos(ang) * rad, y, Math.sin(ang) * rad));
  }
  const garland = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(garlandPts), 90, 0.017, 6, false),
    new THREE.MeshStandardMaterial({ color: '#dfb874', roughness: 0.28, metalness: 0.85 }),
  );
  group.add(garland);

  // Shiny metallic ornaments
  const baubleColors = ['#c9383e', '#dfb56b', '#e6ebf2', '#2c6b7a'];
  const baubleGeo = new THREE.SphereGeometry(0.055, 14, 12);
  baubleColors.forEach((col, cIdx) => {
    const mat = new THREE.MeshStandardMaterial({
      color: col,
      roughness: 0.18,
      metalness: 0.82,
    });
    for (let i = 0; i < 8; i++) {
      const u = (i * 4 + cIdx) / 32;
      const y = 0.58 + u * 1.92;
      const rad = THREE.MathUtils.lerp(0.92, 0.23, u) * 0.96;
      const ang = u * Math.PI * 13.7 + cIdx * 1.5;
      const b = new THREE.Mesh(baubleGeo, mat);
      b.position.set(Math.cos(ang) * rad, y, Math.sin(ang) * rad);
      b.scale.setScalar(0.85 + (i % 3) * 0.16);
      group.add(b);
    }
  });

  // Glowing twinkling fairy light bulbs (4 color groups so they twinkle independently!)
  const bulbColors = ['#ffd97d', '#ff9b71', '#fff2c2', '#ff7078'];
  const bulbMaterials = bulbColors.map(
    (col) =>
      new THREE.MeshStandardMaterial({
        color: col,
        emissive: col,
        emissiveIntensity: 3.2,
        roughness: 0.12,
        toneMapped: false,
      }),
  );
  const bulbGeo = new THREE.SphereGeometry(0.032, 8, 8);
  const glowTex = createSoftGlowTexture();
  const lightHalos: THREE.Sprite[] = [];

  for (let i = 0; i < 96; i++) {
    const u = i / 95;
    const y = 0.5 + u * 2.24;
    const rad = THREE.MathUtils.lerp(0.98, 0.19, u) * 0.98;
    const ang = u * Math.PI * 14.5 + Math.sin(i * 0.7) * 0.15;
    const x = Math.cos(ang) * rad;
    const z = Math.sin(ang) * rad;
    const gIdx = i % bulbMaterials.length;

    const bulb = new THREE.Mesh(bulbGeo, bulbMaterials[gIdx]);
    bulb.position.set(x, y, z);
    bulb.castShadow = false;
    group.add(bulb);

    // Every 3rd bulb gets a soft luminous halo sprite (breathtaking in lights-off mode!)
    if (i % 3 === 0) {
      const spriteMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: bulbColors[gIdx],
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(x, y, z);
      sprite.scale.setScalar(0.28);
      group.add(sprite);
      lightHalos.push(sprite);
    }
  }

  // Beveled 5-point Golden Star topper
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const ang = (i * Math.PI) / 5 - Math.PI / 2;
    const r = i % 2 === 0 ? 0.22 : 0.095;
    const sx = Math.cos(ang) * r;
    const sy = -Math.sin(ang) * r;
    if (i === 0) starShape.moveTo(sx, sy);
    else starShape.lineTo(sx, sy);
  }
  starShape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(starShape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  starGeo.center();
  const starMat = new THREE.MeshStandardMaterial({
    color: '#ffe38e',
    emissive: '#ffbe4d',
    emissiveIntensity: 3.0,
    metalness: 0.7,
    roughness: 0.18,
    toneMapped: false,
  });
  const star = new THREE.Mesh(starGeo, starMat);
  star.position.y = 3.04;
  group.add(star);

  const starHalo = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex,
      color: '#ffdf88',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  starHalo.position.y = 3.04;
  starHalo.scale.setScalar(0.85);
  group.add(starHalo);
  lightHalos.push(starHalo);

  // Wrapped gifts beneath the tree
  const gifts = [
    { x: -0.48, z: 0.56, w: 0.34, h: 0.26, d: 0.3, box: '#a33239', rib: '#e0bc78', ry: 0.3 },
    { x: 0.45, z: 0.58, w: 0.3, h: 0.34, d: 0.28, box: '#2a5640', rib: '#e3c78a', ry: -0.42 },
    { x: 0.05, z: 0.76, w: 0.36, h: 0.19, d: 0.26, box: '#e8dfd2', rib: '#b13a40', ry: 0.18 },
    { x: -0.68, z: 0.05, w: 0.28, h: 0.22, d: 0.28, box: '#384c6b', rib: '#dfd4c1', ry: 0.7 },
    { x: 0.68, z: -0.02, w: 0.26, h: 0.28, d: 0.26, box: '#c48d46', rib: '#f4eee4', ry: -0.2 },
  ];
  for (const g of gifts) {
    const gift = new THREE.Group();
    gift.position.set(g.x, g.h / 2 + 0.02, g.z);
    gift.rotation.y = g.ry;
    const bMat = new THREE.MeshStandardMaterial({ color: g.box, roughness: 0.55 });
    const rMat = new THREE.MeshStandardMaterial({ color: g.rib, roughness: 0.35, metalness: 0.35 });
    gift.add(new THREE.Mesh(new THREE.BoxGeometry(g.w, g.h, g.d), bMat));
    gift.add(new THREE.Mesh(new THREE.BoxGeometry(g.w + 0.015, g.h + 0.015, 0.045), rMat));
    gift.add(new THREE.Mesh(new THREE.BoxGeometry(0.045, g.h + 0.015, g.d + 0.015), rMat));
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 6, 12), rMat);
    bow.position.y = g.h / 2 + 0.03;
    gift.add(bow);
    group.add(gift);
  }

  // Dedicated tree illumination lights (shine gorgeously when main lights are OFF!)
  const treeGlowA = new THREE.PointLight('#ffbd63', 2.4, 7.5, 1.6);
  treeGlowA.position.set(0.35, 1.55, 0.65);
  group.add(treeGlowA);

  const treeGlowB = new THREE.PointLight('#ff7e6b', 1.4, 6.2, 1.7);
  treeGlowB.position.set(-0.55, 1.25, 0.55);
  group.add(treeGlowB);

  const starLight = new THREE.PointLight('#ffe29c', 2.0, 5.5, 1.7);
  starLight.position.set(0, 3.05, 0.25);
  group.add(starLight);

  setShadow(group, true, true);
  // Don't let tiny bulbs cast shadows
  group.traverse((c) => {
    if (c instanceof THREE.Sprite) c.castShadow = false;
  });

  const updateLights = (time: number, lightsOffMode: boolean) => {
    const boost = lightsOffMode ? 1.55 : 0.92;
    bulbMaterials.forEach((mat, i) => {
      const twinkle = 0.68 + 0.32 * Math.sin(time * (2.6 + i * 0.55) + i * 1.9);
      mat.emissiveIntensity = (lightsOffMode ? 4.4 : 2.3) * twinkle;
    });
    lightHalos.forEach((sp, i) => {
      const twinkle = 0.72 + 0.28 * Math.sin(time * 2.2 + i * 1.3);
      const isStar = i === lightHalos.length - 1;
      sp.material.opacity = (isStar ? (lightsOffMode ? 0.95 : 0.62) : lightsOffMode ? 0.78 : 0.32) * twinkle;
      const base = isStar ? (lightsOffMode ? 1.05 : 0.72) : lightsOffMode ? 0.36 : 0.2;
      sp.scale.setScalar(base * (0.94 + twinkle * 0.14));
    });
    starMat.emissiveIntensity = (lightsOffMode ? 4.8 : 2.6) * (0.88 + 0.12 * Math.sin(time * 2.4));
    treeGlowA.intensity = (lightsOffMode ? 5.2 : 1.7) * (0.93 + 0.07 * Math.sin(time * 3.1));
    treeGlowB.intensity = (lightsOffMode ? 3.2 : 0.9) * (0.9 + 0.1 * Math.cos(time * 2.7));
    starLight.intensity = 2.1 * boost * (0.92 + 0.08 * Math.sin(time * 2.1));
  };

  return { group, bulbMaterials, lightHalos, starMat, treeGlowA, treeGlowB, starLight, updateLights };
}

// ---------------------------------------------------------------------------
// 4. ANIMATED CATS (Mochi & Luna)
// ---------------------------------------------------------------------------
export interface CatRig {
  id: CatId;
  group: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  tailPivot: THREE.Group;
  legs: THREE.Group[];
  eyeMeshes: THREE.Mesh[];
  happyEyes: THREE.Mesh[];
  happyTimer: number;
  lastNonce: number;
  baseY: number;
}

export function createCatCushion(color: string): THREE.Mesh {
  const cushion = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.34, 0.08, 24),
    new THREE.MeshStandardMaterial({ color, roughness: 0.92 }),
  );
  cushion.position.y = 0.04;
  cushion.receiveShadow = true;
  cushion.castShadow = true;
  return cushion;
}

export function createCat(id: CatId): CatRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);
  const isMochi = id === 'mochi';

  const furColor = isMochi ? '#e9c89f' : '#28262d';
  const accentColor = isMochi ? '#cf925c' : '#f3eee8';
  const eyeColor = isMochi ? '#5a7852' : '#73b39c';

  const furMat = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.85 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.88 });
  const pinkMat = new THREE.MeshStandardMaterial({ color: '#e6a0ad', roughness: 0.65 });
  const collarMat = new THREE.MeshStandardMaterial({ color: isMochi ? '#b1353e' : '#b799dc', roughness: 0.55 });
  const bellMat = new THREE.MeshStandardMaterial({ color: '#e4bd6d', roughness: 0.25, metalness: 0.88 });

  // Body (plump roaming kitty body)
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.155, 16, 14), furMat);
  body.scale.set(0.96, 0.94, 1.38);
  body.position.set(0, 0.2, -0.02);
  bodyGroup.add(body);

  // Chest bib for Luna / belly patch for Mochi
  const bib = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), accentMat);
  bib.position.set(0, 0.2, 0.14);
  bib.scale.set(0.88, 0.95, 0.55);
  bodyGroup.add(bib);

  // 4 Articulated walking legs with tiny paws
  const legs: THREE.Group[] = [];
  const legOffsets = [
    [-0.075, 0.1, 0.11],
    [0.075, 0.1, 0.11],
    [-0.075, 0.1, -0.13],
    [0.075, 0.1, -0.13],
  ];
  const legGeo = new THREE.CylinderGeometry(0.036, 0.03, 0.12, 8);
  const pawGeo = new THREE.SphereGeometry(0.038, 10, 8);
  pawGeo.scale(0.95, 0.65, 1.25);

  for (const [lx, ly, lz] of legOffsets) {
    const legPivot = new THREE.Group();
    legPivot.position.set(lx, ly + 0.03, lz);
    const legMesh = new THREE.Mesh(legGeo, isMochi ? furMat : furMat);
    legMesh.position.y = -0.06;
    legPivot.add(legMesh);
    const paw = new THREE.Mesh(pawGeo, isMochi ? furMat : accentMat);
    paw.position.set(0, -0.11, 0.02);
    legPivot.add(paw);
    bodyGroup.add(legPivot);
    legs.push(legPivot);
  }

  // Velvet collar & golden bell
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.017, 8, 20), collarMat);
  collar.rotation.x = Math.PI / 2 - 0.18;
  collar.position.set(0, 0.29, 0.08);
  bodyGroup.add(collar);

  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), bellMat);
  bell.position.set(0, 0.265, 0.19);
  bodyGroup.add(bell);

  // Articulated Head Group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.37, 0.12);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.132, 18, 16), furMat);
  head.scale.set(1.08, 0.96, 0.98);
  headGroup.add(head);

  // Ears with pink inner ear
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.11, 4), furMat);
    ear.position.set(sx * 0.09, 0.115, -0.01);
    ear.rotation.z = -sx * 0.28;
    ear.rotation.y = sx * 0.35;
    headGroup.add(ear);

    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.068, 4), pinkMat);
    inner.position.set(sx * 0.09, 0.108, 0.016);
    inner.rotation.z = -sx * 0.28;
    inner.rotation.y = sx * 0.35;
    headGroup.add(inner);
  }

  // Tabby forehead stripes for Mochi
  if (isMochi) {
    for (const fx of [-0.032, 0, 0.032]) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.045, 0.015), accentMat);
      stripe.position.set(fx, 0.095, 0.092);
      stripe.rotation.x = -0.5;
      headGroup.add(stripe);
    }
  }

  // Nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), pinkMat);
  nose.scale.set(1.2, 0.78, 0.8);
  nose.position.set(0, -0.015, 0.132);
  headGroup.add(nose);

  // Open glossy eyes & closed happy arcs
  const eyeMeshes: THREE.Mesh[] = [];
  const happyEyes: THREE.Mesh[] = [];
  const eyeMat = new THREE.MeshStandardMaterial({ color: eyeColor, roughness: 0.15 });
  const happyMat = new THREE.MeshBasicMaterial({ color: '#1b1618' });
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), eyeMat);
    eye.position.set(sx * 0.052, 0.018, 0.118);
    headGroup.add(eye);
    eyeMeshes.push(eye);

    const hArc = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 12, Math.PI), happyMat);
    hArc.position.set(sx * 0.052, 0.012, 0.125);
    hArc.visible = false;
    headGroup.add(hArc);
    happyEyes.push(hArc);
  }

  // Curved wagging tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.19, -0.2);
  bodyGroup.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.12, -0.11),
    new THREE.Vector3(0.04, 0.25, -0.09),
    new THREE.Vector3(0.06, 0.34, -0.02),
  ]);
  const tail = new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.028, 8, false), furMat);
  tailPivot.add(tail);

  setShadow(group, true, true);
  return {
    id,
    group,
    bodyGroup,
    headGroup,
    tailPivot,
    legs,
    eyeMeshes,
    happyEyes,
    happyTimer: 0,
    lastNonce: 0,
    baseY: 0,
  };
}

// ---------------------------------------------------------------------------
// 5. CUSTOMIZABLE COUPLE AVATAR
// ---------------------------------------------------------------------------
export interface AvatarRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  faceMat: THREE.MeshStandardMaterial;
  faceTexNormal: THREE.CanvasTexture;
  faceTexHappy: THREE.CanvasTexture;
  nameSprite: THREE.Sprite;
  appearanceHash: string;
  nameHash: string;
}

export function buildAvatarRig(name: string, appearance: AvatarAppearance): AvatarRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({ color: appearance.skin, roughness: 0.62 });
  const sweaterMat = new THREE.MeshStandardMaterial({ color: appearance.sweaterColor, roughness: 0.88 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: appearance.pantsColor, roughness: 0.84 });
  const hairMat = new THREE.MeshStandardMaterial({ color: appearance.hairColor, roughness: 0.72 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: '#423027', roughness: 0.62 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#f3ede4', roughness: 0.9 });

  // Legs (pivot at hip y = 0.56)
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.095, 0.56, 0);
  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.095, 0.56, 0);
  bodyPivot.add(leftLeg, rightLeg);

  [leftLeg, rightLeg].forEach((leg) => {
    const legMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.056, 0.48, 12),
      appearance.bottomStyle === 'skirt' ? skinMat : pantsMat,
    );
    legMesh.position.y = -0.24;
    leg.add(legMesh);

    // Cozy sock cuff
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 10), trimMat);
    sock.position.y = -0.46;
    leg.add(sock);

    // Rounded slipper/boot
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 8), shoeMat);
    foot.scale.set(0.95, 0.68, 1.48);
    foot.position.set(0, -0.52, 0.042);
    leg.add(foot);
  });

  // Optional pleated skirt
  if (appearance.bottomStyle === 'skirt') {
    const skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.165, 0.275, 0.34, 20),
      pantsMat,
    );
    skirt.position.y = 0.52;
    bodyPivot.add(skirt);
  }

  // Cozy knitted sweater torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.175, 0.46, 16), sweaterMat);
  torso.position.y = 0.84;
  torso.scale.set(1.06, 1.0, 0.86);
  bodyPivot.add(torso);

  // Knit sweater bottom hem
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.025, 8, 18), sweaterMat);
  hem.rotation.x = Math.PI / 2;
  hem.scale.set(1.05, 0.84, 1);
  hem.position.y = 0.63;
  bodyPivot.add(hem);

  // Neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.1, 10), skinMat);
  neck.position.y = 1.08;
  bodyPivot.add(neck);

  // Optional scarf (uses custom accessoryColor including Lavender & Pink!)
  const accColor = appearance.accessoryColor || '#b799dc';
  if (appearance.accessory === 'scarf') {
    const scarfMat = new THREE.MeshStandardMaterial({
      color: accColor,
      roughness: 0.88,
    });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.045, 10, 20), scarfMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 1.08, 0.01);
    bodyPivot.add(ring);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.26, 0.032), scarfMat);
    tail.position.set(0.085, 0.95, 0.155);
    tail.rotation.set(-0.18, 0, -0.14);
    bodyPivot.add(tail);
  }

  // Articulated Arms (pivot at shoulder y = 1.0)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.225, 1.0, 0);
  const rightArm = new THREE.Group();
  rightArm.position.set(0.225, 1.0, 0);
  bodyPivot.add(leftArm, rightArm);

  [leftArm, rightArm].forEach((arm) => {
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.052, 0.36, 10), sweaterMat);
    sleeve.position.y = -0.17;
    arm.add(sleeve);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.053, 0.014, 6, 12), trimMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.y = -0.34;
    arm.add(cuff);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 8), skinMat);
    hand.position.y = -0.38;
    arm.add(hand);
  });

  // Head Group
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.29, 0);
  bodyPivot.add(headGroup);

  // Face canvas wrapped smoothly on a cylinder front? Better: clean sphere + curved face decal!
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.215, 22, 18), skinMat);
  headGroup.add(head);

  const faceTexNormal = createAvatarFaceTexture(appearance.skin, false);
  const faceTexHappy = createAvatarFaceTexture(appearance.skin, true);
  const faceMat = new THREE.MeshStandardMaterial({
    map: faceTexNormal,
    roughness: 0.62,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const facePlane = new THREE.Mesh(
    new THREE.SphereGeometry(0.217, 18, 14, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.32, Math.PI * 0.38),
    faceMat,
  );
  // Orient front face to +Z
  facePlane.rotation.y = 0;
  headGroup.add(facePlane);

  // Tiny sculpted ears
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
    ear.position.set(sx * 0.21, -0.01, -0.01);
    headGroup.add(ear);
  }

  // Hair styles
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.228, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.54),
    hairMat,
  );
  cap.position.y = 0.01;
  cap.rotation.x = -0.22;
  headGroup.add(cap);

  if (appearance.hairStyle === 'short') {
    const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), hairMat);
    fringe.scale.set(1.25, 0.45, 0.72);
    fringe.position.set(0.02, 0.145, 0.125);
    fringe.rotation.z = -0.15;
    headGroup.add(fringe);
  } else if (appearance.hairStyle === 'curly') {
    for (let i = 0; i < 9; i++) {
      const ang = (i * Math.PI * 2) / 9;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.088, 10, 8), hairMat);
      puff.position.set(Math.cos(ang) * 0.165, 0.13 + (i % 2) * 0.04, Math.sin(ang) * 0.145);
      headGroup.add(puff);
    }
  } else if (appearance.hairStyle === 'bob') {
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.28, 10), hairMat);
      side.position.set(sx * 0.195, -0.04, 0.01);
      headGroup.add(side);
    }
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.225, 0.26, 14), hairMat);
    back.position.set(0, -0.04, -0.06);
    headGroup.add(back);
  } else if (appearance.hairStyle === 'long') {
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.245, 0.56, 16), hairMat);
    back.position.set(0, -0.18, -0.09);
    headGroup.add(back);
    for (const sx of [-1, 1]) {
      const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.055, 0.44, 10), hairMat);
      strand.position.set(sx * 0.19, -0.12, 0.03);
      headGroup.add(strand);
    }
  } else if (appearance.hairStyle === 'ponytail') {
    const pony = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.34, 10), hairMat);
    pony.position.set(0, -0.04, -0.25);
    pony.rotation.x = 2.65;
    headGroup.add(pony);
  } else if (appearance.hairStyle === 'bun') {
    const bun = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), hairMat);
    bun.position.set(0, 0.22, -0.13);
    headGroup.add(bun);
  }

  // Optional Santa Hat (customizable accessoryColor!)
  if (appearance.accessory === 'santaHat') {
    const hatMat = new THREE.MeshStandardMaterial({ color: accColor, roughness: 0.78 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.218, 0.048, 10, 22), trimMat);
    rim.rotation.x = Math.PI / 2 - 0.12;
    rim.position.set(0, 0.135, -0.01);
    headGroup.add(rim);

    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.185, 0.36, 16), hatMat);
    cone.position.set(0.03, 0.295, -0.04);
    cone.rotation.z = -0.28;
    cone.rotation.x = -0.18;
    headGroup.add(cone);

    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), trimMat);
    pom.position.set(0.095, 0.46, -0.085);
    headGroup.add(pom);
  }

  // Optional Cozy Earmuffs (customizable accessoryColor!)
  if (appearance.accessory === 'earmuffs') {
    const muffMat = new THREE.MeshStandardMaterial({ color: accColor, roughness: 0.85 });
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.228, 0.022, 8, 24, Math.PI), muffMat);
    band.position.set(0, 0.02, 0.0);
    headGroup.add(band);
    for (const sx of [-1, 1]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.082, 12, 10), muffMat);
      puff.scale.set(0.75, 1.0, 1.0);
      puff.position.set(sx * 0.23, 0.01, 0.0);
      headGroup.add(puff);
    }
  }

  // Floating subtle name tag above avatar
  const tagTex = createNameTagTexture(name);
  const nameSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tagTex, transparent: true, depthTest: false }),
  );
  nameSprite.position.set(0, 1.88, 0);
  nameSprite.scale.set(1.18, 0.3, 1);
  nameSprite.renderOrder = 20;
  root.add(nameSprite);

  setShadow(root, true, true);
  nameSprite.castShadow = false;

  return {
    root,
    bodyPivot,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    faceMat,
    faceTexNormal,
    faceTexHappy,
    nameSprite,
    appearanceHash: JSON.stringify(appearance),
    nameHash: name,
  };
}
