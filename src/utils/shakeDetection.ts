import {
  ShakeAction,
  ShakeEvent,
  ShakeIntensity,
  ShakePermissionState,
  ShakeSample,
  ShakeSettings,
} from '../types/seds';

export const SHAKE_SETTINGS_STORAGE_KEY = 'seds_shake_settings_v1';

const DEFAULT_ACTIONS = {
  light: 'status' as ShakeAction,
  medium: 'share_gps' as ShakeAction,
  strong: 'sos' as ShakeAction,
};

export const DEFAULT_SHAKE_SETTINGS: ShakeSettings = {
  enabled: true,
  sensitivity: 55,
  cooldownMs: 1800,
  actions: { ...DEFAULT_ACTIONS },
};

const VALID_ACTIONS: ShakeAction[] = ['ignore', 'status', 'share_gps', 'sos'];

// Keep the processing loop at ~50 Hz even if a device emits motion at 100+ Hz.
const PROCESS_INTERVAL_MS = 20;
const SAMPLE_EMIT_INTERVAL_MS = 100;
const ORIENTATION_EMIT_INTERVAL_MS = 120;
const SHAKE_WINDOW_MS = 650;
const MIN_SHAKE_PEAKS = 3;
const GRAVITY_BLEND = 0.18;

function clampNumber(
  value: number,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function normalizeAction(value: unknown, fallback: ShakeAction): ShakeAction {
  return VALID_ACTIONS.includes(value as ShakeAction)
    ? (value as ShakeAction)
    : fallback;
}

export function cloneShakeSettings(
  settings: ShakeSettings = DEFAULT_SHAKE_SETTINGS,
): ShakeSettings {
  return { ...settings, actions: { ...settings.actions } };
}

export function normalizeShakeSettings(
  input?: Partial<ShakeSettings> | null,
): ShakeSettings {
  const base = cloneShakeSettings();
  if (!input) return base;

  return {
    enabled: typeof input.enabled === 'boolean' ? input.enabled : base.enabled,
    sensitivity: clampNumber(
      Number(input.sensitivity),
      0,
      100,
      base.sensitivity,
    ),
    cooldownMs: clampNumber(
      Number(input.cooldownMs),
      500,
      10000,
      base.cooldownMs,
    ),
    actions: {
      light: normalizeAction(input.actions?.light, base.actions.light),
      medium: normalizeAction(input.actions?.medium, base.actions.medium),
      strong: normalizeAction(input.actions?.strong, base.actions.strong),
    },
  };
}

export function loadShakeSettings(): ShakeSettings {
  if (typeof window === 'undefined') return cloneShakeSettings();
  try {
    const raw = window.localStorage.getItem(SHAKE_SETTINGS_STORAGE_KEY);
    if (!raw) return cloneShakeSettings();
    return normalizeShakeSettings(JSON.parse(raw) as Partial<ShakeSettings>);
  } catch {
    return cloneShakeSettings();
  }
}

export function saveShakeSettings(settings: ShakeSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SHAKE_SETTINGS_STORAGE_KEY,
      JSON.stringify(normalizeShakeSettings(settings)),
    );
  } catch {
    // Ignore storage quota / privacy mode errors — detection still works.
  }
}

export function isMotionSensorSupported(): boolean {
  return typeof window !== 'undefined' && 'DeviceMotionEvent' in window;
}

