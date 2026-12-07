import * as THREE from 'three';
import type { AircraftVariant } from '../types/airport';
import type { TextureBundle } from '../scene/textures';

export interface AircraftRig {
  id: string;
  variant: AircraftVariant;
  root: THREE.Group;
  fuselageLength: number;
  wingspan: number;
  noseWheelZ: number;
  noseGearPivot: THREE.Group;
  aftHoldLocalPos: THREE.Vector3;
  wingtipRightLocalPos: THREE.Vector3;
  acbTopMesh: THREE.Mesh;
  acbBottomMesh: THREE.Mesh;
  acbMat: THREE.MeshStandardMaterial;
  acbLight: THREE.PointLight;
  taxiLightBulb: THREE.Mesh;
  taxiLightMat: THREE.MeshStandardMaterial;
  tailFloodMat: THREE.MeshStandardMaterial;
  engineWarningCones: THREE.Mesh[];
  engineConeMat: THREE.MeshBasicMaterial;
  fanSpinners: THREE.Group[];
  chockGroup: THREE.Group;
  gpuPlugPoint: THREE.Vector3;
  hitMeshes: THREE.Object3D[];
}

interface BuildAircraftOptions {
  id: string;
  variant: AircraftVariant;
  textures: TextureBundle;
  castShadow: boolean;
  includePointLight: boolean;
}

/**
 * Builds a grounded composite Airbus A320neo (37.6m) or A321neo (44.5m)
 * Local coordinate convention:
 * - Nose points along -Z
 * - Tail points along +Z
 * - Starboard (Right) wing along +X, Port (Left) wing along -X
 * - Ground plane is y = 0
 */
