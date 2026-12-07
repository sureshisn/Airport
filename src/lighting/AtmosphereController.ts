import * as THREE from 'three';
import type { EnvironmentMode } from '../types/airport';
import type { TextureBundle } from '../scene/textures';

interface ModePreset {
  skyColor: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  sunColor: THREE.Color;
  sunIntensity: number;
  sunPosition: THREE.Vector3;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  rimIntensity: number;
  exposure: number;
  floodlightPower: number;
  taxiLightGlow: number;
  wetness: number;
  rainOpacity: number;
  envIntensity: number;
  apronColor: THREE.Color;
}

const MODE_PRESETS: Record<EnvironmentMode, ModePreset> = {
  day: {
    skyColor: new THREE.Color('#7db5e8'),
    fogColor: new THREE.Color('#b6d5ee'),
    fogDensity: 0.00095,
    sunColor: new THREE.Color('#fff4e0'),
    sunIntensity: 2.9,
    sunPosition: new THREE.Vector3(110, 145, 78),
    hemiSky: new THREE.Color('#cbe4ff'),
    hemiGround: new THREE.Color('#4b4f54'),
    hemiIntensity: 1.05,
    rimIntensity: 0.45,
    exposure: 1.04,
    floodlightPower: 0.0,
    taxiLightGlow: 0.25,
    wetness: 0.0,
    rainOpacity: 0.0,
    envIntensity: 0.85,
    apronColor: new THREE.Color('#a4abb4'),
  },
  dusk: {
    skyColor: new THREE.Color('#2c324f'),
    fogColor: new THREE.Color('#c87654'),
    fogDensity: 0.00145,
    sunColor: new THREE.Color('#ff8e47'),
    sunIntensity: 2.25,
    sunPosition: new THREE.Vector3(-165, 34, 92),
    hemiSky: new THREE.Color('#9a6a7d'),
    hemiGround: new THREE.Color('#24262e'),
    hemiIntensity: 0.72,
    rimIntensity: 0.65,
    exposure: 1.0,
    floodlightPower: 0.72,
    taxiLightGlow: 1.4,
    wetness: 0.1,
    rainOpacity: 0.0,
    envIntensity: 0.65,
    apronColor: new THREE.Color('#8e919a'),
  },
  night: {
    skyColor: new THREE.Color('#070d19'),
    fogColor: new THREE.Color('#0c1629'),
    fogDensity: 0.0018,
    sunColor: new THREE.Color('#7fa8e8'),
    sunIntensity: 0.42,
    sunPosition: new THREE.Vector3(85, 130, -90),
    hemiSky: new THREE.Color('#1d2e4f'),
    hemiGround: new THREE.Color('#11151d'),
    hemiIntensity: 0.52,
    rimIntensity: 0.35,
    exposure: 1.08,
    floodlightPower: 1.0,
    taxiLightGlow: 2.8,
    wetness: 0.12,
    rainOpacity: 0.0,
    envIntensity: 0.42,
    apronColor: new THREE.Color('#6d7582'),
  },
  monsoon: {
    skyColor: new THREE.Color('#3f4d5e'),
    fogColor: new THREE.Color('#536375'),
    fogDensity: 0.0042,
    sunColor: new THREE.Color('#c8d8e6'),
    sunIntensity: 1.05,
    sunPosition: new THREE.Vector3(70, 115, 65),
    hemiSky: new THREE.Color('#8da2b8'),
    hemiGround: new THREE.Color('#232930'),
    hemiIntensity: 0.95,
    rimIntensity: 0.5,
    exposure: 0.98,
    floodlightPower: 0.85,
    taxiLightGlow: 2.3,
    wetness: 1.0,
    rainOpacity: 0.56,
    envIntensity: 1.35,
    apronColor: new THREE.Color('#6e7682'),
  },
};

export interface FloodlightRig {
  lampMaterial: THREE.MeshStandardMaterial;
  spotLight: THREE.SpotLight | null;
  poolDiscMaterial: THREE.MeshBasicMaterial;
}

export class AtmosphereController {
  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly textures: TextureBundle;
  private readonly isSoftwareGl: boolean;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fog: THREE.FogExp2;

  private apronMaterial: THREE.MeshStandardMaterial | null = null;
  private floodlights: FloodlightRig[] = [];
  private taxiBlueMat: THREE.MeshStandardMaterial | null = null;
  private taxiAmberMat: THREE.MeshStandardMaterial | null = null;

  // Monsoon Rain Particle System
  private readonly rainPoints: THREE.Points;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.PointsMaterial;
  private readonly rainPositions: Float32Array;
  private readonly rainCount: number;

  private currentMode: EnvironmentMode = 'day';
  private targetMode: EnvironmentMode = 'day';
  private floodFactor = 0;
  private wetnessFactor = 0;
  private taxiGlowFactor = 0.25;
  private rainOpacityFactor = 0;
  private usingWetMap = false;