export function requiresMotionPermission(): boolean {
  if (!isMotionSensorSupported()) return false;
  const MotionEvent = window.DeviceMotionEvent as typeof DeviceMotionEvent & {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  return typeof MotionEvent.requestPermission === 'function';
}

export interface MotionPermissionResult {
  granted: boolean;
  status: ShakePermissionState;
  reason?: string;
}

/**
 * Requests motion access on platforms that gate sensors behind a user gesture
 * (iOS Safari 13+). Must be called from a click/tap handler.
 */
export async function requestMotionPermission(): Promise<MotionPermissionResult> {
  if (!isMotionSensorSupported()) {
    return {
      granted: false,
      status: 'unsupported',
      reason:
        'Motion sensors are not available on this device or browser. The SOS button still works.',
    };
  }

  if (!requiresMotionPermission()) {
    return { granted: true, status: 'not_required' };
  }

  try {
    const MotionEvent = window.DeviceMotionEvent as typeof DeviceMotionEvent & {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    const result = await MotionEvent.requestPermission?.();
    if (result === 'granted') {
      return { granted: true, status: 'granted' };
    }
    return {
      granted: false,
      status: 'denied',
      reason:
        'Motion sensor permission was denied. Allow Motion & Orientation access in browser settings, then tap anywhere again.',
    };
  } catch {
    return {
      granted: false,
      status: 'denied',
      reason:
        'Motion permission could not be requested. Tap anywhere directly to retry.',
    };
  }
}

export interface StartShakeDetectionOptions {
  settings?: ShakeSettings | (() => ShakeSettings);
  onShake: (event: ShakeEvent) => void;
  onSample?: (sample: ShakeSample) => void;
  onOrientation?: (tiltDeg: number) => void;
  onSupportChange?: (supported: boolean) => void;
  onUnavailable?: (reason: string) => void;
}

export interface ShakeDetectionHandle {
  stop: () => void;
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * Listens to DeviceMotion (accelerometer + gyroscope), filters gravity, confirms
 * an oscillating shake, classifies its intensity and enforces a cooldown.
 *
 * The listener is only attached while Live Guard is active and samples are
 * throttled, keeping CPU/battery usage low.
 */
export function startShakeDetection(
  options: StartShakeDetectionOptions,
): ShakeDetectionHandle {
  if (!isMotionSensorSupported()) {
    options.onSupportChange?.(false);
    options.onUnavailable?.(
      'Motion sensors are not available on this device or browser. The SOS button still works.',
    );
    return { stop: () => {} };
  }

  let stopped = false;
  let receivedSample = false;
  let gyroAvailable = false;
  let supportTimer: number | null = null;

  let lastProcessedAt = 0;
  let lastSampleEmitAt = 0;
  let lastOrientationEmitAt = 0;

  let gravity = { x: 0, y: 0, z: 0 };
  let gravityInitialized = false;
  let lastTilt: number | null = null;

  let windowStartedAt = 0;
  let peakLinearG = 0;
  let peakGyro = 0;
  let peakImpactG = 0;
  let impactSinceEmit = 0;
  let motionPeaks = 0;
  let peakArmed = true;
  let cooldownUntil = 0;

  let cachedSource: ShakeSettings | undefined;
  let cachedSettings: ShakeSettings | null = null;

  const readSettings = (): ShakeSettings => {
    const source =
      typeof options.settings === 'function'
        ? options.settings()
        : options.settings;

    // Settings only change when the app updates its React state, so cache by
    // object identity instead of re-normalizing on every sensor sample.
    if (cachedSettings && source === cachedSource) return cachedSettings;

    cachedSource = source;
    cachedSettings = normalizeShakeSettings(source);
    return cachedSettings;
  };

  if (typeof window !== 'undefined') {
    supportTimer = window.setTimeout(() => {
      if (!stopped && !receivedSample) {
        options.onSupportChange?.(false);
        options.onUnavailable?.(
          'No motion data received. Sensors may be unavailable, blocked, or this device may not have a gyroscope/accelerometer.',
        );
      }
    }, 1800);
  }

  const handleMotion = (event: DeviceMotionEvent) => {
    if (stopped) return;

    const now = nowMs();
    if (now - lastProcessedAt < PROCESS_INTERVAL_MS) return;
    lastProcessedAt = now;

    const incl = event.accelerationIncludingGravity;
    const linear = event.acceleration;
    const hasIncl =
      !!incl && (incl.x != null || incl.y != null || incl.z != null);
    const hasLinear =
      !!linear && (linear.x != null || linear.y != null || linear.z != null);

    if (!hasIncl && !hasLinear) return;

    let impactG = 1;
    let linearX = 0;
    let linearY = 0;
    let linearZ = 0;
    let filteredX = 0;
    let filteredY = 0;
    let filteredZ = 0;

    if (hasIncl) {
      const x = incl?.x ?? 0;
      const y = incl?.y ?? 0;
      const z = incl?.z ?? 0;

      impactG = Math.sqrt(x * x + y * y + z * z) / 9.80665;

      if (!gravityInitialized) {
        gravity = { x, y, z };
        gravityInitialized = true;
      } else {
        gravity.x += (x - gravity.x) * GRAVITY_BLEND;
        gravity.y += (y - gravity.y) * GRAVITY_BLEND;
        gravity.z += (z - gravity.z) * GRAVITY_BLEND;
      }

      filteredX = x - gravity.x;
      filteredY = y - gravity.y;
      filteredZ = z - gravity.z;
    }

    if (hasLinear) {
      const providedX = linear?.x ?? 0;
      const providedY = linear?.y ?? 0;
      const providedZ = linear?.z ?? 0;
      const providedMag = Math.sqrt(
        providedX * providedX +
          providedY * providedY +
          providedZ * providedZ,
      );

      // Some browsers expose event.acceleration but leave it at zero. Only
      // trust it when it carries a real gravity-removed signal.
      if (providedMag > 0.15 || !hasIncl) {
        linearX = providedX;
        linearY = providedY;
        linearZ = providedZ;
      } else {
        linearX = filteredX;
        linearY = filteredY;
        linearZ = filteredZ;
      }
    } else if (hasIncl) {
      linearX = filteredX;
      linearY = filteredY;
      linearZ = filteredZ;
    }

    if (!receivedSample) {
      receivedSample = true;
      if (supportTimer !== null) {
        window.clearTimeout(supportTimer);
        supportTimer = null;
      }
      options.onSupportChange?.(true);
    }

    const linearMag = Math.sqrt(
      linearX * linearX + linearY * linearY + linearZ * linearZ,
    );
    const linearG = linearMag / 9.80665;
    if (!hasIncl) {
      impactG = 1 + linearG;
    }

    const rotation = event.rotationRate;
    let rotationDegPerSec = 0;
    if (
      rotation &&
      (rotation.alpha != null ||
        rotation.beta != null ||
        rotation.gamma != null)
    ) {
      gyroAvailable = true;
      const a = rotation.alpha ?? 0;
      const b = rotation.beta ?? 0;
      const g = rotation.gamma ?? 0;
      rotationDegPerSec = Math.sqrt(a * a + b * b + g * g);
    }

    if (windowStartedAt === 0) windowStartedAt = now;
    if (now - windowStartedAt > SHAKE_WINDOW_MS) {
      windowStartedAt = now;
      peakLinearG = 0;
      peakGyro = 0;
      peakImpactG = 0;
      motionPeaks = 0;
      peakArmed = true;
    }

    if (linearG > peakLinearG) peakLinearG = linearG;
    if (rotationDegPerSec > peakGyro) peakGyro = rotationDegPerSec;
    if (impactG > peakImpactG) peakImpactG = impactG;
    if (impactG > impactSinceEmit) impactSinceEmit = impactG;

    const settings = readSettings();
    const sensitivity = settings.sensitivity;
    const accelThreshold = 0.85 - 0.6 * (sensitivity / 100);
    const gyroThreshold = 160 - 120 * (sensitivity / 100);
    const highThreshold = Math.max(0.3, accelThreshold * 0.9);
    const lowThreshold = highThreshold * 0.38;

    // Hysteresis peak counter: a single bump registers once, while a real
    // back-and-forth shake crosses the high threshold several times.
    if (linearG >= highThreshold && peakArmed) {
      motionPeaks += 1;
      peakArmed = false;
    } else if (linearG <= lowThreshold && !peakArmed) {
      peakArmed = true;
    }

    const gyroUsable = gyroAvailable && peakGyro >= 8;
    const accelNorm = peakLinearG / accelThreshold;
    const gyroNorm = gyroUsable ? peakGyro / gyroThreshold : 0;
    const combinedScore = Math.max(accelNorm, gyroNorm * 0.95);
    const enoughOscillation = motionPeaks >= MIN_SHAKE_PEAKS;
    const meetsAcceleration = accelNorm >= 1;
    // Prefer accelerometer + gyroscope confirmation, but don't make shake
    // detection impossible on devices whose gyro readings are noisy/weak.
    // A strongly repeated acceleration shake can still trigger.
    const meetsGyroscope =
      !gyroUsable || gyroNorm >= 0.45 || accelNorm >= 1.45;

    if (
      settings.enabled &&
      enoughOscillation &&
      meetsAcceleration &&
      meetsGyroscope &&
      now >= cooldownUntil
    ) {
      const intensity: ShakeIntensity =
        combinedScore >= 2.5
          ? 'strong'
          : combinedScore >= 1.6
            ? 'medium'
            : 'light';

      const shakeEvent: ShakeEvent = {
        intensity,
        score: Number(combinedScore.toFixed(2)),
        peakAccelerationG: Number(peakLinearG.toFixed(2)),
        peakImpactG: Number(peakImpactG.toFixed(2)),
        peakRotationDegPerSec: Math.round(peakGyro),
        motionPeaks,
        tiltDeg: lastTilt,
        timestamp: Date.now(),
      };

      cooldownUntil = now + clampNumber(settings.cooldownMs, 500, 10000, 1800);

      // Reset the rolling window so one physical shake cannot fire twice.
      windowStartedAt = now;
      peakLinearG = 0;
      peakGyro = 0;
      peakImpactG = 0;
      motionPeaks = 0;
      peakArmed = true;

      options.onShake(shakeEvent);
    }

    // Emit a throttled sample for the live UI and legacy impact detection.
    // Carry the highest impact seen since the previous emit so short spikes
    // are not lost between 10 Hz display updates.
    if (now - lastSampleEmitAt >= SAMPLE_EMIT_INTERVAL_MS) {
      const emittedImpactG = Math.max(impactG, impactSinceEmit);
      lastSampleEmitAt = now;
      impactSinceEmit = 0;
      options.onSample?.({
        impactG: Number(emittedImpactG.toFixed(2)),
        linearG: Number(linearG.toFixed(2)),
        rotationDegPerSec: Math.round(rotationDegPerSec),
        tiltDeg: lastTilt,
      });
    }
  };

  const handleOrientation = (event: DeviceOrientationEvent) => {
    if (stopped) return;
    if (event.beta === null && event.gamma === null) return;

    const now = nowMs();
    if (now - lastOrientationEmitAt < ORIENTATION_EMIT_INTERVAL_MS) return;
    lastOrientationEmitAt = now;

    const beta = Math.abs(event.beta ?? 0);
    const gamma = Math.abs(event.gamma ?? 0);
    const tilt = Math.min(
      90,
      Math.round(Math.max(beta > 90 ? 180 - beta : beta, gamma)),
    );
    lastTilt = tilt;
    options.onOrientation?.(tilt);
  };

  try {
    window.addEventListener('devicemotion', handleMotion, { passive: true });
    window.addEventListener('deviceorientation', handleOrientation, {
      passive: true,
    });
  } catch {
    window.addEventListener('devicemotion', handleMotion);
    window.addEventListener('deviceorientation', handleOrientation);
  }

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      if (supportTimer !== null) {
        window.clearTimeout(supportTimer);
        supportTimer = null;
      }
      window.removeEventListener('devicemotion', handleMotion);
      window.removeEventListener('deviceorientation', handleOrientation);
    },
  };
}
