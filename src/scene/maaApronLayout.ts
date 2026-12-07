import * as THREE from 'three';
import type { ApronBaySpec } from '../types/airport';
import type { TextureBundle } from './textures';
import { getOrCreateBayMarkingTexture } from './textures';
import type { FloodlightRig } from '../lighting/AtmosphereController';

export interface MaaApronBuildResult {
  root: THREE.Group;
  apronSurfaceMaterial: THREE.MeshStandardMaterial;
  floodlights: FloodlightRig[];
  taxiBlueMat: THREE.MeshStandardMaterial;
  taxiAmberMat: THREE.MeshStandardMaterial;
  bays: ApronBaySpec[];
  serviceRoadCurve: THREE.CatmullRomCurve3;
  bayHitMeshes: THREE.Object3D[];
}

export const MAA_LAYOUT = {
  TAXI_LANE_H_Z: 0,
  TAXIWAY_B_Z: -114,
  RUNWAY_Z: -196,
  TWY_G_X: -147,
  TWY_D1_X: 96,
  TWY_E_X: 452,
  SOUTH_BAY_Z: 56,
  NORTH_BAY_Z: -56,
  SOUTH_SERVICE_ROAD_Z: 76,
  NORTH_SERVICE_ROAD_Z: -77,
} as const;