export function buildAirbusAircraft(opts: BuildAircraftOptions): AircraftRig {
  const { id, variant, textures, castShadow, includePointLight } = opts;
  const is321 = variant === 'A321';

  const root = new THREE.Group();
  root.name = `aircraft_${id}`;

  const fuselageLength = is321 ? 44.5 : 37.6;
  const fuselageRadius = 1.98;
  const fuselageCenterY = 3.25;
  const noseOffsetZ = is321 ? -2.8 : -0.4;
  const centerZ = noseOffsetZ + fuselageLength * 0.42;

  const hitMeshes: THREE.Object3D[] = [];
  const registerHit = (obj: THREE.Object3D, assetId: string) => {
    obj.userData.assetId = assetId;
    hitMeshes.push(obj);
  };

  const hullMat = new THREE.MeshStandardMaterial({
    color: '#f4f6f9',
    roughness: 0.28,
    metalness: 0.14,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: is321 ? '#7c172c' : '#0f3f82',
    roughness: 0.34,
    metalness: 0.2,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: '#dce2ea',
    roughness: 0.36,
    metalness: 0.22,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#252a33',
    roughness: 0.48,
    metalness: 0.68,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#181a1f',
    roughness: 0.88,
    metalness: 0.06,
  });
  const cockpitGlassMat = new THREE.MeshStandardMaterial({
    color: '#0e1726',
    roughness: 0.1,
    metalness: 0.82,
    emissive: '#1e3a5f',
    emissiveIntensity: 0.25,
  });
  const cabinWindowMat = new THREE.MeshStandardMaterial({
    color: '#121c2d',
    roughness: 0.14,
    metalness: 0.72,
    emissive: '#ffd599',
    emissiveIntensity: 0.18,
  });

  // Soft Ground Contact Shadow Plane
  const shadowPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(40, fuselageLength + 8),
    new THREE.MeshBasicMaterial({
      map: textures.radialShadow,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0, 0.03, centerZ);
  root.add(shadowPlane);

  // 1. Main Cylindrical Fuselage Tube
  const cylLen = is321 ? 30.2 : 23.6;
  const cylGeo = new THREE.CylinderGeometry(fuselageRadius, fuselageRadius, cylLen, 28);
  cylGeo.rotateX(Math.PI / 2);
  const fuselageCyl = new THREE.Mesh(cylGeo, hullMat);
  fuselageCyl.position.set(0, fuselageCenterY, centerZ);
  fuselageCyl.castShadow = castShadow;
  fuselageCyl.receiveShadow = true;
  root.add(fuselageCyl);
  registerHit(fuselageCyl, `${id}:aircraft`);

  // Lower Belly Fairing / Livery Band
  const bellyGeo = new THREE.CylinderGeometry(
    fuselageRadius + 0.025,
    fuselageRadius + 0.025,
    cylLen * 0.84,
    24,
    1,
    false,
    Math.PI * 0.62,
    Math.PI * 0.76
  );
  bellyGeo.rotateX(Math.PI / 2);
  const bellyFairing = new THREE.Mesh(bellyGeo, bellyMat);
  bellyFairing.position.set(0, fuselageCenterY - 0.04, centerZ + 0.3);
  root.add(bellyFairing);

  // 2. Nose Cone
  const noseZ = centerZ - cylLen / 2;
  const noseGeo = new THREE.SphereGeometry(fuselageRadius, 24, 18, 0, Math.PI * 2, 0, Math.PI / 2);
  noseGeo.rotateX(-Math.PI / 2);
  noseGeo.scale(1, 0.94, 2.55);
  const noseCone = new THREE.Mesh(noseGeo, hullMat);
  noseCone.position.set(0, fuselageCenterY - 0.08, noseZ + 0.05);
  noseCone.castShadow = castShadow;
  root.add(noseCone);
  registerHit(noseCone, `${id}:aircraft`);

  const radome = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), darkMetalMat);
  radome.scale.set(1, 0.9, 1.55);
  radome.position.set(0, fuselageCenterY - 0.25, noseZ - 4.55);
  root.add(radome);

  const visorGroup = new THREE.Group();
  visorGroup.position.set(0, fuselageCenterY + 0.68, noseZ - 2.35);
  for (let side = -1; side <= 1; side += 2) {
    const frontPane = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.52, 0.08), cockpitGlassMat);
    frontPane.position.set(side * 0.34, 0.04, -0.22);
    frontPane.rotation.y = side * -0.34;
    frontPane.rotation.x = 0.36;
    visorGroup.add(frontPane);

    const sidePane = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.48, 0.74), cockpitGlassMat);
    sidePane.position.set(side * 0.78, 0.02, 0.25);
    sidePane.rotation.y = side * -0.18;
    visorGroup.add(sidePane);
  }
  root.add(visorGroup);

  // 3. Tapered Tailcone & APU Exhaust
  const tailJoinZ = centerZ + cylLen / 2;
  const tailLen = 9.4;
  const tailGeo = new THREE.CylinderGeometry(0.44, fuselageRadius, tailLen, 24);
  tailGeo.rotateX(Math.PI / 2);
  const tailCone = new THREE.Mesh(tailGeo, hullMat);
  tailCone.position.set(0, fuselageCenterY + 0.32, tailJoinZ + tailLen / 2 - 0.2);
  tailCone.castShadow = castShadow;
  root.add(tailCone);
  registerHit(tailCone, `${id}:aircraft`);

  const apuExhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.75, 16), darkMetalMat);
  apuExhaust.rotation.x = Math.PI / 2;
  apuExhaust.position.set(0, fuselageCenterY + 0.52, tailJoinZ + tailLen);
  root.add(apuExhaust);

  // Cabin Window Strips & Doors
  const windowStripLen = cylLen - 2.4;
  for (let side = -1; side <= 1; side += 2) {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.36, windowStripLen),
      cabinWindowMat
    );
    strip.position.set(side * (fuselageRadius - 0.02), fuselageCenterY + 0.42, centerZ);
    root.add(strip);

    const doorOffsets = is321
      ? [-cylLen * 0.44, -cylLen * 0.14, cylLen * 0.16, cylLen * 0.44]
      : [-cylLen * 0.44, cylLen * 0.43];
    for (const dz of doorOffsets) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.75, 0.88), darkMetalMat);
      door.position.set(side * (fuselageRadius - 0.02), fuselageCenterY + 0.06, centerZ + dz);
      root.add(door);
    }
  }

  // 4. Swept Wings + Sharklets
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -3.2);
  wingShape.lineTo(16.9, 3.6);
  wingShape.lineTo(16.9, 5.2);
  wingShape.lineTo(0, 2.8);
  wingShape.closePath();

  const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.09,
    bevelSegments: 2,
  });
  wingGeo.rotateX(Math.PI / 2);

  const wingCenterZ = centerZ - 0.8;
  for (let side = -1; side <= 1; side += 2) {
    const wing = new THREE.Mesh(wingGeo, wingMat);
    wing.scale.set(side, 1, 1);
    wing.rotation.z = side * 0.085;
    wing.position.set(side * 1.15, fuselageCenterY - 0.92, wingCenterZ);
    wing.castShadow = castShadow;
    wing.receiveShadow = true;
    root.add(wing);
    registerHit(wing, `${id}:aircraft`);

    const sharklet = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.15, 1.35), bellyMat);
    sharklet.position.set(side * 17.85, fuselageCenterY + 1.48, wingCenterZ + 4.4);
    sharklet.rotation.z = side * -0.22;
    sharklet.rotation.x = 0.25;
    sharklet.castShadow = castShadow;
    root.add(sharklet);

    const navColor = side < 0 ? '#ef4444' : '#22c55e';
    const navBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 10),
      new THREE.MeshStandardMaterial({
        color: navColor,
        emissive: navColor,
        emissiveIntensity: 2.6,
        roughness: 0.2,
      })
    );
    navBulb.position.set(side * 17.92, fuselageCenterY + 0.65, wingCenterZ + 3.9);
    root.add(navBulb);
  }

  const tailNav = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 10, 10),
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#f8fafc',
      emissiveIntensity: 2.4,
    })
  );
  tailNav.position.set(0, fuselageCenterY + 0.62, tailJoinZ + tailLen + 0.22);
  root.add(tailNav);

  // 5. Horizontal & Vertical Stabilizers + Illuminated Tail Logo
  const hStabShape = new THREE.Shape();
  hStabShape.moveTo(0, -1.6);
  hStabShape.lineTo(6.1, 1.4);
  hStabShape.lineTo(6.1, 2.5);
  hStabShape.lineTo(0, 1.1);
  hStabShape.closePath();

  const hStabGeo = new THREE.ExtrudeGeometry(hStabShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.05,
  });
  hStabGeo.rotateX(Math.PI / 2);

  for (let side = -1; side <= 1; side += 2) {
    const hStab = new THREE.Mesh(hStabGeo, wingMat);
    hStab.scale.set(side, 1, 1);
    hStab.position.set(side * 0.45, fuselageCenterY + 0.72, tailJoinZ + tailLen - 3.2);
    hStab.castShadow = castShadow;
    root.add(hStab);
  }

  const vStabShape = new THREE.Shape();
  vStabShape.moveTo(0, 0);
  vStabShape.lineTo(4.6, 5.95);
  vStabShape.lineTo(6.8, 5.95);
  vStabShape.lineTo(5.6, 0);
  vStabShape.closePath();

  const vStabGeo = new THREE.ExtrudeGeometry(vStabShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
  });
  vStabGeo.rotateY(-Math.PI / 2);
  const vStab = new THREE.Mesh(vStabGeo, bellyMat);
  vStab.position.set(0.17, fuselageCenterY + 1.0, tailJoinZ + tailLen - 6.6);
  vStab.castShadow = castShadow;
  root.add(vStab);
  registerHit(vStab, `${id}:aircraft`);

  const tailFloodMat = new THREE.MeshStandardMaterial({
    map: is321 ? textures.tailLogoA321 : textures.tailLogoA320,
    roughness: 0.32,
    metalness: 0.12,
    emissive: '#ffffff',
    emissiveMap: is321 ? textures.tailLogoA321 : textures.tailLogoA320,
    emissiveIntensity: 0.08,
  });
  for (let side = -1; side <= 1; side += 2) {
    const logoPanel = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.6), tailFloodMat);
    logoPanel.position.set(side * 0.26, fuselageCenterY + 3.9, tailJoinZ + tailLen - 2.3);
    logoPanel.rotation.y = side * (Math.PI / 2);
    root.add(logoPanel);
  }

  // 6. Dual High-Bypass Turbofan Engines
  const fanSpinners: THREE.Group[] = [];
  const engineWarningCones: THREE.Mesh[] = [];
  const engineConeMat = new THREE.MeshBasicMaterial({
    color: '#ef4444',
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const engineZ = wingCenterZ - 0.85;
  for (let side = -1; side <= 1; side += 2) {
    const engineGroup = new THREE.Group();
    engineGroup.position.set(side * 6.35, fuselageCenterY - 1.72, engineZ);

    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.95, 2.8), wingMat);
    pylon.position.set(0, 0.92, 0.6);
    engineGroup.add(pylon);

    const cowl = new THREE.Mesh(
      new THREE.CylinderGeometry(1.06, 0.96, 3.35, 24, 1, true),
      hullMat
    );
    cowl.rotation.x = Math.PI / 2;
    cowl.castShadow = castShadow;
    engineGroup.add(cowl);

    const lip = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.11, 12, 24), darkMetalMat);
    lip.position.z = -1.68;
    engineGroup.add(lip);

    const nozzle = new THREE.Mesh(new THREE.ConeGeometry(0.62, 1.45, 20), darkMetalMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.z = 2.05;
    engineGroup.add(nozzle);

    const fanGroup = new THREE.Group();
    fanGroup.position.z = -1.25;
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.65, 16), darkMetalMat);
    spinner.rotation.x = -Math.PI / 2;
    fanGroup.add(spinner);

    for (let b = 0; b < 12; b++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.88, 0.04), darkMetalMat);
      const angle = (b / 12) * Math.PI * 2;
      blade.position.set(Math.cos(angle) * 0.5, Math.sin(angle) * 0.5, 0);
      blade.rotation.z = angle + Math.PI / 2;
      blade.rotation.y = 0.35;
      fanGroup.add(blade);
    }
    engineGroup.add(fanGroup);
    fanSpinners.push(fanGroup);

    const hazardCone = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 6.2, 20, 1, true),
      engineConeMat
    );
    hazardCone.rotation.x = -Math.PI / 2;
    hazardCone.position.set(0, -0.15, 4.9);
    engineGroup.add(hazardCone);
    engineWarningCones.push(hazardCone);

    root.add(engineGroup);
  }

  // 7. Landing Gear (Steerable Nose Gear Pivot + Port/Starboard Main Gear) & Wheel Chocks
  const noseWheelZ = noseZ - 1.55;
  const mainWheelZ = wingCenterZ + 1.25;
  const chockGroup = new THREE.Group();

  const chockMat = new THREE.MeshStandardMaterial({
    color: '#facc15',
    roughness: 0.45,
    metalness: 0.1,
  });

  // Steerable Nose Gear Pivot centered at (0, 0, noseWheelZ)
  const noseGearPivot = new THREE.Group();
  noseGearPivot.position.set(0, 0, noseWheelZ);

  const noseStrut = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.13, 1.55, 12),
    darkMetalMat
  );
  noseStrut.position.set(0, 0.38 + 1.55 * 0.5 - 0.1, 0);
  noseGearPivot.add(noseStrut);

  const noseAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 10), darkMetalMat);
  noseAxle.rotation.z = Math.PI / 2;
  noseAxle.position.set(0, 0.38, 0);
  noseGearPivot.add(noseAxle);

  for (let w = -1; w <= 1; w += 2) {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 18), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(w * 0.32, 0.38, 0);
    tire.castShadow = castShadow;
    noseGearPivot.add(tire);
  }

  // Nose Taxi / Takeoff Light mounted on Nose Strut
  const taxiLightMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    emissive: '#fef3c7',
    emissiveIntensity: 0.2,
  });
  const taxiLightBulb = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 12), taxiLightMat);
  taxiLightBulb.rotation.x = Math.PI / 2;
  taxiLightBulb.position.set(0, 1.15, -0.18);
  noseGearPivot.add(taxiLightBulb);
  root.add(noseGearPivot);

  // Nose Wheel Chocks (stay aligned at stand nose position)
  for (let dir = -1; dir <= 1; dir += 2) {
    const chock = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.24, 0.3), chockMat);
    chock.position.set(0, 0.12, noseWheelZ + dir * (0.38 + 0.14));
    chock.castShadow = castShadow;
    chockGroup.add(chock);
    registerHit(chock, `${id}:chocks`);
  }

  // Port & Starboard Main Landing Gear
  for (const mx of [-3.75, 3.75]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.8, 12), darkMetalMat);
    strut.position.set(mx, 0.56 + 0.8, mainWheelZ);
    root.add(strut);

    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.95, 10), darkMetalMat);
    axle.rotation.z = Math.PI / 2;
    axle.position.set(mx, 0.56, mainWheelZ);
    root.add(axle);

    for (let w = -1; w <= 1; w += 2) {
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.3, 18), tireMat);
      tire.rotation.z = Math.PI / 2;
      tire.position.set(mx + w * 0.34, 0.56, mainWheelZ);
      tire.castShadow = castShadow;
      root.add(tire);
    }

    for (let dir = -1; dir <= 1; dir += 2) {
      const chock = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.26, 0.32), chockMat);
      chock.position.set(mx, 0.13, mainWheelZ + dir * (0.56 + 0.16));
      chock.castShadow = castShadow;
      chockGroup.add(chock);
      registerHit(chock, `${id}:chocks`);
    }
  }
  root.add(chockGroup);

  const chockHit = new THREE.Mesh(
    new THREE.BoxGeometry(2.8, 1.6, 2.8),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  chockHit.position.set(0, 0.8, noseWheelZ);
  root.add(chockHit);
  registerHit(chockHit, `${id}:chocks`);

  // 8. Anti-Collision Beacons (ACB)
  const acbMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    emissive: '#ff1e1e',
    emissiveIntensity: 0.15,
    roughness: 0.18,
    metalness: 0.15,
  });

  const acbTopMesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 12), acbMat);
  acbTopMesh.position.set(0, fuselageCenterY + fuselageRadius + 0.1, centerZ - 1.2);
  root.add(acbTopMesh);

  const acbBottomMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), acbMat);
  acbBottomMesh.position.set(0, fuselageCenterY - fuselageRadius - 0.08, centerZ + 1.6);
  root.add(acbBottomMesh);

  const acbLight = new THREE.PointLight('#ff2222', 0, 26, 1.8);
  acbLight.position.set(0, fuselageCenterY + fuselageRadius + 0.6, centerZ - 1.2);
  if (includePointLight) {
    root.add(acbLight);
  }

  return {
    id,
    variant,
    root,
    fuselageLength,
    wingspan: 35.8,
    noseWheelZ,
    noseGearPivot,
    aftHoldLocalPos: new THREE.Vector3(fuselageRadius + 0.2, 1.85, centerZ + cylLen * 0.28),
    wingtipRightLocalPos: new THREE.Vector3(17.95, 0.05, wingCenterZ + 4.1),
    acbTopMesh,
    acbBottomMesh,
    acbMat,
    acbLight,
    taxiLightBulb,
    taxiLightMat,
    tailFloodMat,
    engineWarningCones,
    engineConeMat,
    fanSpinners,
    chockGroup,
    gpuPlugPoint: new THREE.Vector3(1.1, 2.05, noseWheelZ - 0.8),
    hitMeshes,
  };
}
