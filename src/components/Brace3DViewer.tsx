import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface Brace3DViewerProps {
  /** Live knee flexion angle in degrees (0 = straight, ~135 = deeply bent). */
  angle: number | null;
  /** Pulses the sensor pod's mint LED while live tracking is active. */
  tracking?: boolean;
  className?: string;
  /** Height utility class for the 3D stage area. */
  heightClass?: string;
}

const DEFAULT_SHOWCASE_ANGLE = 35;
const DEMO_CENTER_ANGLE = 28;
const MIN_ANGLE = 0;
const MAX_ANGLE = 135;

const INITIAL_CAM_POS = new THREE.Vector3(2.85, 1.05, 3.35);
const INITIAL_TARGET = new THREE.Vector3(0, -0.02, -0.08);

const FALLBACK_ROT_X = -10;
const FALLBACK_ROT_Y = 18;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const getCurrentTheme = (): "light" | "dark" =>
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Rounded pill/stadium 2D shape for beveled hardware extrusions. */
function createRoundedRectShape(width: number, height: number, radius: number) {
  const s = new THREE.Shape();
  const hw = width / 2;
  const hh = height / 2;
  const r = Math.min(radius, hw, hh);
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

/** Procedural neoprene micro-knit color & bump textures. */
function createNeopreneTextures() {
  const size = 256;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext("2d");

  const bumpCanvas = document.createElement("canvas");
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext("2d");

  if (cCtx && bCtx) {
    cCtx.fillStyle = "#262c2b";
    cCtx.fillRect(0, 0, size, size);

    bCtx.fillStyle = "#808080";
    bCtx.fillRect(0, 0, size, size);

    // Fine staggered fabric knit weave
    for (let y = 0; y < size; y += 4) {
      const offset = (y / 4) % 2 === 0 ? 0 : 2;
      for (let x = offset; x < size; x += 4) {
        const noise = ((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1 + 1) % 1;
        const cVal = Math.round(35 + noise * 11);
        cCtx.fillStyle = `rgb(${cVal}, ${cVal + 5}, ${cVal + 4})`;
        cCtx.fillRect(x, y, 2, 3);

        const bVal = Math.round(115 + noise * 50);
        bCtx.fillStyle = `rgb(${bVal}, ${bVal}, ${bVal})`;
        bCtx.fillRect(x, y, 2, 3);
      }
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(6, 4);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(6, 4);

  return { colorMap, bumpMap };
}

/** Breathable perforated neoprene band texture (color + alpha). */
function createPerforationTexture() {
  const width = 512;
  const height = 128;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.clearRect(0, 0, width, height);
    const cols = 42;
    const rows = 5;
    const dx = width / cols;
    const dy = height / (rows + 1);
    for (let r = 1; r <= rows; r++) {
      const y = r * dy;
      const fade = Math.sin((r / (rows + 1)) * Math.PI);
      const xShift = r % 2 === 0 ? dx * 0.5 : 0;
      for (let c = 0; c < cols; c++) {
        const x = (c * dx + xShift) % width;
        // Soft subtle micro-dot centered on the front hemisphere
        const radius = 2.0 + fade * 1.1;
        ctx.fillStyle = `rgba(10, 14, 13, ${0.42 + fade * 0.42})`;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  return texture;
}

/** Thin graphite flex-ribbon PCB strip texture with subtle etched circuit traces. */
function createFlexRibbonTexture() {
  const width = 128;
  const height = 512;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    ctx.fillStyle = "#2f3736";
    ctx.fillRect(0, 0, width, height);

    // Subtle matte edge borders
    ctx.fillStyle = "#222928";
    ctx.fillRect(0, 0, 10, height);
    ctx.fillRect(width - 10, 0, 10, height);

    // Delicate silver-teal circuit traces running vertically
    ctx.strokeStyle = "rgba(130, 178, 166, 0.36)";
    ctx.lineWidth = 3;
    const lines = [36, 54, 74, 92];
    lines.forEach((lx, idx) => {
      ctx.beginPath();
      ctx.moveTo(lx, 18);
      if (idx === 1) {
        ctx.lineTo(lx, 170);
        ctx.lineTo(lx - 8, 195);
        ctx.lineTo(lx - 8, height - 24);
      } else if (idx === 2) {
        ctx.lineTo(lx, 260);
        ctx.lineTo(lx + 8, 285);
        ctx.lineTo(lx + 8, height - 24);
      } else {
        ctx.lineTo(lx, height - 24);
      }
      ctx.stroke();

      // Tiny via pads
      ctx.fillStyle = "rgba(169, 239, 213, 0.38)";
      ctx.beginPath();
      ctx.arc(lx, 62 + idx * 96, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Soft radial studio contact shadow beneath the brace. */
function createContactShadowTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.04,
      size / 2,
      size / 2,
      size * 0.5,
    );
    grad.addColorStop(0, "rgba(0, 0, 0, 0.42)");
    grad.addColorStop(0.45, "rgba(0, 0, 0, 0.2)");
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  return new THREE.CanvasTexture(canvas);
}

/** Soft additive radial glow sprite for the pulsing mint LED dot. */
function createLedGlowTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2,
    );
    grad.addColorStop(0, "rgba(210, 255, 238, 1)");
    grad.addColorStop(0.25, "rgba(169, 239, 213, 0.85)");
    grad.addColorStop(0.6, "rgba(65, 196, 154, 0.28)");
    grad.addColorStop(1, "rgba(65, 196, 154, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  return new THREE.CanvasTexture(canvas);
}

/** Build a thick-walled hollow contoured sleeve using LatheGeometry so inner linings are solid from every angle. */
function createHollowSleeveGeometry(
  profileFn: (t: number) => { y: number; r: number },
  wallThickness: number,
  segments = 20,
  radialSegments = 56,
) {
  const pts: THREE.Vector2[] = [];

  // Outer profile bottom -> top
  for (let i = 0; i <= segments; i++) {
    const { y, r } = profileFn(i / segments);
    pts.push(new THREE.Vector2(r, y));
  }

  // Softly rounded top cuff lip
  const top = profileFn(1);
  pts.push(new THREE.Vector2(top.r - wallThickness * 0.2, top.y + 0.018));
  pts.push(new THREE.Vector2(top.r - wallThickness * 0.72, top.y + 0.018));
  pts.push(new THREE.Vector2(top.r - wallThickness, top.y - 0.002));

  // Inner profile top -> bottom
  for (let i = segments; i >= 0; i--) {
    const { y, r } = profileFn(i / segments);
    pts.push(new THREE.Vector2(Math.max(0.08, r - wallThickness), y));
  }

  // Softly rounded bottom cuff lip
  const bottom = profileFn(0);
  pts.push(new THREE.Vector2(bottom.r - wallThickness * 0.72, bottom.y - 0.018));
  pts.push(new THREE.Vector2(bottom.r - wallThickness * 0.2, bottom.y - 0.018));
  pts.push(new THREE.Vector2(bottom.r, bottom.y));

  return new THREE.LatheGeometry(pts, radialSegments);
}

/** Build a thin contoured band (strap or perforated mesh ring) hugging the sleeve curve. */
function createSleeveBandGeometry(
  profileFn: (t: number) => { y: number; r: number },
  tStart: number,
  tEnd: number,
  radialOffset: number,
  thickness: number,
  steps = 8,
  radialSegments = 56,
) {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = tStart + (tEnd - tStart) * (i / steps);
    const { y, r } = profileFn(t);
    pts.push(new THREE.Vector2(r + radialOffset + thickness, y));
  }
  for (let i = steps; i >= 0; i--) {
    const t = tStart + (tEnd - tStart) * (i / steps);
    const { y, r } = profileFn(t);
    pts.push(new THREE.Vector2(r + radialOffset, y));
  }
  pts.push(pts[0].clone());
  return new THREE.LatheGeometry(pts, radialSegments);
}

/** Build a contoured flex-ribbon strip curving cleanly along the +X lateral surface of a cuff. */
function createLateralRibbonGeometry(
  profileFn: (t: number) => { y: number; r: number },
  tStart: number,
  tEnd: number,
  scaleX: number,
  offset: number,
  ribbonWidth: number,
  ribbonThickness: number,
  steps = 16,
) {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const hw = ribbonWidth / 2;

  for (let i = 0; i <= steps; i++) {
    const v = i / steps;
    const t = tStart + (tEnd - tStart) * v;
    const { y, r } = profileFn(t);
    const xOuter = r * scaleX + offset + ribbonThickness;
    const xInner = r * scaleX + offset;

    // Slight curve on Z so edges hug the curved ellipse seamlessly
    const zCurve = Math.pow(hw / Math.max(0.35, r), 2) * r * 0.45;

    // Outer face vertices (0: -Z, 1: +Z) and inner skirt (2: -Z, 3: +Z)
    positions.push(xOuter, y, -hw, xOuter, y, hw);
    normals.push(1, 0, -0.1, 1, 0, 0.1);
    uvs.push(0, v, 1, v);

    positions.push(xInner, y, -hw - zCurve * 0.2, xInner, y, hw + zCurve * 0.2);
    normals.push(0.2, 0, -1, 0.2, 0, 1);
    uvs.push(0, v, 1, v);

    if (i < steps) {
      const a = i * 4;
      const b = (i + 1) * 4;
      // Outer strip
      indices.push(a, a + 1, b + 1, a, b + 1, b);
      // Side bevel -Z
      indices.push(a + 2, a, b, a + 2, b, b + 2);
      // Side bevel +Z
      indices.push(a + 1, a + 3, b + 3, a + 1, b + 3, b + 1);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geom.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Build the hero RiHab Arduino sensor pod mounted on the outer lateral hinge. */
function buildSensorPod(materials: {
  slateMetal: THREE.MeshStandardMaterial;
  strapMat: THREE.MeshStandardMaterial;
  podTeal: THREE.MeshStandardMaterial;
  podWhite: THREE.MeshStandardMaterial;
  portDark: THREE.MeshStandardMaterial;
  portPin: THREE.MeshStandardMaterial;
  ledMat: THREE.MeshStandardMaterial;
  ledGlowTexture: THREE.CanvasTexture;
}) {
  const podGroup = new THREE.Group();

  // Backing mounting cradle seated directly over the lateral hinge plate
  const cradleGeom = new RoundedBoxGeometry(0.06, 0.56, 0.36, 4, 0.025);
  const cradle = new THREE.Mesh(cradleGeom, materials.slateMetal);
  cradle.position.x = -0.015;
  podGroup.add(cradle);

  // Orient body so front face looks out toward +X, longer axis along Y (matching real product photo)
  const housing = new THREE.Group();
  housing.position.x = 0.02;
  housing.rotation.y = Math.PI / 2;
  podGroup.add(housing);

  // Deep forest teal body (#2b7767)
  const tealShape = createRoundedRectShape(0.42, 0.63, 0.145);
  const tealGeom = new THREE.ExtrudeGeometry(tealShape, {
    depth: 0.095,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.024,
    bevelSegments: 5,
    curveSegments: 24,
  });
  const tealBody = new THREE.Mesh(tealGeom, materials.podTeal);
  tealBody.position.z = 0;
  housing.add(tealBody);

  // Subtle top & bottom strap-retention clip tabs on the teal shell
  const tabGeom = new RoundedBoxGeometry(0.11, 0.055, 0.065, 3, 0.015);
  const tabOffsets = [
    { x: -0.095, y: 0.325 },
    { x: 0.095, y: 0.325 },
    { x: -0.095, y: -0.325 },
    { x: 0.095, y: -0.325 },
  ];
  tabOffsets.forEach(({ x, y }) => {
    const tab = new THREE.Mesh(tabGeom, materials.podTeal);
    tab.position.set(x, y, 0.05);
    housing.add(tab);
  });

  // Inset matte off-white top shell (#f5f7f6) framed by the teal bezel
  const whiteShape = createRoundedRectShape(0.355, 0.56, 0.118);
  const whiteGeom = new THREE.ExtrudeGeometry(whiteShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 4,
    curveSegments: 24,
  });
  const whiteShell = new THREE.Mesh(whiteGeom, materials.podWhite);
  whiteShell.position.z = 0.112;
  housing.add(whiteShell);

  // Subtle USB-C charging port notch on the lower edge
  const portFrameGeom = new RoundedBoxGeometry(0.098, 0.028, 0.038, 3, 0.01);
  const portFrame = new THREE.Mesh(portFrameGeom, materials.portDark);
  portFrame.position.set(0, -0.322, 0.048);
  housing.add(portFrame);

  const portTongueGeom = new THREE.BoxGeometry(0.058, 0.008, 0.018);
  const portTongue = new THREE.Mesh(portTongueGeom, materials.portPin);
  portTongue.position.set(0, -0.323, 0.05);
  housing.add(portTongue);

  // Soft mint glowing status LED dot (#a9efd5)
  const ledGeom = new THREE.SphereGeometry(0.0155, 16, 16);
  const ledMesh = new THREE.Mesh(ledGeom, materials.ledMat);
  ledMesh.scale.set(1, 1, 0.45);
  ledMesh.position.set(-0.078, -0.09, 0.151);
  housing.add(ledMesh);

  const ledHaloMat = new THREE.SpriteMaterial({
    map: materials.ledGlowTexture,
    color: 0xa9efd5,
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const ledHalo = new THREE.Sprite(ledHaloMat);
  ledHalo.scale.set(0.115, 0.115, 1);
  ledHalo.position.set(-0.078, -0.09, 0.162);
  housing.add(ledHalo);

  // Short matte strap collars entering top & bottom tabs of the pod
  const clipStrapGeom = new RoundedBoxGeometry(0.155, 0.09, 0.045, 2, 0.012);
  const topClipStrap = new THREE.Mesh(clipStrapGeom, materials.strapMat);
  topClipStrap.position.set(0, 0.34, 0.025);
  housing.add(topClipStrap);

  const bottomClipStrap = new THREE.Mesh(clipStrapGeom, materials.strapMat);
  bottomClipStrap.position.set(0, -0.34, 0.025);
  housing.add(bottomClipStrap);

  return { podGroup, ledMat: materials.ledMat, ledHaloMat };
}

/** Build the complete articulated RiHab smart knee brace assembly. */
function buildKneeBraceAssembly() {
  const root = new THREE.Group();

  // Procedural textures
  const neoprene = createNeopreneTextures();
  const perfTexture = createPerforationTexture();
  const ribbonTexture = createFlexRibbonTexture();
  const ledGlowTexture = createLedGlowTexture();

  // Shared materials calibrated for studio realism
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: 0x2a3130,
    map: neoprene.colorMap,
    bumpMap: neoprene.bumpMap,
    bumpScale: 0.012,
    roughness: 0.86,
    metalness: 0.04,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1b201f,
    roughness: 0.82,
    metalness: 0.06,
  });

  const strapMat = new THREE.MeshStandardMaterial({
    color: 0x1f2625,
    bumpMap: neoprene.bumpMap,
    bumpScale: 0.006,
    roughness: 0.78,
    metalness: 0.08,
  });

  const perfBandMat = new THREE.MeshStandardMaterial({
    map: perfTexture,
    transparent: true,
    roughness: 0.9,
    metalness: 0.02,
    depthWrite: false,
  });

  const ribbonMat = new THREE.MeshStandardMaterial({
    map: ribbonTexture,
    roughness: 0.42,
    metalness: 0.25,
  });

  const slateMetal = new THREE.MeshStandardMaterial({
    color: 0x394442,
    roughness: 0.34,
    metalness: 0.78,
  });

  const slateDark = new THREE.MeshStandardMaterial({
    color: 0x232a29,
    roughness: 0.46,
    metalness: 0.55,
  });

  const podTeal = new THREE.MeshStandardMaterial({
    color: 0x2b7767,
    roughness: 0.34,
    metalness: 0.08,
  });

  const podWhite = new THREE.MeshStandardMaterial({
    color: 0xf5f7f6,
    roughness: 0.42,
    metalness: 0.04,
  });

  const portDark = new THREE.MeshStandardMaterial({
    color: 0x111615,
    roughness: 0.55,
    metalness: 0.4,
  });

  const portPin = new THREE.MeshStandardMaterial({
    color: 0x7c8a86,
    roughness: 0.35,
    metalness: 0.85,
  });

  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xcdfce9,
    emissive: new THREE.Color(0xa9efd5),
    emissiveIntensity: 2.2,
    roughness: 0.2,
    metalness: 0.0,
  });

  const innerDarkMat = new THREE.MeshStandardMaterial({
    color: 0x141918,
    roughness: 0.94,
    metalness: 0.02,
  });

  // ---- Thigh cuff group (pivots backward when knee bends) ----
  const thighGroup = new THREE.Group();
  root.add(thighGroup);

  const thighScaleX = 1.03;
  const thighScaleZ = 0.93;
  const thighProfile = (t: number) => ({
    y: 0.14 + t * 1.12,
    r: 0.535 + Math.pow(t, 0.82) * 0.155,
  });

  const thighSleeve = new THREE.Mesh(
    createHollowSleeveGeometry(thighProfile, 0.06, 20, 56),
    sleeveMat,
  );
  thighSleeve.scale.set(thighScaleX, 1, thighScaleZ);
  thighGroup.add(thighSleeve);

  // Dark inner cuff lining shadow collar
  const thighInnerLip = new THREE.Mesh(
    createSleeveBandGeometry(thighProfile, 0.92, 1.0, -0.062, 0.008, 4, 48),
    innerDarkMat,
  );
  thighInnerLip.scale.set(thighScaleX, 1, thighScaleZ);
  thighGroup.add(thighInnerLip);

  // Contoured upper cuff trim ring
  const thighTrim = new THREE.Mesh(
    createSleeveBandGeometry(thighProfile, 0.955, 1.005, 0.001, 0.014, 4, 56),
    trimMat,
  );
  thighTrim.scale.set(thighScaleX, 1, thighScaleZ);
  thighGroup.add(thighTrim);

  // Upper seam band above patella
  const thighSeamBand = new THREE.Mesh(
    createSleeveBandGeometry(thighProfile, 0.02, 0.075, 0.002, 0.008, 3, 56),
    trimMat,
  );
  thighSeamBand.scale.set(thighScaleX, 1, thighScaleZ);
  thighGroup.add(thighSeamBand);

  // Breathable perforated band above knee
  const thighPerf = new THREE.Mesh(
    createSleeveBandGeometry(thighProfile, 0.1, 0.28, 0.003, 0.002, 4, 56),
    perfBandMat,
  );
  thighPerf.scale.set(thighScaleX, 1, thighScaleZ);
  thighGroup.add(thighPerf);

  // Molded subtle contour strap ring wrapping the upper thigh
  const thighStrap = new THREE.Mesh(
    createSleeveBandGeometry(thighProfile, 0.44, 0.56, 0.002, 0.015, 4, 56),
    strapMat,
  );
  thighStrap.scale.set(thighScaleX, 1, thighScaleZ);
  thighGroup.add(thighStrap);

  // Upper flex-ribbon sensor strip hugging outer lateral (+X) surface
  const thighRibbon = new THREE.Mesh(
    createLateralRibbonGeometry(thighProfile, 0.0, 0.89, thighScaleX, 0.005, 0.105, 0.014, 16),
    ribbonMat,
  );
  thighGroup.add(thighRibbon);

  // Anchor tab at top end of thigh flex ribbon
  const topTabPos = thighProfile(0.89);
  const ribbonAnchorGeom = new RoundedBoxGeometry(0.026, 0.095, 0.125, 2, 0.008);
  const topAnchor = new THREE.Mesh(ribbonAnchorGeom, slateDark);
  topAnchor.position.set(topTabPos.r * thighScaleX + 0.012, topTabPos.y, 0);
  topAnchor.rotation.z = -0.14;
  thighGroup.add(topAnchor);

  // Lateral & medial brushed dark-slate upper hinge plates
  const upperArmShape = createRoundedRectShape(0.145, 0.5, 0.072);
  const armGeom = new THREE.ExtrudeGeometry(upperArmShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 3,
  });
  ([-1, 1] as const).forEach((side) => {
    const plate = new THREE.Mesh(armGeom, slateMetal);
    plate.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    plate.position.set(side * 0.555, 0.23, 0);
    plate.rotation.z = side === 1 ? -0.1 : 0.1;
    thighGroup.add(plate);
  });

  // ---- Shin cuff group (pivots backward when knee bends) ----
  const shinGroup = new THREE.Group();
  root.add(shinGroup);

  const shinScaleX = 1.01;
  const shinScaleZ = 0.92;
  const shinProfile = (t: number) => ({
    y: -1.16 + t * 1.02,
    r: 0.425 + Math.pow(t, 0.78) * 0.1,
  });

  const shinSleeve = new THREE.Mesh(
    createHollowSleeveGeometry(shinProfile, 0.056, 20, 56),
    sleeveMat,
  );
  shinSleeve.scale.set(shinScaleX, 1, shinScaleZ);
  shinGroup.add(shinSleeve);

  // Dark inner lining shadow band at bottom opening
  const shinInnerLip = new THREE.Mesh(
    createSleeveBandGeometry(shinProfile, 0.0, 0.09, -0.058, 0.008, 4, 48),
    innerDarkMat,
  );
  shinInnerLip.scale.set(shinScaleX, 1, shinScaleZ);
  shinGroup.add(shinInnerLip);

  // Contoured bottom cuff trim ring
  const shinTrim = new THREE.Mesh(
    createSleeveBandGeometry(shinProfile, -0.005, 0.048, 0.001, 0.014, 4, 56),
    trimMat,
  );
  shinTrim.scale.set(shinScaleX, 1, shinScaleZ);
  shinGroup.add(shinTrim);

  // Lower seam band beneath patella
  const shinSeamBand = new THREE.Mesh(
    createSleeveBandGeometry(shinProfile, 0.92, 0.975, 0.002, 0.008, 3, 56),
    trimMat,
  );
  shinSeamBand.scale.set(shinScaleX, 1, shinScaleZ);
  shinGroup.add(shinSeamBand);

  // Breathable perforated band below knee
  const shinPerf = new THREE.Mesh(
    createSleeveBandGeometry(shinProfile, 0.71, 0.89, 0.003, 0.002, 4, 56),
    perfBandMat,
  );
  shinPerf.scale.set(shinScaleX, 1, shinScaleZ);
  shinGroup.add(shinPerf);

  // Lower calf retention strap band
  const shinStrap = new THREE.Mesh(
    createSleeveBandGeometry(shinProfile, 0.34, 0.46, 0.002, 0.015, 4, 56),
    strapMat,
  );
  shinStrap.scale.set(shinScaleX, 1, shinScaleZ);
  shinGroup.add(shinStrap);

  // Lower flex-ribbon sensor strip hugging outer lateral (+X) surface
  const shinRibbon = new THREE.Mesh(
    createLateralRibbonGeometry(shinProfile, 0.11, 1.0, shinScaleX, 0.005, 0.105, 0.014, 16),
    ribbonMat,
  );
  shinGroup.add(shinRibbon);

  // Anchor tab at bottom end of shin flex ribbon
  const botTabPos = shinProfile(0.11);
  const botAnchor = new THREE.Mesh(ribbonAnchorGeom, slateDark);
  botAnchor.position.set(botTabPos.r * shinScaleX + 0.012, botTabPos.y, 0);
  botAnchor.rotation.z = 0.095;
  shinGroup.add(botAnchor);

  // Lateral & medial brushed dark-slate lower hinge plates
  const lowerArmShape = createRoundedRectShape(0.145, 0.47, 0.072);
  const lowerArmGeom = new THREE.ExtrudeGeometry(lowerArmShape, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 3,
  });
  ([-1, 1] as const).forEach((side) => {
    const plate = new THREE.Mesh(lowerArmGeom, slateMetal);
    plate.rotation.y = side === 1 ? Math.PI / 2 : -Math.PI / 2;
    plate.position.set(side * 0.542, -0.21, 0);
    plate.rotation.z = side === 1 ? 0.075 : -0.075;
    shinGroup.add(plate);
  });

  // ---- Central articulated knee core (stays centered on pivot axis) ----
  const coreGroup = new THREE.Group();
  root.add(coreGroup);

  // Articulating neoprene bridge sphere/bellows preventing any gap at deep flexion
  const bellowsGeom = new THREE.SphereGeometry(0.515, 42, 30);
  const bellows = new THREE.Mesh(bellowsGeom, trimMat);
  bellows.scale.set(1.04, 0.72, 0.94);
  coreGroup.add(bellows);

  // Molded front patella dome cushion (+Z)
  const patellaGeom = new THREE.SphereGeometry(0.32, 36, 26);
  const patella = new THREE.Mesh(patellaGeom, sleeveMat);
  patella.scale.set(1.08, 1.18, 0.52);
  patella.position.set(0, 0.02, 0.39);
  coreGroup.add(patella);

  // Raised perimeter collar stitching ring around the patella cup
  const patellaRingGeom = new THREE.TorusGeometry(0.315, 0.022, 16, 48);
  const patellaRing = new THREE.Mesh(patellaRingGeom, trimMat);
  patellaRing.scale.set(1.06, 1.16, 0.9);
  patellaRing.position.set(0, 0.02, 0.43);
  coreGroup.add(patellaRing);

  // Symmetrical brushed dark-slate pivot bosses & cap fasteners on both sides
  const bossGeom = new THREE.CylinderGeometry(0.155, 0.165, 0.055, 40);
  const rimGeom = new THREE.TorusGeometry(0.145, 0.014, 12, 40);
  const capGeom = new THREE.CylinderGeometry(0.068, 0.072, 0.068, 6);

  ([-1, 1] as const).forEach((side) => {
    const boss = new THREE.Mesh(bossGeom, slateMetal);
    boss.rotation.z = Math.PI / 2;
    boss.position.set(side * 0.56, 0, 0);
    coreGroup.add(boss);

    const rim = new THREE.Mesh(rimGeom, slateDark);
    rim.rotation.y = Math.PI / 2;
    rim.position.set(side * 0.585, 0, 0);
    coreGroup.add(rim);

    // Recessed brushed pivot cap fastener visible on the medial (-X) side
    if (side === -1) {
      const cap = new THREE.Mesh(capGeom, portPin);
      cap.rotation.z = Math.PI / 2;
      cap.position.set(side * 0.588, 0, 0);
      coreGroup.add(cap);
    }
  });

  // Side stabilization strap arching over top/bottom of hinge pivot
  const bridgeStrapTop = new THREE.Mesh(
    new THREE.TorusGeometry(0.555, 0.032, 12, 44, Math.PI * 0.85),
    strapMat,
  );
  bridgeStrapTop.rotation.x = Math.PI / 2 + 0.36;
  bridgeStrapTop.rotation.z = -Math.PI * 0.425;
  bridgeStrapTop.scale.set(1.04, 0.94, 1.55);
  bridgeStrapTop.position.set(0, 0.25, 0);
  coreGroup.add(bridgeStrapTop);

  // Hero Arduino sensor pod mounted cleanly on the outer lateral hinge (+X)
  const { podGroup, ledMat: podLedMat, ledHaloMat } = buildSensorPod({
    slateMetal,
    strapMat,
    podTeal,
    podWhite,
    portDark,
    portPin,
    ledMat,
    ledGlowTexture,
  });
  podGroup.position.set(0.6, 0, 0);
  coreGroup.add(podGroup);

  return { root, thighGroup, shinGroup, podLedMat, ledHaloMat };
}

/** Dispose all GPU resources inside a Three.js object subtree cleanly. */
function disposeSceneGraph(object: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  object.traverse((child) => {
    const mesh = child as THREE.Mesh & THREE.Sprite;
    if (mesh.geometry) {
      geometries.add(mesh.geometry);
    }
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((mat) => {
        materials.add(mat);
        const std = mat as THREE.MeshStandardMaterial & THREE.SpriteMaterial;
        if (std.map) textures.add(std.map);
        if (std.bumpMap) textures.add(std.bumpMap);
        if (std.normalMap) textures.add(std.normalMap);
        if (std.roughnessMap) textures.add(std.roughnessMap);
        if (std.emissiveMap) textures.add(std.emissiveMap);
      });
    }
  });

  geometries.forEach((g) => g.dispose());
  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
}

/** Interactive CSS 3D perspective fallback card when WebGL is unavailable. */
function FallbackBraceViewer({
  displayAngle,
  rotX,
  rotY,
  onChangeRotation,
}: {
  displayAngle: number;
  rotX: number;
  rotY: number;
  onChangeRotation: (nextX: number, nextY: number) => void;
}) {
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    baseRotX: number;
    baseRotY: number;
  } | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseRotX: rotX,
      baseRotY: rotY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || !drag.active || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    onChangeRotation(
      clamp(drag.baseRotX - dy * 0.35, -32, 32),
      clamp(drag.baseRotY + dx * 0.45, -52, 52),
    );
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  return (
    <div
      role="img"
      aria-label={`Interactive RiHab smart knee brace preview at ${Math.round(displayAngle)} degrees`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      className="flex size-full cursor-grab items-center justify-center p-5 select-none touch-none active:cursor-grabbing"
      style={{ perspective: "920px" }}
    >
      <div
        className="relative max-h-full w-full max-w-[360px] overflow-hidden rounded-2xl border border-line bg-surface shadow-card transition-transform duration-150 ease-out"
        style={{
          transform: `rotateX(${rotX}deg) rotateY(${rotY}deg) rotateZ(${((displayAngle - 35) * 0.04).toFixed(2)}deg)`,
          transformStyle: "preserve-3d",
        }}
      >
        <img
          src="/rihab-brace.jpg"
          alt="RiHab Arduino-powered smart knee brace"
          draggable={false}
          className="aspect-[4/3] w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle at ${50 + rotY * 0.6}% ${45 - rotX * 0.8}%, rgb(255 255 255 / 0.16), transparent 62%)`,
          }}
        />
      </div>
    </div>
  );
}

export default function Brace3DViewer({
  angle,
  tracking = false,
  className = "",
  heightClass = "h-[280px] sm:h-[320px]",
}: Brace3DViewerProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const angleReadoutRef = useRef<HTMLSpanElement | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  const [liveBend, setLiveBend] = useState(true);
  const [webglFailed, setWebglFailed] = useState(false);
  const [fallbackRot, setFallbackRot] = useState({ x: FALLBACK_ROT_X, y: FALLBACK_ROT_Y });

  // Mirror latest reactive props/state into refs so the WebGL loop never rebuilds on angle ticks.
  const angleRef = useRef<number | null>(angle);
  const trackingRef = useRef(tracking);
  const liveBendRef = useRef(liveBend);

  useEffect(() => {
    angleRef.current = angle;
  }, [angle]);

  useEffect(() => {
    trackingRef.current = tracking;
  }, [tracking]);

  useEffect(() => {
    liveBendRef.current = liveBend;
  }, [liveBend]);

  const initialDisplayAngle = !liveBend
    ? DEFAULT_SHOWCASE_ANGLE
    : angle != null && Number.isFinite(angle)
      ? Math.round(clamp(angle, MIN_ANGLE, MAX_ANGLE))
      : DEMO_CENTER_ANGLE;

  const handleResetView = () => {
    if (webglFailed) {
      setFallbackRot({ x: FALLBACK_ROT_X, y: FALLBACK_ROT_Y });
      return;
    }
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    camera.position.copy(INITIAL_CAM_POS);
    controls.target.copy(INITIAL_TARGET);
    controls.update();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container || webglFailed) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.domElement.className = "block size-full outline-none";
    renderer.domElement.setAttribute("role", "img");
    renderer.domElement.setAttribute(
      "aria-label",
      "Interactive 3D model of the RiHab smart knee brace. Drag to rotate and scroll to zoom.",
    );

    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    renderer.domElement.addEventListener("webglcontextlost", onContextLost);

    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    camera.position.copy(INITIAL_CAM_POS);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(INITIAL_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 2.65;
    controls.maxDistance = 6.9;
    controls.minPolarAngle = 0.18;
    controls.maxPolarAngle = Math.PI - 0.18;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduceMotion = motionQuery.matches;
    let userDragging = false;
    controls.autoRotate = !reduceMotion;
    controls.autoRotateSpeed = 0.65;

    const onControlStart = () => {
      userDragging = true;
      controls.autoRotate = false;
      if (resetTimerRef.current != null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
    };
    const onControlEnd = () => {
      userDragging = false;
      if (!reduceMotion) {
        resetTimerRef.current = window.setTimeout(() => {
          if (!userDragging && !reduceMotion) {
            controls.autoRotate = true;
          }
        }, 2800);
      }
    };
    controls.addEventListener("start", onControlStart);
    controls.addEventListener("end", onControlEnd);

    const onMotionChange = (e: MediaQueryListEvent) => {
      reduceMotion = e.matches;
      controls.autoRotate = !reduceMotion && !userDragging;
    };
    motionQuery.addEventListener("change", onMotionChange);

    controls.update();
    controlsRef.current = controls;

    // Studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xf6fbf9, 0x2a3331, 1.35);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.25);
    keyLight.position.set(4.5, 5.2, 4.2);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xeef5f2, 0.95);
    fillLight.position.set(-3.8, 1.5, 3.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0x98ebd1, 1.45);
    rimLight.position.set(-3.5, 2.8, -4.4);
    scene.add(rimLight);

    // Subtle soft contact shadow disc beneath the brace
    const shadowTexture = createContactShadowTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    const shadowDisc = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 2.6), shadowMat);
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.set(0, -1.32, -0.08);
    scene.add(shadowDisc);

    // Build articulated knee brace assembly
    const brace = buildKneeBraceAssembly();
    brace.root.position.set(0, 0.04, 0.06);
    scene.add(brace.root);

    // Tune lighting & contact shadow cleanly for light vs dark dashboard themes
    const applyTheme = () => {
      const dark = getCurrentTheme() === "dark";
      if (dark) {
        renderer.toneMappingExposure = 1.24;
        hemiLight.intensity = 1.6;
        hemiLight.color.setHex(0xe8f5f0);
        hemiLight.groundColor.setHex(0x16221e);
        keyLight.intensity = 2.4;
        fillLight.intensity = 1.1;
        rimLight.color.setHex(0x8beed0);
        rimLight.intensity = 2.1;
        shadowMat.opacity = 0.72;
      } else {
        renderer.toneMappingExposure = 1.1;
        hemiLight.intensity = 1.35;
        hemiLight.color.setHex(0xf9fcfa);
        hemiLight.groundColor.setHex(0x3a4442);
        keyLight.intensity = 2.15;
        fillLight.intensity = 0.9;
        rimLight.color.setHex(0x9ee5ce);
        rimLight.intensity = 1.35;
        shadowMat.opacity = 0.42;
      }
    };
    applyTheme();

    const themeObserver = new MutationObserver(applyTheme);
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.max(Math.round(entry.contentRect.width), 1);
      const h = Math.max(Math.round(entry.contentRect.height), 1);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    resizeObserver.observe(container);

    // Animation loop (smooth exponential angle lerp + subtle LED pulse + contact shadow tracking)
    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let currentAngle =
      angleRef.current != null && Number.isFinite(angleRef.current)
        ? clamp(angleRef.current, MIN_ANGLE, MAX_ANGLE)
        : DEMO_CENTER_ANGLE;
    let lastShownAngle = -1;

    const animate = (now: number) => {
      rafId = window.requestAnimationFrame(animate);
      const delta = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      elapsed += delta;

      let targetAngle = DEFAULT_SHOWCASE_ANGLE;
      if (liveBendRef.current) {
        if (angleRef.current != null && Number.isFinite(angleRef.current)) {
          targetAngle = clamp(angleRef.current, MIN_ANGLE, MAX_ANGLE);
        } else if (reduceMotion) {
          targetAngle = DEMO_CENTER_ANGLE;
        } else {
          // Gentle demo breathing flexion around 28°
          targetAngle = DEMO_CENTER_ANGLE + Math.sin(elapsed * 0.85) * 14;
        }
      }

      const lerpAlpha = 1 - Math.exp(-delta * 6.5);
      currentAngle += (targetAngle - currentAngle) * lerpAlpha;

      // Symmetrical split across thigh & shin pivots keeps the joint centered at every flexion angle
      const rad = THREE.MathUtils.degToRad(currentAngle);
      brace.thighGroup.rotation.x = -rad * 0.44;
      brace.shinGroup.rotation.x = rad * 0.56;

      // Keep soft contact shadow grounded cleanly beneath the lowest cuff edge
      const shinLowestY = -1.16 * Math.cos(rad * 0.56) - 0.14;
      shadowDisc.position.y = Math.min(-0.88, shinLowestY);
      shadowDisc.position.z = -0.06 - Math.sin(rad * 0.56) * 0.34;
      shadowDisc.scale.setScalar(0.95 + Math.sin(rad * 0.5) * 0.18);

      // Mint LED pulse while live tracking is active
      if (trackingRef.current && !reduceMotion) {
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 3.6);
        brace.podLedMat.emissiveIntensity = 1.45 + pulse * 1.9;
        brace.ledHaloMat.opacity = 0.42 + pulse * 0.5;
      } else if (trackingRef.current) {
        brace.podLedMat.emissiveIntensity = 2.4;
        brace.ledHaloMat.opacity = 0.72;
      } else {
        brace.podLedMat.emissiveIntensity = 0.95;
        brace.ledHaloMat.opacity = 0.32;
      }

      // Sync readout text directly via DOM ref to avoid 60fps React re-renders
      const rounded = Math.round(currentAngle);
      if (rounded !== lastShownAngle && angleReadoutRef.current) {
        lastShownAngle = rounded;
        angleReadoutRef.current.textContent = `${rounded}°`;
      }

      controls.update();
      renderer.render(scene, camera);
    };

    rafId = window.requestAnimationFrame(animate);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (resetTimerRef.current != null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      motionQuery.removeEventListener("change", onMotionChange);
      controls.removeEventListener("start", onControlStart);
      controls.removeEventListener("end", onControlEnd);
      renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
      themeObserver.disconnect();
      resizeObserver.disconnect();
      controls.dispose();
      disposeSceneGraph(scene);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, [webglFailed]);

  return (
    <article
      className={`flex flex-col rounded-2xl border border-edge bg-surface p-5 shadow-soft transition-shadow hover:shadow-card sm:p-6 ${className}`}
    >
      {/* Header */}
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <svg
              className="size-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 2.8 20 7.4v9.2L12 21.2 4 16.6V7.4L12 2.8Z" />
              <path d="M12 21.2V12m0 0L20 7.4M12 12 4 7.4" />
            </svg>
          </div>
          <div className="min-w-0">
            <h2 className="truncate font-display text-lg font-bold leading-tight text-ink">
              3D knee brace
            </h2>
            <p className="mt-0.5 text-xs font-medium text-muted">
              Drag to rotate
            </p>
          </div>
        </div>

        <span
          className="inline-flex shrink-0 items-center gap-2 rounded-full border border-line bg-canvas px-3 py-1 font-mono text-sm font-bold tabular-nums text-ink"
          aria-live="off"
        >
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${
              tracking
                ? "bg-success glow-live"
                : "bg-brand/45"
            }`}
          />
          <span ref={angleReadoutRef}>{initialDisplayAngle}°</span>
        </span>
      </div>

      {/* Stage */}
      <div
        className={`relative w-full select-none overflow-hidden rounded-xl border border-line/70 bg-canvas ${heightClass}`}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 68% 58% at 50% 48%, color-mix(in srgb, var(--color-brand) 10%, transparent), transparent 72%)",
          }}
        />

        {webglFailed ? (
          <FallbackBraceViewer
            displayAngle={initialDisplayAngle}
            rotX={fallbackRot.x}
            rotY={fallbackRot.y}
            onChangeRotation={(x, y) => setFallbackRot({ x, y })}
          />
        ) : (
          <div
            ref={mountRef}
            className="relative z-10 size-full cursor-grab touch-none active:cursor-grabbing"
          />
        )}
      </div>

      {/* Minimal footer controls */}
      <div className="mt-3.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={handleResetView}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted transition hover:border-brand/40 hover:text-ink"
        >
          <svg
            className="size-3.5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          Reset view
        </button>

        <button
          type="button"
          aria-pressed={liveBend}
          onClick={() => setLiveBend((prev) => !prev)}
          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
            liveBend
              ? "border-brand/30 bg-brand-soft text-brand hover:border-brand/50"
              : "border-line bg-surface text-muted hover:border-brand/30 hover:text-ink"
          }`}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full transition ${
              liveBend ? "bg-brand" : "bg-muted/50"
            }`}
          />
          Live bend
        </button>
      </div>
    </article>
  );
}