export function buildMaaApronEnvironment(
  textures: TextureBundle,
  maxAnisotropy: number,
  isSoftwareGl: boolean
): MaaApronBuildResult {
  const root = new THREE.Group();
  root.name = 'maa_airport_environment';

  const castShadow = !isSoftwareGl;
  const bayHitMeshes: THREE.Object3D[] = [];
  const dummy = new THREE.Object3D();

  // 1. Tropical Airfield Terrain Base
  const grassGeo = new THREE.PlaneGeometry(2600, 1800);
  grassGeo.rotateX(-Math.PI / 2);
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#344233',
    roughness: 0.95,
    metalness: 0.0,
  });
  const grassBase = new THREE.Mesh(grassGeo, grassMat);
  grassBase.position.set(40, -0.06, -40);
  grassBase.receiveShadow = true;
  root.add(grassBase);

  // 2. Shared Apron / Taxiway Concrete-Asphalt Material
  const apronSurfaceMaterial = new THREE.MeshStandardMaterial({
    color: '#a4abb4',
    map: textures.apronAlbedo,
    roughnessMap: textures.apronRoughnessDry,
    bumpMap: textures.apronBump,
    bumpScale: 0.035,
    roughness: 0.86,
    metalness: 0.05,
    envMapIntensity: 0.85,
  });

  // Apron A Concrete Slab (Covers PB 36-19, Taxi Lane H, PB 43-45, PB 46-49, PB 51-57)
  const apronSlab = new THREE.Mesh(new THREE.PlaneGeometry(900, 174), apronSurfaceMaterial);
  apronSlab.rotation.x = -Math.PI / 2;
  apronSlab.position.set(30, 0, 2);
  apronSlab.receiveShadow = true;
  root.add(apronSlab);

  // Parallel Taxiway B Pavement (Z = -114, 30m wide)
  const twyBSlab = new THREE.Mesh(new THREE.PlaneGeometry(1220, 30), apronSurfaceMaterial);
  twyBSlab.rotation.x = -Math.PI / 2;
  twyBSlab.position.set(20, 0.002, MAA_LAYOUT.TAXIWAY_B_Z);
  twyBSlab.receiveShadow = true;
  root.add(twyBSlab);

  // Vertical Connector Taxiways G (X=-147), D1 (X=+96), E (X=+452)
  for (const cx of [MAA_LAYOUT.TWY_G_X, MAA_LAYOUT.TWY_D1_X, MAA_LAYOUT.TWY_E_X]) {
    const conn = new THREE.Mesh(new THREE.PlaneGeometry(26, 128), apronSurfaceMaterial);
    conn.rotation.x = -Math.PI / 2;
    conn.position.set(cx, 0.002, -56);
    conn.receiveShadow = true;
    root.add(conn);
  }

  // Angled Runway Connectors: West Loop (IHP 2), Taxiway F (West), Taxiway M (Center), East Loop
  const buildAngledPavement = (x1: number, z1: number, x2: number, z2: number, width: number) => {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(width, len + 26), apronSurfaceMaterial);
    slab.rotation.x = -Math.PI / 2;
    slab.rotation.z = -angle;
    slab.position.set((x1 + x2) / 2, 0.003, (z1 + z2) / 2);
    slab.receiveShadow = true;
    root.add(slab);
  };

  buildAngledPavement(-555, MAA_LAYOUT.RUNWAY_Z, -430, MAA_LAYOUT.TAXIWAY_B_Z, 30); // West RWY 07 Entry (IHP 2)
  buildAngledPavement(-585, -164, -505, MAA_LAYOUT.RUNWAY_Z, 34); // RWY 07 Turnpad
  buildAngledPavement(-340, MAA_LAYOUT.RUNWAY_Z, -195, MAA_LAYOUT.TAXIWAY_B_Z, 26); // Taxiway F
  buildAngledPavement(20, MAA_LAYOUT.RUNWAY_Z, -40, MAA_LAYOUT.TAXIWAY_B_Z, 26); // Taxiway M
  buildAngledPavement(380, MAA_LAYOUT.RUNWAY_Z, 440, MAA_LAYOUT.TAXIWAY_B_Z, 24); // East High-Speed

  // 3. RWY 07/25 Full Runway Pavement (Z = -196, 46m wide x 1540m long)
  const runwayMat = new THREE.MeshStandardMaterial({
    map: textures.runwayAlbedo,
    roughness: 0.78,
    metalness: 0.06,
    bumpMap: textures.apronBump,
    bumpScale: 0.02,
  });
  const runwayMesh = new THREE.Mesh(new THREE.PlaneGeometry(1540, 46), runwayMat);
  runwayMesh.rotation.x = -Math.PI / 2;
  runwayMesh.position.set(20, 0.006, MAA_LAYOUT.RUNWAY_Z);
  runwayMesh.receiveShadow = true;
  root.add(runwayMesh);

  // 4. Define Chart-Exact Stand Coordinates
  // South Terminal Row: PB 36 (West) -> PB 19 (East), nose facing +Z (South toward T4/T2/T1)
  const bays: ApronBaySpec[] = [];
  for (let bay = 36; bay >= 19; bay--) {
    const idx = 36 - bay;
    const x = -336 + idx * 42;
    const sub =
      bay === 29 || bay === 28 || bay === 27
        ? `PB ${bay}L / ${bay}R`
        : bay >= 31
          ? 'T4 INTL'
          : bay >= 27
            ? 'T2 INTL'
            : 'T1 DOM';
    bays.push({
      bayNumber: bay,
      apronZone: 'apron-south',
      apronName: 'Apron A · South Row',
      x,
      z: MAA_LAYOUT.SOUTH_BAY_Z,
      headingRad: Math.PI, // nose faces +Z (Terminal side)
      maxCode: bay % 2 === 0 ? 'A321' : 'A320',
      hasAerobridge: bay >= 21 && bay <= 30,
      subLabel: sub,
    });
  }

  // West Remote Island (West of Taxiway G): PB 43, 44, 45 (nose facing -Z North)
  [43, 44, 45].forEach((bay, idx) => {
    bays.push({
      bayNumber: bay,
      apronZone: 'apron-west-43',
      apronName: 'Apron A · PB 43–45',
      x: -294 + idx * 48,
      z: MAA_LAYOUT.NORTH_BAY_Z,
      headingRad: 0,
      maxCode: 'A321',
      hasAerobridge: false,
      subLabel: `PB ${bay}L / ${bay}R`,
    });
  });

  // Center Remote Island (Between G and D1): PB 46, 47, 48, 49 (nose facing -Z North)
  [46, 47, 48, 49].forEach((bay, idx) => {
    bays.push({
      bayNumber: bay,
      apronZone: 'apron-mid-46',
      apronName: 'Apron A · PB 46–49',
      x: -92 + idx * 46,
      z: MAA_LAYOUT.NORTH_BAY_Z,
      headingRad: 0,
      maxCode: 'A321',
      hasAerobridge: false,
      subLabel: 'APRON A NORTH',
    });
  });

  // East Remote Island (Between D1 and E): PB 51–57 (nose facing -Z North)
  for (let bay = 51; bay <= 57; bay++) {
    bays.push({
      bayNumber: bay,
      apronZone: 'apron-east-51',
      apronName: 'Apron A · PB 51–57',
      x: 148 + (bay - 51) * 42,
      z: MAA_LAYOUT.NORTH_BAY_Z,
      headingRad: 0,
      maxCode: 'A321',
      hasAerobridge: false,
      subLabel: 'EAST REMOTE',
    });
  }

  // 5. Painted Stand Pads & Lead-In Lines from Apron Taxi Lane H
  const bayDecalGeo = new THREE.PlaneGeometry(38, 44);
  bayDecalGeo.rotateX(-Math.PI / 2);

  const yellowLineMat = new THREE.MeshStandardMaterial({
    color: '#facc15',
    roughness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    depthWrite: false,
  });
  const blackBorderMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.75,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    depthWrite: false,
  });

  for (const bay of bays) {
    const isHero = bay.bayNumber === 24 || bay.bayNumber === 47 || bay.bayNumber === 29;
    const tex = getOrCreateBayMarkingTexture(
      textures,
      bay.bayNumber,
      bay.subLabel,
      maxAnisotropy,
      isHero
    );

    const decalMat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      roughness: 0.72,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
    });

    const decalMesh = new THREE.Mesh(bayDecalGeo, decalMat);
    // Offset +11 along local +Z (tail side) rotated by headingRad
    const offsetZ = Math.cos(bay.headingRad) * 11;
    decalMesh.position.set(bay.x, 0.015, bay.z + offsetZ);
    decalMesh.rotation.y = bay.headingRad;
    decalMesh.receiveShadow = true;
    root.add(decalMesh);

    // Curved Lead-In Yellow Line connecting Apron Taxi Lane H (Z=0) to stand entry
    const entryZ = bay.headingRad === 0 ? bay.z + 33 : bay.z - 33;
    const leadCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bay.x - 16, 0.018, MAA_LAYOUT.TAXI_LANE_H_Z),
      new THREE.Vector3(bay.x - 4, 0.018, entryZ * 0.48),
      new THREE.Vector3(bay.x, 0.018, entryZ),
    ]);
    const leadGeo = new THREE.TubeGeometry(leadCurve, 12, 0.22, 4, false);
    leadGeo.scale(1, 0.05, 1);
    const leadLine = new THREE.Mesh(leadGeo, yellowLineMat);
    root.add(leadLine);

    if (isHero || bay.bayNumber === 46 || bay.bayNumber === 48 || bay.bayNumber === 53) {
      decalMesh.userData.assetId = `bay:${bay.bayNumber}`;
      bayHitMeshes.push(decalMesh);
    }
  }

  // 6. Yellow Taxiway Centerlines (H, B, G, D1, E, F, M) & Chart Hotspot Rings (HS 1, HS 2, HS 3)
  const addTaxiCenterline = (points: THREE.Vector3[]) => {
    const curve = new THREE.CatmullRomCurve3(points);
    const borderGeo = new THREE.TubeGeometry(curve, 24, 0.48, 4, false);
    borderGeo.scale(1, 0.04, 1);
    root.add(new THREE.Mesh(borderGeo, blackBorderMat));

    const innerGeo = new THREE.TubeGeometry(curve, 24, 0.26, 4, false);
    innerGeo.scale(1, 0.06, 1);
    root.add(new THREE.Mesh(innerGeo, yellowLineMat));
  };

  // Apron Taxi Lane H
  addTaxiCenterline([
    new THREE.Vector3(-420, 0.018, MAA_LAYOUT.TAXI_LANE_H_Z),
    new THREE.Vector3(0, 0.018, MAA_LAYOUT.TAXI_LANE_H_Z),
    new THREE.Vector3(465, 0.018, MAA_LAYOUT.TAXI_LANE_H_Z),
  ]);
  // Parallel Taxiway B
  addTaxiCenterline([
    new THREE.Vector3(-490, 0.018, MAA_LAYOUT.TAXIWAY_B_Z),
    new THREE.Vector3(0, 0.018, MAA_LAYOUT.TAXIWAY_B_Z),
    new THREE.Vector3(560, 0.018, MAA_LAYOUT.TAXIWAY_B_Z),
  ]);
  // G, D1, E Connectors
  for (const cx of [MAA_LAYOUT.TWY_G_X, MAA_LAYOUT.TWY_D1_X, MAA_LAYOUT.TWY_E_X]) {
    addTaxiCenterline([
      new THREE.Vector3(cx, 0.018, MAA_LAYOUT.TAXIWAY_B_Z),
      new THREE.Vector3(cx, 0.018, MAA_LAYOUT.TAXI_LANE_H_Z),
    ]);
  }
  // F & M Runway Connectors
  addTaxiCenterline([
    new THREE.Vector3(-340, 0.018, MAA_LAYOUT.RUNWAY_Z),
    new THREE.Vector3(-195, 0.018, MAA_LAYOUT.TAXIWAY_B_Z),
  ]);
  addTaxiCenterline([
    new THREE.Vector3(20, 0.018, MAA_LAYOUT.RUNWAY_Z),
    new THREE.Vector3(-40, 0.018, MAA_LAYOUT.TAXIWAY_B_Z),
  ]);

  // Chart Hotspot Rings (HS 1, HS 2, HS 3) & Runway Hold Stop Bars
  const hotspotMat = new THREE.MeshBasicMaterial({
    color: '#ef4444',
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const hsCoords: Array<[number, number, number]> = [
    [MAA_LAYOUT.TWY_G_X, MAA_LAYOUT.TAXIWAY_B_Z, 26], // HS 1
    [-12, -152, 28], // HS 2
    [445, MAA_LAYOUT.TAXIWAY_B_Z, 26], // HS 3
  ];
  for (const [hx, hz, rad] of hsCoords) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(rad - 0.8, rad, 48), hotspotMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(hx, 0.025, hz);
    root.add(ring);
  }

  // Runway Hold Bars (F & M)
  for (const [bx, bz, rot] of [
    [-295, -170, -0.52],
    [2, -170, 0.35],
  ]) {
    const holdBar = new THREE.Mesh(new THREE.PlaneGeometry(24, 1.4), yellowLineMat);
    holdBar.rotation.x = -Math.PI / 2;
    holdBar.rotation.z = rot;
    holdBar.position.set(bx, 0.024, bz);
    root.add(holdBar);
  }

  // 7. Painted Airside Service Roads (Strictly Outside Wings & Nose Stop Bars!)
  const roadAsphaltMat = new THREE.MeshStandardMaterial({
    color: '#252a32',
    roughness: 0.82,
    metalness: 0.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const whiteEdgeMat = new THREE.MeshStandardMaterial({
    color: '#e2e8f0',
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });

  const addPaintedRoadStrip = (x: number, z: number, lenX: number, widthZ: number) => {
    const asphalt = new THREE.Mesh(new THREE.PlaneGeometry(lenX, widthZ), roadAsphaltMat);
    asphalt.rotation.x = -Math.PI / 2;
    asphalt.position.set(x, 0.012, z);
    asphalt.receiveShadow = true;
    root.add(asphalt);

    for (const side of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.PlaneGeometry(lenX, 0.24), whiteEdgeMat);
      edge.rotation.x = -Math.PI / 2;
      edge.position.set(x, 0.015, z + side * (widthZ / 2 - 0.25));
      root.add(edge);
    }
  };

  addPaintedRoadStrip(30, MAA_LAYOUT.SOUTH_SERVICE_ROAD_Z, 840, 6.8);
  addPaintedRoadStrip(30, MAA_LAYOUT.NORTH_SERVICE_ROAD_Z, 840, 6.4);

  const dashGeo = new THREE.PlaneGeometry(4.0, 0.2);
  dashGeo.rotateX(-Math.PI / 2);
  const dashInst = new THREE.InstancedMesh(dashGeo, whiteEdgeMat, 128);
  for (let i = 0; i < 64; i++) {
    dummy.position.set(-375 + i * 12.8, 0.017, MAA_LAYOUT.SOUTH_SERVICE_ROAD_Z);
    dummy.updateMatrix();
    dashInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(-375 + i * 12.8, 0.017, MAA_LAYOUT.NORTH_SERVICE_ROAD_Z);
    dummy.updateMatrix();
    dashInst.setMatrixAt(64 + i, dummy.matrix);
  }
  dashInst.computeBoundingSphere();
  root.add(dashInst);

  // Closed Service Road Loop strictly hugging terminal edge (Z=+76) & north edge (Z=-77)
  const serviceRoadCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-370, 0, MAA_LAYOUT.SOUTH_SERVICE_ROAD_Z),
      new THREE.Vector3(0, 0, MAA_LAYOUT.SOUTH_SERVICE_ROAD_Z),
      new THREE.Vector3(395, 0, MAA_LAYOUT.SOUTH_SERVICE_ROAD_Z),
      new THREE.Vector3(415, 0, 0),
      new THREE.Vector3(395, 0, MAA_LAYOUT.NORTH_SERVICE_ROAD_Z),
      new THREE.Vector3(0, 0, MAA_LAYOUT.NORTH_SERVICE_ROAD_Z),
      new THREE.Vector3(-370, 0, MAA_LAYOUT.NORTH_SERVICE_ROAD_Z),
      new THREE.Vector3(-390, 0, 0),
    ],
    true,
    'catmullrom',
    0.15
  );

  // 8. Instanced Blue Taxiway Edge Lights & Amber/White Runway Lights
  const taxiBlueMat = new THREE.MeshStandardMaterial({
    color: '#1d4ed8',
    emissive: '#3b82f6',
    emissiveIntensity: 0.4,
    roughness: 0.25,
  });
  const taxiAmberMat = new THREE.MeshStandardMaterial({
    color: '#d97706',
    emissive: '#f59e0b',
    emissiveIntensity: 0.4,
    roughness: 0.25,
  });

  const lightGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.34, 8);
  const blueCoords: Array<[number, number]> = [];
  for (let x = -430; x <= 500; x += 24) {
    blueCoords.push([x, MAA_LAYOUT.TAXIWAY_B_Z - 14.5]);
    blueCoords.push([x, MAA_LAYOUT.TAXIWAY_B_Z + 14.5]);
    blueCoords.push([x, -11.5]);
    blueCoords.push([x, 11.5]);
  }
  const blueInst = new THREE.InstancedMesh(lightGeo, taxiBlueMat, blueCoords.length);
  blueCoords.forEach(([lx, lz], idx) => {
    dummy.position.set(lx, 0.17, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    blueInst.setMatrixAt(idx, dummy.matrix);
  });
  blueInst.computeBoundingSphere();
  root.add(blueInst);

  const rwyLights: Array<[number, number]> = [];
  for (let x = -650; x <= 730; x += 28) {
    rwyLights.push([x, MAA_LAYOUT.RUNWAY_Z - 22.5]);
    rwyLights.push([x, MAA_LAYOUT.RUNWAY_Z + 22.5]);
  }
  const amberInst = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.32, 0.14, 0.32),
    taxiAmberMat,
    rwyLights.length
  );
  rwyLights.forEach(([lx, lz], idx) => {
    dummy.position.set(lx, 0.07, lz);
    dummy.updateMatrix();
    amberInst.setMatrixAt(idx, dummy.matrix);
  });
  amberInst.computeBoundingSphere();
  root.add(amberInst);

  // 9. Chart Terminals: T4 (West), T2 (Center + Aerobridges), T1 (East) + Support Facilities
  const terminalGroup = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.72 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.48, metalness: 0.35 });
  const glassCurtainMat = new THREE.MeshStandardMaterial({
    color: '#0f2942',
    roughness: 0.12,
    metalness: 0.85,
    emissive: '#fbbf24',
    emissiveIntensity: 0.14,
  });

  const buildTerminalWing = (xStart: number, xEnd: number, height: number) => {
    const len = xEnd - xStart;
    const cx = (xStart + xEnd) / 2;
    const body = new THREE.Mesh(new THREE.BoxGeometry(len, height, 28), concreteMat);
    body.position.set(cx, height / 2, 102);
    body.castShadow = castShadow;
    body.receiveShadow = true;
    terminalGroup.add(body);

    const glass = new THREE.Mesh(new THREE.BoxGeometry(len - 4, height * 0.74, 0.6), glassCurtainMat);
    glass.position.set(cx, height * 0.48, 87.9);
    terminalGroup.add(glass);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(len + 10, 1.4, 34), roofMat);
    canopy.position.set(cx, height + 0.7, 100);
    canopy.castShadow = castShadow;
    terminalGroup.add(canopy);
  };

  buildTerminalWing(-355, -112, 15.5); // New International Terminal (T4)
  buildTerminalWing(-104, 72, 17.5); // Anna International Terminal (T2)
  buildTerminalWing(80, 396, 15.0); // New Domestic Terminal (T1)

  // Aerobridges reaching cleanly toward contact stands PB 21–30
  const bridgeMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.45, metalness: 0.2 });
  for (const bay of bays) {
    if (!bay.hasAerobridge) continue;
    const rotunda = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 6.2, 14), concreteMat);
    rotunda.position.set(bay.x + 5.2, 4.1, 86);
    terminalGroup.add(rotunda);

    const tunnel = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.6, 20), bridgeMat);
    tunnel.position.set(bay.x + 3.8, 4.6, 75.5);
    tunnel.rotation.y = -0.14;
    tunnel.castShadow = castShadow;
    terminalGroup.add(tunnel);
  }

  // HPCL & Line Maintenance (Far West)
  const hpcl = new THREE.Mesh(new THREE.BoxGeometry(28, 9, 54), concreteMat);
  hpcl.position.set(-432, 4.5, 42);
  hpcl.castShadow = castShadow;
  terminalGroup.add(hpcl);

  // Air India Ground Support & AAI Admin (Far East)
  const aai = new THREE.Mesh(new THREE.BoxGeometry(36, 11, 56), concreteMat);
  aai.position.set(474, 5.5, 58);
  aai.castShadow = castShadow;
  terminalGroup.add(aai);

  // IOC Fuel Tank Farm (Northeast past Taxiway E)
  const tankMat = new THREE.MeshStandardMaterial({ color: '#f1f5f9', roughness: 0.35, metalness: 0.2 });
  for (let i = 0; i < 3; i++) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 11, 20), tankMat);
    tank.position.set(505 + i * 16, 5.5, -72);
    tank.castShadow = castShadow;
    terminalGroup.add(tank);
  }

  // MAA Air Traffic Control Tower
  const towerGroup = new THREE.Group();
  towerGroup.position.set(-125, 0, 142);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 5.4, 56, 16), concreteMat);
  shaft.position.y = 28;
  shaft.castShadow = castShadow;
  towerGroup.add(shaft);

  const cabBase = new THREE.Mesh(new THREE.CylinderGeometry(8.5, 4.8, 4.5, 12), roofMat);
  cabBase.position.y = 56.5;
  towerGroup.add(cabBase);

  const cabGlass = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 8.2, 4.8, 12), glassCurtainMat);
  cabGlass.position.y = 61.0;
  towerGroup.add(cabGlass);

  const cabRoof = new THREE.Mesh(new THREE.CylinderGeometry(9.8, 9.8, 1.2, 12), roofMat);
  cabRoof.position.y = 64.0;
  towerGroup.add(cabRoof);
  terminalGroup.add(towerGroup);
  root.add(terminalGroup);

  // 10. High-Mast Apron LED Floodlights
  const floodlights: FloodlightRig[] = [];
  const mastMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.5, metalness: 0.6 });
  const mastLocations: Array<{ x: number; z: number; aimX: number; aimZ: number; hasSpot: boolean }> = [
    { x: -240, z: 83, aimX: -240, aimZ: 36, hasSpot: false },
    { x: -46, z: 83, aimX: -46, aimZ: 36, hasSpot: false },
    { x: 168, z: 83, aimX: 168, aimZ: 42, hasSpot: !isSoftwareGl },
    { x: 340, z: 83, aimX: 340, aimZ: 42, hasSpot: false },
    { x: -246, z: -84, aimX: -246, aimZ: -44, hasSpot: false },
    { x: -46, z: -84, aimX: -46, aimZ: -44, hasSpot: !isSoftwareGl },
    { x: 232, z: -84, aimX: 232, aimZ: -44, hasSpot: false },
    { x: 358, z: -84, aimX: 358, aimZ: -44, hasSpot: false },
  ];

  for (const loc of mastLocations) {
    const tower = new THREE.Group();
    tower.position.set(loc.x, 0, loc.z);

    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.45, 24, 10), mastMat);
    pole.position.y = 12;
    pole.castShadow = castShadow;
    tower.add(pole);

    const headFrame = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.9, 1.2), mastMat);
    headFrame.position.y = 24.2;
    headFrame.lookAt(loc.aimX, 0, loc.aimZ);
    tower.add(headFrame);

    const lampMaterial = new THREE.MeshStandardMaterial({
      color: '#e0f2fe',
      emissive: '#f8fafc',
      emissiveIntensity: 0.25,
      roughness: 0.2,
    });
    const lampBank = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.65, 0.28), lampMaterial);
    lampBank.position.set(0, 23.9, loc.z > 0 ? -0.55 : 0.55);
    tower.add(lampBank);

    let spotLight: THREE.SpotLight | null = null;
    if (loc.hasSpot) {
      spotLight = new THREE.SpotLight('#e2e8f0', 0, 140, Math.PI * 0.34, 0.62, 1.4);
      spotLight.position.set(loc.x, 23.6, loc.z);
      spotLight.target.position.set(loc.aimX, 0, loc.aimZ);
      root.add(spotLight);
      root.add(spotLight.target);
    }

    const poolDiscMaterial = new THREE.MeshBasicMaterial({
      map: textures.radialShadow,
      color: '#dbeafe',
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const poolDisc = new THREE.Mesh(new THREE.PlaneGeometry(54, 54), poolDiscMaterial);
    poolDisc.rotation.x = -Math.PI / 2;
    poolDisc.position.set(loc.aimX, 0.04, loc.aimZ);
    root.add(poolDisc);

    root.add(tower);
    floodlights.push({ lampMaterial, spotLight, poolDiscMaterial });
  }

  return {
    root,
    apronSurfaceMaterial,
    floodlights,
    taxiBlueMat,
    taxiAmberMat,
    bays,
    serviceRoadCurve,
    bayHitMeshes,
  };
}
