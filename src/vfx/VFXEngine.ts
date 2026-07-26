// Three.js-based compositor: renders the mirrored webcam feed through a
// single fullscreen shader that layers per-hand VFX overlays on top, driven
// by live HandVFXState data. GPU-accelerated via WebGL.

import * as THREE from 'three';
import { EffectType, type HandVFXState } from '../vision/types';
import { fragmentShader } from './shaders/fragment.glsl';
import { vertexShader } from './shaders/vertex.glsl';

const MAX_HANDS = 2;

export interface VFXUniformsShape {
  uVideo: THREE.IUniform<THREE.VideoTexture | null>;
  uTime: THREE.IUniform<number>;
  uAspect: THREE.IUniform<number>;
  uMirror: THREE.IUniform<boolean>;
  uEffect: THREE.IUniform<Float32Array>;
  uCenter: THREE.IUniform<Float32Array>;
  uRotation: THREE.IUniform<Float32Array>;
  uScale: THREE.IUniform<Float32Array>;
  uIntensity: THREE.IUniform<Float32Array>;
  uFacing: THREE.IUniform<Float32Array>;
  uFade: THREE.IUniform<Float32Array>;
}

export class VFXEngine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.OrthographicCamera;
  private material: THREE.ShaderMaterial;
  private mesh: THREE.Mesh;
  private videoTexture: THREE.VideoTexture | null = null;
  private clock: THREE.Clock;
  private rafId: number | null = null;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.clock = new THREE.Clock();

    const uniforms: VFXUniformsShape = {
      uVideo: { value: null },
      uTime: { value: 0 },
      uAspect: { value: 16 / 9 },
      uMirror: { value: true },
      uEffect: { value: new Float32Array(MAX_HANDS) },
      uCenter: { value: new Float32Array(MAX_HANDS * 2) },
      uRotation: { value: new Float32Array(MAX_HANDS) },
      uScale: { value: new Float32Array(MAX_HANDS).fill(0.25) },
      uIntensity: { value: new Float32Array(MAX_HANDS) },
      uFacing: { value: new Float32Array(MAX_HANDS) },
      uFade: { value: new Float32Array(MAX_HANDS) },
    };

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: uniforms as unknown as { [k: string]: THREE.IUniform },
      depthTest: false,
      depthWrite: false,
    });

    const geometry = new THREE.PlaneGeometry(2, 2);
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.scene.add(this.mesh);
  }

  get uniforms(): VFXUniformsShape {
    return this.material.uniforms as unknown as VFXUniformsShape;
  }

  attachVideo(video: HTMLVideoElement): void {
    this.videoTexture = new THREE.VideoTexture(video);
    this.videoTexture.colorSpace = THREE.SRGBColorSpace;
    this.videoTexture.minFilter = THREE.LinearFilter;
    this.videoTexture.magFilter = THREE.LinearFilter;
    this.videoTexture.generateMipmaps = false;
    this.uniforms.uVideo.value = this.videoTexture;
    this.setAspect(video.videoWidth || 16, video.videoHeight || 9);
  }

  setAspect(width: number, height: number): void {
    this.uniforms.uAspect.value = width / Math.max(height, 1);
  }

  resize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
  }

  setMirror(mirror: boolean): void {
    this.uniforms.uMirror.value = mirror;
  }

  /** Push the latest smoothed per-hand state into shader uniforms. */
  updateHands(hands: HandVFXState[]): void {
    const u = this.uniforms;
    for (let i = 0; i < MAX_HANDS; i++) {
      const h = hands[i];
      if (!h) {
        u.uFade.value[i] = 0;
        continue;
      }
      u.uEffect.value[i] = h.effect as EffectType;
      u.uCenter.value[i * 2] = h.center.x;
      u.uCenter.value[i * 2 + 1] = h.center.y;
      u.uRotation.value[i] = h.rotation;
      u.uScale.value[i] = h.scale;
      u.uIntensity.value[i] = h.intensity;
      u.uFacing.value[i] = h.facing;
      u.uFade.value[i] = h.activeFade;
    }
  }

  start(onFrame?: () => void): void {
    const loop = () => {
      if (this.disposed) return;
      this.uniforms.uTime.value = this.clock.getElapsedTime();
      if (this.videoTexture) this.videoTexture.needsUpdate = true;
      onFrame?.();
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.videoTexture?.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
    this.renderer.dispose();
  }
}
