import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Backpack,
  BedDouble,
  Bike,
  Briefcase,
  Camera,
  Car,
  ChevronRight,
  CloudRain,
  Coins,
  Compass,
  Copy,
  Download,
  Droplets,
  Flame,
  Fuel,
  Heart,
  Home,
  LogOut,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Moon,
  Navigation,
  RotateCcw,
  Save,
  Scissors,
  Shirt,
  ShoppingBag,
  Sparkles,
  Star,
  Stethoscope,
  Store,
  Tractor,
  Trophy,
  Tv,
  Upload,
  Utensils,
  Volume2,
  VolumeX,
  Wheat,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { createSimulatorEngine, EngineHudSnapshot, SimulatorEngine } from './game/engine';
import {
  addLedger,
  ALL_OUTFITS,
  AnimalId,
  ANIMALS,
  CITY_MARKERS,
  cloneDefaultSave,
  CROPS,
  CUSTOMER_TRADE_INS,
  exportSaveBackup,
  FARM_HELPER_WAGE_PKR_PER_HOUR,
  FARM_MACHINERY,
  formatRs,
  getRegionalPrice,
  HAIR_STYLES,
  JOBS,
  loadSaveState,
  MANAGER_REVENUE_RS_PER_HOUR,
  MapMarker,
  MECHANIC_REVENUE_RS_PER_HOUR,
  MISSIONS,
  NEW_CAR_MARKET,
  parseSaveBackup,
  PROPERTIES,
  SaveState,
  SHOP_ITEMS,
  ShopCategory,
  ShowroomCarListing,
  STAFF_WAGE_PKR_PER_HOUR,
  STORE_CATALOGS,
  USED_CAR_AUCTION,
  VEHICLE_CATALOG,
  VILLAGE_MARKERS,
  writeSaveState,
} from './game/gameState';
import { JOB_ROUTE_PLANS, JobWaypointStep } from './game/jobTasks';
import { getModelFlipOverrides, resolveAllVehicleModels } from './game/modelLoader';
import { EnvironmentId, QualityMode, TimeOfDay, WeatherMode } from './game/types';
import { GLB_VEHICLE_SPECS, VehicleCategory } from './game/vehicleCatalog';
import { usePWAInstall } from './hooks/usePWAInstall';

type ActiveModal =
  | null
  | { type: 'vehicle_select' }
  | { type: 'shop'; title: string; shopType: ShopCategory }
  | { type: 'farm' }
  | { type: 'farm_plot'; plotIndex: number }
  | { type: 'mandi' }
  | { type: 'dairy' }
  | { type: 'milk_point' }
  | { type: 'egg_nest' }
  | { type: 'goat_pen' }
  | { type: 'home_kitchen' }
  | { type: 'dairy_shop' }
  | { type: 'showroom' }
  | { type: 'new_car_market' }
  | { type: 'used_car_market' }
  | { type: 'garage' }
  | { type: 'missions' }
  | { type: 'property'; propertyId: string }
  | { type: 'jobs' }
  | { type: 'job_site'; jobId: string }
  | { type: 'map' }
  | { type: 'bag'; tab: 'items' | 'outfits' | 'home' | 'bank' | 'settings' };

interface Waypoint {
  env: EnvironmentId;
  id: string;
  label: string;
  x: number;
  z: number;
}

const INITIAL_HUD: EngineHudSnapshot = {
  mode: 'foot',
  restMode: null,
  playerX: 0.4,
  playerZ: 4.5,
  playerYaw: Math.PI,
  isMoving: false,
  isRunning: false,
  speedKmh: 0,
  fuel: 0,
  vehicleId: null,
  vehicleName: null,
  vehicleType: null,
  nearbyInteraction: null,
};

function clampNeed(v: number): number {
  return Math.max(0, Math.min(100, v));
}

