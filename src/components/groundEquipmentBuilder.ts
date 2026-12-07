import * as THREE from 'three';
import type { AircraftRig } from './aircraftBuilder';
import type { TextureBundle } from '../scene/textures';

export interface StandGseRig {
  aircraftId: string;
  /** Positioned at the bay origin & rotated by bay.headingRad */
  standRoot: THREE.Group;
  gpuGroup: THREE.Group;
  gpuCable: THREE.Mesh;
  gpuLedMat: THREE.MeshStandardMaterial;
  beltLoaderGroup: THREE.Group;
  cargoBags: THREE.Mesh[];
  wingwalkerGroup: THREE.Group;
  wingwalkerWands: THREE.Mesh[];
  /** World-space pushback tug group (free to couple & return to TUG STG box) */
  tugGroup: THREE.Group;
  tugFrontWheels: THREE.Object3D[];
  tugBeaconMat: THREE.MeshStandardMaterial;
  tugStagedLocalPos: THREE.Vector3;
  hitMeshes: THREE.Object3D[];
}

export interface MovingServiceVehicle {
  root: THREE.Group;
  frontWheels: THREE.Object3D[];
  chassis: THREE.Object3D;
  beaconMat: THREE.MeshStandardMaterial;
  progress: number;
  speed: number;
  baseSpeed: number;
  laneOffset: number;
  length: number;
}

