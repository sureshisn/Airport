import * as THREE from 'three';
import type { ApronBaySpec } from '../types/airport';
import { MAA_LAYOUT } from './maaApronLayout';

export interface BayFlightPaths {
  /** Landing approach on RWY 07/25 -> exit M -> Taxiway B -> G/D1 -> Taxi Lane H -> Bay stop bar */
  arrivalTaxiCurve: THREE.CatmullRomCurve3;
  /** Tail-first pushback from Bay stop bar onto Apron Taxi Lane H */
  pushbackCurve: THREE.CatmullRomCurve3;
  /** Forward taxi from pushback release on H -> G/D1 -> Taxiway B -> F -> RWY 07/25 takeoff & climb */
  departureTaxiCurve: THREE.CatmullRomCurve3;
  /** Tug return path from Taxi Lane H release back to TUG STG parking box without crossing wing envelope */
  buildTugReturnCurve: (
    releaseWorldPos: THREE.Vector3,
    stagedWorldPos: THREE.Vector3,
    bay: ApronBaySpec
  ) => THREE.CatmullRomCurve3;
  /** World coordinates where RWY touchdown ends and taxi deceleration starts (t ratio) */
  touchdownRatio: number;
  /** World coordinates where taxiway enters RWY 07/25 for takeoff roll (t ratio) */
  takeoffRollRatio: number;
}