function tryLockLandscape(): void {
  try {
    const orientation = window.screen?.orientation as unknown as {
      lock?: (mode: string) => Promise<void>;
    };
    orientation?.lock?.('landscape').catch(() => {});
  } catch {
    // Silent fallback when browser blocks orientation lock
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SimulatorEngine | null>(null);
  const joystickPadRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyNormRef = useRef({ x: 0, y: 0 });
  const driveStateRef = useRef({ left: false, right: false, throttle: false, brake: false });
  const saveRef = useRef<SaveState>(loadSaveState());

  const [save, setSave] = useState<SaveState>(saveRef.current);
  const [env, setEnv] = useState<EnvironmentId>('village');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>('morning');
  const [quality, setQuality] = useState<QualityMode>('balanced');
  const [backupCode, setBackupCode] = useState('');
  const [restoreText, setRestoreText] = useState('');
  const restoreFileRef = useRef<HTMLInputElement | null>(null);
  const [muted, setMuted] = useState(false);
  const [runLocked, setRunLocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [contextLost, setContextLost] = useState(false);
  const [engineError, setEngineError] = useState<string | null>(null);
  const [modal, setModal] = useState<ActiveModal>(null);
  const [hud, setHud] = useState<EngineHudSnapshot>(INITIAL_HUD);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const [waypoint, setWaypoint] = useState<Waypoint | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [driveButtons, setDriveButtons] = useState({ left: false, right: false, throttle: false, brake: false });
  const [selectedCropId, setSelectedCropId] = useState<string>(saveRef.current.farmCrop || 'wheat');
  const [showroomTab, setShowroomTab] = useState<'vehicles' | 'business'>('vehicles');
  const [vehicleFilter, setVehicleFilter] = useState<'All' | VehicleCategory>('All');
  const [vehicleModelsMap, setVehicleModelsMap] = useState<Record<string, string | null>>({});
  const [flippedModels, setFlippedModels] = useState<Record<string, boolean>>(() => getModelFlipOverrides());
  const [activeJob, setActiveJob] = useState<{
    jobId: string;
    title: string;
    env: EnvironmentId;
    pay: number;
    energyCost: number;
    hungerCost: number;
    steps: JobWaypointStep[];
    stepIndex: number;
    earnedSoFar: number;
  } | null>(null);
  const [isPortraitViewport, setIsPortraitViewport] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerHeight > window.innerWidth,
  );
  const isPortraitRef = useRef<boolean>(isPortraitViewport);
  const toastTimer = useRef<number | null>(null);

  const pwa = usePWAInstall();

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2300);
  }, []);

  const updateSave = useCallback((updater: (prev: SaveState) => SaveState) => {
    setSave((prev) => {
      const next = updater(prev);
      saveRef.current = next;
      writeSaveState(next);
      return next;
    });
  }, []);

  // Initialize Three.js engine once
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let engine: SimulatorEngine;
    try {
      engine = createSimulatorEngine(el, {
        onContextLost: (lost) => setContextLost(lost),
        onHudUpdate: (snap) => setHud(snap),
        onAutoTravel: (targetEnv) => {
          setEnv(targetEnv);
          setModal(null);
          setWaypoint(null);
          driveStateRef.current = { left: false, right: false, throttle: false, brake: false };
          setDriveButtons({ left: false, right: false, throttle: false, brake: false });
          engine.setDriveInput(driveStateRef.current);
          engine.setEnvironment(targetEnv, true);
          engine.playSfx('click');
          setToast(
            targetEnv === 'city'
              ? 'GT Road → Arrived on City Highway!'
              : 'GT Road → Arrived on Village Highway!',
          );
        },
      });
    } catch (err) {
      setEngineError(
        err instanceof Error ? err.message : 'Unable to start 3D graphics. Please reload the page.',
      );
      return;
    }
    engineRef.current = engine;

    const s = saveRef.current;
    engine.setOutfit(s.equippedOutfit);
    engine.setHairStyle(s.hairStyle);
    engine.setWeather(s.weather);
    const crop = CROPS.find((c) => c.id === s.farmCrop) ?? CROPS[0];
    engine.setFarmVisual(s.farmStage, s.farmGrowth, s.farmStage === 'ready' ? crop.readyHex : crop.colorHex);

    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      tryLockLandscape();
    };
    const syncOrientation = () => {
      const portrait = window.innerHeight > window.innerWidth;
      isPortraitRef.current = portrait;
      setIsPortraitViewport(portrait);
      engine.setRotatedLandscape(portrait);
    };
    const onFirstGesture = () => {
      tryLockLandscape();
    };
    syncOrientation();
    tryLockLandscape();
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('resize', syncOrientation);
    window.addEventListener('orientationchange', syncOrientation);
    window.addEventListener('pointerdown', onFirstGesture, { once: true, passive: true });

    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('resize', syncOrientation);
      window.removeEventListener('orientationchange', syncOrientation);
      window.removeEventListener('pointerdown', onFirstGesture);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Sync all 4 individual farm plots visuals whenever any plot changes
  useEffect(() => {
    save.farmPlots.forEach((p, idx) => {
      const crop = CROPS.find((c) => c.id === p.crop) ?? CROPS[0];
      engineRef.current?.setFarmPlotVisual(
        idx,
        p.owned,
        p.stage,
        p.growth,
        p.stage === 'ready' ? crop.readyHex : crop.colorHex,
      );
    });
  }, [save.farmPlots]);

  // Refresh discovered GLB files from /models/manifest.json on mount & when opening Car Select
  useEffect(() => {
    let active = true;
    resolveAllVehicleModels()
      .then((map) => {
        if (active) setVehicleModelsMap(map);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [modal?.type]);

  // Sync active GPS map waypoint to the 3D ground chevron arrow trail!
  useEffect(() => {
    if (waypoint && waypoint.env === env) {
      engineRef.current?.setWaypoint(waypoint.x, waypoint.z);
    } else {
      engineRef.current?.clearWaypoint();
    }
  }, [waypoint, env]);

  // Real-Life Multi-Step Active Job Tracker (Drive taxi / deliver orders / walk job stops — NO 10s idle timer!)
  const activeJobRef = useRef(activeJob);
  activeJobRef.current = activeJob;
  const hudPosRef = useRef({ x: hud.playerX, z: hud.playerZ, env });
  hudPosRef.current = { x: hud.playerX, z: hud.playerZ, env };

  useEffect(() => {
    engineRef.current?.setWorkingJob(false);
    if (!activeJob) return;
    const step = activeJob.steps[activeJob.stepIndex];
    if (step && env === activeJob.env) {
      engineRef.current?.setWaypoint(step.x, step.z);
    }
  }, [activeJob, env]);

  useEffect(() => {
    if (!activeJob) return;
    let advancing = false;
    const id = window.setInterval(() => {
      if (advancing) return;
      const cur = activeJobRef.current;
      if (!cur) return;
      const pos = hudPosRef.current;
      if (pos.env !== cur.env) return;
      const step = cur.steps[cur.stepIndex];
      if (!step) return;
      const dist = Math.hypot(pos.x - step.x, pos.z - step.z);
      if (dist <= step.radius) {
        advancing = true;
        const stepFare = step.farePkr ?? 0;
        const nextIdx = cur.stepIndex + 1;
        const isLast = nextIdx >= cur.steps.length;

        engineRef.current?.playSfx('cash');
        if (isLast) {
          setActiveJob(null);
          engineRef.current?.clearWaypoint();
          updateSave((s) => ({
            ...s,
            cash: s.cash + stepFare,
            totalEarned: s.totalEarned + stepFare,
            jobsDoneCount: s.jobsDoneCount + 1,
            energy: clampNeed(s.energy - cur.energyCost),
            hunger: clampNeed(s.hunger - cur.hungerCost),
            thirst: clampNeed(s.thirst - 6),
            transactions: addLedger(s, `Completed Job: ${cur.title}`, cur.earnedSoFar + stepFare),
          }));
          showToast(`${step.doneToast} · Total: +${formatRs(cur.earnedSoFar + stepFare)}`);
        } else {
          const nextStep = cur.steps[nextIdx];
          if (stepFare > 0) {
            updateSave((s) => ({
              ...s,
              cash: s.cash + stepFare,
              totalEarned: s.totalEarned + stepFare,
            }));
          }
          setActiveJob({
            ...cur,
            stepIndex: nextIdx,
            earnedSoFar: cur.earnedSoFar + stepFare,
          });
          engineRef.current?.setWaypoint(nextStep.x, nextStep.z);
          showToast(step.doneToast);
        }
        window.setTimeout(() => { advancing = false; }, 600);
      }
    }, 220);
    return () => window.clearInterval(id);
  }, [activeJob !== null, showToast, updateSave]);

  // Real-life needs, multi-crop growth, worker/tubewell automation & livestock dairy production tick
  useEffect(() => {
    const timer = window.setInterval(() => {
      setSave((prev) => {
        const isResting = hud.mode === 'rest';
        const isDriving = hud.mode === 'vehicle';
        const bedBonus = prev.ownedFurniture.includes('bed_set') ? 1.45 : 1.0;
        const nextHunger = clampNeed(prev.hunger - (isResting ? 0.015 : 0.038));
        const nextThirst = clampNeed(prev.thirst - (isResting ? 0.02 : 0.048));
        const nextEnergy = isResting
          ? clampNeed(prev.energy + 2.4 * bedBonus)
          : clampNeed(prev.energy - 0.028);
        const nextSleep = isResting
          ? clampNeed(prev.sleep + 2.6 * bedBonus)
          : clampNeed(prev.sleep - 0.024);
        const nextHygiene = clampNeed(prev.hygiene - 0.018);

        let nextHealth = prev.health;
        if (nextHunger < 10 || nextThirst < 10 || nextSleep < 8) {
          nextHealth = clampNeed(prev.health - 0.14);
        } else if ((isResting || (nextHunger > 45 && nextThirst > 45)) && prev.health < 100) {
          nextHealth = clampNeed(prev.health + (isResting ? 0.65 : 0.2));
        }

        // Grow ALL 4 individual owned farm plots independently + Rs. 500/hr Khet Helper AUTO-WORKS everything!
        const workerBoost = prev.workerHired ? 1.55 : 1.0;
        const seederBoost = prev.ownedMachinery.includes('seeder') ? 1.2 : 1.0;
        let autoHarvestedBags: Record<string, number> = {};
        let autoHarvestCount = 0;
        const nextPlots = prev.farmPlots.map((plot) => {
          if (!plot.owned) return plot;
          const pCrop = CROPS.find((c) => c.id === plot.crop) ?? CROPS[0];
          let st = plot.stage;
          let gr = plot.growth;
          if (prev.workerHired) {
            if (st === 'empty') {
              st = 'plowed';
              gr = 0;
            } else if (st === 'plowed') {
              st = 'planted';
              gr = 4;
            } else if (st === 'planted') {
              st = 'watered';
            } else if (st === 'ready') {
              const bagKey = `crop_${pCrop.id}`;
              autoHarvestedBags[bagKey] = (autoHarvestedBags[bagKey] ?? 0) + 1;
              autoHarvestCount += 1;
              st = 'plowed';
              gr = 0;
            }
          } else if (prev.ownedMachinery.includes('tubewell') && st === 'planted') {
            st = 'watered';
          }
          if (st === 'planted' || st === 'watered') {
            const base = st === 'watered' ? pCrop.growSpeed : pCrop.growSpeed * 0.35;
            gr = Math.min(100, gr + base * workerBoost * seederBoost);
            if (gr >= 100) st = 'ready';
          }
          return st === plot.stage && gr === plot.growth ? plot : { ...plot, stage: st, growth: gr };
        });
        const nextStage = nextPlots[0].stage;
        const nextGrowth = nextPlots[0].growth;
        const nextInventory = autoHarvestCount > 0 ? { ...prev.inventory } : prev.inventory;
        if (autoHarvestCount > 0) {
          for (const [k, v] of Object.entries(autoHarvestedBags)) {
            nextInventory[k] = (nextInventory[k] ?? 0) + v;
          }
        }
        // Real-life Rs. 500/hr Khet Helper salary settled smoothly every minute
        let nextCash = prev.cash;
        let nextFarmPayMs = prev.farmHelperLastPayMs;
        if (prev.workerHired) {
          const nowMs = Date.now();
          if (!nextFarmPayMs) {
            nextFarmPayMs = nowMs;
          } else if (nowMs - nextFarmPayMs >= 60000) {
            const mins = Math.floor((nowMs - nextFarmPayMs) / 60000);
            const wage = Math.round((mins / 60) * FARM_HELPER_WAGE_PKR_PER_HOUR);
            if (wage > 0) {
              nextCash = Math.max(0, nextCash - wage);
              nextFarmPayMs = nowMs;
            }
          }
        }

        // Livestock dairy milk, goat milk, eggs & wool production
        const animalCount =
          prev.livestock.buffalo +
          prev.livestock.cow +
          prev.livestock.goat +
          prev.livestock.sheep +
          prev.livestock.hens;
        const nextDairyFed = animalCount > 0 ? clampNeed(prev.dairyFed - 0.3) : prev.dairyFed;
        const nextDairyClean = animalCount > 0 ? clampNeed(prev.dairyClean - 0.24) : prev.dairyClean;
        const nextDairyHealth =
          animalCount > 0 && (nextDairyFed < 20 || nextDairyClean < 20)
            ? clampNeed(prev.dairyHealth - 0.35)
            : clampNeed(prev.dairyHealth + 0.08);
        let nextDairyReady = prev.dairyReady;
        if (animalCount > 0 && nextDairyFed > 12 && nextDairyHealth > 25 && nextDairyReady < 100) {
          const shedBoost = 1 + (prev.shedLevel - 1) * 0.32;
          nextDairyReady = Math.min(100, nextDairyReady + 2.4 * shedBoost);
        }

        // Gentle vehicle wear when actively moving
        const nextCond =
          isDriving && hud.speedKmh > 6
            ? clampNeed(prev.vehicleCondition - 0.14)
            : prev.vehicleCondition;

        const next: SaveState = {
          ...prev,
          cash: nextCash,
          inventory: nextInventory,
          hunger: nextHunger,
          thirst: nextThirst,
          energy: nextEnergy,
          sleep: nextSleep,
          hygiene: nextHygiene,
          health: nextHealth,
          farmStage: nextStage,
          farmGrowth: nextGrowth,
          farmPlots: nextPlots,
          farmHelperLastPayMs: nextFarmPayMs,
          wheatHarvested: prev.wheatHarvested + autoHarvestCount,
          dairyFed: nextDairyFed,
          dairyClean: nextDairyClean,
          dairyHealth: nextDairyHealth,
          dairyReady: nextDairyReady,
          vehicleCondition: nextCond,
        };
        saveRef.current = next;
        writeSaveState(next);
        return next;
      });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [hud.mode, hud.speedKmh]);

  // Optional smooth Auto Day/Night Cycle
  useEffect(() => {
    if (!save.autoCycle) return;
    const order: TimeOfDay[] = ['morning', 'noon', 'golden', 'dusk'];
    const id = window.setInterval(() => {
      setTimeOfDay((curr) => {
        const next = order[(order.indexOf(curr) + 1) % order.length];
        engineRef.current?.setTimeOfDay(next);
        return next;
      });
    }, 45000);
    return () => window.clearInterval(id);
  }, [save.autoCycle]);

  const switchEnvironment = useCallback(
    (target: EnvironmentId) => {
      if (target === env) return;
      setEnv(target);
      setModal(null);
      setWaypoint(null);
      driveStateRef.current = { left: false, right: false, throttle: false, brake: false };
      setDriveButtons({ left: false, right: false, throttle: false, brake: false });
      engineRef.current?.setDriveInput(driveStateRef.current);
      engineRef.current?.setEnvironment(target);
      engineRef.current?.playSfx('click');
      showToast(target === 'city' ? 'Arrived in City Boulevard' : 'Arrived in Punjab Village');
    },
    [env, showToast],
  );

  // Contextual action handler (On Foot)
  const handleInteract = useCallback(() => {
    const engine = engineRef.current;
    const target = hud.nearbyInteraction;
    if (!engine || !target) return;

    if (target.kind === 'vehicle') {
      const entered = engine.enterVehicle(target.vehicleId);
      if (entered) {
        setJoyKnob({ x: 0, y: 0 });
        joyNormRef.current = { x: 0, y: 0 };
        engine.setJoystick(0, 0, false);
        showToast(`Driving ${entered.name}`);
      }
      return;
    }

    if (target.kind === 'shop' && target.shopType) {
      engine.playSfx('click');
      setModal({ type: 'shop', title: target.label, shopType: target.shopType });
      return;
    }

    if (target.kind === 'water') {
      engine.playSfx('water');
      updateSave((prev) => ({
        ...prev,
        thirst: clampNeed(prev.thirst + 48),
        hygiene: clampNeed(prev.hygiene + 38),
      }));
      showToast('Fresh water! Thirst & Hygiene restored');
      return;
    }

    if (target.kind === 'home') {
      engine.startRest('sit');
      showToast('Sitting on charpai — choose Lie Down or Sleep');
      return;
    }

    if (target.kind === 'farm_plot' && typeof target.plotIndex === 'number') {
      engine.playSfx('click');
      setModal({ type: 'farm_plot', plotIndex: target.plotIndex });
      return;
    }

    if (target.kind === 'farm') {
      engine.playSfx('click');
      setModal({ type: 'farm_plot', plotIndex: 0 });
      return;
    }

    if (target.kind === 'mandi') {
      engine.playSfx('click');
      setModal({ type: 'mandi' });
      return;
    }

    if (target.kind === 'dairy') {
      engine.playSfx('click');
      setModal({ type: 'dairy' });
      return;
    }

    if (target.kind === 'milk_point') {
      engine.playSfx('click');
      setModal({ type: 'milk_point' });
      return;
    }

    if (target.kind === 'egg_nest') {
      engine.playSfx('click');
      setModal({ type: 'egg_nest' });
      return;
    }

    if (target.kind === 'goat_pen') {
      engine.playSfx('click');
      setModal({ type: 'goat_pen' });
      return;
    }

    if (target.kind === 'home_kitchen') {
      engine.playSfx('click');
      setModal({ type: 'home_kitchen' });
      return;
    }

    if (target.kind === 'home_nalka') {
      engine.playSfx('water');
      updateSave((prev) => ({
        ...prev,
        thirst: 100,
        hygiene: clampNeed(prev.hygiene + 22),
      }));
      showToast('Home Nalka (Unlimited Water!) — Thirst 100%');
      return;
    }

    if (target.kind === 'home_bed') {
      engine.playSfx('click');
      updateSave((prev) => ({
        ...prev,
        energy: 100,
        sleep: 100,
        health: clampNeed(prev.health + 12),
        day: prev.day + 1,
      }));
      showToast('Slept comfortably in your bedroom! Energy & Sleep 100%');
      return;
    }

    if (target.kind === 'home_bath') {
      engine.playSfx('water');
      updateSave((prev) => ({
        ...prev,
        hygiene: 100,
        health: clampNeed(prev.health + 8),
      }));
      showToast('Fresh home shower (Free!) — Hygiene 100%');
      return;
    }

    if (target.kind === 'home_wardrobe') {
      engine.playSfx('click');
      setModal({ type: 'bag', tab: 'outfits' });
      return;
    }

    if (target.kind === 'home_tv') {
      engine.playSfx('click');
      updateSave((prev) => ({
        ...prev,
        energy: clampNeed(prev.energy + 20),
        sleep: clampNeed(prev.sleep + 15),
      }));
      showToast('Relaxed on sofa watching TV! Energy +20%');
      return;
    }

    if (target.kind === 'dairy_shop') {
      engine.playSfx('click');
      setModal({ type: 'dairy_shop' });
      return;
    }

    if (target.kind === 'showroom') {
      engine.playSfx('click');
      setShowroomTab('business');
      setModal({ type: 'showroom' });
      return;
    }

    if (target.kind === 'new_car_market') {
      engine.playSfx('click');
      setModal({ type: 'new_car_market' });
      return;
    }

    if (target.kind === 'used_car_market') {
      engine.playSfx('click');
      setModal({ type: 'used_car_market' });
      return;
    }

    if (target.kind === 'garage') {
      engine.playSfx('click');
      setModal({ type: 'garage' });
      return;
    }

    if (target.kind === 'jobs') {
      engine.playSfx('click');
      if (target.jobId) setModal({ type: 'job_site', jobId: target.jobId });
      else setModal({ type: 'jobs' });
      return;
    }

    if (target.kind === 'bank') {
      engine.playSfx('click');
      setModal({ type: 'bag', tab: 'bank' });
      return;
    }

    if (target.kind === 'property' && target.propertyId) {
      engine.playSfx('click');
      setModal({ type: 'property', propertyId: target.propertyId });
      return;
    }

    if (target.kind === 'travel' && target.targetEnv) {
      switchEnvironment(target.targetEnv);
    }
  }, [hud.nearbyInteraction, showToast, switchEnvironment, updateSave]);

  const handleExitVehicle = useCallback(() => {
    driveStateRef.current = { left: false, right: false, throttle: false, brake: false };
    setDriveButtons({ left: false, right: false, throttle: false, brake: false });
    engineRef.current?.setDriveInput(driveStateRef.current);
    engineRef.current?.exitVehicle();
  }, []);

  const handleSleepNextDay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.playSfx('eat');
    const prev = saveRef.current;
    const staffSalaries =
      prev.showroomStaff * 500 + prev.garageMechanics * 450;
    const passiveRent = Object.entries(prev.ownedProperties).reduce((sum, [pid, lvl]) => {
      if (pid === prev.activePropertyId) return sum;
      const p = PROPERTIES.find((x) => x.id === pid);
      return sum + (p ? Math.round(p.dailyRent * (1 + (lvl - 1) * 0.45)) : 0);
    }, 0);
    const passiveBusiness =
      (prev.showroomOwned ? prev.showroomStaff * (950 + prev.showroomLevel * 250) : 0) +
      (prev.garageOwned ? prev.garageMechanics * (750 + prev.garageLevel * 220) : 0) +
      passiveRent;
    const washBonus = prev.ownedFurniture.includes('washing_machine') ? 35 : 0;
    const netBusiness = passiveBusiness - staffSalaries;

    updateSave((s) => {
      const nextCash = Math.max(0, s.cash + netBusiness);
      let nextLedger = s.transactions;
      if (passiveRent > 0) {
        nextLedger = addLedger({ ...s, day: s.day + 1, transactions: nextLedger }, 'House Rental Income', passiveRent);
      }
      if (passiveBusiness - passiveRent > 0) {
        nextLedger = addLedger({ ...s, day: s.day + 1, transactions: nextLedger }, 'Business Staff Income', passiveBusiness - passiveRent);
      }
      if (staffSalaries > 0) {
        nextLedger = addLedger({ ...s, day: s.day + 1, transactions: nextLedger }, 'Staff Salaries', -staffSalaries);
      }
      return {
        ...s,
        day: s.day + 1,
        energy: 100,
        sleep: 100,
        hygiene: clampNeed(s.hygiene + washBonus),
        health: clampNeed(s.health + 30),
        cash: nextCash,
        totalEarned: s.totalEarned + passiveBusiness,
        showroomProfit: s.showroomProfit + (s.showroomOwned ? s.showroomStaff * (950 + s.showroomLevel * 250) : 0),
        dairyReady: Math.min(100, s.dairyReady + 45),
        transactions: nextLedger,
      };
    });
    setTimeOfDay('morning');
    engine.setTimeOfDay('morning');
    engine.startRest('lie');
    showToast(
      netBusiness !== 0
        ? `Day ${prev.day + 1} · Net Income: ${netBusiness > 0 ? '+' : ''}${formatRs(netBusiness)}`
        : `Good Morning! Day ${prev.day + 1} — Energy & Sleep 100%`,
    );
  }, [showToast, updateSave]);

  // --- Personal Bike Summon & Full Real-Life Home Actions ---
  const handleCallMyBike = useCallback(() => {
    const ok = engineRef.current?.summonBike();
    if (ok) {
      showToast('Your Honda 70cc Bike is parked right beside you!');
    } else {
      showToast('Step out of vehicle first to call your bike.');
    }
  }, [showToast]);

  const handleEatHomeMeal = useCallback(() => {
    const hasFridge = saveRef.current.ownedFurniture.includes('fridge');
    const hasDining = saveRef.current.ownedFurniture.includes('dining_table');
    const hungerGain = (hasFridge ? 62 : 42) + (hasDining ? 12 : 0);
    const healthGain = hasFridge ? 10 : 4;
    engineRef.current?.playSfx('eat');
    updateSave((p) => ({
      ...p,
      hunger: clampNeed(p.hunger + hungerGain),
      energy: clampNeed(p.energy + 12),
      health: clampNeed(p.health + healthGain),
    }));
    showToast(
      hasFridge
        ? `Fresh home meal from Fridge! Hunger +${hungerGain}% · Health +${healthGain}%`
        : `Warm home roti & salan! Hunger +${hungerGain}%`,
    );
  }, [showToast, updateSave]);

  const handleDrinkHomeWater = useCallback(() => {
    engineRef.current?.playSfx('water');
    updateSave((p) => ({
      ...p,
      thirst: 100,
      health: clampNeed(p.health + 4),
    }));
    showToast('Drank clean cold home water! Thirst 100%');
  }, [showToast, updateSave]);

  const handleShowerHome = useCallback(() => {
    const hasWash = saveRef.current.ownedFurniture.includes('washing_machine');
    engineRef.current?.playSfx('water');
    updateSave((p) => ({
      ...p,
      hygiene: 100,
      health: clampNeed(p.health + (hasWash ? 14 : 10)),
      energy: clampNeed(p.energy + 8),
    }));
    showToast(hasWash ? 'Fresh shower & clean laundry! Hygiene 100%' : 'Fresh shower! Hygiene 100%');
  }, [showToast, updateSave]);

  const handleWatchTv = useCallback(() => {
    if (!saveRef.current.ownedFurniture.includes('led_tv')) {
      showToast('Buy 42" Smart LED TV at Lahore Electronics first!');
      return;
    }
    engineRef.current?.playSfx('click');
    updateSave((p) => ({
      ...p,
      energy: clampNeed(p.energy + 20),
      sleep: clampNeed(p.sleep + 10),
    }));
    showToast('Relaxed watching Smart LED TV! Energy +20% · Sleep +10%');
  }, [showToast, updateSave]);

  const handleRestSofa = useCallback(() => {
    if (!saveRef.current.ownedFurniture.includes('sofa_set')) {
      showToast('Buy 5-Seater Sofa Set at Home Furniture first!');
      return;
    }
    engineRef.current?.playSfx('click');
    updateSave((p) => ({
      ...p,
      energy: clampNeed(p.energy + 25),
      sleep: clampNeed(p.sleep + 12),
    }));
    showToast('Rested comfortably on Sofa Set! Energy +25% · Sleep +12%');
  }, [showToast, updateSave]);

  const handleGuideToHomeShop = useCallback(
    (itemId: string) => {
      const isElec = STORE_CATALOGS.electronics.includes(itemId);
      const markerId = isElec ? 'c_electronics' : 'c_furniture';
      const target = CITY_MARKERS.find((m) => m.id === markerId);
      if (!target) return;
      if (env !== 'city') {
        switchEnvironment('city');
        setTimeout(() => {
          setWaypoint({ env: 'city', id: target.id, label: target.label, x: target.x, z: target.z });
        }, 120);
        showToast(`Travelling to City · GPS set to ${target.label}`);
      } else {
        setWaypoint({ env: 'city', id: target.id, label: target.label, x: target.x, z: target.z });
        showToast(`GPS set to ${target.label}`);
      }
      setModal(null);
    },
    [env, showToast, switchEnvironment],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyE') {
        if (hud.mode === 'vehicle') handleExitVehicle();
        else if (hud.mode === 'rest') engineRef.current?.stopRest();
        else handleInteract();
      } else if (e.code === 'KeyH' && hud.mode === 'vehicle') {
        engineRef.current?.honkVehicle();
      } else if (e.code === 'KeyM') {
        setModal((m) => (m?.type === 'map' ? null : { type: 'map' }));
      } else if (e.code === 'KeyB') {
        setModal((m) => (m?.type === 'bag' ? null : { type: 'bag', tab: 'items' }));
      } else if (e.code === 'KeyC') {
        engineRef.current?.cycleCameraMode();
      } else if (e.code === 'Escape') {
        setModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hud.mode, handleExitVehicle, handleInteract]);

  // Virtual Joystick handlers (multitouch-safe)
  const updateJoystickFromEvent = (clientX: number, clientY: number) => {
    const pad = joystickPadRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    const rawDx = clientX - cx;
    const rawDy = clientY - cy;
    let dx = isPortraitRef.current ? rawDy : rawDx;
    let dy = isPortraitRef.current ? -rawDx : rawDy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyKnob({ x: dx, y: dy });
    const nx = dx / maxR;
    const ny = dy / maxR;
    joyNormRef.current = { x: nx, y: ny };
    engineRef.current?.setJoystick(nx, ny, runLocked);
  };

  const onJoyDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    joyPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const onJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateJoystickFromEvent(e.clientX, e.clientY);
  };

  const onJoyUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (joyPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setJoyKnob({ x: 0, y: 0 });
    joyNormRef.current = { x: 0, y: 0 };
    engineRef.current?.setJoystick(0, 0, runLocked);
  };

  const setDriveKey = (key: keyof typeof driveStateRef.current, active: boolean) => {
    driveStateRef.current = { ...driveStateRef.current, [key]: active };
    engineRef.current?.setDriveInput(driveStateRef.current);
    setDriveButtons({ ...driveStateRef.current });
  };

  const makeDriveBtnHandlers = (key: keyof typeof driveStateRef.current) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      setDriveKey(key, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.stopPropagation();
      setDriveKey(key, false);
    },
    onPointerCancel: (e: React.PointerEvent) => {
      e.stopPropagation();
      setDriveKey(key, false);
    },
    onPointerLeave: () => {
      if (driveStateRef.current[key]) setDriveKey(key, false);
    },
  });

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        try {
          await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
        } catch {
          await document.documentElement.requestFullscreen();
        }
        tryLockLandscape();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      tryLockLandscape();
    }
  };

  // Economy & Life Actions (Village rates lower, City rates higher!)
  const buyItem = (itemId: string) => {
    const def = SHOP_ITEMS[itemId];
    if (!def) return;
    const isHomeItem = def.category === 'electronics' || def.category === 'furniture';
    if (isHomeItem && save.ownedFurniture.includes(itemId)) {
      showToast(`${def.name} is already placed in your home`);
      return;
    }
    const price = isHomeItem ? def.price : getRegionalPrice(def.price, env, 'buy');
    if (save.cash < price) {
      showToast(`Need ${formatRs(price)}`);
      return;
    }
    engineRef.current?.playSfx('cash');
    if (isHomeItem) {
      updateSave((prev) => ({
        ...prev,
        cash: prev.cash - price,
        ownedFurniture: [...prev.ownedFurniture, itemId],
        transactions: addLedger(prev, `Bought ${def.name}`, -price),
      }));
      showToast(`Delivered ${def.name} to your Home!`);
      return;
    }
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - price,
      inventory: { ...prev.inventory, [itemId]: (prev.inventory[itemId] ?? 0) + 1 },
      transactions: addLedger(prev, `Bought ${def.name} (${env === 'city' ? 'City' : 'Village'})`, -price),
    }));
    showToast(`Bought ${def.name} for ${formatRs(price)}`);
  };

  const sellItemAtMarket = (itemId: string) => {
    const def = SHOP_ITEMS[itemId];
    const count = save.inventory[itemId] ?? 0;
    if (!def || !def.sellPrice || count < 1) return;
    const payout = getRegionalPrice(def.sellPrice, env, 'sell');
    engineRef.current?.playSfx('cash');
    const isDairy = itemId === 'milk' || itemId === 'goat_milk' || itemId === 'eggs' || itemId === 'wool';
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash + payout,
      totalEarned: prev.totalEarned + payout,
      dairySoldCount: prev.dairySoldCount + (isDairy ? 1 : 0),
      inventory: { ...prev.inventory, [itemId]: Math.max(0, count - 1) },
      transactions: addLedger(prev, `Sold ${def.name} (${env === 'city' ? 'City Mandi' : 'Village'})`, payout),
    }));
    showToast(`Sold ${def.name} for ${formatRs(payout)}!`);
  };

  const sellItemsAllAtMarket = (itemIds: string[], label: string) => {
    let total = 0;
    let dairyUnits = 0;
    const invUpdates: Record<string, number> = {};
    for (const id of itemIds) {
      const def = SHOP_ITEMS[id];
      const count = save.inventory[id] ?? 0;
      if (!def || !def.sellPrice || count < 1) continue;
      total += getRegionalPrice(def.sellPrice, env, 'sell') * count;
      if (id === 'milk' || id === 'goat_milk' || id === 'eggs' || id === 'wool') dairyUnits += count;
      invUpdates[id] = 0;
    }
    if (total <= 0) {
      showToast('No items in bag to sell');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash + total,
      totalEarned: prev.totalEarned + total,
      dairySoldCount: prev.dairySoldCount + dairyUnits,
      inventory: { ...prev.inventory, ...invUpdates },
      transactions: addLedger(prev, `Sold ${label} (${env === 'city' ? 'City +50%' : 'Village'})`, total),
    }));
    showToast(`Sold ${label} for ${formatRs(total)}!`);
  };

  const useItem = (itemId: string) => {
    const def = SHOP_ITEMS[itemId];
    const count = save.inventory[itemId] ?? 0;
    if (!def || count < 1) return;

    if (def.category === 'seed' || def.category === 'fertilizer') {
      showToast('Open the village Farm Plot to use seeds & fertilizer');
      return;
    }
    if (def.category === 'produce') {
      if (itemId.startsWith('crop_')) {
        showToast('Sell at Village Sabzi Mandi or +50% in City Wholesale Mandi!');
      } else if (itemId === 'wool') {
        showToast('Sell at Milk & Egg Dairy Shop or +50% in City Market!');
      } else {
        showToast('Open Dairy & Livestock pen to feed fodder');
      }
      return;
    }
    if (def.category === 'fuel') {
      if (hud.mode !== 'vehicle') {
        showToast('Sit on a vehicle first to refuel it');
        return;
      }
      const ok = engineRef.current?.refuelActiveVehicle(45);
      if (!ok) return;
      updateSave((prev) => ({
        ...prev,
        inventory: { ...prev.inventory, [itemId]: Math.max(0, count - 1) },
      }));
      showToast('Refueled +45%');
      return;
    }

    engineRef.current?.playSfx(
      def.category === 'drink' || def.category === 'hygiene' ? 'water' : 'eat',
    );
    updateSave((prev) => ({
      ...prev,
      hunger: clampNeed(prev.hunger + (def.hunger ?? 0)),
      thirst: clampNeed(prev.thirst + (def.thirst ?? 0)),
      energy: clampNeed(prev.energy + (def.energy ?? 0)),
      sleep: clampNeed(prev.sleep + (def.sleep ?? 0)),
      health: clampNeed(prev.health + (def.health ?? 0)),
      hygiene: clampNeed(prev.hygiene + (def.hygiene ?? 0)),
      inventory: { ...prev.inventory, [itemId]: Math.max(0, count - 1) },
    }));
    showToast(`Used ${def.name}`);
  };

  const buyOrEquipOutfit = (outfitId: string) => {
    const o = ALL_OUTFITS.find((x) => x.id === outfitId);
    if (!o) return;
    if (save.ownedOutfits.includes(outfitId)) {
      engineRef.current?.setOutfit(outfitId);
      engineRef.current?.playSfx('click');
      updateSave((prev) => ({ ...prev, equippedOutfit: outfitId }));
      showToast(`Wearing ${o.label}`);
      return;
    }
    if (save.cash < o.price) {
      showToast('Not enough cash');
      return;
    }
    engineRef.current?.setOutfit(outfitId);
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - o.price,
      ownedOutfits: [...prev.ownedOutfits, outfitId],
      equippedOutfit: outfitId,
    }));
    showToast(`Bought & equipped ${o.label}`);
  };

  const applyHairStyle = (styleId: HairStyleIdLike) => {
    const h = HAIR_STYLES.find((x) => x.id === styleId);
    if (!h) return;
    if (save.hairStyle === styleId) {
      showToast('Already wearing this hairstyle');
      return;
    }
    if (save.cash < h.price) {
      showToast('Not enough cash');
      return;
    }
    engineRef.current?.setHairStyle(styleId);
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - h.price,
      hairStyle: styleId,
      hygiene: clampNeed(prev.hygiene + 22),
    }));
    showToast(`Fresh ${h.label}!`);
  };

  const activeCrop = CROPS.find((c) => c.id === save.farmCrop) ?? CROPS[0];

  const handleFarmAction = (action: 'plow' | 'plant' | 'water' | 'fertilize' | 'harvest') => {
    const engine = engineRef.current;
    if (!engine) return;
    if (action === 'plow') {
      updateSave((prev) => ({
        ...prev,
        farmStage: 'plowed',
        farmGrowth: 0,
        energy: clampNeed(prev.energy - 5),
      }));
      engine.playSfx('click');
      showToast('Soil plowed! Select a crop to plant');
    } else if (action === 'plant') {
      const crop = CROPS.find((c) => c.id === selectedCropId) ?? CROPS[0];
      if (save.cash < crop.seedPrice) {
        showToast(`Need ${formatRs(crop.seedPrice)} for ${crop.name} seeds`);
        return;
      }
      updateSave((prev) => ({
        ...prev,
        cash: prev.cash - crop.seedPrice,
        farmCrop: crop.id,
        farmStage: 'planted',
        farmGrowth: 8,
        energy: clampNeed(prev.energy - 4),
      }));
      engine.playSfx('cash');
      showToast(`Planted ${crop.name} (${crop.urdu})`);
    } else if (action === 'water') {
      updateSave((prev) => ({ ...prev, farmStage: 'watered' }));
      engine.playSfx('water');
      showToast('Crop watered! Growing faster');
    } else if (action === 'fertilize') {
      if ((save.inventory.fertilizer ?? 0) < 1) {
        if (save.cash < 250) {
          showToast('Need Rs. 250 for Urea Fertilizer');
          return;
        }
        updateSave((prev) => {
          const g = Math.min(100, prev.farmGrowth + 40);
          return {
            ...prev,
            cash: prev.cash - 250,
            farmGrowth: g,
            farmStage: g >= 100 ? 'ready' : prev.farmStage,
          };
        });
      } else {
        updateSave((prev) => {
          const g = Math.min(100, prev.farmGrowth + 40);
          return {
            ...prev,
            inventory: { ...prev.inventory, fertilizer: Math.max(0, (prev.inventory.fertilizer ?? 0) - 1) },
            farmGrowth: g,
            farmStage: g >= 100 ? 'ready' : prev.farmStage,
          };
        });
      }
      engine.playSfx('water');
      showToast('Fertilizer applied! Growth +40%');
    } else if (action === 'harvest') {
      const cropKey = `crop_${activeCrop.id}`;
      const bags =
        (save.extraPlotOwned ? 2 : 1) +
        (save.ownedMachinery.includes('trolley') ? 1 : 0) +
        (save.ownedMachinery.includes('harvester') ? 1 : 0);
      const bonusCash = save.ownedMachinery.includes('cultivator') ? Math.round(activeCrop.sellPrice * 0.15) : 0;
      updateSave((prev) => ({
        ...prev,
        farmStage: 'empty',
        farmGrowth: 0,
        cash: prev.cash + bonusCash,
        totalEarned: prev.totalEarned + bonusCash,
        wheatHarvested: prev.wheatHarvested + 1,
        inventory: { ...prev.inventory, [cropKey]: (prev.inventory[cropKey] ?? 0) + bags },
        energy: clampNeed(prev.energy - 6),
        transactions: bonusCash > 0 ? addLedger(prev, `Harvest Bonus (${activeCrop.name})`, bonusCash) : prev.transactions,
      }));
      engine.playSfx('cash');
      showToast(`Harvested ${bags}× ${activeCrop.name}! Sell at Village Mandi or +50% in City Mandi!`);
    }
  };

  const handleBuyExtraPlot = () => {
    if (save.extraPlotOwned) return;
    if (save.cash < 22000) {
      showToast('Need Rs. 22,000 for 2nd Acre Zameen');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - 22000,
      extraPlotOwned: true,
      transactions: addLedger(prev, 'Bought 2nd Farm Acre', -22000),
    }));
    showToast('Bought 2nd Acre! Harvest yield almost doubled!');
  };

  const handleBuyMachinery = (id: string) => {
    const m = FARM_MACHINERY.find((x) => x.id === id);
    if (!m || save.ownedMachinery.includes(id)) return;
    if (save.cash < m.price) {
      showToast('Not enough cash');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - m.price,
      ownedMachinery: [...prev.ownedMachinery, id],
      transactions: addLedger(prev, `Bought ${m.name}`, -m.price),
    }));
    showToast(`Purchased ${m.name}!`);
  };

  const handleBuyAnimal = (animalId: AnimalId) => {
    const a = ANIMALS.find((x) => x.id === animalId);
    if (!a) return;
    if (save.cash < a.price) {
      showToast('Not enough cash');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - a.price,
      livestock: { ...prev.livestock, [animalId]: prev.livestock[animalId] + 1 },
      dairyFed: Math.min(100, prev.dairyFed + 15),
      transactions: addLedger(prev, `Bought ${a.name}`, -a.price),
    }));
    showToast(`Bought ${a.name}`);
  };

  const handleSellAnimal = (animalId: AnimalId) => {
    const a = ANIMALS.find((x) => x.id === animalId);
    if (!a || save.livestock[animalId] < 1) return;
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash + a.sellPrice,
      totalEarned: prev.totalEarned + a.sellPrice,
      livestock: { ...prev.livestock, [animalId]: Math.max(0, prev.livestock[animalId] - 1) },
      transactions: addLedger(prev, `Sold ${a.name}`, a.sellPrice),
    }));
    showToast(`Sold ${a.name} (+${formatRs(a.sellPrice)})`);
  };

  const handleFeedAnimals = () => {
    if ((save.inventory.fodder ?? 0) > 0) {
      updateSave((prev) => ({
        ...prev,
        inventory: { ...prev.inventory, fodder: Math.max(0, (prev.inventory.fodder ?? 0) - 1) },
        dairyFed: 100,
      }));
    } else if (save.cash >= 180) {
      updateSave((prev) => ({
        ...prev,
        cash: prev.cash - 180,
        dairyFed: 100,
        transactions: addLedger(prev, 'Cattle Fodder', -180),
      }));
    } else {
      showToast('Need Fodder or Rs. 180');
      return;
    }
    engineRef.current?.playSfx('eat');
    showToast('Animals fed (100%)');
  };

  const handleCleanDairy = () => {
    engineRef.current?.playSfx('water');
    updateSave((prev) => ({
      ...prev,
      dairyClean: 100,
      energy: clampNeed(prev.energy - 5),
      hygiene: clampNeed(prev.hygiene - 4),
    }));
    showToast('Animal shelter cleaned (100%)');
  };

  const handleVetCare = () => {
    if (save.cash < 300) {
      showToast('Need Rs. 300 for Vet Medicine');
      return;
    }
    engineRef.current?.playSfx('water');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - 300,
      dairyHealth: 100,
      transactions: addLedger(prev, 'Vet Checkup & Meds', -300),
    }));
    showToast('Vet care complete! Animal health 100%');
  };

  const handleBreedAnimals = () => {
    const canBreed = (Object.entries(save.livestock) as Array<[AnimalId, number]>).find(([, c]) => c >= 2);
    if (!canBreed) {
      showToast('Own at least 2 of any animal to breed a baby!');
      return;
    }
    if (save.cash < 600) {
      showToast('Need Rs. 600 breeding care cost');
      return;
    }
    const [aId] = canBreed;
    const def = ANIMALS.find((x) => x.id === aId)!;
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - 600,
      livestock: { ...prev.livestock, [aId]: prev.livestock[aId] + 1 },
      transactions: addLedger(prev, `Baby ${def.name} born`, -600),
    }));
    showToast(`Mubarak! New baby ${def.name} joined your farm!`);
  };

  const handleUpgradeShed = () => {
    if (save.shedLevel >= 3) return;
    const cost = save.shedLevel === 1 ? 14000 : 28000;
    if (save.cash < cost) {
      showToast(`Need ${formatRs(cost)} to upgrade shelter`);
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - cost,
      shedLevel: prev.shedLevel + 1,
      transactions: addLedger(prev, `Dairy Shed Lv.${prev.shedLevel + 1}`, -cost),
    }));
    showToast(`Shelter upgraded to Level ${save.shedLevel + 1}!`);
  };

  const handleCollectDairy = () => {
    if (save.dairyReady < 50) {
      showToast(`Dairy produce ${Math.round(save.dairyReady)}% ready — animals ko chara dein!`);
      return;
    }
    const shedBonus = save.shedLevel - 1;
    const milkYield = (save.livestock.buffalo * 4 + save.livestock.cow * 3) + (save.livestock.cow + save.livestock.buffalo > 0 ? shedBonus : 0);
    const goatMilkYield = save.livestock.goat * 2;
    const woolYield = save.livestock.sheep;
    const eggYield = save.livestock.hens > 0 ? save.livestock.hens + (shedBonus > 0 ? 1 : 0) : 0;
    if (milkYield + goatMilkYield + woolYield + eggYield <= 0) {
      showToast('Buy an animal first');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      dairyReady: Math.max(0, prev.dairyReady - 50),
      inventory: {
        ...prev.inventory,
        milk: (prev.inventory.milk ?? 0) + milkYield,
        goat_milk: (prev.inventory.goat_milk ?? 0) + goatMilkYield,
        eggs: (prev.inventory.eggs ?? 0) + eggYield,
        wool: (prev.inventory.wool ?? 0) + woolYield,
      },
    }));
    showToast(`Collected ${milkYield}L Milk, ${goatMilkYield}L Bakri Doodh, ${eggYield} Eggs, ${woolYield} Wool!`);
  };

  const handleDoJob = (jobId: string) => {
    if (activeJob) {
      showToast('Pehle mojuda job complete karein!');
      return;
    }
    const j = JOBS.find((x) => x.id === jobId);
    const plan = JOB_ROUTE_PLANS[jobId];
    if (!j || !plan) return;
    if (save.energy < j.energyCost) {
      showToast('Too tired! Rest on charpai or drink chai');
      return;
    }
    if (save.hunger < j.hungerCost) {
      showToast('Too hungry! Eat food first');
      return;
    }
    engineRef.current?.playSfx('click');
    setModal(null);
    setActiveJob({
      jobId: j.id,
      title: j.title,
      env: plan.env,
      pay: j.pay,
      energyCost: j.energyCost,
      hungerCost: j.hungerCost,
      steps: plan.steps,
      stepIndex: 0,
      earnedSoFar: 0,
    });
    if (env === plan.env) {
      if (plan.assignVehicleType) {
        const assigned = engineRef.current?.assignJobVehicle(plan.assignVehicleType, plan.assignVehicleId);
        if (assigned) {
          const isTaxi = plan.assignVehicleId === 'taxi' || plan.assignVehicleType === 'rickshaw';
          showToast(
            isTaxi
              ? `Taxi mil gayi! ${plan.steps[0].instruction}`
              : plan.assignVehicleId === 'ybr_125'
              ? `YBR 125 Bike mil gayi! ${plan.steps[0].instruction}`
              : `Honda 70 Bike mil gayi! ${plan.steps[0].instruction}`,
          );
          engineRef.current?.setWaypoint(plan.steps[0].x, plan.steps[0].z);
          return;
        }
      }
      engineRef.current?.setWaypoint(plan.steps[0].x, plan.steps[0].z);
      showToast(`Job shuru! ${plan.steps[0].instruction}`);
    } else {
      showToast(`Job shuru! Pehle GT Road se ${plan.env === 'city' ? 'City' : 'Village'} jayein`);
    }
  };

  const handleBuyVehicle = (vId: string) => {
    const v = VEHICLE_CATALOG.find((x) => x.id === vId);
    if (!v) return;
    if (save.ownedVehicles.includes(vId)) {
      showToast(`${v.name} is already owned`);
      return;
    }
    if (save.cash < v.price) {
      showToast('Not enough cash');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - v.price,
      ownedVehicles: [...prev.ownedVehicles, vId],
      transactions: addLedger(prev, `Bought ${v.name}`, -v.price),
    }));
    showToast(`Purchased ${v.name}!`);
  };

  // --- Car Showroom Business Handlers ---
  const handleBuyShowroom = () => {
    if (save.showroomOwned) return;
    if (save.cash < 45000) {
      showToast('Need Rs. 45,000 to buy Khan Autos Showroom');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - 45000,
      showroomOwned: true,
      transactions: addLedger(prev, 'Bought Car Showroom', -45000),
    }));
    showToast('Congratulations! You now own Khan Autos Showroom!');
  };

  const addCarToShowroomFloor = (spec: Omit<ShowroomCarListing, 'id' | 'askPrice'>, sourceLabel: string, isNewPurchase: boolean, isTradeIn = false) => {
    const maxSlots = 4 + save.showroomLevel * 2;
    if (save.showroomStock.length >= maxSlots) {
      showToast(`Showroom full (${maxSlots} slots). Sell a car or upgrade!`);
      return false;
    }
    if (save.cash < spec.buyPrice) {
      showToast(`Need ${formatRs(spec.buyPrice)}`);
      return false;
    }
    const askPrice = spec.isUsed ? Math.round(spec.buyPrice * 1.25) : Math.round(spec.buyPrice * 1.45);
    const entry: ShowroomCarListing = {
      ...spec,
      repairedAtGarage: !spec.isUsed,
      id: `${spec.name}_${Date.now()}_${Math.floor(Math.random() * 99)}`,
      askPrice,
    };
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - spec.buyPrice,
      newCarsBought: prev.newCarsBought + (isNewPurchase ? 1 : 0),
      customerTradeIns: prev.customerTradeIns + (isTradeIn ? 1 : 0),
      showroomStock: [...prev.showroomStock, entry],
      transactions: addLedger(prev, `${sourceLabel}: ${spec.name}`, -spec.buyPrice),
    }));
    return true;
  };

  const handleBuyNewCarFromLot = (idx: number) => {
    const spec = NEW_CAR_MARKET[idx];
    if (!spec) return;
    if (addCarToShowroomFloor(spec, 'New Car Lot', true)) {
      showToast(`Bought ${spec.name}! Parked in Khan Autos Showroom!`);
    }
  };

  const handleBuyUsedCarFromAuction = (idx: number) => {
    const spec = USED_CAR_AUCTION[idx];
    if (!spec) return;
    if (addCarToShowroomFloor(spec, 'Used Car Yard', false)) {
      showToast(`Bought ${spec.name}! Repair at Ustad Garage → Sell at 2× DOUBLE price!`);
    }
  };

  const handleBuyCustomerTradeIn = (idx: number) => {
    const deal = CUSTOMER_TRADE_INS[idx];
    if (!deal) return;
    if (addCarToShowroomFloor(deal.car, `Bought from ${deal.seller}`, false, true)) {
      showToast(`Bought ${deal.car.name} from ${deal.seller}! Repair & resell at 2× profit!`);
    }
  };

  const handlePrepShowroomCar = (carId: string) => {
    const car = save.showroomStock.find((c) => c.id === carId);
    if (!car) return;
    const cost = save.garageOwned ? 0 : 900;
    if (save.cash < cost) {
      showToast(`Need ${formatRs(cost)} to repair & wash car`);
      return;
    }
    engineRef.current?.playSfx('water');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - cost,
      showroomStock: prev.showroomStock.map((c) =>
        c.id === carId
          ? {
              ...c,
              condition: 100,
              clean: true,
              repairedAtGarage: true,
              // Repairing a Used Car unlocks FULL 2× DOUBLE resale price!
              askPrice: c.isUsed ? Math.round(c.buyPrice * 2.0) : Math.round(c.buyPrice * 1.55),
            }
          : c,
      ),
      transactions: cost > 0 ? addLedger(prev, `Garage Repair: ${car.name}`, -cost) : prev.transactions,
    }));
    showToast(car.isUsed ? `${car.name} repaired 100%! Ready to sell at 2× DOUBLE price!` : `${car.name} detailed & gleaming!`);
  };

  const handleSellShowroomCar = (carId: string) => {
    const car = save.showroomStock.find((c) => c.id === carId);
    if (!car) return;
    const bargainBonus = 1 + save.showroomLevel * 0.05 + (car.clean ? 0.04 : 0);
    const finalSale = Math.round(car.askPrice * bargainBonus);
    const profit = finalSale - car.buyPrice;
    const isFlippedUsed = Boolean(car.isUsed && car.repairedAtGarage);
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash + finalSale,
      totalEarned: prev.totalEarned + finalSale,
      showroomStock: prev.showroomStock.filter((c) => c.id !== carId),
      showroomSales: prev.showroomSales + 1,
      usedCarsFlipped: prev.usedCarsFlipped + (isFlippedUsed ? 1 : 0),
      showroomProfit: prev.showroomProfit + Math.max(0, profit),
      transactions: addLedger(prev, `Sold ${car.name}`, finalSale),
    }));
    showToast(`Sold ${car.name} for ${formatRs(finalSale)}! (Profit ${formatRs(profit)})`);
  };

  const handleHireShowroomManager = () => {
    if (save.showroomManagerHired) return;
    if (save.cash < 5000) {
      showToast('Need Rs. 5,000 signing fee to hire Manager (Rs. 1,000/hr PKR)');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - 5000,
      showroomManagerHired: true,
      showroomManagerLastPayMs: Date.now(),
      transactions: addLedger(prev, 'Hired Manager (Rs. 1,000/hr)', -5000),
    }));
    showToast('Showroom Manager hired! Salary: Rs. 1,000/hr (real-life time)');
  };

  const getManagerLiveStats = () => {
    if (!save.showroomManagerHired || !save.showroomManagerLastPayMs) return { mins: 0, earned: 0, salaryPkr: 0 };
    const elapsedHrs = Math.max(0, (Date.now() - save.showroomManagerLastPayMs) / 3600000);
    const lvlMult = 1 + (save.showroomLevel - 1) * 0.35;
    const salaryPkr = Math.round(elapsedHrs * STAFF_WAGE_PKR_PER_HOUR);
    const gross = Math.round(elapsedHrs * MANAGER_REVENUE_RS_PER_HOUR * lvlMult);
    return {
      mins: Math.floor(elapsedHrs * 60),
      salaryPkr,
      earned: Math.max(0, gross - salaryPkr),
    };
  };

  const handleCollectManagerEarnings = () => {
    const stats = getManagerLiveStats();
    if (stats.earned < 50) {
      showToast('Manager abhi kaam kar raha hai (Rs. 1,000/hr). Thora wait karein!');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash + stats.earned,
      totalEarned: prev.totalEarned + stats.earned,
      showroomManagerEarned: prev.showroomManagerEarned + stats.earned,
      showroomProfit: prev.showroomProfit + stats.earned,
      showroomManagerLastPayMs: Date.now(),
      transactions: addLedger(prev, `Manager Profit (Salary Rs. ${stats.salaryPkr} · ${stats.mins}m)`, stats.earned),
    }));
    showToast(`Collected ${formatRs(stats.earned)} net from Showroom Manager!`);
  };

  const handleHireGarageMechanic = () => {
    if (save.garageMechanicHired) return;
    if (save.cash < 4000) {
      showToast('Need Rs. 4,000 signing fee to hire Mechanic (Rs. 1,000/hr PKR)');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - 4000,
      garageMechanicHired: true,
      garageMechanicLastPayMs: Date.now(),
      transactions: addLedger(prev, 'Hired Mechanic (Rs. 1,000/hr)', -4000),
    }));
    showToast('Garage Mechanic hired! Salary: Rs. 1,000/hr (real-life time)');
  };

  const getMechanicLiveStats = () => {
    if (!save.garageMechanicHired || !save.garageMechanicLastPayMs) return { mins: 0, earned: 0, salaryPkr: 0 };
    const elapsedHrs = Math.max(0, (Date.now() - save.garageMechanicLastPayMs) / 3600000);
    const lvlMult = 1 + (save.garageLevel - 1) * 0.3;
    const salaryPkr = Math.round(elapsedHrs * STAFF_WAGE_PKR_PER_HOUR);
    const gross = Math.round(elapsedHrs * MECHANIC_REVENUE_RS_PER_HOUR * lvlMult);
    return {
      mins: Math.floor(elapsedHrs * 60),
      salaryPkr,
      earned: Math.max(0, gross - salaryPkr),
    };
  };

  const handleCollectMechanicEarnings = () => {
    const stats = getMechanicLiveStats();
    if (stats.earned < 50) {
      showToast('Mechanic abhi kaam kar raha hai (Rs. 1,000/hr). Thora wait karein!');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash + stats.earned,
      totalEarned: prev.totalEarned + stats.earned,
      garageMechanicEarned: prev.garageMechanicEarned + stats.earned,
      garageMechanicLastPayMs: Date.now(),
      garageJobsDone: prev.garageJobsDone + 1,
      transactions: addLedger(prev, `Mechanic Profit (Salary Rs. ${stats.salaryPkr} · ${stats.mins}m)`, stats.earned),
    }));
    showToast(`Collected ${formatRs(stats.earned)} net from Garage Mechanic!`);
  };

  const getMissionProgress = (mId: string): number => {
    switch (mId) {
      case 'm_harvest': return save.wheatHarvested;
      case 'm_dairy': return save.dairySoldCount;
      case 'm_jobs': return save.jobsDoneCount;
      case 'm_used_flip': return save.usedCarsFlipped;
      case 'm_new_dealer': return save.newCarsBought;
      case 'm_showroom_boss': return save.showroomSales;
      case 'm_garage_ustad': return save.garageOwned ? save.garageJobsDone : 0;
      case 'm_tycoon': return Object.keys(save.ownedProperties).length;
      default: return 0;
    }
  };

  const readyMissionsCount = MISSIONS.filter(
    (m) => !save.missionsCompleted.includes(m.id) && getMissionProgress(m.id) >= m.target,
  ).length;

  const handleClaimMission = (mId: string) => {
    const m = MISSIONS.find((x) => x.id === mId);
    if (!m || save.missionsCompleted.includes(mId)) return;
    if (getMissionProgress(mId) < m.target) {
      showToast('Mission abhi complete nahi hua!');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash + m.reward,
      totalEarned: prev.totalEarned + m.reward,
      missionsCompleted: [...prev.missionsCompleted, mId],
      transactions: addLedger(prev, `Mission: ${m.title}`, m.reward),
    }));
    showToast(`Mission Complete! +${formatRs(m.reward)} claimed!`);
  };

  const handleUpgradeShowroom = () => {
    if (save.showroomLevel >= 3) return;
    const cost = save.showroomLevel === 1 ? 24000 : 48000;
    if (save.cash < cost) {
      showToast(`Need ${formatRs(cost)} to upgrade showroom`);
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - cost,
      showroomLevel: prev.showroomLevel + 1,
      transactions: addLedger(prev, `Showroom Lv.${prev.showroomLevel + 1}`, -cost),
    }));
    showToast(`Showroom expanded to Level ${save.showroomLevel + 1}!`);
  };

  // --- Car Repair Garage Handlers ---
  const handleBuyGarage = () => {
    if (save.garageOwned) return;
    if (save.cash < 32000) {
      showToast('Need Rs. 32,000 to buy Ustad Garage');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - 32000,
      garageOwned: true,
      transactions: addLedger(prev, 'Bought Repair Garage', -32000),
    }));
    showToast('You now own Ustad Car Repair Garage!');
  };

  const handleRepairOwnVehicle = () => {
    if (save.vehicleCondition >= 99) {
      showToast('Your vehicle is already 100% tuned & clean!');
      return;
    }
    const cost = save.garageOwned ? 0 : 450;
    if (save.cash < cost) {
      showToast('Need Rs. 450 for service & wash');
      return;
    }
    engineRef.current?.playSfx('water');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - cost,
      vehicleCondition: 100,
      transactions: cost > 0 ? addLedger(prev, 'Vehicle Service & Wash', -cost) : prev.transactions,
    }));
    showToast('Vehicle repaired, serviced & washed (100%)!');
  };

  const handleDoGarageJob = (pay: number, label: string) => {
    if (save.energy < 14) {
      showToast('Too tired! Rest or drink chai first');
      return;
    }
    engineRef.current?.playSfx('cash');
    const bonus = Math.round(pay * (1 + (save.garageLevel - 1) * 0.25));
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash + bonus,
      totalEarned: prev.totalEarned + bonus,
      garageJobsDone: prev.garageJobsDone + 1,
      energy: clampNeed(prev.energy - 14),
      hygiene: clampNeed(prev.hygiene - 6),
      transactions: addLedger(prev, `Garage: ${label}`, bonus),
    }));
    showToast(`Repaired customer car! +${formatRs(bonus)}`);
  };

  const handleUpgradeGarage = () => {
    if (save.garageLevel >= 3) return;
    const cost = save.garageLevel === 1 ? 18000 : 34000;
    if (save.cash < cost) {
      showToast(`Need ${formatRs(cost)} to expand garage`);
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - cost,
      garageLevel: prev.garageLevel + 1,
      transactions: addLedger(prev, `Garage Lv.${prev.garageLevel + 1}`, -cost),
    }));
    showToast(`Garage upgraded to Level ${save.garageLevel + 1}!`);
  };

  const handleBuyProperty = (propId: string) => {
    const p = PROPERTIES.find((x) => x.id === propId);
    if (!p || save.ownedProperties[propId]) return;
    if (save.cash < p.buyPrice) {
      showToast(`Need ${formatRs(p.buyPrice)}`);
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - p.buyPrice,
      ownedProperties: { ...prev.ownedProperties, [propId]: 1 },
      activePropertyId: propId,
      transactions: addLedger(prev, `Bought ${p.name}`, -p.buyPrice),
    }));
    showToast(`Mubarak! You now own ${p.name}!`);
  };

  const handleUpgradeProperty = (propId: string) => {
    const p = PROPERTIES.find((x) => x.id === propId);
    const lvl = save.ownedProperties[propId] ?? 0;
    if (!p || lvl < 1 || lvl >= 3) return;
    const cost = Math.round(p.upgradeBase * lvl);
    if (save.cash < cost) {
      showToast(`Need ${formatRs(cost)} to upgrade`);
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - cost,
      ownedProperties: { ...prev.ownedProperties, [propId]: lvl + 1 },
      transactions: addLedger(prev, `Upgraded ${p.name} Lv.${lvl + 1}`, -cost),
    }));
    showToast(`${p.name} upgraded to Level ${lvl + 1}!`);
  };

  const handleSellProperty = (propId: string) => {
    const p = PROPERTIES.find((x) => x.id === propId);
    const lvl = save.ownedProperties[propId] ?? 0;
    if (!p || lvl < 1 || propId === 'v_house_small') return;
    const resale = Math.round((p.buyPrice + (lvl - 1) * p.upgradeBase) * 0.85);
    engineRef.current?.playSfx('cash');
    updateSave((prev) => {
      const nextProps = { ...prev.ownedProperties };
      delete nextProps[propId];
      return {
        ...prev,
        cash: prev.cash + resale,
        totalEarned: prev.totalEarned + resale,
        ownedProperties: nextProps,
        activePropertyId: prev.activePropertyId === propId ? 'v_house_small' : prev.activePropertyId,
        transactions: addLedger(prev, `Sold ${p.name}`, resale),
      };
    });
    showToast(`Sold ${p.name} for ${formatRs(resale)}!`);
    setModal(null);
  };

  const depositBank = (amt: number) => {
    const actual = Math.min(save.cash, amt);
    if (actual <= 0) {
      showToast('No cash to deposit');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash - actual,
      bank: prev.bank + actual,
      transactions: addLedger(prev, 'Bank Deposit', -actual),
    }));
    showToast(`Deposited ${formatRs(actual)}`);
  };

  const withdrawBank = (amt: number) => {
    const actual = Math.min(save.bank, amt);
    if (actual <= 0) {
      showToast('No bank balance');
      return;
    }
    engineRef.current?.playSfx('cash');
    updateSave((prev) => ({
      ...prev,
      cash: prev.cash + actual,
      bank: prev.bank - actual,
      transactions: addLedger(prev, 'Bank Withdrawal', actual),
    }));
    showToast(`Withdrew ${formatRs(actual)}`);
  };

  const toggleFavourite = (markerId: string) => {
    updateSave((prev) => ({
      ...prev,
      favourites: prev.favourites.includes(markerId)
        ? prev.favourites.filter((x) => x !== markerId)
        : [...prev.favourites, markerId],
    }));
  };

  const resetProgress = () => {
    const fresh = cloneDefaultSave();
    saveRef.current = fresh;
    writeSaveState(fresh);
    setSave(fresh);
    setBackupCode('');
    setRestoreText('');
    engineRef.current?.setOutfit('ivory');
    engineRef.current?.setHairStyle('classic');
    engineRef.current?.setWeather('clear');
    engineRef.current?.setFarmVisual('empty', 0);
    setModal(null);
    showToast('Game progress reset');
  };

  const applyRestoredSave = (restored: SaveState) => {
    saveRef.current = restored;
    writeSaveState(restored);
    setSave(restored);
    setRestoreText('');
    setBackupCode('');
    engineRef.current?.setOutfit(restored.equippedOutfit);
    engineRef.current?.setHairStyle(restored.hairStyle);
    engineRef.current?.setWeather(restored.weather);
    const p0 = restored.farmPlots[0];
    if (p0) engineRef.current?.setFarmVisual(p0.stage, p0.growth);
    showToast(`Save restored! Day ${restored.day} · ${formatRs(restored.cash)}`);
  };

  const handleCopyBackup = async () => {
    const code = exportSaveBackup(saveRef.current);
    setBackupCode(code);
    try {
      await navigator.clipboard.writeText(code);
      showToast('Backup code copied! WhatsApp/Notes mein save rakhein');
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = code;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast('Backup code copied! WhatsApp/Notes mein save rakhein');
      } catch {
        showToast('Backup code neeche ready hai — manually copy kar lein');
      }
    }
  };

  const handleDownloadBackup = () => {
    const code = exportSaveBackup(saveRef.current);
    setBackupCode(code);
    try {
      const blob = new Blob([code], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `paklifesim-save-day-${saveRef.current.day}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`Backup file saved (Day ${saveRef.current.day})`);
    } catch {
      showToast('File download unavailable — Copy Code use karein');
    }
  };

  const handleRestoreFromText = () => {
    const parsed = parseSaveBackup(restoreText);
    if (!parsed) {
      showToast('Invalid backup code! Sahi save code paste karein');
      return;
    }
    applyRestoredSave(parsed);
  };

  const handleRestoreFromFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseSaveBackup(content);
      if (!parsed) {
        showToast('Invalid save file! Sahi backup .json file select karein');
        return;
      }
      applyRestoredSave(parsed);
    };
    reader.onerror = () => showToast('Backup file read nahi ho saki');
    reader.readAsText(file);
  };

  const actionInfo = useMemo(() => {
    const n = hud.nearbyInteraction;
    if (!n) return null;
    if (n.kind === 'vehicle') return { label: n.label, icon: Tractor, accent: 'bg-emerald-600/90 border-emerald-300/60' };
    if (n.kind === 'shop') {
      if (n.shopType === 'outfit') return { label: 'Outfits', icon: Shirt, accent: 'bg-violet-600/90 border-violet-200/60' };
      if (n.shopType === 'barber') return { label: 'Barber', icon: Scissors, accent: 'bg-fuchsia-700/90 border-fuchsia-200/60' };
      if (n.shopType === 'pharmacy') return { label: 'Medical', icon: Stethoscope, accent: 'bg-teal-600/90 border-teal-200/60' };
      if (n.shopType === 'pump') return { label: 'Petrol Pump', icon: Fuel, accent: 'bg-rose-600/90 border-rose-200/60' };
      if (n.shopType === 'fast_food') return { label: 'Burger & Pizza', icon: Utensils, accent: 'bg-red-600/95 border-amber-200/70' };
      if (n.shopType === 'dhaba') return { label: 'Chai Dhaba', icon: Utensils, accent: 'bg-amber-700/90 border-amber-200/60' };
      if (n.shopType === 'mart') return { label: 'Super Mart', icon: Store, accent: 'bg-emerald-700/90 border-emerald-200/60' };
      if (n.shopType === 'restaurant') return { label: 'Eat / Chai', icon: Utensils, accent: 'bg-amber-600/90 border-amber-200/60' };
      if (n.shopType === 'electronics') return { label: 'Electronics', icon: Tv, accent: 'bg-sky-700/90 border-sky-200/60' };
      if (n.shopType === 'furniture') return { label: 'Furniture', icon: BedDouble, accent: 'bg-orange-700/90 border-orange-200/60' };
      return { label: 'Shop Counter', icon: Store, accent: 'bg-amber-600/90 border-amber-200/60' };
    }
    if (n.kind === 'water') return { label: 'Water & Wash', icon: Droplets, accent: 'bg-sky-600/90 border-sky-200/60' };
    if (n.kind === 'home_nalka') return { label: 'Nalka (Free Water)', icon: Droplets, accent: 'bg-sky-600/95 border-sky-100/70' };
    if (n.kind === 'home_kitchen') return { label: 'Kitchen Pantry', icon: Utensils, accent: 'bg-amber-600/95 border-amber-200/70' };
    if (n.kind === 'home_bed') return { label: 'Sleep on Bed', icon: Moon, accent: 'bg-indigo-600/95 border-indigo-200/70' };
    if (n.kind === 'home_bath') return { label: 'Take Shower (Free)', icon: Droplets, accent: 'bg-cyan-600/95 border-cyan-200/70' };
    if (n.kind === 'home_wardrobe') return { label: 'Change Outfit', icon: Shirt, accent: 'bg-violet-600/95 border-violet-200/70' };
    if (n.kind === 'home_tv') return { label: 'Sofa & TV Rest', icon: Tv, accent: 'bg-amber-700/95 border-amber-200/70' };
    if (n.kind === 'home') return { label: 'Charpai Rest', icon: Moon, accent: 'bg-indigo-600/90 border-indigo-200/60' };
    if (n.kind === 'mandi') return { label: env === 'city' ? 'City Mandi (+50%)' : 'Sabzi Mandi', icon: ShoppingBag, accent: 'bg-emerald-700/90 border-emerald-200/70' };
    if (n.kind === 'dairy') return { label: 'Cow & Buffalo', icon: Sparkles, accent: 'bg-lime-700/90 border-lime-200/60' };
    if (n.kind === 'milk_point') return { label: 'Collect Milk', icon: Droplets, accent: 'bg-sky-600/95 border-sky-100/70' };
    if (n.kind === 'goat_pen') return { label: 'Goat & Sheep', icon: Sparkles, accent: 'bg-amber-700/90 border-amber-200/60' };
    if (n.kind === 'egg_nest') return { label: 'Collect Eggs', icon: Sparkles, accent: 'bg-yellow-600/95 border-yellow-100/70' };
    if (n.kind === 'dairy_shop') return { label: env === 'city' ? 'Milk & Eggs (+50%)' : 'Milk & Egg Shop', icon: Droplets, accent: 'bg-sky-700/90 border-sky-200/70' };
    if (n.kind === 'showroom') return { label: env === 'village' ? 'Kisan Motors' : 'Open Showroom', icon: Car, accent: 'bg-sky-700/95 border-sky-200/70' };
    if (n.kind === 'new_car_market') return { label: 'New Car Lot', icon: Car, accent: 'bg-cyan-700/95 border-cyan-200/70' };
    if (n.kind === 'used_car_market') return { label: 'Used Car Yard (2×)', icon: Car, accent: 'bg-amber-600/95 border-amber-200/70 text-stone-950' };
    if (n.kind === 'garage') return { label: 'Open Garage', icon: Wrench, accent: 'bg-orange-700/95 border-orange-200/70' };
    if (n.kind === 'jobs') return { label: n.label, icon: Briefcase, accent: 'bg-amber-500/95 border-amber-100/70 text-stone-950' };
    if (n.kind === 'bank') return { label: 'Indus Bank', icon: Coins, accent: 'bg-blue-700/90 border-blue-200/60' };
    if (n.kind === 'property') return { label: n.label, icon: Home, accent: 'bg-emerald-600/90 border-emerald-200/70' };
    if (n.kind === 'travel') return { label: n.label, icon: Navigation, accent: 'bg-emerald-700/90 border-emerald-200/60' };
    if (n.kind === 'farm_plot' && typeof n.plotIndex === 'number') {
      const p = save.farmPlots[n.plotIndex];
      return {
        label: !p?.owned ? `Buy ${p?.label ?? 'Khet'}` : p.stage === 'ready' ? `Harvest ${p.label}!` : p.label,
        icon: Wheat,
        accent: !p?.owned ? 'bg-amber-500/95 border-amber-100/80 text-stone-950' : p.stage === 'ready' ? 'bg-emerald-500/95 border-emerald-100/80 text-stone-950' : 'bg-lime-700/90 border-lime-200/60',
      };
    }
    return {
      label: save.farmStage === 'ready' ? 'Harvest Crop!' : 'Farm Plot',
      icon: Wheat,
      accent: save.farmStage === 'ready' ? 'bg-amber-500/95 border-amber-100/80 text-stone-950' : 'bg-lime-700/90 border-lime-200/60',
    };
  }, [hud.nearbyInteraction, save.farmStage, save.farmPlots, env]);

  const waypointDistance = useMemo(() => {
    if (!waypoint || waypoint.env !== env) return null;
    return Math.round(Math.hypot(hud.playerX - waypoint.x, hud.playerZ - waypoint.z));
  }, [waypoint, env, hud.playerX, hud.playerZ]);

  const markers: MapMarker[] = env === 'village' ? VILLAGE_MARKERS : CITY_MARKERS;
  const mapBounds =
    env === 'village'
      ? { minX: -88, maxX: 88, minZ: -86, maxZ: 76 }
      : { minX: -88, maxX: 88, minZ: -88, maxZ: 74 };
  const toMapX = (x: number) => ((x - mapBounds.minX) / (mapBounds.maxX - mapBounds.minX)) * 100;
  const toMapY = (z: number) => ((z - mapBounds.minZ) / (mapBounds.maxZ - mapBounds.minZ)) * 100;

  return (
    <ScrollOrientationContext.Provider value={isPortraitViewport}>
    <div
      className={`overflow-hidden bg-[#121417] select-none ${
        isPortraitViewport ? 'force-landscape-portrait' : 'relative h-full w-full'
      }`}
    >
      {/* 3D WebGL Viewport */}
      <div ref={mountRef} className="absolute inset-0" />

      {engineError && (
        <div className="pointer-events-auto absolute inset-0 z-50 flex items-center justify-center bg-[#121417]/95 p-4 text-center">
          <div className="max-w-sm rounded-xl border border-white/10 bg-[#1c2026] p-5 shadow-2xl">
            <h2 className="text-sm font-semibold text-amber-300">3D View Reload Required</h2>
            <p className="mt-1.5 text-xs text-stone-300">
              Mobile browser ne graphics memory pause kar di hai. Ek tap mein game reload karein:
            </p>
            <p className="mt-1.5 rounded bg-black/40 px-2.5 py-1.5 text-[10px] text-stone-400">
              {engineError}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-3 w-full rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Reload Game
            </button>
          </div>
        </div>
      )}

      {contextLost && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center bg-black/75">
          <div className="hud-surface rounded-lg px-5 py-3 text-sm text-stone-100">
            Graphics context paused — restoring view...
          </div>
        </div>
      )}

      {toast && (
        <div className="pointer-events-none absolute top-14 left-1/2 z-40 -translate-x-1/2">
          <div className="hud-surface rounded-md px-3.5 py-1.5 text-xs font-medium tracking-wide text-stone-100">
            {toast}
          </div>
        </div>
      )}

      {/* TOP-LEFT: Compact Village/City Switch + Cash + Slim Needs */}
      <div className="pointer-events-auto absolute top-2.5 left-2.5 z-20 flex flex-col gap-1.5">
        <div className="flex items-center gap-2">
          <div className="hud-surface flex overflow-hidden rounded-md text-[11px] font-semibold">
            <button
              onClick={() => switchEnvironment('village')}
              className={`hud-button px-2.5 py-1 ${env === 'village' ? 'bg-emerald-600/90 text-white' : 'text-stone-300 hover:text-white'}`}
            >
              Village
            </button>
            <button
              onClick={() => switchEnvironment('city')}
              className={`hud-button px-2.5 py-1 ${env === 'city' ? 'bg-emerald-600/90 text-white' : 'text-stone-300 hover:text-white'}`}
            >
              City
            </button>
          </div>

          <div className="hud-surface flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold tabular-nums text-amber-300">
            <Coins className="h-3.5 w-3.5 text-amber-400" />
            {formatRs(save.cash)}
          </div>
        </div>

        <div className="hud-surface flex items-center gap-2 rounded-md px-2.5 py-1">
          <NeedBar icon={Utensils} value={save.hunger} color="bg-amber-400" label="Hunger" />
          <NeedBar icon={Droplets} value={save.thirst} color="bg-sky-400" label="Thirst" />
          <NeedBar icon={Zap} value={save.energy} color="bg-emerald-400" label="Energy" />
          <NeedBar icon={Moon} value={save.sleep} color="bg-indigo-400" label="Sleep" />
          <NeedBar icon={Heart} value={save.health} color="bg-rose-400" label="Health" />
        </div>

        {waypoint && waypointDistance !== null && (
          <button
            onClick={() => setWaypoint(null)}
            className="flex w-fit items-center gap-1 text-[11px] font-medium text-amber-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
          >
            <Compass className="h-3 w-3" />
            <span>
              {waypoint.label} · {waypointDistance}m
            </span>
            <X className="h-3 w-3 opacity-75" />
          </button>
        )}
      </div>

      {/* TOP-RIGHT: Compact Circular Radar Minimap (Tap to Open Full GPS Map!) + Utility Icons */}
      <div className="pointer-events-auto absolute top-2.5 right-2.5 z-20 flex items-start gap-2">
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setModal({ type: 'vehicle_select' })}
            title="Select Vehicle (13 GLB Cars & Bikes)"
            className="hud-surface hud-button flex h-8 items-center gap-1 rounded-md border border-amber-300/45 bg-amber-500/20 px-2 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/35"
          >
            <Car className="h-4 w-4" />
            <span className="hidden sm:inline">Cars</span>
          </button>
          <button
            onClick={() => setModal({ type: 'missions' })}
            title="Missions & Big Rewards"
            className="hud-surface hud-button relative flex h-8 w-8 items-center justify-center rounded-md text-amber-300 hover:text-amber-200"
          >
            <Trophy className="h-4 w-4" />
            {readyMissionsCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-bold text-stone-950">
                {readyMissionsCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setModal({ type: 'bag', tab: 'items' })}
            title="Bag & Phone (B)"
            className="hud-surface hud-button flex h-8 w-8 items-center justify-center rounded-md text-stone-200 hover:text-white"
          >
            <Backpack className="h-4 w-4" />
          </button>
          <button
            onClick={() => engineRef.current?.resetView()}
            title="Reset Camera"
            className="hud-surface hud-button flex h-8 w-8 items-center justify-center rounded-md text-stone-200 hover:text-white"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            onClick={toggleFullscreen}
            title="Fullscreen Landscape"
            className="hud-surface hud-button flex h-8 w-8 items-center justify-center rounded-md text-stone-200 hover:text-white"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>

        {/* GTA-Style Circular Corner Minimap */}
        <button
          onClick={() => setModal({ type: 'map' })}
          title="Open Full GPS Map (M)"
          className="relative h-[68px] w-[68px] shrink-0 overflow-hidden rounded-full border-2 border-amber-400/85 bg-[#1b261e] shadow-lg active:scale-95"
        >
          <svg viewBox="0 0 100 100" className="h-full w-full">
            <rect width="100" height="100" fill={env === 'village' ? '#2c3d28' : '#262b30'} />
            {/* Main roads */}
            <line x1="50" y1="0" x2="50" y2="100" stroke="#475569" strokeWidth="5" />
            <line x1="0" y1="48" x2="100" y2="48" stroke="#475569" strokeWidth="4" />
            {/* GT Road Highway highlight */}
            <line x1="50" y1={env === 'village' ? '0' : '68'} x2="50" y2={env === 'village' ? '30' : '100'} stroke="#f59e0b" strokeWidth="2" strokeDasharray="3 2" />
            {/* Location dots (Jobs in amber, Farms green, Shops sky/rose) */}
            {markers.map((m) => (
              <circle
                key={m.id}
                cx={toMapX(m.x)}
                cy={toMapY(m.z)}
                r={m.kind === 'jobs' || m.kind === 'new_car_market' || m.kind === 'used_car_market' ? 3.2 : m.kind === 'farm' || m.kind === 'dairy' ? 2.6 : 2.1}
                fill={
                  m.kind === 'jobs'
                    ? '#f59e0b'
                    : m.kind === 'new_car_market'
                    ? '#0ea5e9'
                    : m.kind === 'used_car_market'
                    ? '#d97706'
                    : m.kind === 'farm'
                    ? '#4ade80'
                    : m.kind === 'dairy'
                    ? '#84cc16'
                    : m.kind === 'property' || m.kind === 'home'
                    ? '#60a5fa'
                    : m.kind === 'travel'
                    ? '#38bdf8'
                    : '#f8fafc'
                }
              />
            ))}
            {/* Active GPS line inside minimap */}
            {waypoint && waypoint.env === env && (
              <>
                <line
                  x1={toMapX(hud.playerX)}
                  y1={toMapY(hud.playerZ)}
                  x2={toMapX(waypoint.x)}
                  y2={toMapY(waypoint.z)}
                  stroke="#fbbf24"
                  strokeWidth="2.2"
                  strokeDasharray="3 2"
                />
                <circle cx={toMapX(waypoint.x)} cy={toMapY(waypoint.z)} r="4" fill="#ef4444" stroke="#fff" strokeWidth="1" />
              </>
            )}
            {/* Player directional triangle */}
            <g transform={`translate(${toMapX(hud.playerX)}, ${toMapY(hud.playerZ)}) rotate(${(-hud.playerYaw * 180) / Math.PI + 180})`}>
              <polygon points="0,-5.5 4,4.5 0,2 -4,4.5" fill="#22c55e" stroke="#ffffff" strokeWidth="1" />
            </g>
          </svg>
          <span className="pointer-events-none absolute right-0 bottom-0 left-0 bg-black/65 text-center text-[8px] font-bold tracking-wider text-amber-300">
            MAP
          </span>
        </button>
      </div>

      {/* TOP-CENTER: ACTIVE REAL-LIFE MULTI-STEP JOB TRACKER */}
      {activeJob && (() => {
        const step = activeJob.steps[activeJob.stepIndex];
        if (!step) return null;
        const pct = Math.round((activeJob.stepIndex / activeJob.steps.length) * 100);
        const dist = env === activeJob.env ? Math.round(Math.hypot(hud.playerX - step.x, hud.playerZ - step.z)) : null;
        return (
          <div className="pointer-events-auto absolute top-2.5 left-1/2 z-30 w-[265px] -translate-x-1/2 rounded-md border border-amber-400/70 bg-stone-950/92 px-3 py-2 shadow-xl">
            <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-amber-200">
              <span className="truncate">{activeJob.title} ({activeJob.stepIndex + 1}/{activeJob.steps.length})</span>
              <span className="shrink-0 text-emerald-300">{dist !== null ? `${dist}m` : activeJob.env.toUpperCase()}</span>
            </div>
            <div className="mt-1 truncate text-[10px] font-medium text-white">
              {env === activeJob.env ? step.instruction : `GT Road se ${activeJob.env === 'city' ? 'City' : 'Village'} jayein`}
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-emerald-400 transition-[width] duration-200"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="mt-1 flex items-center justify-between text-[10px] text-stone-300">
              <span>Earned: {formatRs(activeJob.earnedSoFar)} / {formatRs(activeJob.pay)}</span>
              <button
                onClick={() => {
                  setActiveJob(null);
                  engineRef.current?.clearWaypoint();
                  showToast('Job canceled');
                }}
                className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                Cancel
              </button>
            </div>
          </div>
        );
      })()}

      {/* BOTTOM-LEFT CONTROLS — Joystick + Run button right beside it (On Foot) OR Left/Right (Driving) */}
      {hud.mode === 'vehicle' ? (
        <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex items-center gap-2.5">
          <button
            {...makeDriveBtnHandlers('left')}
            aria-label="Steer Left"
            className={`hud-surface hud-button flex h-14 w-14 touch-none items-center justify-center rounded-lg text-white ${
              driveButtons.left ? 'bg-emerald-600/85 border-emerald-200/70' : ''
            }`}
          >
            <ArrowLeft className="h-7 w-7" />
          </button>
          <button
            {...makeDriveBtnHandlers('right')}
            aria-label="Steer Right"
            className={`hud-surface hud-button flex h-14 w-14 touch-none items-center justify-center rounded-lg text-white ${
              driveButtons.right ? 'bg-emerald-600/85 border-emerald-200/70' : ''
            }`}
          >
            <ArrowRight className="h-7 w-7" />
          </button>
        </div>
      ) : (
        <div className="pointer-events-auto absolute bottom-3 left-3 z-20 flex items-end gap-2.5">
          <div
            ref={joystickPadRef}
            onPointerDown={onJoyDown}
            onPointerMove={onJoyMove}
            onPointerUp={onJoyUp}
            onPointerCancel={onJoyUp}
            className="relative flex h-24 w-24 touch-none items-center justify-center rounded-full border border-white/20 bg-black/30"
          >
            <div className="h-16 w-16 rounded-full border border-white/10" />
            <div
              style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
              className="pointer-events-none absolute h-10 w-10 rounded-full border border-white/45 bg-stone-100/75 shadow-lg"
            />
          </div>

          {/* RUN button placed RIGHT BESIDE the joystick for effortless thumb reach! */}
          {hud.mode === 'foot' && (
            <button
              onClick={() => {
                const next = !runLocked;
                setRunLocked(next);
                engineRef.current?.setJoystick(joyNormRef.current.x, joyNormRef.current.y, next);
              }}
              aria-label="Toggle Run"
              className={`hud-surface hud-button mb-1 flex h-11 w-11 flex-col items-center justify-center rounded-lg text-[10px] font-semibold ${
                runLocked ? 'bg-amber-500/90 text-stone-950 border-amber-200/80' : 'text-stone-200'
              }`}
            >
              <Flame className="h-4 w-4" />
              <span>Run</span>
            </button>
          )}
        </div>
      )}

      {/* BOTTOM-RIGHT CONTROLS — Context-Aware (On Foot / Charpai Rest / Driving) */}
      {hud.mode === 'foot' && (
        <div className="pointer-events-auto absolute right-3 bottom-3 z-20 flex flex-col items-end gap-2">
          {actionInfo && (
            <button
              onClick={handleInteract}
              className={`hud-button flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold shadow-lg ${actionInfo.accent}`}
            >
              <actionInfo.icon className="h-4 w-4" />
              <span>{actionInfo.label}</span>
              <ChevronRight className="h-3.5 w-3.5 opacity-80" />
            </button>
          )}
          <button
            onClick={handleCallMyBike}
            title="Call My Honda 70cc Bike"
            className="hud-surface hud-button flex h-11 w-11 flex-col items-center justify-center rounded-lg text-[10px] font-medium text-amber-200"
          >
            <Bike className="h-4 w-4" />
            <span>Bike</span>
          </button>
          <button
            onClick={() => engineRef.current?.cycleCameraMode()}
            className="hud-surface hud-button flex h-11 w-11 flex-col items-center justify-center rounded-lg text-[10px] font-medium text-stone-200"
          >
            <Camera className="h-4 w-4" />
            <span>Cam</span>
          </button>
        </div>
      )}

      {hud.mode === 'rest' && (
        <div className="pointer-events-auto absolute right-3 bottom-3 z-20 flex flex-wrap justify-end gap-2">
          <button
            onClick={() => engineRef.current?.startRest('sit')}
            className={`hud-surface hud-button rounded-lg px-3 py-2 text-xs font-semibold ${
              hud.restMode === 'sit' ? 'bg-indigo-600/90 border-indigo-200/60 text-white' : 'text-stone-200'
            }`}
          >
            Sit
          </button>
          <button
            onClick={() => engineRef.current?.startRest('lie')}
            className={`hud-surface hud-button rounded-lg px-3 py-2 text-xs font-semibold ${
              hud.restMode === 'lie' ? 'bg-indigo-600/90 border-indigo-200/60 text-white' : 'text-stone-200'
            }`}
          >
            Lie Down
          </button>
          <button
            onClick={handleSleepNextDay}
            className="hud-button flex items-center gap-1.5 rounded-lg border border-amber-200/60 bg-amber-500/90 px-3 py-2 text-xs font-semibold text-stone-950"
          >
            <Moon className="h-3.5 w-3.5" />
            Sleep
          </button>
          <button
            onClick={() => engineRef.current?.stopRest()}
            className="hud-surface hud-button rounded-lg bg-emerald-600/90 px-3 py-2 text-xs font-semibold text-white"
          >
            Stand Up
          </button>
        </div>
      )}

      {hud.mode === 'vehicle' && (
        <div className="pointer-events-auto absolute right-3 bottom-3 z-20 flex flex-col items-end gap-1.5">
          {hud.vehicleName && (
            <div className="hud-surface flex items-center gap-1.5 rounded-md border border-amber-300/40 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
              <Car className="h-3.5 w-3.5 shrink-0 text-amber-300" />
              <span className="max-w-[160px] truncate">{hud.vehicleName}</span>
              <button
                onClick={() => setModal({ type: 'vehicle_select' })}
                className="ml-1 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-stone-100 hover:bg-white/20"
              >
                Switch
              </button>
            </div>
          )}
          <div className="hud-surface flex items-center gap-3 rounded-md px-2.5 py-1 text-xs tabular-nums">
            <span className="font-semibold text-stone-100">
              {hud.speedKmh} <span className="text-[10px] font-normal text-stone-400">km/h</span>
            </span>
            <span className="flex items-center gap-1 text-[11px] text-amber-300">
              <Fuel className="h-3 w-3" />
              {hud.fuel}%
            </span>
            <button
              onClick={() => engineRef.current?.honkVehicle()}
              title="Horn (H)"
              className="rounded border border-white/15 px-1.5 py-0.5 text-[10px] font-semibold text-stone-200 hover:bg-white/10"
            >
              Horn
            </button>
            <button
              onClick={handleExitVehicle}
              title="Exit Vehicle (E)"
              className="flex items-center gap-1 rounded border border-rose-300/35 bg-rose-600/75 px-1.5 py-0.5 text-[10px] font-semibold text-white hover:bg-rose-600"
            >
              <LogOut className="h-3 w-3" />
              Exit
            </button>
          </div>

          <div className="flex items-end gap-2.5">
            <button
              {...makeDriveBtnHandlers('brake')}
              aria-label="Brake or Reverse"
              className={`hud-surface hud-button flex h-14 w-14 touch-none flex-col items-center justify-center rounded-lg text-[10px] font-semibold text-rose-200 ${
                driveButtons.brake ? 'bg-rose-600/90 border-rose-200/70 text-white' : ''
              }`}
            >
              <ArrowDown className="h-6 w-6" />
              <span>Back</span>
            </button>
            <button
              {...makeDriveBtnHandlers('throttle')}
              aria-label="Accelerate"
              className={`hud-surface hud-button flex h-16 w-14 touch-none flex-col items-center justify-center rounded-lg text-[10px] font-semibold text-emerald-200 ${
                driveButtons.throttle ? 'bg-emerald-600/90 border-emerald-200/70 text-white' : ''
              }`}
            >
              <ArrowUp className="h-7 w-7" />
              <span>Race</span>
            </button>
          </div>
        </div>
      )}

      {/* === MODAL: SHOPS (Grocery / Chai / Outfit / Barber / Pharmacy / Petrol Pump) === */}
      {modal?.type === 'shop' && (
        <ModalShell title={modal.title} cash={save.cash} icon={modal.shopType === 'outfit' ? Shirt : modal.shopType === 'barber' ? Scissors : ShoppingBag} onClose={() => setModal(null)}>
          {modal.shopType === 'outfit' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ALL_OUTFITS.map((o) => {
                const owned = save.ownedOutfits.includes(o.id);
                const wearing = save.equippedOutfit === o.id;
                return (
                  <div key={o.id} className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                    <div className="flex items-center gap-2.5">
                      <div className="h-8 w-8 shrink-0 rounded-md border border-white/25" style={{ background: `linear-gradient(135deg, ${o.kameez} 58%, ${o.shalwar} 58%)` }} />
                      <div>
                        <div className="text-xs font-semibold text-white">{o.label}</div>
                        <div className="text-[10px] text-stone-400">{o.desc}</div>
                      </div>
                    </div>
                    <button
                      onClick={() => buyOrEquipOutfit(o.id)}
                      disabled={wearing}
                      className={`shrink-0 rounded px-2.5 py-1 text-[11px] font-semibold ${
                        wearing ? 'bg-white/10 text-stone-400' : owned ? 'bg-emerald-600/85 text-white hover:bg-emerald-600' : 'bg-amber-500 text-stone-950 hover:bg-amber-400'
                      }`}
                    >
                      {wearing ? 'On' : owned ? 'Wear' : formatRs(o.price)}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : modal.shopType === 'barber' ? (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {HAIR_STYLES.map((h) => {
                const active = save.hairStyle === h.id;
                return (
                  <div key={h.id} className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                    <div>
                      <div className="text-xs font-semibold text-white">{h.label}</div>
                      <div className="text-[10px] text-stone-400">{h.desc}</div>
                    </div>
                    <button
                      onClick={() => applyHairStyle(h.id)}
                      disabled={active}
                      className={`shrink-0 rounded px-2.5 py-1 text-[11px] font-semibold ${
                        active ? 'bg-white/10 text-stone-400' : 'bg-amber-500 text-stone-950 hover:bg-amber-400'
                      }`}
                    >
                      {active ? 'Active' : formatRs(h.price)}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-[10px] font-medium text-amber-200">
                {env === 'village'
                  ? 'Village Local Rates (−20% cheaper buying!)'
                  : 'City Urban Rates (+32% buy · +50% higher produce selling!)'}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {STORE_CATALOGS[
                  modal.shopType as 'grocery' | 'restaurant' | 'dhaba' | 'mart' | 'fast_food' | 'farm' | 'pharmacy' | 'pump' | 'electronics' | 'furniture'
                ].map((id) => {
                  const item = SHOP_ITEMS[id];
                  if (!item) return null;
                  const isHomeItem = item.category === 'electronics' || item.category === 'furniture';
                  const owned = isHomeItem && save.ownedFurniture.includes(id);
                  const count = save.inventory[id] ?? 0;
                  const buyP = isHomeItem ? item.price : getRegionalPrice(item.price, env, 'buy');
                  const sellP = item.sellPrice ? getRegionalPrice(item.sellPrice, env, 'sell') : 0;
                    const useParts: string[] = [];
                    if (item.hunger) useParts.push(`Hunger +${item.hunger}%`);
                    if (item.thirst) useParts.push(`Thirst +${item.thirst}%`);
                    if (item.energy) useParts.push(`Energy +${item.energy}%`);
                    if (item.sleep) useParts.push(`Sleep +${item.sleep}%`);
                    if (item.hygiene) useParts.push(`Hygiene +${item.hygiene}%`);
                    if (item.health) useParts.push(`Health +${item.health}%`);
                    const useLine = useParts.length > 0 ? useParts.join(', ') : item.desc;
                    return (
                      <div key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                        <div>
                          <div className="text-xs font-semibold text-white">
                            {item.name}
                            {!isHomeItem && count > 0 && <span className="ml-1.5 text-[10px] font-normal text-amber-300">(Owned: {count})</span>}
                          </div>
                          <div className="text-[10px] text-stone-300">Use: {useLine}</div>
                          {sellP > 0 && (
                            <div className="text-[9px] text-emerald-300">
                              Sell: {formatRs(getRegionalPrice(item.sellPrice!, 'village', 'sell'))} Village · {formatRs(getRegionalPrice(item.sellPrice!, 'city', 'sell'))} City
                            </div>
                          )}
                        </div>
                        <div className="flex shrink-0 gap-1">
                          {sellP > 0 && count > 0 && (
                            <button
                              onClick={() => sellItemAtMarket(id)}
                              className="rounded border border-emerald-400/50 px-2 py-1 text-[10px] font-semibold text-emerald-300"
                            >
                              Sell {formatRs(sellP)}
                            </button>
                          )}
                          <button
                            onClick={() => buyItem(id)}
                            disabled={owned}
                            className={`rounded px-2.5 py-1 text-[10px] font-semibold ${
                              owned ? 'bg-white/10 text-emerald-300' : 'bg-amber-500 text-stone-950 hover:bg-amber-400'
                            }`}
                          >
                            {owned ? 'Owned' : `Buy ${formatRs(buyP)}`}
                          </button>
                        </div>
                      </div>
                    );
                })}
              </div>
            </div>
          )}
        </ModalShell>
      )}

      {/* === MODAL: MULTI-CROP FARM PLOT + LAND & MACHINERY === */}
      {modal?.type === 'farm' && (
        <ModalShell title={`Farm · ${save.farmStage.toUpperCase()} (${save.extraPlotOwned ? '2 Acres' : '1 Acre'})`} cash={save.cash} icon={Wheat} onClose={() => setModal(null)}>
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] p-2.5">
              <div>
                <div className="font-semibold text-white">
                  {save.farmStage === 'empty'
                    ? 'Step 1: Zameen taiyar karein (Plow / Hal Chalao)'
                    : `${activeCrop.name} (${activeCrop.urdu} · ${activeCrop.season}) · ${Math.round(save.farmGrowth)}%`}
                </div>
                <div className="text-[10px] text-stone-400">
                  Buy Seed: {formatRs(activeCrop.seedPrice)} · Sell Village: {formatRs(activeCrop.sellPrice)} · City Mandi: {formatRs(getRegionalPrice(activeCrop.sellPrice, 'city', 'sell'))}
                </div>
              </div>
              <div className="flex gap-1.5">
                {save.farmStage === 'empty' && (
                  <button onClick={() => handleFarmAction('plow')} className="rounded bg-amber-500 px-3 py-1 font-semibold text-stone-950">Plow (Hal Chalao)</button>
                )}
                {save.farmStage === 'plowed' && (
                  <button onClick={() => handleFarmAction('plant')} className="rounded bg-emerald-600 px-3 py-1 font-semibold text-white">Plant (Beej Bijo)</button>
                )}
                {save.farmStage === 'planted' && (
                  <button onClick={() => handleFarmAction('water')} className="rounded bg-sky-600 px-3 py-1 font-semibold text-white">Water (Pani Do)</button>
                )}
                {(save.farmStage === 'planted' || save.farmStage === 'watered') && (
                  <button onClick={() => handleFarmAction('fertilize')} className="rounded bg-lime-600 px-3 py-1 font-semibold text-white">+40% Spray</button>
                )}
                {save.farmStage === 'ready' && (
                  <button onClick={() => handleFarmAction('harvest')} className="rounded bg-amber-400 px-3 py-1 font-semibold text-stone-950">Harvest (Fasal Kato)</button>
                )}
              </div>
            </div>

            {/* Saved Harvested Crops Inventory inside Farm Menu */}
            {(() => {
              const savedCrops = CROPS.filter((c) => (save.inventory[`crop_${c.id}`] ?? 0) > 0);
              if (savedCrops.length === 0) return null;
              return (
                <div className="rounded-md border border-emerald-400/25 bg-emerald-950/30 p-2">
                  <div className="mb-1 text-[10px] font-semibold text-emerald-200">
                    Saved Crops in Bag (Sell at Village Mandi or City Mandi +50%!)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {savedCrops.map((c) => {
                      const qty = save.inventory[`crop_${c.id}`] ?? 0;
                      return (
                        <span key={c.id} className="rounded bg-black/35 px-2 py-0.5 text-[10px] text-stone-100">
                          {c.name} ({c.urdu}) <strong className="text-amber-300">×{qty}</strong> · City {formatRs(getRegionalPrice(c.sellPrice, 'city', 'sell'))}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {save.farmStage === 'plowed' && (
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {CROPS.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setSelectedCropId(c.id)}
                    className={`rounded-md border p-2 text-left ${
                      selectedCropId === c.id ? 'border-amber-300 bg-amber-500/20' : 'border-white/10 bg-white/[0.03]'
                    }`}
                  >
                    <div className="font-semibold text-white">{c.name}</div>
                    <div className="text-[9px] text-amber-200/80">{c.urdu} · {c.season}</div>
                    <div className="text-[9px] text-stone-300">Buy: {formatRs(c.seedPrice)}</div>
                    <div className="text-[9px] text-emerald-300">Sell: {formatRs(c.sellPrice)}</div>
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
              <button
                onClick={handleBuyExtraPlot}
                disabled={save.extraPlotOwned}
                className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                  save.extraPlotOwned ? 'bg-white/10 text-emerald-300' : 'bg-amber-500 text-stone-950'
                }`}
              >
                {save.extraPlotOwned ? '2nd Acre Owned (+85%)' : 'Buy 2nd Acre · Rs. 22,000'}
              </button>
              <button
                onClick={() => {
                  updateSave((prev) => {
                    const next = !prev.workerHired;
                    return { ...prev, workerHired: next, farmHelperLastPayMs: next ? Date.now() : 0 };
                  });
                  showToast(
                    !save.workerHired
                      ? 'Khet Helper hired (Rs. 500/hr PKR)! Sab khet auto-manage karega'
                      : 'Khet Helper dismissed',
                  );
                }}
                className={`rounded px-2.5 py-1 text-[11px] font-semibold ${
                  save.workerHired ? 'bg-emerald-600 text-white' : 'bg-white/10 text-stone-200'
                }`}
              >
                {save.workerHired ? 'Khet Helper Active (Rs. 500/hr)' : 'Hire Khet Helper (Rs. 500/hr)'}
              </button>
            </div>

            <div className="border-t border-white/10 pt-2">
              <div className="mb-1.5 text-[11px] font-semibold text-stone-200">Farming Machinery & Equipment</div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {FARM_MACHINERY.map((m) => {
                  const owned = save.ownedMachinery.includes(m.id);
                  return (
                    <div key={m.id} className="flex items-center justify-between rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
                      <div>
                        <div className="font-semibold text-white">{m.name}</div>
                        <div className="text-[10px] text-stone-400">{m.bonusLabel}</div>
                      </div>
                      <button
                        onClick={() => handleBuyMachinery(m.id)}
                        disabled={owned}
                        className={`rounded px-2 py-1 text-[10px] font-semibold ${owned ? 'bg-white/10 text-emerald-300' : 'bg-amber-500 text-stone-950'}`}
                      >
                        {owned ? 'Owned' : formatRs(m.price)}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: GHALLA & SABZI MANDI (Village vs City +50%!) === */}
      {modal?.type === 'mandi' && (() => {
        const cropIds = [...CROPS.map((c) => `crop_${c.id}`), 'fruit'];
        const totalBags = cropIds.reduce((sum, id) => sum + (save.inventory[id] ?? 0), 0);
        const totalValue = cropIds.reduce((sum, id) => {
          const def = SHOP_ITEMS[id];
          const qty = save.inventory[id] ?? 0;
          return def?.sellPrice && qty > 0 ? sum + getRegionalPrice(def.sellPrice, env, 'sell') * qty : sum;
        }, 0);
        return (
          <ModalShell
            title={env === 'city' ? 'City Wholesale Mandi (1.5× High Rate!)' : 'Village Ghalla & Sabzi Mandi (1× Rate)'}
            cash={save.cash}
            icon={ShoppingBag}
            onClose={() => setModal(null)}
          >
            <div className="space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-400/25 bg-emerald-950/35 p-2.5">
                <div className="text-[11px] text-emerald-100">
                  {env === 'city'
                    ? 'City Wholesale Mandi pays 1.5× (+50% MORE) for your village crops!'
                    : 'Village Normal Rate (1×). Carry crops to City Mandi for 1.5× HIGH rate!'}
                </div>
                {totalBags > 0 && (
                  <button
                    onClick={() => sellItemsAllAtMarket(cropIds, 'All Crops')}
                    className="rounded bg-amber-400 px-3 py-1 text-[11px] font-semibold text-stone-950 hover:bg-amber-300"
                  >
                    Sell All ({totalBags}) · {formatRs(totalValue)}
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {cropIds.map((id) => {
                  const def = SHOP_ITEMS[id];
                  if (!def || !def.sellPrice) return null;
                  const qty = save.inventory[id] ?? 0;
                  const vRate = getRegionalPrice(def.sellPrice, 'village', 'sell');
                  const cRate = getRegionalPrice(def.sellPrice, 'city', 'sell');
                  const activeRate = env === 'city' ? cRate : vRate;
                  return (
                    <div key={id} className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                      <div>
                        <div className="text-xs font-semibold text-white">
                          {def.name} {qty > 0 && <span className="text-emerald-300">×{qty}</span>}
                        </div>
                        <div className="text-[10px] text-stone-400">
                          Village: {formatRs(vRate)} · <span className="text-emerald-300">City: {formatRs(cRate)}</span>
                        </div>
                      </div>
                      <button
                        onClick={() => sellItemAtMarket(id)}
                        disabled={qty < 1}
                        className={`shrink-0 rounded px-2.5 py-1 text-[10px] font-semibold ${
                          qty > 0 ? 'bg-emerald-600 text-white hover:bg-emerald-500' : 'bg-white/10 text-stone-500'
                        }`}
                      >
                        {qty > 0 ? `Sell ${formatRs(activeRate)}` : '0 Bags'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </ModalShell>
        );
      })()}

      {/* === MODAL: DEDICATED MILK, EGG & WOOL DAIRY SHOP === */}
      {modal?.type === 'dairy_shop' && (() => {
        const dairyIds = ['milk', 'goat_milk', 'eggs', 'wool'];
        const totalUnits = dairyIds.reduce((sum, id) => sum + (save.inventory[id] ?? 0), 0);
        const totalValue = dairyIds.reduce((sum, id) => {
          const def = SHOP_ITEMS[id];
          const qty = save.inventory[id] ?? 0;
          return def?.sellPrice && qty > 0 ? sum + getRegionalPrice(def.sellPrice, env, 'sell') * qty : sum;
        }, 0);
        return (
          <ModalShell
            title={env === 'city' ? 'City Milk & Egg Market (1.5× High Rate!)' : 'Village Milk & Egg Dairy Shop (1× Rate)'}
            cash={save.cash}
            icon={Droplets}
            onClose={() => setModal(null)}
          >
            <div className="space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky-400/25 bg-sky-950/35 p-2.5">
                <div className="text-[11px] text-sky-100">
                  {env === 'city'
                    ? 'City Market pays 1.5× (+50% MORE) for fresh village milk, eggs & wool!'
                    : 'Village Normal Rate (1×). Sell in City Market for 1.5× HIGH cash!'}
                </div>
                {totalUnits > 0 && (
                  <button
                    onClick={() => sellItemsAllAtMarket(dairyIds, 'Milk, Eggs & Wool')}
                    className="rounded bg-amber-400 px-3 py-1 text-[11px] font-semibold text-stone-950 hover:bg-amber-300"
                  >
                    Sell All ({totalUnits}) · {formatRs(totalValue)}
                  </button>
                )}
              </div>
              <div className="space-y-2">
                {dairyIds.map((id) => {
                  const def = SHOP_ITEMS[id];
                  if (!def || !def.sellPrice) return null;
                  const qty = save.inventory[id] ?? 0;
                  const buyP = getRegionalPrice(def.price, env, 'buy');
                  const vRate = getRegionalPrice(def.sellPrice, 'village', 'sell');
                  const cRate = getRegionalPrice(def.sellPrice, 'city', 'sell');
                  const activeRate = env === 'city' ? cRate : vRate;
                  return (
                    <div key={id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                      <div>
                        <div className="text-xs font-semibold text-white">
                          {def.name} {qty > 0 && <span className="text-sky-300">×{qty}</span>}
                        </div>
                        <div className="text-[10px] text-stone-400">
                          Village Sell: {formatRs(vRate)} · <span className="text-emerald-300">City Sell: {formatRs(cRate)}</span>
                        </div>
                      </div>
                      <div className="flex shrink-0 gap-1.5">
                        <button
                          onClick={() => buyItem(id)}
                          className="rounded border border-white/20 px-2.5 py-1 text-[10px] font-semibold text-stone-100 hover:bg-white/10"
                        >
                          Buy {formatRs(buyP)}
                        </button>
                        <button
                          onClick={() => sellItemAtMarket(id)}
                          disabled={qty < 1}
                          className={`rounded px-2.5 py-1 text-[10px] font-semibold ${
                            qty > 0 ? 'bg-sky-600 text-white hover:bg-sky-500' : 'bg-white/10 text-stone-500'
                          }`}
                        >
                          {qty > 0 ? `Sell ${formatRs(activeRate)}` : '0 In Bag'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </ModalShell>
        );
      })()}

      {/* === MODAL: DAIRY & LIVESTOCK FARM === */}
      {modal?.type === 'dairy' && (
        <ModalShell title={`Village Dairy · Shed Lv.${save.shedLevel}`} cash={save.cash} icon={Sparkles} onClose={() => setModal(null)}>
          <div className="space-y-3 text-xs">
            <div className="rounded-md border border-white/10 bg-white/[0.04] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-white">
                    Feed {Math.round(save.dairyFed)}% · Clean {Math.round(save.dairyClean)}% · Health {Math.round(save.dairyHealth)}%
                  </div>
                  <div className="text-[10px] text-amber-200">Milk / Eggs / Wool Ready: {Math.round(save.dairyReady)}%</div>
                </div>
                <button
                  onClick={handleCollectDairy}
                  disabled={save.dairyReady < 100}
                  className={`rounded px-3 py-1 font-semibold ${save.dairyReady >= 100 ? 'bg-amber-400 text-stone-950' : 'bg-white/10 text-stone-400'}`}
                >
                  Collect
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button onClick={handleFeedAnimals} className="rounded bg-lime-600 px-2.5 py-1 text-[11px] font-semibold text-white">Feed</button>
                <button onClick={handleCleanDairy} className="rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white">Clean Shed</button>
                <button onClick={handleVetCare} className="rounded bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white">Vet Care (Rs.300)</button>
                <button onClick={handleBreedAnimals} className="rounded bg-fuchsia-700 px-2.5 py-1 text-[11px] font-semibold text-white">Breed Baby (Rs.600)</button>
                {save.shedLevel < 3 && (
                  <button onClick={handleUpgradeShed} className="rounded border border-amber-300/40 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                    Upgrade Lv.{save.shedLevel + 1} ({formatRs(save.shedLevel === 1 ? 14000 : 28000)})
                  </button>
                )}
              </div>
            </div>

            {/* Saved Dairy Produce Summary inside Dairy Menu */}
            <div className="rounded-md border border-sky-400/25 bg-sky-950/30 p-2 text-[10px] text-sky-100">
              Saved in Bag: <strong>Milk {save.inventory.milk ?? 0}L</strong> · <strong>Bakri Doodh {save.inventory.goat_milk ?? 0}L</strong> · <strong>Eggs {save.inventory.eggs ?? 0}</strong> · <strong>Wool {save.inventory.wool ?? 0}</strong> (Sell at Dairy Shop or +50% in City!)
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ANIMALS.map((a) => {
                const count = save.livestock[a.id];
                return (
                  <div key={a.id} className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                    <div>
                      <div className="font-semibold text-white">{a.name} <span className="text-amber-300">×{count}</span></div>
                      <div className="text-[10px] text-stone-300">Use: Gives {a.produceYield} {a.produceLabel} / cycle</div>
                      <div className="text-[9px] text-emerald-300">Sell Value: {formatRs(a.sellPrice)}</div>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button onClick={() => handleBuyAnimal(a.id)} className="rounded bg-amber-500 px-2 py-1 text-[10px] font-semibold text-stone-950">Buy {formatRs(a.price)}</button>
                      {count > 0 && (
                        <button onClick={() => handleSellAnimal(a.id)} className="rounded border border-emerald-400/40 px-2 py-1 text-[10px] font-semibold text-emerald-300">Sell {formatRs(a.sellPrice)}</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: SHOWROOM BUSINESS, USED CARS & PROPERTIES === */}
      {modal?.type === 'showroom' && (
        <ModalShell
          title={env === 'village' ? 'Kisan Motors — Bikes, Tractors & Cars' : 'Khan Autos Showroom'}
          cash={save.cash}
          icon={Car}
          onClose={() => setModal(null)}
        >
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/10 pb-2">
              <div className="flex gap-1.5">
                <button
                  onClick={() => setShowroomTab('vehicles')}
                  className={`rounded px-2.5 py-1 font-semibold ${showroomTab === 'vehicles' ? 'bg-sky-600 text-white' : 'bg-white/10 text-stone-300'}`}
                >
                  Buy Rides & Homes
                </button>
                <button
                  onClick={() => setShowroomTab('business')}
                  className={`rounded px-2.5 py-1 font-semibold ${showroomTab === 'business' ? 'bg-emerald-600 text-white' : 'bg-white/10 text-stone-300'}`}
                >
                  Showroom Business
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setModal({ type: 'vehicle_select' })}
                  className="flex items-center gap-1 rounded bg-sky-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-sky-500"
                >
                  <Car className="h-3 w-3" />
                  All 13 Cars
                </button>
                <button
                  onClick={() => {
                    handleCallMyBike();
                    setModal(null);
                  }}
                  className="flex items-center gap-1 rounded bg-amber-500 px-2 py-1 text-[10px] font-semibold text-stone-950 hover:bg-amber-400"
                >
                  <Bike className="h-3 w-3" />
                  Call My Bike
                </button>
              </div>
            </div>

            {showroomTab === 'vehicles' ? (
              <>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {VEHICLE_CATALOG.map((v) => {
                    const owned = save.ownedVehicles.includes(v.id);
                    return (
                      <div key={v.id} className="flex items-center justify-between rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                        <div>
                          <div className="font-semibold text-white">{v.name}</div>
                          <div className="text-[10px] text-stone-400">{v.desc}</div>
                        </div>
                        <button
                          onClick={() => handleBuyVehicle(v.id)}
                          disabled={owned}
                          className={`rounded px-2.5 py-1 text-[11px] font-semibold ${owned ? 'bg-white/10 text-emerald-300' : 'bg-amber-500 text-stone-950'}`}
                        >
                          {owned ? 'Owned' : formatRs(v.price)}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="border-t border-white/10 pt-2">
                  <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-stone-200">
                    <Home className="h-3.5 w-3.5 text-amber-300" />
                    {env === 'village' ? 'Village Houses & Properties' : 'City House & Property Upgrades'}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {PROPERTIES.filter((p) => p.location === env).map((p) => {
                      const lvl = save.ownedProperties[p.id] ?? 0;
                      return (
                        <button
                          key={p.id}
                          onClick={() => (lvl > 0 ? setModal({ type: 'property', propertyId: p.id }) : handleBuyProperty(p.id))}
                          className={`rounded-md border p-2 text-left ${lvl > 0 ? 'border-emerald-300 bg-emerald-600/20' : 'border-white/10 bg-white/[0.03]'}`}
                        >
                          <div className="font-semibold text-white">{p.name}</div>
                          <div className="text-[10px] text-stone-400">{lvl > 0 ? `Owned Lv.${lvl} · Manage` : formatRs(p.buyPrice)}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : !save.showroomOwned ? (
              <div className="space-y-2.5 rounded-md border border-white/10 bg-white/[0.04] p-3 text-center">
                <div className="text-sm font-semibold text-white">Own Khan Autos Showroom</div>
                <div className="text-[11px] text-stone-300">
                  Buy used & new cars, repair/wash them, bargain with customers for real profit, and hire sales staff!
                </div>
                <button
                  onClick={handleBuyShowroom}
                  className="rounded-md bg-amber-500 px-4 py-1.5 font-semibold text-stone-950 hover:bg-amber-400"
                >
                  Buy Showroom · Rs. 45,000
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Real-life Rs. 1,000/hr PKR Showroom Manager NPC Card */}
                {(() => {
                  const mgr = getManagerLiveStats();
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-sky-400/35 bg-sky-900/25 p-2.5">
                      <div>
                        <div className="font-semibold text-sky-200">
                          Showroom Manager NPC · Salary {formatRs(STAFF_WAGE_PKR_PER_HOUR)}/hr (PKR)
                        </div>
                        <div className="text-[10px] text-stone-300">
                          {save.showroomManagerHired
                            ? `Active · Worked ${mgr.mins}m · Salary ${formatRs(mgr.salaryPkr)} · Net Pending: ${formatRs(mgr.earned)}`
                            : 'Auto-handles customer deals 24/7 in real-life time!'}
                        </div>
                      </div>
                      {!save.showroomManagerHired ? (
                        <button onClick={handleHireShowroomManager} className="rounded bg-sky-500 px-2.5 py-1 text-[10px] font-bold text-stone-950">
                          Hire Manager · Rs.5,000
                        </button>
                      ) : (
                        <button onClick={handleCollectManagerEarnings} className="rounded bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-stone-950">
                          Collect {formatRs(mgr.earned)}
                        </button>
                      )}
                    </div>
                  );
                })()}

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                  <div>
                    <div className="font-semibold text-white">
                      Lv.{save.showroomLevel} · Floor {save.showroomStock.length}/{4 + save.showroomLevel * 2} cars
                    </div>
                    <div className="text-[10px] text-emerald-300">
                      Sold: {save.showroomSales} · Flipped 2×: {save.usedCarsFlipped} · Profit: {formatRs(save.showroomProfit)}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {env === 'city' && (
                      <>
                        <button
                          onClick={() => {
                            setWaypoint({ env: 'city', id: 'c_new_cars', label: 'New Car Dealership Lot', x: -44, z: 27 });
                            setModal(null);
                            showToast('GPS set → New Car Dealership Lot');
                          }}
                          className="rounded bg-cyan-600 px-2 py-1 text-[10px] font-semibold text-white"
                        >
                          GPS: New Cars
                        </button>
                        <button
                          onClick={() => {
                            setWaypoint({ env: 'city', id: 'c_used_cars', label: 'Used Car Auction Yard', x: -44, z: 40 });
                            setModal(null);
                            showToast('GPS set → Used Car Auction Yard (2× Flip!)');
                          }}
                          className="rounded bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white"
                        >
                          GPS: Used Cars
                        </button>
                      </>
                    )}
                    {save.showroomLevel < 3 && (
                      <button onClick={handleUpgradeShowroom} className="rounded bg-sky-600 px-2 py-1 text-[10px] font-semibold text-white">
                        Lv.{save.showroomLevel + 1} ({formatRs(save.showroomLevel === 1 ? 24000 : 48000)})
                      </button>
                    )}
                  </div>
                </div>

                {save.showroomStock.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-stone-200">On Display Floor (Sell to Customers!)</div>
                    {save.showroomStock.map((c) => (
                      <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-2">
                        <div>
                          <div className="font-semibold text-white">
                            {c.name}{' '}
                            <span className={c.repairedAtGarage && c.isUsed ? 'text-emerald-300' : 'text-amber-300'}>
                              {c.isUsed ? (c.repairedAtGarage ? '(Repaired · 2×!)' : '(Needs Repair)') : '(Brand New)'}
                            </span>
                          </div>
                          <div className="text-[10px] text-stone-400">
                            Cond {c.condition}% · Paid {formatRs(c.buyPrice)}
                          </div>
                        </div>
                        <div className="flex gap-1">
                          {(!c.clean || c.condition < 100) && (
                            <button onClick={() => handlePrepShowroomCar(c.id)} className="rounded bg-sky-600 px-2 py-1 text-[10px] font-semibold text-white">
                              Repair {save.garageOwned ? 'Free' : 'Rs.900'} → 2×!
                            </button>
                          )}
                          <button onClick={() => handleSellShowroomCar(c.id)} className="rounded bg-amber-400 px-2 py-1 text-[10px] font-semibold text-stone-950">
                            Sell {formatRs(c.askPrice)}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <div className="mb-1.5 text-[11px] font-semibold text-amber-200">
                    Walk-In Customers Selling Their Cars TO You (Buy & Resell!)
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {CUSTOMER_TRADE_INS.map((deal, idx) => (
                      <div key={deal.seller} className="flex items-center justify-between rounded-md border border-amber-400/20 bg-amber-950/20 px-2.5 py-1.5">
                        <div>
                          <div className="font-semibold text-white">{deal.car.name}</div>
                          <div className="text-[10px] text-stone-300">
                            Seller: {deal.seller} · Cond {deal.car.condition}% · 2× Sale: {formatRs(deal.car.buyPrice * 2)}
                          </div>
                        </div>
                        <button
                          onClick={() => handleBuyCustomerTradeIn(idx)}
                          className="rounded bg-emerald-500 px-2 py-1 text-[10px] font-bold text-stone-950"
                        >
                          Buy {formatRs(deal.car.buyPrice)}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </ModalShell>
      )}

      {/* === MODAL: SEPARATE NEW CAR DEALERSHIP LOT === */}
      {modal?.type === 'new_car_market' && (
        <ModalShell title="New Car Dealership Lot" cash={save.cash} icon={Car} onClose={() => setModal(null)}>
          <div className="space-y-2.5 text-xs">
            <div className="rounded-md border border-cyan-400/30 bg-cyan-950/25 p-2.5 text-[11px] text-cyan-100">
              Brand-new 2025 cars! Buy here and they park straight on your <b>Khan Autos Showroom</b> floor for high resale profit.
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {NEW_CAR_MARKET.map((spec, idx) => (
                <div key={spec.name} className="flex items-center justify-between rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold text-white">{spec.name}</span>
                      {spec.modelId && vehicleModelsMap[spec.modelId] && (
                        <span className="shrink-0 rounded bg-emerald-500/20 px-1 py-0.5 text-[8px] font-bold text-emerald-300">
                          GLB
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-emerald-300">
                      100% New · Est. Showroom Sale {formatRs(Math.round(spec.buyPrice * 1.45))}
                    </div>
                  </div>
                  <button
                    onClick={() => handleBuyNewCarFromLot(idx)}
                    className="rounded bg-cyan-500 px-2.5 py-1 text-[10px] font-bold text-stone-950"
                  >
                    Buy {formatRs(spec.buyPrice)}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: SEPARATE USED CAR AUCTION YARD (REPAIR → 2× DOUBLE PRICE!) === */}
      {modal?.type === 'used_car_market' && (
        <ModalShell title="Used Car Auction Yard (2× Double Flip)" cash={save.cash} icon={Car} onClose={() => setModal(null)}>
          <div className="space-y-2.5 text-xs">
            <div className="rounded-md border border-amber-400/35 bg-amber-950/25 p-2.5 text-[11px] text-amber-100">
              Buy cheap damaged cars here → repair at <b>Ustad Open Garage</b> → sell at <b>Khan Autos Showroom</b> for <b>2× DOUBLE PRICE!</b>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {USED_CAR_AUCTION.map((spec, idx) => (
                <div key={spec.name} className="flex items-center justify-between rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                  <div className="min-w-0 pr-2">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold text-white">{spec.name}</span>
                      {spec.modelId && vehicleModelsMap[spec.modelId] && (
                        <span className="shrink-0 rounded bg-emerald-500/20 px-1 py-0.5 text-[8px] font-bold text-emerald-300">
                          GLB
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-amber-300">
                      Cond {spec.condition}% · After Repair 2× Sale: {formatRs(spec.buyPrice * 2)}
                    </div>
                  </div>
                  <button
                    onClick={() => handleBuyUsedCarFromAuction(idx)}
                    className="rounded bg-amber-500 px-2.5 py-1 text-[10px] font-bold text-stone-950"
                  >
                    Buy {formatRs(spec.buyPrice)}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: CAR REPAIR GARAGE (OPEN ACTIVE + Rs. 1,000/hr PKR MECHANIC NPC!) === */}
      {modal?.type === 'garage' && (
        <ModalShell title={`Ustad Open Auto Garage · Lv.${save.garageLevel}`} cash={save.cash} icon={Wrench} onClose={() => setModal(null)}>
          <div className="space-y-3 text-xs">
            {/* Real-life Rs. 1,000/hr PKR Garage Mechanic NPC Card */}
            {(() => {
              const mech = getMechanicLiveStats();
              return (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-orange-400/35 bg-orange-950/25 p-2.5">
                  <div>
                    <div className="font-semibold text-orange-200">
                      Mechanic NPC · Salary {formatRs(STAFF_WAGE_PKR_PER_HOUR)}/hr (PKR)
                    </div>
                    <div className="text-[10px] text-stone-300">
                      {save.garageMechanicHired
                        ? `Active · Worked ${mech.mins}m · Salary ${formatRs(mech.salaryPkr)} · Net Pending: ${formatRs(mech.earned)}`
                        : 'Works 24/7 in real-life time repairing customer cars!'}
                    </div>
                  </div>
                  {!save.garageMechanicHired ? (
                    <button onClick={handleHireGarageMechanic} className="rounded bg-orange-500 px-2.5 py-1 text-[10px] font-bold text-stone-950">
                      Hire Mechanic · Rs.4,000
                    </button>
                  ) : (
                    <button onClick={handleCollectMechanicEarnings} className="rounded bg-emerald-500 px-2.5 py-1 text-[10px] font-bold text-stone-950">
                      Collect {formatRs(mech.earned)}
                    </button>
                  )}
                </div>
              );
            })()}

            <div className="flex items-center justify-between rounded-md border border-white/10 bg-white/[0.04] p-2.5">
              <div>
                <div className="font-semibold text-white">Your Vehicle Condition: {Math.round(save.vehicleCondition)}%</div>
                <div className="text-[10px] text-stone-400">Engine tune-up, tyres, brakes & car wash</div>
              </div>
              <button
                onClick={handleRepairOwnVehicle}
                className="rounded bg-sky-600 px-3 py-1 font-semibold text-white hover:bg-sky-500"
              >
                {save.garageOwned ? 'Free Service' : 'Service · Rs. 450'}
              </button>
            </div>

            {save.showroomStock.some((c) => !c.clean || c.condition < 100) && (
              <div className="space-y-1.5 rounded-md border border-emerald-400/25 bg-emerald-950/20 p-2">
                <div className="text-[11px] font-semibold text-emerald-200">Repair Your Used Cars (Unlock 2× DOUBLE Sale!)</div>
                {save.showroomStock
                  .filter((c) => !c.clean || c.condition < 100)
                  .map((c) => (
                    <div key={c.id} className="flex items-center justify-between text-[11px]">
                      <span className="text-white">
                        {c.name} (Cond {c.condition}%) → <b>2×: {formatRs(c.buyPrice * 2)}</b>
                      </span>
                      <button
                        onClick={() => handlePrepShowroomCar(c.id)}
                        className="rounded bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-stone-950"
                      >
                        Repair {save.garageOwned ? 'Free' : 'Rs.900'}
                      </button>
                    </div>
                  ))}
              </div>
            )}

            <div>
              <div className="mb-1.5 text-[11px] font-semibold text-stone-200">Customer Repair Work (High Earning!)</div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {[
                  { label: 'Car Wash & Polish', pay: 950 },
                  { label: 'Tyre & Brake Repair', pay: 1500 },
                  { label: 'Engine Oil & Tune-Up', pay: 2100 },
                  { label: 'Denting & Paint Job', pay: 2900 },
                ].map((job) => (
                  <button
                    key={job.label}
                    onClick={() => handleDoGarageJob(job.pay, job.label)}
                    className="flex items-center justify-between rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-2 text-left hover:bg-white/10"
                  >
                    <span className="font-semibold text-white">{job.label}</span>
                    <span className="font-semibold text-emerald-300">+{formatRs(Math.round(job.pay * (1 + (save.garageLevel - 1) * 0.25)))}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-white/10 pt-2">
              {!save.garageOwned ? (
                <div className="flex items-center justify-between rounded-md border border-amber-300/30 bg-amber-500/10 p-2.5">
                  <div>
                    <div className="font-semibold text-white">Buy Garage Business</div>
                    <div className="text-[10px] text-stone-300">Free repairs + unlock Mechanic & Ustad Mission!</div>
                  </div>
                  <button onClick={handleBuyGarage} className="rounded bg-amber-500 px-3 py-1 font-semibold text-stone-950">
                    Buy · Rs. 32,000
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-stone-300">
                    Jobs Done: {save.garageJobsDone} · Earned: {formatRs(save.garageMechanicEarned)}
                  </div>
                  {save.garageLevel < 3 && (
                    <button onClick={handleUpgradeGarage} className="rounded bg-sky-600 px-2.5 py-1 text-[10px] font-semibold text-white">
                      Lv.{save.garageLevel + 1} ({formatRs(save.garageLevel === 1 ? 18000 : 34000)})
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: FINAL HIGH-REWARD MISSIONS BOARD === */}
      {modal?.type === 'missions' && (
        <ModalShell title="Final Missions & Big Earning Rewards" cash={save.cash} icon={Trophy} onClose={() => setModal(null)}>
          <div className="space-y-2 text-xs">
            <div className="rounded-md border border-amber-400/25 bg-amber-950/20 p-2 text-[11px] text-amber-100">
              Complete missions across Village & City to earn up to <b>Rs. 3,15,000</b> in bonus cash!
            </div>
            <div className="space-y-1.5">
              {MISSIONS.map((m) => {
                const prog = Math.min(m.target, getMissionProgress(m.id));
                const done = save.missionsCompleted.includes(m.id);
                const ready = !done && prog >= m.target;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-md border p-2.5 ${
                      done
                        ? 'border-emerald-500/30 bg-emerald-950/20 opacity-80'
                        : ready
                        ? 'border-amber-400/60 bg-amber-900/25'
                        : 'border-white/10 bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-[180px] flex-1">
                      <div className="font-semibold text-white">
                        {m.title} <span className="text-emerald-300">· +{formatRs(m.reward)}</span>
                      </div>
                      <div className="text-[10px] text-stone-300">
                        {m.desc} ({prog}/{m.target})
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {!done && (
                        <button
                          onClick={() => {
                            if (env !== m.env) switchEnvironment(m.env);
                            setWaypoint({ env: m.env, id: m.id, label: m.mapLabel, x: m.mapX, z: m.mapZ });
                            setModal(null);
                            showToast(`GPS arrow active → ${m.mapLabel}`);
                          }}
                          className="rounded bg-white/10 px-2 py-1 text-[10px] font-semibold text-sky-200 hover:bg-white/20"
                        >
                          GPS
                        </button>
                      )}
                      {done ? (
                        <span className="rounded bg-emerald-600/40 px-2.5 py-1 text-[10px] font-bold text-emerald-200">
                          Claimed ✓
                        </span>
                      ) : ready ? (
                        <button
                          onClick={() => handleClaimMission(m.id)}
                          className="rounded bg-amber-400 px-2.5 py-1 text-[10px] font-bold text-stone-950"
                        >
                          Claim {formatRs(m.reward)}
                        </button>
                      ) : (
                        <span className="rounded bg-white/10 px-2 py-1 text-[10px] text-stone-300">
                          {prog}/{m.target}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: PROPERTY (BUY / UPGRADE / RENT / SELL HOUSES) === */}
      {modal?.type === 'property' && (() => {
        const prop = PROPERTIES.find((x) => x.id === modal.propertyId);
        if (!prop) return null;
        const lvl = save.ownedProperties[prop.id] ?? 0;
        const isActive = save.activePropertyId === prop.id;
        const rentNow = Math.round(prop.dailyRent * (1 + Math.max(0, lvl - 1) * 0.45));
        const upCost = Math.round(prop.upgradeBase * Math.max(1, lvl));
        const resale = Math.round((prop.buyPrice + Math.max(0, lvl - 1) * prop.upgradeBase) * 0.85);
        return (
          <ModalShell title={`${prop.name} (${prop.location === 'city' ? 'City' : 'Village'})`} cash={save.cash} icon={Home} onClose={() => setModal(null)}>
            <div className="space-y-3 text-xs">
              <div className="rounded-md border border-white/10 bg-white/[0.04] p-3">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="font-semibold text-white">{prop.desc}</div>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9px] font-bold tracking-wide ${
                      prop.location === 'city'
                        ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/35'
                        : 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                    }`}
                  >
                    {prop.location === 'city' ? 'CITY 1.5×+ HIGH RENT' : 'VILLAGE 1× RENT'}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-stone-300">
                  {lvl > 0
                    ? `Owned · Level ${lvl}/3 · ${isActive ? 'Your Active Home' : `Rented Out (+${formatRs(rentNow)}/day)`}`
                    : `For Sale · ${formatRs(prop.buyPrice)} · Rent Income: ${formatRs(prop.dailyRent)}/day`}
                </div>
                {(() => {
                  const totalDailyRent = Object.entries(save.ownedProperties).reduce((sum, [pid, plvl]) => {
                    if (pid === save.activePropertyId || !plvl) return sum;
                    const pd = PROPERTIES.find((x) => x.id === pid);
                    return sum + (pd ? Math.round(pd.dailyRent * (1 + Math.max(0, plvl - 1) * 0.45)) : 0);
                  }, 0);
                  return totalDailyRent > 0 ? (
                    <div className="mt-1 text-[10px] font-semibold text-emerald-300">
                      Total Passive Rent (All Rented Houses): +{formatRs(totalDailyRent)}/day
                    </div>
                  ) : null;
                })()}
              </div>
              {lvl === 0 ? (
                <button
                  onClick={() => handleBuyProperty(prop.id)}
                  className="w-full rounded-md bg-amber-500 py-2 font-semibold text-stone-950 hover:bg-amber-400"
                >
                  Buy Property · {formatRs(prop.buyPrice)}
                </button>
              ) : (
                <div className="space-y-2.5">
                  {/* Full Real-Life Home Activities: Kitchen Eat, Water, Sleep, Shower, TV, Sofa, Wardrobe & Bike */}
                  <div className="rounded-md border border-emerald-400/25 bg-emerald-950/30 p-2">
                    <div className="mb-1.5 text-[10px] font-semibold tracking-wide text-emerald-200">
                      Home Life Activities (Ghar ka Khana, Peena, Sona & Araam)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      <button
                        onClick={handleEatHomeMeal}
                        className="flex items-center justify-center gap-1 rounded bg-amber-600 px-2 py-1.5 text-[10px] font-semibold text-white hover:bg-amber-500"
                      >
                        <Utensils className="h-3 w-3" />
                        Eat Meal
                      </button>
                      <button
                        onClick={handleDrinkHomeWater}
                        className="flex items-center justify-center gap-1 rounded bg-sky-600 px-2 py-1.5 text-[10px] font-semibold text-white hover:bg-sky-500"
                      >
                        <Droplets className="h-3 w-3" />
                        Drink Water
                      </button>
                      <button
                        onClick={() => {
                          handleSleepNextDay();
                          setModal(null);
                        }}
                        className="flex items-center justify-center gap-1 rounded bg-indigo-600 px-2 py-1.5 text-[10px] font-semibold text-white hover:bg-indigo-500"
                      >
                        <Moon className="h-3 w-3" />
                        Sleep
                      </button>
                      <button
                        onClick={handleShowerHome}
                        className="flex items-center justify-center gap-1 rounded bg-cyan-600 px-2 py-1.5 text-[10px] font-semibold text-white hover:bg-cyan-500"
                      >
                        <Sparkles className="h-3 w-3" />
                        Shower
                      </button>
                      <button
                        onClick={handleWatchTv}
                        className={`flex items-center justify-center gap-1 rounded px-2 py-1.5 text-[10px] font-semibold ${
                          save.ownedFurniture.includes('led_tv')
                            ? 'bg-teal-600 text-white hover:bg-teal-500'
                            : 'bg-white/10 text-stone-400'
                        }`}
                      >
                        <Tv className="h-3 w-3" />
                        {save.ownedFurniture.includes('led_tv') ? 'Watch TV' : 'TV (Buy)'}
                      </button>
                      <button
                        onClick={handleRestSofa}
                        className={`flex items-center justify-center gap-1 rounded px-2 py-1.5 text-[10px] font-semibold ${
                          save.ownedFurniture.includes('sofa_set')
                            ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                            : 'bg-white/10 text-stone-400'
                        }`}
                      >
                        <BedDouble className="h-3 w-3" />
                        {save.ownedFurniture.includes('sofa_set') ? 'Rest Sofa' : 'Sofa (Buy)'}
                      </button>
                      <button
                        onClick={() => setModal({ type: 'bag', tab: 'outfits' })}
                        className="flex items-center justify-center gap-1 rounded bg-violet-600 px-2 py-1.5 text-[10px] font-semibold text-white hover:bg-violet-500"
                      >
                        <Shirt className="h-3 w-3" />
                        Wardrobe
                      </button>
                      <button
                        onClick={() => {
                          handleCallMyBike();
                          setModal(null);
                        }}
                        className="flex items-center justify-center gap-1 rounded bg-amber-500 px-2 py-1.5 text-[10px] font-semibold text-stone-950 hover:bg-amber-400"
                      >
                        <Bike className="h-3 w-3" />
                        Call Bike
                      </button>
                    </div>
                  </div>

                  {/* Saved Electronics & Furniture items inside your Home */}
                  <div className="rounded-md border border-white/10 bg-white/[0.03] p-2">
                    <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-stone-200">
                      <span>Saved Home Items ({save.ownedFurniture.length}/10)</span>
                      <span className="text-stone-400">Buy more at City Shops</span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {[...STORE_CATALOGS.furniture, ...STORE_CATALOGS.electronics].map((id) => {
                        const def = SHOP_ITEMS[id];
                        const owned = save.ownedFurniture.includes(id);
                        return (
                          <div
                            key={id}
                            className={`flex items-center justify-between gap-1 rounded border px-1.5 py-1 ${
                              owned ? 'border-emerald-400/40 bg-emerald-600/15' : 'border-white/10 bg-white/[0.02]'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate text-[10px] font-semibold text-white">{def.name}</div>
                              <div className={`text-[9px] ${owned ? 'text-emerald-300' : 'text-stone-400'}`}>
                                {owned ? 'Saved & Placed ✓' : formatRs(def.price)}
                              </div>
                            </div>
                            {!owned && (
                              <button
                                onClick={() => handleGuideToHomeShop(id)}
                                className="shrink-0 rounded bg-sky-600/80 px-1.5 py-0.5 text-[9px] font-semibold text-white hover:bg-sky-500"
                              >
                                Buy
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {!isActive && (
                      <button
                        onClick={() => {
                          updateSave((p) => ({ ...p, activePropertyId: prop.id }));
                          showToast(`Moved into ${prop.name}!`);
                        }}
                        className="rounded bg-emerald-600 px-2.5 py-1 text-[10px] font-semibold text-white"
                      >
                        Move In (Set Active Home)
                      </button>
                    )}
                    {lvl < 3 && (
                      <button
                        onClick={() => handleUpgradeProperty(prop.id)}
                        className="rounded bg-sky-600 px-2.5 py-1 text-[10px] font-semibold text-white"
                      >
                        Upgrade Lv.{lvl + 1} · {formatRs(upCost)}
                      </button>
                    )}
                    {prop.id !== 'v_house_small' && (
                      <button
                        onClick={() => handleSellProperty(prop.id)}
                        className="rounded border border-rose-400/50 px-2.5 py-1 text-[10px] font-semibold text-rose-200"
                      >
                        Sell ({formatRs(resale)})
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </ModalShell>
        );
      })()}

      {/* === MODAL: JOBS & DAILY WORK (SEPARATE VILLAGE VS CITY!) === */}
      {modal?.type === 'jobs' && (
        <ModalShell title={env === 'village' ? 'Village Jobs (Local Rates)' : 'City Jobs (High Urban Pay)'} cash={save.cash} icon={Briefcase} onClose={() => setModal(null)}>
          <div className="space-y-2.5 text-xs">
            <div className="text-[10px] text-amber-200">
              {env === 'village'
                ? 'Showing local Punjab village jobs. Travel to City for higher-paying jobs!'
                : 'Showing high-paying City jobs across boulevard & offices.'}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {JOBS.filter((j) => j.location === env).map((j) => (
                <div key={j.id} className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                  <div>
                    <div className="font-semibold text-white">{j.title}</div>
                    <div className="text-[10px] text-stone-400">{j.desc} · -{j.energyCost} Energy</div>
                  </div>
                  <button
                    onClick={() => handleDoJob(j.id)}
                    className="shrink-0 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500"
                  >
                    +{formatRs(j.pay)}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: OFFLINE MULTI-ROAD GPS MAP === */}
      {modal?.type === 'map' && (
        <ModalShell title={env === 'village' ? 'Punjab Village Open World Map' : 'City Grid Open World Map'} cash={save.cash} icon={MapIcon} onClose={() => setModal(null)}>
          <div className="grid grid-cols-[1.15fr_1fr] gap-2">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-md border border-white/10 bg-[#232b22]">
              <svg viewBox="0 0 100 100" className="h-full w-full">
                {env === 'village' ? (
                  <>
                    {/* Outer Rural Ring Highway (x = ±74, z = -72 / +62) */}
                    <rect x={toMapX(-77.4)} y={toMapY(-75.4)} width={toMapX(-70.6) - toMapX(-77.4)} height={toMapY(65.4) - toMapY(-75.4)} fill="#3d4045" />
                    <rect x={toMapX(70.6)} y={toMapY(-75.4)} width={toMapX(77.4) - toMapX(70.6)} height={toMapY(65.4) - toMapY(-75.4)} fill="#3d4045" />
                    <rect x={toMapX(-77.4)} y={toMapY(-75.4)} width={toMapX(77.4) - toMapX(-77.4)} height={toMapY(-68.6) - toMapY(-75.4)} fill="#3d4045" />
                    <rect x={toMapX(-77.4)} y={toMapY(58.6)} width={toMapX(77.4) - toMapX(-77.4)} height={toMapY(65.4) - toMapY(58.6)} fill="#3d4045" />
                    {/* Main N-S road */}
                    <rect x={toMapX(-4.2)} y={toMapY(-72)} width={toMapX(4.2) - toMapX(-4.2)} height={toMapY(62) - toMapY(-72)} fill="#5c5347" />
                    {/* Cross-roads: North Bypass, Chowk Cross, South Mohalla */}
                    <rect x={toMapX(-74)} y={toMapY(-37)} width={toMapX(74) - toMapX(-74)} height={toMapY(-31) - toMapY(-37)} fill="#5c5347" />
                    <rect x={toMapX(-74)} y={toMapY(-7)} width={toMapX(74) - toMapX(-74)} height={toMapY(-1) - toMapY(-7)} fill="#5c5347" />
                    <rect x={toMapX(-74)} y={toMapY(19)} width={toMapX(74) - toMapX(-74)} height={toMapY(25) - toMapY(19)} fill="#5c5347" />
                    {/* Vast West & Outer Agricultural Fields */}
                    <rect x={toMapX(-65)} y={toMapY(-64)} width={toMapX(-39) - toMapX(-65)} height={toMapY(-40) - toMapY(-64)} fill="#3b5426" />
                    <rect x={toMapX(-65)} y={toMapY(-29)} width={toMapX(-39) - toMapX(-65)} height={toMapY(-7) - toMapY(-29)} fill="#49602a" />
                    <rect x={toMapX(-65)} y={toMapY(2)} width={toMapX(-39) - toMapX(-65)} height={toMapY(22) - toMapY(2)} fill="#355226" />
                    <rect x={toMapX(-65)} y={toMapY(31)} width={toMapX(-39) - toMapX(-65)} height={toMapY(53) - toMapY(31)} fill="#525d2b" />
                    <rect x={toMapX(-37)} y={toMapY(-27)} width={toMapX(-18) - toMapX(-37)} height={toMapY(-9) - toMapY(-27)} fill="#3b5426" />
                    <rect x={toMapX(18)} y={toMapY(-64)} width={toMapX(50) - toMapX(18)} height={toMapY(-44) - toMapY(-64)} fill="#3a5428" />
                    <rect x={toMapX(20)} y={toMapY(35)} width={toMapX(48) - toMapX(20)} height={toMapY(53) - toMapY(35)} fill="#445c2a" />
                    {/* East Irrigation Canal (Nehar) & 3 Concrete Bridges */}
                    <rect x={toMapX(54.9)} y={toMapY(-69)} width={toMapX(61.1) - toMapX(54.9)} height={toMapY(59) - toMapY(-69)} fill="#26799c" />
                    {[-34, -4, 22].map((bz) => (
                      <rect key={bz} x={toMapX(53.7)} y={toMapY(bz - 3.3)} width={toMapX(62.3) - toMapX(53.7)} height={toMapY(bz + 3.3) - toMapY(bz - 3.3)} fill="#8b8882" />
                    ))}
                    {/* Dedicated GT Road Highway -> City (x = 0, z = -34..-86) */}
                    <rect x={toMapX(-6.0)} y={toMapY(-86)} width={toMapX(6.0) - toMapX(-6.0)} height={toMapY(-34) - toMapY(-86)} fill="#262b32" />
                    <line x1={toMapX(0)} y1={toMapY(-86)} x2={toMapX(0)} y2={toMapY(-34)} stroke="#f59e0b" strokeWidth="0.9" strokeDasharray="2 1.8" />
                    <text x={toMapX(0)} y={toMapY(-79)} textAnchor="middle" fontSize="2.7" fontWeight="700" fill="#fde68a" stroke="#0f172a" strokeWidth="0.7" paintOrder="stroke">GT ROAD → CITY</text>
                    <text x={toMapX(58)} y={toMapY(-48)} textAnchor="middle" fontSize="2.7" fontWeight="700" fill="#bae6fd" stroke="#0c4a6e" strokeWidth="0.6" paintOrder="stroke">CANAL</text>
                  </>
                ) : (
                  <>
                    {/* 5 N-S Avenues (Outer Ring + Inner Grid + Central Boulevard) */}
                    <rect x={toMapX(-77.5)} y={toMapY(-80)} width={toMapX(-66.5) - toMapX(-77.5)} height={toMapY(56) - toMapY(-80)} fill="#32353a" />
                    <rect x={toMapX(-41.2)} y={toMapY(-74)} width={toMapX(-30.8) - toMapX(-41.2)} height={toMapY(50) - toMapY(-74)} fill="#3a3d42" />
                    <rect x={toMapX(-7.8)} y={toMapY(-80)} width={toMapX(7.8) - toMapX(-7.8)} height={toMapY(56) - toMapY(-80)} fill="#404348" />
                    <rect x={toMapX(30.8)} y={toMapY(-74)} width={toMapX(41.2) - toMapX(30.8)} height={toMapY(50) - toMapY(-74)} fill="#3a3d42" />
                    <rect x={toMapX(66.5)} y={toMapY(-80)} width={toMapX(77.5) - toMapX(66.5)} height={toMapY(56) - toMapY(-80)} fill="#32353a" />
                    {/* 5 E-W Cross-Avenues */}
                    <rect x={toMapX(-78)} y={toMapY(-79.3)} width={toMapX(78) - toMapX(-78)} height={toMapY(-68.7) - toMapY(-79.3)} fill="#32353a" />
                    <rect x={toMapX(-78)} y={toMapY(-52.7)} width={toMapX(78) - toMapX(-78)} height={toMapY(-43.3) - toMapY(-52.7)} fill="#3a3d42" />
                    <rect x={toMapX(-78)} y={toMapY(-22.7)} width={toMapX(78) - toMapX(-78)} height={toMapY(-13.3) - toMapY(-22.7)} fill="#3a3d42" />
                    <rect x={toMapX(-78)} y={toMapY(11.3)} width={toMapX(78) - toMapX(-78)} height={toMapY(20.7) - toMapY(11.3)} fill="#3a3d42" />
                    <rect x={toMapX(-78)} y={toMapY(44.7)} width={toMapX(78) - toMapX(-78)} height={toMapY(55.3) - toMapY(44.7)} fill="#32353a" />
                    {/* West Auto & Logistics Active District */}
                    <rect x={toMapX(-67.5)} y={toMapY(-7)} width={toMapX(-54.5) - toMapX(-67.5)} height={toMapY(3) - toMapY(-7)} fill="#475569" stroke="#1e293b" strokeWidth="0.4" />
                    {/* City Park */}
                    <rect x={toMapX(16)} y={toMapY(20)} width={toMapX(28) - toMapX(16)} height={toMapY(36) - toMapY(20)} fill="#355732" />
                    {/* East Outer Cricket Ground */}
                    <rect x={toMapX(42)} y={toMapY(20)} width={toMapX(66) - toMapX(42)} height={toMapY(44) - toMapY(20)} fill="#2e6830" stroke="#e2e8f0" strokeWidth="0.4" />
                    <rect x={toMapX(52.8)} y={toMapY(26.8)} width={toMapX(55.2) - toMapX(52.8)} height={toMapY(37.2) - toMapY(26.8)} fill="#d6c29b" />
                    {/* Dedicated GT Road Highway -> Village (x = 0, z = 24..74) */}
                    <rect x={toMapX(-6.1)} y={toMapY(24)} width={toMapX(6.1) - toMapX(-6.1)} height={toMapY(74) - toMapY(24)} fill="#262b32" />
                    <line x1={toMapX(0)} y1={toMapY(24)} x2={toMapX(0)} y2={toMapY(74)} stroke="#f59e0b" strokeWidth="0.9" strokeDasharray="2 1.8" />
                    <text x={toMapX(0)} y={toMapY(68)} textAnchor="middle" fontSize="2.7" fontWeight="700" fill="#fde68a" stroke="#0f172a" strokeWidth="0.7" paintOrder="stroke">GT ROAD → VILLAGE</text>
                    <text x={toMapX(54)} y={toMapY(24)} textAnchor="middle" fontSize="2.6" fontWeight="700" fill="#dcfce7" stroke="#14532d" strokeWidth="0.6" paintOrder="stroke">CRICKET</text>
                  </>
                )}
                {waypoint && waypoint.env === env && (
                  <line
                    x1={toMapX(hud.playerX)}
                    y1={toMapY(hud.playerZ)}
                    x2={toMapX(waypoint.x)}
                    y2={toMapY(waypoint.z)}
                    stroke="#34d399"
                    strokeWidth="1.2"
                    strokeDasharray="2.5 2"
                  />
                )}
                {markers.map((m) => {
                  const mx = toMapX(m.x);
                  const my = toMapY(m.z);
                  const isActive = waypoint?.id === m.id;
                  const color =
                    m.kind === 'outfit'
                      ? '#a78bfa'
                      : m.kind === 'mandi'
                        ? '#22c55e'
                        : m.kind === 'dairy_shop'
                          ? '#38bdf8'
                          : m.kind === 'farm' || m.kind === 'dairy'
                            ? '#a3e635'
                            : m.kind === 'property' || m.kind === 'home'
                              ? '#34d399'
                              : m.kind === 'travel'
                                ? '#f43f5e'
                                : m.kind === 'garage'
                                  ? '#fb923c'
                                  : m.kind === 'water' || m.kind === 'showroom'
                                    ? '#38bdf8'
                                    : '#fbbf24';
                  const shortTags: Record<string, string> = {
                    v_house_small: 'HOME',
                    v_mandi: 'MANDI',
                    c_mandi: 'MANDI',
                    v_dairy_shop: 'MILK',
                    c_dairy_shop: 'MILK',
                    v_farm: 'KHET',
                    v_dairy: 'FARM',
                    v_travel: 'CITY',
                    c_travel: 'VILLAGE',
                    c_showroom: 'AUTO',
                    v_agency: 'AUTO',
                    c_garage: 'GARAGE',
                    v_workshop: 'REPAIR',
                    c_bank: 'BANK',
                    c_jobs: 'JOBS',
                    v_bhu: 'CLINIC',
                    c_hospital: 'HOSP',
                    v_bus_adda: 'ADDA',
                    c_terminal: 'BUS',
                    v_dhaba: 'DHABA',
                    v_chakki: 'CHAKKI',
                    v_godown: 'GODOWN',
                    v_pump: 'PUMP',
                    c_pump: 'PUMP',
                    c_cafe: 'CAFE',
                    c_mart: 'MART',
                    c_bakery: 'BAKERY',
                    c_logistics: 'DEPOT',
                    c_civic: 'HALL',
                    v_masjid: 'MASJID',
                    v_tailor: 'TAILOR',
                    c_outfit: 'CLOTH',
                    v_barber: 'BARBER',
                    v_chai: 'CHAI',
                  };
                  const shortTag = shortTags[m.id] ?? '';
                  return (
                    <g
                      key={m.id}
                      className="cursor-pointer"
                      onClick={() => {
                        setWaypoint({ env, id: m.id, label: m.label, x: m.x, z: m.z });
                        setModal(null);
                        showToast(`GPS set: ${m.label}`);
                      }}
                    >
                      {isActive && <circle cx={mx} cy={my} r="4.5" fill="none" stroke="#fff" strokeWidth="1" />}
                      <circle cx={mx} cy={my} r="2.4" fill={color} stroke="#111" strokeWidth="0.7" />
                      {shortTag && (
                        <text
                          x={mx}
                          y={my - 3.2}
                          textAnchor="middle"
                          fontSize="3.4"
                          fontWeight="700"
                          fill="#f8fafc"
                          stroke="#0f172a"
                          strokeWidth="0.9"
                          paintOrder="stroke"
                        >
                          {shortTag}
                        </text>
                      )}
                    </g>
                  );
                })}
                <circle cx={toMapX(hud.playerX)} cy={toMapY(hud.playerZ)} r="2.6" fill="#ef4444" stroke="#fff" strokeWidth="1.1" />
              </svg>
              <div className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[8px] font-semibold text-stone-200">
                Red Dot = You · Tap any spot for GPS
              </div>
            </div>
            <div className="flex min-w-0 flex-col justify-between gap-1.5">
              <ScrollablePane className="flex max-h-40 flex-col gap-0.5 pr-1">
                {markers.map((m) => {
                  const fav = save.favourites.includes(m.id);
                  const dotColor =
                    m.kind === 'outfit'
                      ? 'bg-violet-400'
                      : m.kind === 'mandi'
                        ? 'bg-green-500'
                        : m.kind === 'dairy_shop'
                          ? 'bg-sky-400'
                          : m.kind === 'farm' || m.kind === 'dairy'
                            ? 'bg-lime-400'
                            : m.kind === 'property' || m.kind === 'home'
                              ? 'bg-emerald-400'
                              : m.kind === 'travel'
                                ? 'bg-rose-400'
                                : m.kind === 'garage'
                                  ? 'bg-orange-400'
                                  : 'bg-amber-400';
                  return (
                    <div key={m.id} className="flex items-center gap-1 rounded px-0.5 hover:bg-white/10">
                      <button
                        onClick={() => toggleFavourite(m.id)}
                        aria-label="Toggle Favourite"
                        className="p-0.5 text-amber-300"
                      >
                        <Star className={`h-2.5 w-2.5 ${fav ? 'fill-amber-300' : 'opacity-40'}`} />
                      </button>
                      <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
                      <button
                        onClick={() => {
                          setWaypoint({ env, id: m.id, label: m.label, x: m.x, z: m.z });
                          setModal(null);
                          showToast(`GPS set: ${m.label}`);
                        }}
                        className="flex min-w-0 flex-1 items-center justify-between py-0.5 text-left text-[10px] text-stone-100"
                      >
                        <span className="truncate">{m.label}</span>
                        <ChevronRight className="h-2.5 w-2.5 shrink-0 opacity-60" />
                      </button>
                    </div>
                  );
                })}
              </ScrollablePane>
              <button
                onClick={() => switchEnvironment(env === 'village' ? 'city' : 'village')}
                className="hud-button w-full rounded bg-emerald-600/90 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500"
              >
                Travel to {env === 'village' ? 'City (+50% Mandi)' : 'Village (Home & Farm)'}
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: BAG / OUTFITS / HOME / BANK / SETTINGS === */}
      {modal?.type === 'bag' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-2">
          <div className="hud-surface flex max-h-[86%] w-[94%] max-w-md flex-col overflow-hidden rounded-lg">
            <div className="flex shrink-0 items-center justify-between gap-1 border-b border-white/10 px-2.5 py-1.5">
              <div className="flex items-center gap-0.5 overflow-x-auto">
                {(['items', 'outfits', 'home', 'bank', 'settings'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setModal({ type: 'bag', tab: t })}
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold capitalize ${
                      modal.tab === t ? 'bg-emerald-600/90 text-white' : 'text-stone-300 hover:bg-white/10'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <button
                onClick={() => setModal(null)}
                className="flex shrink-0 items-center gap-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-stone-100 hover:bg-white/20"
              >
                <ArrowLeft className="h-3 w-3" />
                Back
              </button>
            </div>

            <ScrollablePane className="min-h-0 flex-1 p-2">{/* scrollable bag body */}
              {modal.tab === 'items' && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {Object.entries(save.inventory)
                    .filter(([, count]) => count > 0)
                    .map(([id, count]) => {
                      const def = SHOP_ITEMS[id];
                      if (!def) return null;
                      const isSellableProduce = id.startsWith('crop_') || id === 'wool';
                      return (
                        <div key={id} className="flex items-center justify-between gap-2 rounded-md border border-white/10 bg-white/[0.04] px-3 py-2">
                          <div>
                            <div className="text-xs font-semibold text-white">
                              {def.name} <span className="text-amber-300">×{count}</span>
                            </div>
                            <div className="text-[10px] text-stone-300">Use: {def.desc}</div>
                            {def.sellPrice && (
                              <div className="text-[9px] text-emerald-300">
                                Sell: {formatRs(getRegionalPrice(def.sellPrice, 'village', 'sell'))} V / {formatRs(getRegionalPrice(def.sellPrice, 'city', 'sell'))} C
                              </div>
                            )}
                          </div>
                          {isSellableProduce ? (
                            <button
                              onClick={() => setModal({ type: id.startsWith('crop_') ? 'mandi' : 'dairy_shop' })}
                              className="shrink-0 rounded bg-emerald-600/85 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-emerald-500"
                            >
                              Sell Info
                            </button>
                          ) : (
                            <button onClick={() => useItem(id)} className="shrink-0 rounded bg-emerald-600/85 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500">
                              Use
                            </button>
                          )}
                        </div>
                      );
                    })}
                  {Object.values(save.inventory).every((c) => c <= 0) && (
                    <div className="col-span-2 py-6 text-center text-xs text-stone-400">Bag is empty — visit Karyana or Bakery.</div>
                  )}
                </div>
              )}

              {modal.tab === 'outfits' && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {ALL_OUTFITS.filter((o) => save.ownedOutfits.includes(o.id)).map((o) => {
                    const wearing = save.equippedOutfit === o.id;
                    return (
                      <div key={o.id} className="flex items-center justify-between rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="h-7 w-7 rounded border border-white/25" style={{ background: `linear-gradient(135deg, ${o.kameez} 58%, ${o.shalwar} 58%)` }} />
                          <div className="text-xs font-semibold text-white">{o.label}</div>
                        </div>
                        <button
                          onClick={() => buyOrEquipOutfit(o.id)}
                          disabled={wearing}
                          className={`rounded px-2.5 py-1 text-[11px] font-semibold ${wearing ? 'bg-white/10 text-stone-400' : 'bg-emerald-600/85 text-white'}`}
                        >
                          {wearing ? 'Wearing' : 'Wear'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {modal.tab === 'home' && (
                <div className="space-y-2.5 text-xs">
                  <div className="rounded-md border border-white/10 bg-white/[0.04] p-2">
                    <div className="font-semibold text-white">
                      Active Home: {PROPERTIES.find((p) => p.id === save.activePropertyId)?.name ?? 'Apna Ghar (Your Home)'}
                    </div>
                    <div className="text-[10px] text-stone-400">
                      Properties: {Object.keys(save.ownedProperties).length}/6 · Saved Home Items: {save.ownedFurniture.length}/10
                    </div>
                  </div>
                  {/* Real Home Life Quick Actions directly inside Bag → Home */}
                  <div className="rounded-md border border-emerald-400/25 bg-emerald-950/30 p-2">
                    <div className="mb-1 text-[10px] font-semibold text-emerald-200">
                      Home Life (Khana, Peena, Sona, Nahana & Bike)
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      <button onClick={handleEatHomeMeal} className="rounded bg-amber-600 py-1 text-[9px] font-semibold text-white hover:bg-amber-500">
                        Eat Meal
                      </button>
                      <button onClick={handleDrinkHomeWater} className="rounded bg-sky-600 py-1 text-[9px] font-semibold text-white hover:bg-sky-500">
                        Water
                      </button>
                      <button onClick={() => { handleSleepNextDay(); setModal(null); }} className="rounded bg-indigo-600 py-1 text-[9px] font-semibold text-white hover:bg-indigo-500">
                        Sleep
                      </button>
                      <button onClick={handleShowerHome} className="rounded bg-cyan-600 py-1 text-[9px] font-semibold text-white hover:bg-cyan-500">
                        Shower
                      </button>
                      <button
                        onClick={handleWatchTv}
                        className={`rounded py-1 text-[9px] font-semibold ${save.ownedFurniture.includes('led_tv') ? 'bg-teal-600 text-white' : 'bg-white/10 text-stone-400'}`}
                      >
                        {save.ownedFurniture.includes('led_tv') ? 'Watch TV' : 'TV (Buy)'}
                      </button>
                      <button
                        onClick={handleRestSofa}
                        className={`rounded py-1 text-[9px] font-semibold ${save.ownedFurniture.includes('sofa_set') ? 'bg-emerald-600 text-white' : 'bg-white/10 text-stone-400'}`}
                      >
                        {save.ownedFurniture.includes('sofa_set') ? 'Rest Sofa' : 'Sofa (Buy)'}
                      </button>
                      <button onClick={() => setModal({ type: 'bag', tab: 'outfits' })} className="rounded bg-violet-600 py-1 text-[9px] font-semibold text-white hover:bg-violet-500">
                        Outfits
                      </button>
                      <button onClick={() => { handleCallMyBike(); setModal(null); }} className="rounded bg-amber-500 py-1 text-[9px] font-semibold text-stone-950 hover:bg-amber-400">
                        Call Bike
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {PROPERTIES.map((p) => {
                      const lvl = save.ownedProperties[p.id] ?? 0;
                      const isActive = save.activePropertyId === p.id;
                      const upgradedRent = Math.round(p.dailyRent * (1 + Math.max(0, lvl - 1) * 0.45));
                      return (
                        <div key={p.id} className={`flex items-center justify-between gap-2 rounded-md border px-2 py-1 ${lvl > 0 ? 'border-emerald-400/40 bg-emerald-600/15' : 'border-white/10 bg-white/[0.03]'}`}>
                          <div>
                            <div className="font-semibold text-white">{p.name}</div>
                            <div className="text-[10px] text-stone-400">
                              {p.location === 'city' ? 'City (1.5×+)' : 'Village'} · {lvl > 0 ? (isActive ? `Active Lv.${lvl}` : `Rent +${formatRs(upgradedRent)}/d`) : formatRs(p.buyPrice)}
                            </div>
                          </div>
                          <button
                            onClick={() => setModal({ type: 'property', propertyId: p.id })}
                            className="rounded bg-white/10 px-2 py-1 text-[10px] font-semibold text-stone-100 hover:bg-white/20"
                          >
                            {lvl > 0 ? 'Manage' : 'View'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 border-t border-white/10 pt-2">
                    {[...STORE_CATALOGS.furniture, ...STORE_CATALOGS.electronics].map((id) => {
                      const def = SHOP_ITEMS[id];
                      const owned = save.ownedFurniture.includes(id);
                      return (
                        <div key={id} className={`flex items-center justify-between gap-1 rounded-md border px-2 py-1 ${owned ? 'border-emerald-400/40 bg-emerald-600/15' : 'border-white/10 bg-white/[0.03]'}`}>
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-white">{def.name}</div>
                            <div className={`text-[9px] ${owned ? 'text-emerald-300' : 'text-stone-400'}`}>
                              {owned ? 'Saved & Placed ✓' : formatRs(def.price)}
                            </div>
                          </div>
                          {!owned && (
                            <button
                              onClick={() => handleGuideToHomeShop(id)}
                              className="shrink-0 rounded bg-sky-600/80 px-1.5 py-0.5 text-[9px] font-semibold text-white hover:bg-sky-500"
                            >
                              GPS
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {modal.tab === 'bank' && (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                      <div className="text-[10px] text-stone-400">Pocket Cash</div>
                      <div className="text-sm font-semibold tabular-nums text-amber-300">{formatRs(save.cash)}</div>
                    </div>
                    <div className="rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                      <div className="text-[10px] text-stone-400">Indus Bank</div>
                      <div className="text-sm font-semibold tabular-nums text-emerald-300">{formatRs(save.bank)}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => depositBank(1000)} className="rounded bg-emerald-600/85 px-2.5 py-1 font-semibold text-white">+Rs. 1k</button>
                    <button onClick={() => depositBank(5000)} className="rounded bg-emerald-600/85 px-2.5 py-1 font-semibold text-white">+Rs. 5k</button>
                    <button onClick={() => depositBank(save.cash)} className="rounded bg-emerald-700 px-2.5 py-1 font-semibold text-white">Deposit All</button>
                    <button onClick={() => withdrawBank(1000)} className="rounded border border-white/20 px-2.5 py-1 font-semibold text-stone-100">-Rs. 1k</button>
                    <button onClick={() => withdrawBank(save.bank)} className="rounded border border-white/20 px-2.5 py-1 font-semibold text-stone-100">Withdraw All</button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-2 text-[11px] text-stone-300 sm:grid-cols-4">
                    <div>Day {save.day}</div>
                    <div>Hygiene {Math.round(save.hygiene)}%</div>
                    <div>Harvests {save.wheatHarvested}</div>
                    <div>Earned {formatRs(save.totalEarned)}</div>
                  </div>
                  <div className="border-t border-white/10 pt-2">
                    <div className="mb-1 text-[11px] font-semibold text-stone-200">Recent Income & Expenses</div>
                    <ScrollablePane className="max-h-32 space-y-1 pr-1 text-[11px]">
                      {save.transactions.map((tr, i) => (
                        <div key={i} className="flex items-center justify-between border-b border-white/5 pb-0.5">
                          <span className="text-stone-300">D{tr.day} · {tr.label}</span>
                          <span className={tr.amount >= 0 ? 'font-semibold text-emerald-300' : 'text-rose-300'}>
                            {tr.amount >= 0 ? '+' : ''}{formatRs(tr.amount)}
                          </span>
                        </div>
                      ))}
                    </ScrollablePane>
                  </div>
                </div>
              )}

              {modal.tab === 'settings' && (
                <div className="space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-stone-300">Time of Day</span>
                    <div className="flex gap-1">
                      {(['morning', 'noon', 'golden', 'dusk'] as TimeOfDay[]).map((t) => (
                        <button
                          key={t}
                          onClick={() => {
                            setTimeOfDay(t);
                            engineRef.current?.setTimeOfDay(t);
                          }}
                          className={`rounded px-2 py-1 text-[11px] font-medium capitalize ${timeOfDay === t ? 'bg-amber-500 text-stone-950' : 'bg-white/10 text-stone-200'}`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-stone-300">Auto Day / Night Cycle</span>
                    <button
                      onClick={() => updateSave((prev) => ({ ...prev, autoCycle: !prev.autoCycle }))}
                      className={`rounded px-2.5 py-1 text-[11px] font-semibold ${save.autoCycle ? 'bg-emerald-600 text-white' : 'bg-white/10 text-stone-200'}`}
                    >
                      {save.autoCycle ? 'On' : 'Off'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1 text-stone-300">
                      <CloudRain className="h-3.5 w-3.5" />
                      Weather
                    </span>
                    <div className="flex gap-1">
                      {(['clear', 'breezy', 'rain'] as WeatherMode[]).map((w) => (
                        <button
                          key={w}
                          onClick={() => {
                            updateSave((prev) => ({ ...prev, weather: w }));
                            engineRef.current?.setWeather(w);
                          }}
                          className={`rounded px-2 py-1 text-[11px] font-medium capitalize ${save.weather === w ? 'bg-sky-600 text-white' : 'bg-white/10 text-stone-200'}`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-stone-300">Graphics</span>
                    <div className="flex gap-1">
                      {(['balanced', 'high'] as QualityMode[]).map((q) => (
                        <button
                          key={q}
                          onClick={() => {
                            setQuality(q);
                            engineRef.current?.setQuality(q);
                          }}
                          className={`rounded px-2.5 py-1 text-[11px] font-medium ${quality === q ? 'bg-emerald-600 text-white' : 'bg-white/10 text-stone-200'}`}
                        >
                          {q === 'balanced' ? 'Smooth' : 'High'}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="text-stone-300">Sound Effects</span>
                    <button
                      onClick={() => {
                        const next = !muted;
                        setMuted(next);
                        engineRef.current?.setAudioMuted(next);
                      }}
                      className="flex items-center gap-1.5 rounded bg-white/10 px-2.5 py-1 text-[11px] font-medium text-stone-100"
                    >
                      {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      {muted ? 'Muted' : 'On'}
                    </button>
                  </div>

                  {pwa.isInstallable && !pwa.isInstalled && (
                    <button
                      onClick={async () => {
                        const ok = await pwa.install();
                        if (ok) showToast('Game installed for offline play');
                      }}
                      className="flex w-full items-center justify-center gap-2 rounded-md bg-emerald-600 py-2 font-semibold text-white hover:bg-emerald-500"
                    >
                      <Download className="h-4 w-4" />
                      Install Offline Game
                    </button>
                  )}

                  <div className="space-y-2 rounded-md border border-amber-400/30 bg-amber-500/10 p-2.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-200">
                      <Save className="h-3.5 w-3.5" />
                      Save Backup & Restore (Offline)
                    </div>
                    <p className="text-[10px] leading-relaxed text-stone-300">
                      Nayi APK install karne se pehle backup save kar lein, phir restore karke progress wapis laayein.
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={handleCopyBackup}
                        className="flex flex-1 items-center justify-center gap-1 rounded bg-amber-500 py-1.5 text-[11px] font-semibold text-stone-950 hover:bg-amber-400"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy Backup
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadBackup}
                        className="flex flex-1 items-center justify-center gap-1 rounded bg-white/15 py-1.5 text-[11px] font-semibold text-stone-100 hover:bg-white/20"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Save File
                      </button>
                    </div>
                    {backupCode && (
                      <textarea
                        readOnly
                        value={backupCode}
                        onFocus={(e) => e.currentTarget.select()}
                        rows={2}
                        className="w-full rounded border border-white/15 bg-black/40 p-1.5 font-mono text-[9px] text-amber-100"
                      />
                    )}
                    <div className="border-t border-white/10 pt-2">
                      <textarea
                        value={restoreText}
                        onChange={(e) => setRestoreText(e.target.value)}
                        placeholder="Yahan backup code paste karein..."
                        rows={2}
                        className="w-full rounded border border-white/15 bg-black/40 p-1.5 font-mono text-[9px] text-stone-100 placeholder:text-stone-500"
                      />
                      <div className="mt-1.5 flex gap-1.5">
                        <button
                          type="button"
                          onClick={handleRestoreFromText}
                          className="flex flex-1 items-center justify-center gap-1 rounded bg-emerald-600 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Restore Code
                        </button>
                        <button
                          type="button"
                          onClick={() => restoreFileRef.current?.click()}
                          className="flex flex-1 items-center justify-center gap-1 rounded bg-white/15 py-1.5 text-[11px] font-semibold text-stone-100 hover:bg-white/20"
                        >
                          <Upload className="h-3.5 w-3.5" />
                          Load File
                        </button>
                        <input
                          ref={restoreFileRef}
                          type="file"
                          accept=".json,.txt,application/json,text/plain"
                          onChange={handleRestoreFromFile}
                          className="hidden"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-white/10 pt-2">
                    <button onClick={resetProgress} className="rounded border border-rose-400/40 px-3 py-1 text-[11px] text-rose-200 hover:bg-rose-600/20">
                      Reset Saved Game
                    </button>
                  </div>
                </div>
              )}
            </ScrollablePane>
          </div>
        </div>
      )}

      {/* === MODAL: SITE-SPECIFIC NPC JOB (walk to the job boss on the map!) === */}
      {modal?.type === 'job_site' && (() => {
        const job = JOBS.find((j) => j.id === modal.jobId) ?? JOBS[0];
        const canDo = save.energy >= job.energyCost && save.hunger >= job.hungerCost;
        return (
          <ModalShell title={job.title} cash={save.cash} icon={Briefcase} onClose={() => setModal(null)}>
            <div className="space-y-3 text-xs">
              <div className="rounded-md border border-amber-400/35 bg-amber-500/10 p-3">
                <div className="font-semibold text-amber-200">{job.location === 'village' ? 'Village Work Site' : 'City Work Site'}</div>
                <div className="mt-1 text-stone-200">{job.desc}</div>
                <div className="mt-2 flex flex-wrap gap-3 text-[11px]">
                  <span className="font-bold text-emerald-300">Pay: +{formatRs(job.pay)}</span>
                  <span className="text-amber-300">Energy: -{job.energyCost}%</span>
                  <span className="text-orange-300">Hunger: -{job.hungerCost}%</span>
                </div>
              </div>
              <button
                onClick={() => handleDoJob(job.id)}
                disabled={!canDo || Boolean(activeJob)}
                className={`w-full rounded-md py-2 text-xs font-bold ${
                  canDo && !activeJob ? 'bg-amber-500 text-stone-950 hover:bg-amber-400' : 'bg-white/10 text-stone-400'
                }`}
              >
                {activeJob
                  ? 'Job Already In Progress...'
                  : canDo
                  ? `Accept Job · ${(JOB_ROUTE_PLANS[job.id]?.steps.length ?? 4)} Real Stops · ${formatRs(job.pay)}`
                  : 'Need More Energy / Food'}
              </button>
            </div>
          </ModalShell>
        );
      })()}

      {/* === MODAL: 1-BY-1 INDIVIDUAL FARM PLOT (Buy plot OR Plow/Sow/Water/Harvest ONLY this Khet!) === */}
      {modal?.type === 'farm_plot' && (() => {
        const idx = modal.plotIndex;
        const plot = save.farmPlots[idx] ?? save.farmPlots[0];
        const pCrop = CROPS.find((c) => c.id === plot.crop) ?? CROPS[0];
        const cropChoice = CROPS.find((c) => c.id === selectedCropId) ?? CROPS[0];
        const patchPlot = (patch: Partial<typeof plot>, extra?: (prev: SaveState) => Partial<SaveState>) => {
          updateSave((prev) => {
            const nextPlots = prev.farmPlots.map((p, i) => (i === idx ? { ...p, ...patch } : p));
            return {
              ...prev,
              ...(extra ? extra(prev) : {}),
              farmPlots: nextPlots,
              farmStage: nextPlots[0].stage,
              farmCrop: nextPlots[0].crop,
              farmGrowth: nextPlots[0].growth,
            };
          });
        };
        return (
          <ModalShell title={plot.label} cash={save.cash} icon={Wheat} onClose={() => setModal(null)}>
            {!plot.owned ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-md border border-amber-400/35 bg-amber-500/10 p-3 text-stone-200">
                  Ye khet abhi khareeda nahi gaya. Is plot ko buy karein ta ke aap yahan apni marzi ki fasal beej, paani aur katayi kar sakein!
                </div>
                <button
                  onClick={() => {
                    if (save.cash < plot.price) {
                      showToast(`Need ${formatRs(plot.price)}`);
                      return;
                    }
                    engineRef.current?.playSfx('cash');
                    patchPlot({ owned: true, stage: 'empty', growth: 0 }, (prev) => ({
                      cash: prev.cash - plot.price,
                      transactions: addLedger(prev, `Bought ${plot.label}`, -plot.price),
                    }));
                    showToast(`Mubarak! You now own ${plot.label}!`);
                  }}
                  className="w-full rounded-md bg-emerald-600 py-2 text-xs font-bold text-white hover:bg-emerald-500"
                >
                  Buy {plot.label} — {formatRs(plot.price)}
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="rounded-md border border-white/10 bg-white/[0.04] p-2.5">
                  <div className="flex justify-between">
                    <span className="font-semibold text-amber-200">Stage: {plot.stage.toUpperCase()}</span>
                    <span className="text-emerald-300">{pCrop.name} ({Math.round(plot.growth)}%)</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="h-full bg-emerald-400" style={{ width: `${Math.min(100, plot.growth)}%` }} />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 rounded-md border border-emerald-400/30 bg-emerald-950/30 px-2.5 py-2">
                  <div className="text-[10px] text-emerald-100">
                    <div className="font-semibold">Khet Helper NPC (Rs. {FARM_HELPER_WAGE_PKR_PER_HOUR}/hr)</div>
                    <div className="text-stone-300">{save.workerHired ? 'Active — auto plow, sow, water & harvest!' : 'Khud hal, beej, paani aur katayi karega'}</div>
                  </div>
                  <button
                    onClick={() => {
                      updateSave((prev) => {
                        const next = !prev.workerHired;
                        return { ...prev, workerHired: next, farmHelperLastPayMs: next ? Date.now() : 0 };
                      });
                      showToast(
                        !save.workerHired
                          ? 'Khet Helper hired (Rs. 500/hr PKR)!'
                          : 'Khet Helper dismissed',
                      );
                    }}
                    className={`shrink-0 rounded px-2.5 py-1 text-[10px] font-bold ${
                      save.workerHired ? 'bg-rose-500/80 text-white' : 'bg-emerald-500 text-stone-950'
                    }`}
                  >
                    {save.workerHired ? 'Dismiss' : 'Hire Rs.500/hr'}
                  </button>
                </div>

                {plot.stage === 'empty' && (
                  <button
                    onClick={() => {
                      engineRef.current?.playSfx('click');
                      patchPlot({ stage: 'plowed', growth: 0 });
                      showToast(`${plot.label} plowed!`);
                    }}
                    className="w-full rounded-md bg-amber-600 py-2 font-bold text-white hover:bg-amber-500"
                  >
                    1. Plow Soil (Hal Chalayein — Free)
                  </button>
                )}

                {plot.stage === 'plowed' && (
                  <div className="space-y-2">
                    <div className="text-[10px] font-semibold text-stone-300">Select Crop Seed to Sow:</div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {CROPS.map((c) => (
                        <button
                          key={c.id}
                          onClick={() => setSelectedCropId(c.id)}
                          className={`rounded border px-2 py-1.5 text-left text-[10px] ${
                            selectedCropId === c.id ? 'border-emerald-400 bg-emerald-600/30 text-white' : 'border-white/10 bg-white/[0.03] text-stone-300'
                          }`}
                        >
                          <div className="font-semibold">{c.name} ({c.urdu})</div>
                          <div className="text-amber-300">Seed {formatRs(c.seedPrice)}</div>
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() => {
                        if (save.cash < cropChoice.seedPrice) {
                          showToast(`Need ${formatRs(cropChoice.seedPrice)} for seeds`);
                          return;
                        }
                        engineRef.current?.playSfx('click');
                        patchPlot({ crop: cropChoice.id, stage: 'planted', growth: 8 }, (prev) => ({
                          cash: prev.cash - cropChoice.seedPrice,
                          transactions: addLedger(prev, `Seeds: ${cropChoice.name}`, -cropChoice.seedPrice),
                        }));
                        showToast(`Sowed ${cropChoice.name} in ${plot.label}!`);
                      }}
                      className="w-full rounded-md bg-emerald-600 py-2 font-bold text-white hover:bg-emerald-500"
                    >
                      2. Sow {cropChoice.name} ({formatRs(cropChoice.seedPrice)})
                    </button>
                  </div>
                )}

                {(plot.stage === 'planted' || plot.stage === 'watered') && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => {
                        engineRef.current?.playSfx('water');
                        patchPlot({ stage: 'watered' });
                        showToast(`Watered ${plot.label}!`);
                      }}
                      className="rounded-md bg-sky-600 py-2 font-bold text-white hover:bg-sky-500"
                    >
                      3. Water (Paani)
                    </button>
                    <button
                      onClick={() => {
                        const hasFert = (save.inventory.fertilizer ?? 0) > 0;
                        if (!hasFert && save.cash < 250) {
                          showToast('Need Urea Fertilizer or Rs. 250');
                          return;
                        }
                        const ng = Math.min(100, plot.growth + 40);
                        engineRef.current?.playSfx('click');
                        patchPlot(
                          { growth: ng, stage: ng >= 100 ? 'ready' : 'watered' },
                          (prev) =>
                            hasFert
                              ? { inventory: { ...prev.inventory, fertilizer: prev.inventory.fertilizer - 1 } }
                              : { cash: prev.cash - 250 },
                        );
                        showToast(`Fertilized ${plot.label}! (+40% growth)`);
                      }}
                      className="rounded-md bg-amber-600 py-2 font-bold text-white hover:bg-amber-500"
                    >
                      Fertilize (+40%)
                    </button>
                  </div>
                )}

                {plot.stage === 'ready' && (
                  <button
                    onClick={() => {
                      const cropBagId = `crop_${pCrop.id}`;
                      engineRef.current?.playSfx('cash');
                      patchPlot({ stage: 'empty', growth: 0 }, (prev) => ({
                        wheatHarvested: prev.wheatHarvested + 1,
                        inventory: {
                          ...prev.inventory,
                          [cropBagId]: (prev.inventory[cropBagId] ?? 0) + 1,
                        },
                      }));
                      showToast(`Harvested ${pCrop.name} Bag! Sell at Village or City Mandi (+50%)`);
                    }}
                    className="w-full rounded-md bg-emerald-500 py-2 font-bold text-stone-950 hover:bg-emerald-400"
                  >
                    Harvest {pCrop.name} → Save to Bag!
                  </button>
                )}
              </div>
            )}
          </ModalShell>
        );
      })()}

      {/* === MODAL: SEPARATE MILK COLLECTION SPOT (Doodh Pickup) === */}
      {modal?.type === 'milk_point' && (
        <ModalShell title="Milk Collection (Doodh)" cash={save.cash} icon={Droplets} onClose={() => setModal(null)}>
          <div className="space-y-3 text-xs">
            <div className="rounded-md border border-sky-400/30 bg-sky-500/10 p-3">
              <div className="font-semibold text-sky-200">
                Cows: {save.livestock.cow} · Buffaloes: {save.livestock.buffalo} · Goats: {save.livestock.goat}
              </div>
              <div className="mt-1 text-stone-200">Milk Ready: {Math.round(save.dairyReady)}%</div>
            </div>
            <button
              onClick={() => {
                const cowBuffMilk = save.livestock.buffalo * 4 + save.livestock.cow * 3;
                const goatMilk = save.livestock.goat * 2;
                if (cowBuffMilk + goatMilk <= 0) {
                  showToast('Buy a cow, buffalo, or goat first!');
                  return;
                }
                if (save.dairyReady < 50) {
                  showToast(`Milk still filling (${Math.round(save.dairyReady)}%) — feed animals!`);
                  return;
                }
                engineRef.current?.playSfx('water');
                updateSave((prev) => ({
                  ...prev,
                  dairyReady: Math.max(0, prev.dairyReady - 50),
                  inventory: {
                    ...prev.inventory,
                    milk: (prev.inventory.milk ?? 0) + cowBuffMilk,
                    goat_milk: (prev.inventory.goat_milk ?? 0) + goatMilk,
                  },
                }));
                showToast(`Collected ${cowBuffMilk}L Milk + ${goatMilk}L Bakri Doodh!`);
                setModal(null);
              }}
              className="w-full rounded-md bg-sky-600 py-2 font-bold text-white hover:bg-sky-500"
            >
              Collect Fresh Milk & Bakri Doodh
            </button>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: SEPARATE POULTRY COOP & EGG NEST === */}
      {modal?.type === 'egg_nest' && (
        <ModalShell title="Poultry Coop & Eggs (Murghi)" cash={save.cash} icon={Sparkles} onClose={() => setModal(null)}>
          <div className="space-y-3 text-xs">
            <div className="rounded-md border border-amber-400/30 bg-amber-500/10 p-3">
              <div className="font-semibold text-amber-200">Desi Hens owned: {save.livestock.hens}</div>
              <div className="mt-1 text-stone-200">Eggs Ready: {Math.round(save.dairyReady)}%</div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  const def = ANIMALS.find((a) => a.id === 'hens')!;
                  if (save.cash < def.price) { showToast(`Need ${formatRs(def.price)}`); return; }
                  engineRef.current?.playSfx('cash');
                  updateSave((prev) => ({
                    ...prev,
                    cash: prev.cash - def.price,
                    livestock: { ...prev.livestock, hens: prev.livestock.hens + 1 },
                  }));
                  showToast('Bought 4 Desi Hens!');
                }}
                className="rounded-md bg-emerald-600 py-2 font-bold text-white hover:bg-emerald-500"
              >
                Buy Hens ({formatRs(2400)})
              </button>
              <button
                onClick={() => {
                  if (save.livestock.hens <= 0) { showToast('Buy hens first!'); return; }
                  if (save.dairyReady < 40) { showToast('Eggs still laying — wait a moment!'); return; }
                  engineRef.current?.playSfx('click');
                  updateSave((prev) => ({
                    ...prev,
                    dairyReady: Math.max(0, prev.dairyReady - 40),
                    inventory: { ...prev.inventory, eggs: (prev.inventory.eggs ?? 0) + prev.livestock.hens },
                  }));
                  showToast(`Picked up ${save.livestock.hens} dozen fresh eggs!`);
                  setModal(null);
                }}
                className="rounded-md bg-amber-500 py-2 font-bold text-stone-950 hover:bg-amber-400"
              >
                Pick Up Eggs
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: SEPARATE GOAT & SHEEP PEN (Bakri ka Doodh + Wool!) === */}
      {modal?.type === 'goat_pen' && (
        <ModalShell title="Goat & Sheep Pen (Bakri)" cash={save.cash} icon={Sparkles} onClose={() => setModal(null)}>
          <div className="space-y-2.5 text-xs">
            <div className="rounded-md border border-lime-400/30 bg-lime-500/10 p-2.5">
              Goats: <span className="font-bold text-white">{save.livestock.goat}</span> · Sheep: <span className="font-bold text-white">{save.livestock.sheep}</span> · Fed: {Math.round(save.dairyFed)}% · Milk Ready: {Math.round(save.dairyReady)}%
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => handleBuyAnimal('goat')} className="rounded-md bg-emerald-600 py-2 font-bold text-white">Buy Goat (Rs. 8,500)</button>
              <button onClick={() => handleBuyAnimal('sheep')} className="rounded-md bg-emerald-700 py-2 font-bold text-white">Buy Sheep (Rs. 11,000)</button>
              <button
                onClick={() => {
                  if (save.livestock.goat <= 0) { showToast('Pehle Goat (Bakri) buy karein!'); return; }
                  if (save.dairyReady < 35) { showToast(`Bakri ka doodh ready ho raha hai (${Math.round(save.dairyReady)}%) — Feed Chara!`); return; }
                  const liters = save.livestock.goat * 2;
                  engineRef.current?.playSfx('water');
                  updateSave((prev) => ({
                    ...prev,
                    dairyReady: Math.max(0, prev.dairyReady - 35),
                    inventory: { ...prev.inventory, goat_milk: (prev.inventory.goat_milk ?? 0) + liters },
                  }));
                  showToast(`Collected ${liters}L Bakri ka Doodh! Drink karein ya Dairy Shop par sell karein (+50% City)!`);
                }}
                className="col-span-2 rounded-md bg-sky-500 py-2 font-bold text-stone-950 hover:bg-sky-400"
              >
                Collect Bakri ka Doodh (Goat Milk · {save.livestock.goat * 2}L)
              </button>
              <button onClick={handleFeedAnimals} className="rounded-md bg-amber-600 py-2 font-bold text-white">Feed Chara</button>
              <button
                onClick={() => {
                  if (save.livestock.sheep <= 0) { showToast('Buy a sheep first for wool!'); return; }
                  updateSave((prev) => ({
                    ...prev,
                    inventory: { ...prev.inventory, wool: (prev.inventory.wool ?? 0) + prev.livestock.sheep },
                  }));
                  showToast(`Sheared ${save.livestock.sheep} Raw Wool!`);
                }}
                className="rounded-md bg-sky-700 py-2 font-bold text-white"
              >
                Shear Wool
              </button>
            </div>
            <div className="rounded border border-sky-400/20 bg-sky-950/30 p-2 text-[10px] text-sky-100">
              Bag mein Bakri ka Doodh: <strong>{save.inventory.goat_milk ?? 0}L</strong> · Pine se Thirst/Energy/Health full · Village: Rs. 160 · City (1.5×): <strong>Rs. 240</strong>
            </div>
          </div>
        </ModalShell>
      )}

      {/* === MODAL: OPEN HOME KITCHEN (LIMITED PANTRY — Only Water/Nalka is Unlimited!) === */}
      {modal?.type === 'home_kitchen' && (() => {
        const pantryEntries = Object.entries(save.homePantry ?? {}).filter(([, c]) => c > 0);
        const bagFoodEntries = Object.entries(save.inventory).filter(([id, c]) => {
          const it = SHOP_ITEMS[id];
          return c > 0 && it && (it.category === 'food' || it.category === 'drink');
        });
        return (
          <ModalShell title="Home Kitchen (Limited Pantry)" cash={save.cash} icon={Utensils} onClose={() => setModal(null)}>
            <div className="space-y-3 text-xs">
              <div className="rounded-md border border-sky-400/35 bg-sky-500/10 p-2 text-[11px] text-sky-200">
                Home food is limited — buy more from Karyana / Super Mart when empty. <b>Only Nalka Water is unlimited!</b>
              </div>
              <div>
                <div className="mb-1 font-semibold text-amber-200">Stored in Home Kitchen:</div>
                {pantryEntries.length === 0 ? (
                  <div className="rounded border border-white/10 bg-white/[0.03] p-2 text-stone-400">
                    Kitchen khali hai! Buy groceries from Choudhry Karyana or Super Mart, then store them here.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {pantryEntries.map(([id, count]) => {
                      const it = SHOP_ITEMS[id];
                      if (!it) return null;
                      return (
                        <div key={id} className="flex items-center justify-between rounded border border-white/10 bg-white/[0.04] p-2">
                          <div>
                            <div className="font-semibold text-white">{it.name}</div>
                            <div className="text-[10px] text-amber-300">Left: {count}</div>
                          </div>
                          <button
                            onClick={() => {
                              engineRef.current?.playSfx('eat');
                              updateSave((prev) => ({
                                ...prev,
                                hunger: clampNeed(prev.hunger + (it.hunger ?? 0)),
                                thirst: clampNeed(prev.thirst + (it.thirst ?? 0)),
                                energy: clampNeed(prev.energy + (it.energy ?? 0)),
                                health: clampNeed(prev.health + (it.health ?? 0)),
                                homePantry: { ...prev.homePantry, [id]: Math.max(0, (prev.homePantry[id] ?? 0) - 1) },
                              }));
                              showToast(`Ate ${it.name} at home!`);
                            }}
                            className="rounded bg-emerald-600 px-2.5 py-1 text-[10px] font-bold text-white"
                          >
                            Eat
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {bagFoodEntries.length > 0 && (
                <div>
                  <div className="mb-1 font-semibold text-emerald-300">Store Food from Bag → Home Kitchen:</div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {bagFoodEntries.map(([id, count]) => {
                      const it = SHOP_ITEMS[id];
                      if (!it) return null;
                      return (
                        <div key={id} className="flex items-center justify-between rounded border border-white/10 bg-white/[0.03] p-2">
                          <div className="truncate pr-2 text-stone-200">{it.name} ({count})</div>
                          <button
                            onClick={() => {
                              updateSave((prev) => ({
                                ...prev,
                                inventory: { ...prev.inventory, [id]: Math.max(0, (prev.inventory[id] ?? 0) - 1) },
                                homePantry: { ...prev.homePantry, [id]: (prev.homePantry[id] ?? 0) + 1 },
                              }));
                              showToast(`Stored ${it.name} in Home Kitchen`);
                            }}
                            className="shrink-0 rounded bg-amber-500 px-2 py-1 text-[10px] font-bold text-stone-950"
                          >
                            Store +1
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </ModalShell>
        );
      })()}
      {/* === MODAL: DEDICATED 13 GLB VEHICLE / CAR SELECT SCREEN === */}
      {modal?.type === 'vehicle_select' && (() => {
        const categories: Array<'All' | VehicleCategory> = ['All', 'Bikes', 'Cars', 'SUV', 'Sports', 'Heavy'];
        const foundCount = GLB_VEHICLE_SPECS.filter((v) => Boolean(vehicleModelsMap[v.id])).length;
        const filtered =
          vehicleFilter === 'All'
            ? GLB_VEHICLE_SPECS
            : GLB_VEHICLE_SPECS.filter((v) => v.category === vehicleFilter);
        return (
          <ModalShell
            title={`Car & Bike Select (${foundCount}/${GLB_VEHICLE_SPECS.length} GLB)`}
            cash={save.cash}
            icon={Car}
            onClose={() => setModal(null)}
          >
            <div className="space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1 border-b border-white/10 pb-2">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setVehicleFilter(cat)}
                    className={`rounded px-2 py-1 text-[10px] font-semibold transition ${
                      vehicleFilter === cat
                        ? 'bg-amber-500 text-stone-950'
                        : 'bg-white/10 text-stone-200 hover:bg-white/15'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {filtered.map((v) => {
                  const matchedFile = vehicleModelsMap[v.id] ?? null;
                  const isActive = hud.mode === 'vehicle' && hud.vehicleId === v.id;
                  const isFlipped = Boolean(flippedModels[v.id]);
                  const topKmh = Math.round(v.maxSpeed * 5.5);
                  return (
                    <div
                      key={v.id}
                      className={`flex flex-col justify-between gap-2 rounded-md border p-2.5 ${
                        isActive
                          ? 'border-amber-400 bg-amber-500/15'
                          : 'border-white/10 bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-semibold text-white">{v.name}</span>
                            {isActive && (
                              <span className="shrink-0 rounded bg-amber-400 px-1 py-0.5 text-[8px] font-bold text-stone-950">
                                DRIVING
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-stone-400">
                            {v.category} · {topKmh} km/h
                          </div>
                          <div
                            className={`mt-0.5 truncate text-[9px] font-medium ${
                              matchedFile ? 'text-emerald-300' : 'text-amber-300/85'
                            }`}
                            title={matchedFile ? `/models/${matchedFile}` : 'Place GLB in public/models/'}
                          >
                            {matchedFile ? `GLB ✓ ${matchedFile}` : 'Path: /models/ (file pending)'}
                          </div>
                        </div>
                        <span className="shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-stone-200">
                          {v.category}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => {
                            const spawned = engineRef.current?.selectVehicle(v.id);
                            if (spawned) {
                              setModal(null);
                              showToast(`${v.name} ready!`);
                            }
                          }}
                          className="flex flex-1 items-center justify-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
                        >
                          <Car className="h-3.5 w-3.5" />
                          {isActive ? 'Respawn' : 'Drive Now'}
                        </button>
                        <button
                          onClick={() => {
                            const nextFlip = engineRef.current?.flipVehicleModel(v.id) ?? false;
                            setFlippedModels((prev) => ({ ...prev, [v.id]: nextFlip }));
                            showToast(
                              nextFlip ? `${v.name} rotated 180°` : `${v.name} default angle restored`,
                            );
                          }}
                          title="Flip GLB direction 180° if backwards"
                          className={`flex items-center gap-1 rounded border px-2 py-1.5 text-[10px] font-semibold ${
                            isFlipped
                              ? 'border-amber-400/70 bg-amber-500/25 text-amber-200'
                              : 'border-white/15 bg-white/5 text-stone-200 hover:bg-white/15'
                          }`}
                        >
                          <RotateCcw className="h-3 w-3" />
                          180°
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="rounded border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10px] text-stone-300">
                All 13 vehicles load strictly from <span className="font-mono text-amber-200">/models/</span>. Agar koi gaari ulti nazar aaye to uske card par <span className="font-semibold text-white">180°</span> dabayein.
              </div>
            </div>
          </ModalShell>
        );
      })()}
    </div>
    </ScrollOrientationContext.Provider>
  );
}

const ScrollOrientationContext = React.createContext<boolean>(false);

function ScrollablePane({
  className = '',
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const isRotated = React.useContext(ScrollOrientationContext);
  const ref = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ lastX: number; lastY: number; dist: number; active: boolean }>({
    lastX: 0,
    lastY: 0,
    dist: 0,
    active: false,
  });

  const onTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    dragRef.current = { lastX: t.clientX, lastY: t.clientY, dist: 0, active: true };
  };

  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || !ref.current) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - dragRef.current.lastX;
    const dy = t.clientY - dragRef.current.lastY;
    dragRef.current.lastX = t.clientX;
    dragRef.current.lastY = t.clientY;
    dragRef.current.dist += Math.hypot(dx, dy);
    // In 90deg CW rotated portrait mode, physical +X is visual UP (scroll down!)
    if (isRotated) {
      ref.current.scrollTop += dx;
    }
  };

  const onTouchEnd = () => {
    const dragged = dragRef.current.dist > 8;
    dragRef.current.active = false;
    if (dragged) {
      window.setTimeout(() => {
        dragRef.current.dist = 0;
      }, 80);
    } else {
      dragRef.current.dist = 0;
    }
  };

  const onClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragRef.current.dist > 8) {
      e.stopPropagation();
      e.preventDefault();
      dragRef.current.dist = 0;
    }
  };

  return (
    <div
      ref={ref}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
      onClickCapture={onClickCapture}
      className={`modal-scroll ${className}`}
    >
      {children}
    </div>
  );
}

type HairStyleIdLike = 'classic' | 'short' | 'trimmed' | 'fade';

function ModalShell({
  title,
  cash,
  icon: Icon,
  onClose,
  children,
}: {
  title: string;
  cash: number;
  icon: React.ComponentType<{ className?: string }>;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/55 p-2">
      <div className="hud-surface flex max-h-[86%] w-[94%] max-w-md flex-col overflow-hidden rounded-lg">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 px-2.5 py-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <button
              onClick={onClose}
              className="flex shrink-0 items-center gap-1 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-stone-100 hover:bg-white/20"
            >
              <ArrowLeft className="h-3 w-3" />
              Back
            </button>
            <Icon className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <h2 className="font-display truncate text-xs font-semibold text-white">{title}</h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="text-[10px] font-semibold tabular-nums text-amber-300">{formatRs(cash)}</span>
            <button onClick={onClose} aria-label="Close" className="rounded p-0.5 text-stone-300 hover:bg-white/10 hover:text-white">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        <ScrollablePane className="min-h-0 flex-1 p-2">{children}</ScrollablePane>
      </div>
    </div>
  );
}

function NeedBar({
  icon: Icon,
  value,
  color,
  label,
}: {
  icon: React.ComponentType<{ className?: string }>;
  value: number;
  color: string;
  label: string;
}) {
  const pct = Math.round(value);
  return (
    <div className="flex items-center gap-1" title={`${label}: ${pct}%`}>
      <Icon className="h-3 w-3 text-stone-300" />
      <div className="h-1.5 w-7 overflow-hidden rounded-full bg-white/15">
        <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[9px] font-semibold tabular-nums text-stone-200">{pct}%</span>
    </div>
  );
}