export function buildStandGse(
  aircraft: AircraftRig,
  bayX: number,
  bayZ: number,
  bayHeadingRad: number,
  textures: TextureBundle,
  castShadow: boolean
): StandGseRig {
  const standRoot = new THREE.Group();
  standRoot.name = `gse_${aircraft.id}`;
  standRoot.position.set(bayX, 0, bayZ);
  standRoot.rotation.y = bayHeadingRad;

  const hitMeshes: THREE.Object3D[] = [];
  const registerHit = (obj: THREE.Object3D, assetId: string) => {
    obj.userData.assetId = assetId;
    hitMeshes.push(obj);
  };

  const yellowPaint = new THREE.MeshStandardMaterial({
    color: '#eab308',
    roughness: 0.42,
    metalness: 0.2,
  });
  const whitePaint = new THREE.MeshStandardMaterial({
    color: '#f1f5f9',
    roughness: 0.38,
    metalness: 0.15,
  });
  const slateMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.55,
    metalness: 0.45,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: '#171717',
    roughness: 0.9,
    metalness: 0.05,
  });
  const hazardMat = new THREE.MeshStandardMaterial({
    map: textures.warningStripe,
    roughness: 0.5,
    metalness: 0.15,
  });

  // 1. Ground Power Unit (GPU) + 400Hz Cable
  const gpuGroup = new THREE.Group();
  const gpuPos = new THREE.Vector3(6.8, 0, aircraft.noseWheelZ - 1.4);
  gpuGroup.position.copy(gpuPos);

  const gpuBody = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.35, 1.5), yellowPaint);
  gpuBody.position.y = 0.92;
  gpuBody.castShadow = castShadow;
  gpuGroup.add(gpuBody);
  registerHit(gpuBody, `${aircraft.id}:gpu`);

  const gpuBumper = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.22, 1.56), hazardMat);
  gpuBumper.position.y = 0.34;
  gpuGroup.add(gpuBumper);

  const gpuGrill = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.8, 1.1), slateMat);
  gpuGrill.position.set(1.42, 0.95, 0);
  gpuGroup.add(gpuGrill);

  const gpuLedMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: '#22c55e',
    emissiveIntensity: 2.0,
  });
  const gpuLed = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), gpuLedMat);
  gpuLed.position.set(-1.1, 1.66, 0.45);
  gpuGroup.add(gpuLed);

  for (const wx of [-0.95, 0.95]) {
    for (const wz of [-0.72, 0.72]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.18, 14), tireMat);
      wheel.rotation.x = Math.PI / 2;
      wheel.position.set(wx, 0.24, wz);
      gpuGroup.add(wheel);
    }
  }

  const gpuHit = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 2.2, 2.6),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  gpuHit.position.y = 1.1;
  gpuGroup.add(gpuHit);
  registerHit(gpuHit, `${aircraft.id}:gpu`);
  standRoot.add(gpuGroup);

  const cableStart = new THREE.Vector3(gpuPos.x - 1.35, 0.95, gpuPos.z + 0.1);
  const cableMid1 = new THREE.Vector3(gpuPos.x - 2.6, 0.14, gpuPos.z + 0.3);
  const cableMid2 = new THREE.Vector3(aircraft.gpuPlugPoint.x + 1.1, 0.14, aircraft.gpuPlugPoint.z);
  const cableEnd = aircraft.gpuPlugPoint.clone();
  const cableCurve = new THREE.CatmullRomCurve3([cableStart, cableMid1, cableMid2, cableEnd]);
  const cableGeo = new THREE.TubeGeometry(cableCurve, 22, 0.055, 8, false);
  const cableMat = new THREE.MeshStandardMaterial({
    color: '#facc15',
    roughness: 0.55,
    metalness: 0.1,
  });
  const gpuCable = new THREE.Mesh(cableGeo, cableMat);
  gpuCable.castShadow = castShadow;
  standRoot.add(gpuCable);
  registerHit(gpuCable, `${aircraft.id}:gpu`);

  // 2. Baggage Belt Loader + ULD Cart
  const beltLoaderGroup = new THREE.Group();
  const aftPos = aircraft.aftHoldLocalPos;
  beltLoaderGroup.position.set(aftPos.x + 4.2, 0, aftPos.z + 1.0);
  beltLoaderGroup.rotation.y = -0.35;

  const loaderChassis = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.65, 5.2), whitePaint);
  loaderChassis.position.y = 0.56;
  loaderChassis.castShadow = castShadow;
  beltLoaderGroup.add(loaderChassis);
  registerHit(loaderChassis, `${aircraft.id}:baggage`);

  const loaderCab = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.95, 1.35), yellowPaint);
  loaderCab.position.set(0.38, 1.25, 1.55);
  loaderCab.castShadow = castShadow;
  beltLoaderGroup.add(loaderCab);

  const boomGroup = new THREE.Group();
  boomGroup.position.set(-0.18, 1.32, -0.35);
  boomGroup.rotation.x = 0.28;
  const boomFrame = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.24, 6.2), yellowPaint);
  boomFrame.castShadow = castShadow;
  boomGroup.add(boomFrame);

  const beltSurface = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.27, 6.1), slateMat);
  beltSurface.position.y = 0.02;
  boomGroup.add(beltSurface);

  const cargoBags: THREE.Mesh[] = [];
  const bagColors = ['#2563eb', '#dc2626', '#0f766e', '#7c3aed'];
  for (let i = 0; i < 4; i++) {
    const bag = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.3, 0.58),
      new THREE.MeshStandardMaterial({
        color: bagColors[i % bagColors.length],
        roughness: 0.72,
      })
    );
    bag.position.set(0, 0.26, -2.4 + i * 1.45);
    bag.userData.beltPhase = i / 4;
    boomGroup.add(bag);
    cargoBags.push(bag);
  }
  beltLoaderGroup.add(boomGroup);

  for (const wx of [-0.78, 0.78]) {
    for (const wz of [-1.8, 1.8]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.22, 14), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.3, wz);
      beltLoaderGroup.add(wheel);
    }
  }

  const uldCart = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.22, 2.7), slateMat);
  uldCart.position.set(2.9, 0.42, 2.2);
  beltLoaderGroup.add(uldCart);

  const uldContainer = new THREE.Mesh(
    new THREE.BoxGeometry(1.65, 1.45, 2.2),
    new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.4, metalness: 0.5 })
  );
  uldContainer.position.set(2.9, 1.24, 2.2);
  uldContainer.castShadow = castShadow;
  beltLoaderGroup.add(uldContainer);
  registerHit(uldContainer, `${aircraft.id}:baggage`);

  const baggageHit = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 3.0, 7.6),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  baggageHit.position.set(1.0, 1.5, 0.5);
  beltLoaderGroup.add(baggageHit);
  registerHit(baggageHit, `${aircraft.id}:baggage`);
  standRoot.add(beltLoaderGroup);

  // 3. Wingwalkers & Wingtip Safety Clearance Cones
  const wingwalkerGroup = new THREE.Group();
  const wingwalkerWands: THREE.Mesh[] = [];
  const coneMat = new THREE.MeshStandardMaterial({
    color: '#f97316',
    emissive: '#ea580c',
    emissiveIntensity: 0.35,
    roughness: 0.45,
  });
  const hiVisVestMat = new THREE.MeshStandardMaterial({
    color: '#a3e635',
    emissive: '#65a30d',
    emissiveIntensity: 0.25,
    roughness: 0.6,
  });
  const wandMat = new THREE.MeshStandardMaterial({
    color: '#ef4444',
    emissive: '#ff3b30',
    emissiveIntensity: 2.2,
  });

  const wtZ = aircraft.wingtipRightLocalPos.z;
  for (let side = -1; side <= 1; side += 2) {
    for (let c = -1; c <= 1; c++) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.68, 12), coneMat);
      cone.position.set(side * 18.7, 0.34, wtZ + c * 2.4);
      cone.castShadow = castShadow;
      wingwalkerGroup.add(cone);
    }

    const crew = new THREE.Group();
    crew.position.set(side * 19.6, 0, wtZ + 1.2);
    crew.rotation.y = side * (-Math.PI / 2);

    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.85, 10), slateMat);
    legs.position.y = 0.42;
    crew.add(legs);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.64, 0.28), hiVisVestMat);
    torso.position.y = 1.15;
    torso.castShadow = castShadow;
    crew.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), whitePaint);
    head.position.y = 1.65;
    crew.add(head);

    const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.56, 8), wandMat);
    wand.position.set(0.32, 1.56, 0.14);
    wand.rotation.z = -0.5;
    crew.add(wand);
    wingwalkerWands.push(wand);

    const wwHit = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 2.4, 4.8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    wwHit.position.y = 1.2;
    crew.add(wwHit);
    registerHit(wwHit, `${aircraft.id}:wingwalk`);
    wingwalkerGroup.add(crew);
  }
  standRoot.add(wingwalkerGroup);

  // 4. World-Space Auto-Coupling Pushback Tug (+Z end = Towbar facing nose wheel)
  const tugGroup = new THREE.Group();
  const tugStagedLocalPos = new THREE.Vector3(-7.4, 0, aircraft.noseWheelZ - 3.6);

  const tugHull = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.92, 4.4), yellowPaint);
  tugHull.position.y = 0.68;
  tugHull.castShadow = castShadow;
  tugGroup.add(tugHull);
  registerHit(tugHull, `${aircraft.id}:tug`);

  const tugCab = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 1.7), slateMat);
  tugCab.position.set(0, 1.42, 0.4);
  tugGroup.add(tugCab);

  const tugBeaconMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#f59e0b',
    emissiveIntensity: 0.4,
  });
  const tugBeacon = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.16, 0.2, 10),
    tugBeaconMat
  );
  tugBeacon.position.set(0, 1.88, 0.4);
  tugGroup.add(tugBeacon);

  const tugBumper = new THREE.Mesh(new THREE.BoxGeometry(2.36, 0.26, 4.46), hazardMat);
  tugBumper.position.y = 0.34;
  tugGroup.add(tugBumper);

  const towbar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 2.6, 8), yellowPaint);
  towbar.rotation.x = Math.PI / 2;
  towbar.position.set(0, 0.38, 3.25);
  tugGroup.add(towbar);

  const tugFrontWheels: THREE.Object3D[] = [];
  for (const wx of [-1.06, 1.06]) {
    for (const wz of [-1.45, 1.45]) {
      const pivot = new THREE.Group();
      pivot.position.set(wx, 0.42, wz);
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 14), tireMat);
      wheel.rotation.z = Math.PI / 2;
      pivot.add(wheel);
      tugGroup.add(pivot);
      if (wz > 0) tugFrontWheels.push(pivot);
    }
  }

  const tugHit = new THREE.Mesh(
    new THREE.BoxGeometry(3.4, 2.2, 6.6),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  tugHit.position.set(0, 1.1, 0.8);
  tugGroup.add(tugHit);
  registerHit(tugHit, `${aircraft.id}:tug`);

  return {
    aircraftId: aircraft.id,
    standRoot,
    gpuGroup,
    gpuCable,
    gpuLedMat,
    beltLoaderGroup,
    cargoBags,
    wingwalkerGroup,
    wingwalkerWands,
    tugGroup,
    tugFrontWheels,
    tugBeaconMat,
    tugStagedLocalPos,
    hitMeshes,
  };
}

