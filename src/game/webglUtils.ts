import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { QualityPreset } from './gameData';

export interface DeviceMemoryProfile {
  ramGb: number;
  cores: number;
  isTouchMobile: boolean;
  isLowRam: boolean; // <= 3 GB RAM or weak mobile CPU
  isUltraLowRam: boolean; // <= 2 GB RAM (1 GB / 2 GB Android devices)
  recommendedQuality: QualityPreset;
  maxTextureSize: number;
  assetConcurrency: number;
}

let cachedSoftwareGl: boolean | null = null;
let cachedDeviceProfile: DeviceMemoryProfile | null = null;
const lostContextRenderers = new WeakSet<THREE.WebGLRenderer>();

export function detectDeviceMemoryProfile(): DeviceMemoryProfile {
  if (cachedDeviceProfile) return cachedDeviceProfile;
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    cachedDeviceProfile = {
      ramGb: 4,
      cores: 4,
      isTouchMobile: false,
      isLowRam: false,
      isUltraLowRam: false,
      recommendedQuality: 1,
      maxTextureSize: 2048,
      assetConcurrency: 4,
    };
    return cachedDeviceProfile;
  }

  const nav = navigator as Navigator & { deviceMemory?: number };
  const isTouchMobile =
    ('ontouchstart' in window || navigator.maxTouchPoints > 0) &&
    Math.min(window.innerWidth, window.innerHeight) <= 820;

  const rawMem = typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
    ? nav.deviceMemory
    : isTouchMobile
    ? 3
    : 8;
  const cores =
    typeof navigator.hardwareConcurrency === 'number' && Number.isFinite(navigator.hardwareConcurrency)
      ? navigator.hardwareConcurrency
      : isTouchMobile
      ? 4
      : 8;

  // 1GB / 2GB phones (or budget 2-core mobile devices)
  const isUltraLowRam = rawMem <= 2 || (isTouchMobile && cores <= 2);
  // 1GB / 2GB / 3GB phones (or weak 4-core budget mobile devices)
  const isLowRam = isUltraLowRam || rawMem <= 3 || (isTouchMobile && cores <= 4);

  const recommendedQuality: QualityPreset = isLowRam ? 0 : 1;
  const maxTextureSize = isUltraLowRam ? 512 : isLowRam ? 1024 : 2048;
  const assetConcurrency = isUltraLowRam ? 1 : isLowRam ? 2 : 5;

  cachedDeviceProfile = {
    ramGb: rawMem,
    cores,
    isTouchMobile,
    isLowRam,
    isUltraLowRam,
    recommendedQuality,
    maxTextureSize,
    assetConcurrency,
  };
  return cachedDeviceProfile;
}

export function detectSoftwareWebGL(): boolean {
  if (cachedSoftwareGl !== null) return cachedSoftwareGl;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    cachedSoftwareGl = false;
  }
  return cachedSoftwareGl;
}

export function createStudioRenderer(
  container: HTMLElement,
  quality: QualityPreset,
  isSoftwareGl: boolean
): THREE.WebGLRenderer {
  const profile = detectDeviceMemoryProfile();
  const useLightMode = quality === 0 || profile.isUltraLowRam;

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl && !useLightMode && quality > 0,
    powerPreference: profile.isLowRam ? 'default' : 'high-performance',
    precision: useLightMode ? 'mediump' : 'highp',
    stencil: false,
    depth: true,
    alpha: false,
    preserveDrawingBuffer: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;

  const dpr = window.devicePixelRatio || 1;
  const scaleFactor = profile.isTouchMobile
    ? quality === 0
      ? profile.isUltraLowRam
        ? 0.62
        : 0.7
      : quality === 1
      ? Math.min(dpr, profile.isLowRam ? 0.9 : 1.05)
      : Math.min(dpr, 1.3)
    : quality === 0
    ? 0.76
    : quality === 1
    ? 1.0
    : Math.min(dpr, 1.5);
  renderer.setPixelRatio(isSoftwareGl ? 1 : scaleFactor);
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

  renderer.shadowMap.enabled = !isSoftwareGl && quality > 0;
  renderer.shadowMap.type = quality === 2 ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;

  renderer.domElement.addEventListener(
    'webglcontextlost',
    (e) => {
      e.preventDefault();
      lostContextRenderers.add(renderer);
    },
    false
  );
  renderer.domElement.addEventListener(
    'webglcontextrestored',
    () => {
      lostContextRenderers.delete(renderer);
      renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    },
    false
  );

  container.appendChild(renderer.domElement);
  return renderer;
}

export function applyStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  quality: QualityPreset = 1
): THREE.Texture | null {
  const profile = detectDeviceMemoryProfile();
  // Skip heavy half-float PMREM cubemap allocation on Smooth (quality 0) or 1GB/2GB RAM devices
  if (quality === 0 || profile.isUltraLowRam) {
    scene.environment = null;
    return null;
  }
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
  scene.environment = envTex;
  roomEnv.dispose();
  pmremGenerator.dispose();
  return envTex;
}

export interface FrameLoopController {
  stop: () => void;
}

export function startPacedRenderLoop(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
  onTick: () => void
): FrameLoopController {
  let stopped = false;
  let rafId = 0;
  let timerId = 0;

  const afterDraw = (cb: () => void) => {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      timerId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (stopped) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        timerId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        timerId = window.setTimeout(cb, 80);
      }
    };
    timerId = window.setTimeout(poll, 5);
  };

  const tick = () => {
    if (stopped) return;
    // Pause rendering gracefully while tab is hidden or WebGL context is lost (prevents mobile OOM & errors)
    const canDraw = !lostContextRenderers.has(renderer) && !document.hidden;
    if (canDraw) {
      onTick();
    }
    if (stopped) return;
    if (document.hidden) {
      timerId = window.setTimeout(() => {
        if (!stopped) rafId = window.requestAnimationFrame(tick);
      }, 250);
      return;
    }
    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }
  };

  rafId = window.requestAnimationFrame(tick);

  return {
    stop: () => {
      stopped = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    },
  };
}