  // Reusable scratch objects (zero per-frame allocations)
  private readonly _skyCol = new THREE.Color('#7db5e8');
  private readonly _fogCol = new THREE.Color('#b6d5ee');
  private readonly _sunCol = new THREE.Color('#fff4e0');
  private readonly _hemiSkyCol = new THREE.Color('#cbe4ff');
  private readonly _hemiGndCol = new THREE.Color('#4b4f54');
  private readonly _apronTint = new THREE.Color('#a4abb4');
  private readonly _sunPos = new THREE.Vector3(110, 145, 78);

  constructor(
    scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    textures: TextureBundle,
    isSoftwareGl: boolean
  ) {
    this.scene = scene;
    this.renderer = renderer;
    this.textures = textures;
    this.isSoftwareGl = isSoftwareGl;

    const initial = MODE_PRESETS.day;
    this.scene.background = this._skyCol.copy(initial.skyColor);
    this.fog = new THREE.FogExp2(initial.fogColor.getHex(), initial.fogDensity);
    this.scene.fog = this.fog;

    // Key Sun Light
    this.sunLight = new THREE.DirectionalLight(initial.sunColor, initial.sunIntensity);
    this.sunLight.position.copy(initial.sunPosition);
    this.sunLight.target.position.set(0, 0, 18);
    if (!isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.sunLight.shadow.camera.near = 20;
      this.sunLight.shadow.camera.far = 420;
      this.sunLight.shadow.camera.left = -160;
      this.sunLight.shadow.camera.right = 160;
      this.sunLight.shadow.camera.top = 140;
      this.sunLight.shadow.camera.bottom = -140;
      this.sunLight.shadow.bias = -0.0005;
      this.sunLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Sky/Ground Hemisphere Light
    this.hemiLight = new THREE.HemisphereLight(
      initial.hemiSky,
      initial.hemiGround,
      initial.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    // Subtle Counter-Rim Fill
    this.rimLight = new THREE.DirectionalLight('#b6d4ff', initial.rimIntensity);
    this.rimLight.position.set(-120, 75, -130);
    this.scene.add(this.rimLight);

    // Rain particle system
    this.rainCount = isSoftwareGl ? 900 : 2800;
    this.rainPositions = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 320;
      this.rainPositions[i * 3 + 1] = Math.random() * 68;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 260 + 20;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    this.rainMat = new THREE.PointsMaterial({
      color: '#cbd5e1',
      size: 0.42,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(this.rainGeo, this.rainMat);
    this.rainPoints.visible = false;
    this.rainPoints.frustumCulled = false;
    this.scene.add(this.rainPoints);
  }

  public bindApronSurface(material: THREE.MeshStandardMaterial): void {
    this.apronMaterial = material;
  }

  public registerFloodlights(rigs: FloodlightRig[]): void {
    this.floodlights = rigs;
  }

  public registerTaxiwayMaterials(
    blueMat: THREE.MeshStandardMaterial,
    amberMat: THREE.MeshStandardMaterial
  ): void {
    this.taxiBlueMat = blueMat;
    this.taxiAmberMat = amberMat;
  }

  public getMode(): EnvironmentMode {
    return this.targetMode;
  }

  public getFloodlightPower(): number {
    return this.floodFactor;
  }

  public setMode(mode: EnvironmentMode): void {
    if (this.targetMode === mode) return;
    this.targetMode = mode;

    // Safely dispose & re-configure shadow map when switching between crisp sun & overcast monsoon
    if (!this.isSoftwareGl) {
      const wantShadows = mode !== 'night';
      if (this.sunLight.castShadow !== wantShadows) {
        if (!wantShadows && this.sunLight.shadow.map) {
          this.sunLight.shadow.map.dispose();
          this.sunLight.shadow.map = null;
        }
        this.sunLight.castShadow = wantShadows;
      }
      // Stretch shadow camera slightly for dramatic Dusk shadows
      const frustumHalf = mode === 'dusk' ? 190 : 160;
      if (this.sunLight.shadow.camera.right !== frustumHalf) {
        this.sunLight.shadow.camera.left = -frustumHalf;
        this.sunLight.shadow.camera.right = frustumHalf;
        this.sunLight.shadow.camera.top = frustumHalf * 0.88;
        this.sunLight.shadow.camera.bottom = -frustumHalf * 0.88;
        this.sunLight.shadow.camera.updateProjectionMatrix();
      }
    }
    this.currentMode = mode;
  }

  public update(dt: number, cameraTarget?: THREE.Vector3): void {
    const preset = MODE_PRESETS[this.currentMode];
    const alpha = 1 - Math.exp(-3.4 * Math.min(dt, 0.1));

    this._skyCol.lerp(preset.skyColor, alpha);
    (this.scene.background as THREE.Color).copy(this._skyCol);

    this._fogCol.lerp(preset.fogColor, alpha);
    this.fog.color.copy(this._fogCol);
    this.fog.density = THREE.MathUtils.lerp(this.fog.density, preset.fogDensity, alpha);

    this._sunCol.lerp(preset.sunColor, alpha);
    this.sunLight.color.copy(this._sunCol);
    this.sunLight.intensity = THREE.MathUtils.lerp(
      this.sunLight.intensity,
      preset.sunIntensity,
      alpha
    );
    this._sunPos.lerp(preset.sunPosition, alpha);
    this.sunLight.position.copy(this._sunPos);

    this._hemiSkyCol.lerp(preset.hemiSky, alpha);
    this._hemiGndCol.lerp(preset.hemiGround, alpha);
    this.hemiLight.color.copy(this._hemiSkyCol);
    this.hemiLight.groundColor.copy(this._hemiGndCol);
    this.hemiLight.intensity = THREE.MathUtils.lerp(
      this.hemiLight.intensity,
      preset.hemiIntensity,
      alpha
    );

    this.rimLight.intensity = THREE.MathUtils.lerp(
      this.rimLight.intensity,
      preset.rimIntensity,
      alpha
    );

    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(
      this.renderer.toneMappingExposure,
      preset.exposure,
      alpha
    );

    this.floodFactor = THREE.MathUtils.lerp(this.floodFactor, preset.floodlightPower, alpha);
    this.wetnessFactor = THREE.MathUtils.lerp(this.wetnessFactor, preset.wetness, alpha);
    this.taxiGlowFactor = THREE.MathUtils.lerp(this.taxiGlowFactor, preset.taxiLightGlow, alpha);
    this.rainOpacityFactor = THREE.MathUtils.lerp(this.rainOpacityFactor, preset.rainOpacity, alpha);

    // Update Apron floodlight towers
    for (let i = 0; i < this.floodlights.length; i++) {
      const rig = this.floodlights[i];
      rig.lampMaterial.emissiveIntensity = 0.25 + this.floodFactor * 4.5;
      rig.poolDiscMaterial.opacity = this.floodFactor * 0.26;
      if (rig.spotLight) {
        rig.spotLight.intensity = this.floodFactor * 420;
      }
    }

    // Update taxiway edge lights
    if (this.taxiBlueMat) {
      this.taxiBlueMat.emissiveIntensity = 0.35 + this.taxiGlowFactor * 1.45;
    }
    if (this.taxiAmberMat) {
      this.taxiAmberMat.emissiveIntensity = 0.35 + this.taxiGlowFactor * 1.45;
    }

    // Update wet asphalt tarmac reflection & roughness map
    if (this.apronMaterial) {
      this._apronTint.lerp(preset.apronColor, alpha);
      this.apronMaterial.color.copy(this._apronTint);
      this.apronMaterial.roughness = THREE.MathUtils.lerp(0.86, 0.22, this.wetnessFactor);
      this.apronMaterial.metalness = THREE.MathUtils.lerp(0.05, 0.28, this.wetnessFactor);
      this.apronMaterial.envMapIntensity = THREE.MathUtils.lerp(
        this.apronMaterial.envMapIntensity,
        preset.envIntensity,
        alpha
      );

      const shouldUseWet = this.wetnessFactor > 0.45;
      if (shouldUseWet !== this.usingWetMap) {
        this.usingWetMap = shouldUseWet;
        this.apronMaterial.roughnessMap = shouldUseWet
          ? this.textures.apronRoughnessWet
          : this.textures.apronRoughnessDry;
        this.apronMaterial.needsUpdate = true;
      }
    }

    // Animate Monsoon rain streaks around camera focus
    if (this.rainOpacityFactor > 0.02) {
      this.rainPoints.visible = true;
      this.rainMat.opacity = this.rainOpacityFactor;

      const cx = cameraTarget ? cameraTarget.x : 0;
      const cz = cameraTarget ? cameraTarget.z : 20;
      const fallSpeed = 48 * dt;
      const windX = -8.5 * dt;

      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 3;
        let rx = this.rainPositions[idx] + windX;
        let ry = this.rainPositions[idx + 1] - fallSpeed;
        let rz = this.rainPositions[idx + 2];

        if (ry < 0.2) {
          ry = 58 + Math.random() * 14;
          rx = cx + (Math.random() - 0.5) * 290;
          rz = cz + (Math.random() - 0.5) * 250;
        }
        this.rainPositions[idx] = rx;
        this.rainPositions[idx + 1] = ry;
        this.rainPositions[idx + 2] = rz;
      }
      const posAttr = this.rainGeo.getAttribute('position') as THREE.BufferAttribute;
      posAttr.needsUpdate = true;
    } else {
      this.rainPoints.visible = false;
    }
  }

  public dispose(): void {
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
    }
    this.rainGeo.dispose();
    this.rainMat.dispose();
  }
}