export function buildServiceRoadVehicle(
  kind: 'fuel' | 'baggage-train' | 'catering',
  textures: TextureBundle,
  castShadow: boolean,
  initialProgress: number
): MovingServiceVehicle {
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  const frontWheels: THREE.Object3D[] = [];
  const tireMat = new THREE.MeshStandardMaterial({ color: '#171717', roughness: 0.9 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: '#eab308', roughness: 0.4 });
  const redMat = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.38 });
  const glassMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.15, metalness: 0.7 });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: '#f59e0b',
    emissiveIntensity: 1.8,
  });

  const addWheel = (x: number, z: number, radius: number, isFront: boolean) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, radius, z);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.26, 14), tireMat);
    tire.rotation.z = Math.PI / 2;
    pivot.add(tire);
    chassis.add(pivot);
    if (isFront) frontWheels.push(pivot);
  };

  let length = 7.5;
  if (kind === 'fuel') {
    length = 9.2;
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 0.48, 8.6),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 })
    );
    deck.position.y = 0.76;
    deck.castShadow = castShadow;
    chassis.add(deck);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.65, 2.2), redMat);
    cab.position.set(0, 1.62, 2.9);
    cab.castShadow = castShadow;
    chassis.add(cab);

    const wind = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.7, 0.1), glassMat);
    wind.position.set(0, 1.9, 4.0);
    chassis.add(wind);

    const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 5.4, 18), whiteMat);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(0, 1.88, -1.1);
    tank.castShadow = castShadow;
    chassis.add(tank);

    const hazardBand = new THREE.Mesh(
      new THREE.BoxGeometry(2.14, 0.42, 4.8),
      new THREE.MeshStandardMaterial({ map: textures.warningStripe, roughness: 0.5 })
    );
    hazardBand.position.set(0, 1.88, -1.1);
    chassis.add(hazardBand);

    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.2, 10), beaconMat);
    beacon.position.set(0, 2.55, 2.9);
    chassis.add(beacon);

    addWheel(-1.1, 2.8, 0.44, true);
    addWheel(1.1, 2.8, 0.44, true);
    addWheel(-1.1, -1.8, 0.44, false);
    addWheel(1.1, -1.8, 0.44, false);
    addWheel(-1.1, -3.1, 0.44, false);
    addWheel(1.1, -3.1, 0.44, false);
  } else if (kind === 'catering') {
    length = 8.4;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.35, 2.1, 5.8), whiteMat);
    body.position.set(0, 1.82, -1.0);
    body.castShadow = castShadow;
    chassis.add(body);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.55, 2.0), yellowMat);
    cab.position.set(0, 1.48, 2.8);
    cab.castShadow = castShadow;
    chassis.add(cab);

    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.2, 10), beaconMat);
    beacon.position.set(0, 2.35, 2.8);
    chassis.add(beacon);

    addWheel(-1.05, 2.7, 0.42, true);
    addWheel(1.05, 2.7, 0.42, true);
    addWheel(-1.05, -2.2, 0.42, false);
    addWheel(1.05, -2.2, 0.42, false);
  } else {
    length = 10.2;
    const tractor = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 2.8), yellowMat);
    tractor.position.set(0, 0.78, 3.2);
    tractor.castShadow = castShadow;
    chassis.add(tractor);

    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.18, 10), beaconMat);
    beacon.position.set(0, 1.38, 3.2);
    chassis.add(beacon);

    for (let d = 0; d < 2; d++) {
      const dz = -0.2 - d * 3.3;
      const dolly = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.35, 2.5), whiteMat);
      dolly.position.set(0, 0.98, dz);
      dolly.castShadow = castShadow;
      chassis.add(dolly);
    }

    addWheel(-0.72, 4.0, 0.34, true);
    addWheel(0.72, 4.0, 0.34, true);
    addWheel(-0.72, 2.2, 0.34, false);
    addWheel(0.72, 2.2, 0.34, false);
  }

  return {
    root,
    frontWheels,
    chassis,
    beaconMat,
    progress: initialProgress,
    speed: 6.2,
    baseSpeed: kind === 'baggage-train' ? 5.8 : 7.4,
    laneOffset: kind === 'catering' ? 1.7 : -1.7,
    length,
  };
}