export function buildBayFlightPaths(bay: ApronBaySpec): BayFlightPaths {
  const isSouth = bay.headingRad !== 0; // headingRad === Math.PI -> South terminal row
  const entryZ = isSouth ? bay.z - 32 : bay.z + 32;
  const connectorX = bay.x > 30 ? MAA_LAYOUT.TWY_D1_X : MAA_LAYOUT.TWY_G_X;

  // 1. Arrival & Taxi-In Curve (RWY 07 landing -> M exit -> TWY B -> Connector -> Taxi Lane H -> Bay)
  const arrivalPts: THREE.Vector3[] = [
    new THREE.Vector3(-780, 42, MAA_LAYOUT.RUNWAY_Z),
    new THREE.Vector3(-560, 12, MAA_LAYOUT.RUNWAY_Z),
    new THREE.Vector3(-390, 0, MAA_LAYOUT.RUNWAY_Z), // Touchdown on RWY 07
    new THREE.Vector3(-120, 0, MAA_LAYOUT.RUNWAY_Z),
    new THREE.Vector3(20, 0, MAA_LAYOUT.RUNWAY_Z), // High-speed exit Taxiway M
    new THREE.Vector3(-8, 0, -155),
    new THREE.Vector3(-40, 0, MAA_LAYOUT.TAXIWAY_B_Z),
    new THREE.Vector3(connectorX === MAA_LAYOUT.TWY_D1_X ? 30 : -95, 0, MAA_LAYOUT.TAXIWAY_B_Z),
    new THREE.Vector3(connectorX, 0, MAA_LAYOUT.TAXIWAY_B_Z),
    new THREE.Vector3(connectorX, 0, -56),
    new THREE.Vector3(connectorX, 0, MAA_LAYOUT.TAXI_LANE_H_Z),
  ];

  // Approach bay lead-in cleanly along Taxi Lane H from the west side of the bay
  const leadStartX = bay.x - 24;
  if (Math.abs(connectorX - leadStartX) > 22) {
    arrivalPts.push(new THREE.Vector3((connectorX + leadStartX) * 0.5, 0, MAA_LAYOUT.TAXI_LANE_H_Z));
  }
  arrivalPts.push(
    new THREE.Vector3(leadStartX, 0, MAA_LAYOUT.TAXI_LANE_H_Z),
    new THREE.Vector3(bay.x - 5, 0, entryZ * 0.45),
    new THREE.Vector3(bay.x, 0, entryZ),
    new THREE.Vector3(bay.x, 0, bay.z)
  );

  const arrivalTaxiCurve = new THREE.CatmullRomCurve3(arrivalPts, false, 'catmullrom', 0.28);

  // 2. Pushback Curve (Tail-first from stand onto Taxi Lane H, tail swinging East so nose points West)
  const pushMidZ = isSouth ? bay.z - 28 : bay.z + 28;
  const pushCurveZ = isSouth ? 10 : -10;
  const pushbackCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(bay.x, 0, bay.z),
      new THREE.Vector3(bay.x, 0, pushMidZ),
      new THREE.Vector3(bay.x + 14, 0, pushCurveZ),
      new THREE.Vector3(bay.x + 36, 0, MAA_LAYOUT.TAXI_LANE_H_Z),
    ],
    false,
    'catmullrom',
    0.35
  );

  // 3. Departure Taxi-Out & RWY 07 Takeoff Curve
  // Starts at pushback release (bay.x + 36, 0, 0) facing West (-X)
  const depConnX = bay.x > 40 ? MAA_LAYOUT.TWY_D1_X : MAA_LAYOUT.TWY_G_X;
  const departurePts: THREE.Vector3[] = [
    new THREE.Vector3(bay.x + 36, 0, MAA_LAYOUT.TAXI_LANE_H_Z),
  ];
  if (bay.x + 36 > depConnX + 24) {
    departurePts.push(new THREE.Vector3(depConnX + 20, 0, MAA_LAYOUT.TAXI_LANE_H_Z));
  } else {
    // If bay is west of connector, taxi west along H to connector G
    departurePts.push(new THREE.Vector3(MAA_LAYOUT.TWY_G_X + 12, 0, MAA_LAYOUT.TAXI_LANE_H_Z));
  }
  const activeDepX = bay.x + 36 > depConnX - 10 ? depConnX : MAA_LAYOUT.TWY_G_X;
  departurePts.push(
    new THREE.Vector3(activeDepX, 0, MAA_LAYOUT.TAXI_LANE_H_Z),
    new THREE.Vector3(activeDepX, 0, -56),
    new THREE.Vector3(activeDepX, 0, MAA_LAYOUT.TAXIWAY_B_Z),
    new THREE.Vector3(-210, 0, MAA_LAYOUT.TAXIWAY_B_Z),
    new THREE.Vector3(-420, 0, MAA_LAYOUT.TAXIWAY_B_Z), // Past IHP 2 at West end of B
    new THREE.Vector3(-545, 0, -142),
    new THREE.Vector3(-575, 0, -178),
    new THREE.Vector3(-515, 0, MAA_LAYOUT.RUNWAY_Z), // Lined up RWY 07 Eastbound
    new THREE.Vector3(-220, 0, MAA_LAYOUT.RUNWAY_Z),
    new THREE.Vector3(160, 0, MAA_LAYOUT.RUNWAY_Z), // Liftoff rotation
    new THREE.Vector3(480, 28, MAA_LAYOUT.RUNWAY_Z),
    new THREE.Vector3(820, 78, MAA_LAYOUT.RUNWAY_Z)
  );

  const departureTaxiCurve = new THREE.CatmullRomCurve3(departurePts, false, 'catmullrom', 0.28);

  // 4. Pushback Tug Safe Return Path (Loops cleanly along outer stand perimeter back to TUG STG)
  const buildTugReturnCurve = (
    releaseWorldPos: THREE.Vector3,
    stagedWorldPos: THREE.Vector3,
    b: ApronBaySpec
  ) => {
    const outerX = b.x - 16.5;
    const midZ = b.headingRad !== 0 ? 22 : -22;
    return new THREE.CatmullRomCurve3(
      [
        releaseWorldPos.clone(),
        new THREE.Vector3(releaseWorldPos.x - 4, 0, midZ * 0.45),
        new THREE.Vector3(outerX, 0, midZ),
        new THREE.Vector3(outerX, 0, b.z),
        stagedWorldPos.clone(),
      ],
      false,
      'catmullrom',
      0.35
    );
  };

  return {
    arrivalTaxiCurve,
    pushbackCurve,
    departureTaxiCurve,
    buildTugReturnCurve,
    touchdownRatio: 0.24,
    takeoffRollRatio: 0.56,
  };
}
