import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ACHIEVEMENT_DEFS,
  AchievementDef,
  CROPS,
  CropId,
  DAY_NIGHT_DURATION,
  GameSnapshot,
  RECIPES,
  RecipeId,
  TimeOfDayPhase,
  UPGRADE_DEFS,
  UpgradeId,
} from './game/constants';
import { DreamIslandEngine } from './game/DreamIslandEngine';
import { readSave, writeSave, clearSave, startAutoSave, showSaveToast } from './saveGame';

// 本機存檔：金幣、星級、倉庫作物、田地、已購買的擴建、成就與時間
const SAVE_KEY = 'dreamland-ocean-view-save-v1';
let savingDisabled = false;

interface ToastItem {
  id: number;
  text: string;
}

const INITIAL_SNAPSHOT: GameSnapshot = {
  coins: 120,
  stars: 1.0,
  inventory: { tomato: 2, strawberry: 2, wheat: 2 },
  selectedCrop: 'tomato',
  upgrades: {
    sprinkler: false,
    stove: false,
    tables: false,
    waiter: false,
    coffee: false,
    patisserie: false,
  },
  readyCropCount: 0,
  readyDishCounts: { pasta: 0, cake: 0, soup: 0 },
  totalReadyDishes: 0,
  maxCounterDishes: 6,
  activeCookRecipe: null,
  activeCookProgress: 0,
  stats: {
    cropsHarvested: 0,
    dishesServed: 0,
    totalCoinsEarned: 0,
    upgradesBought: 0,
  },
  unlockedAchievements: {
    expert_farmer: false,
    master_chef: false,
    resort_tycoon: false,
    five_star_island: false,
    golden_host: false,
  },
  cycleProgress: 0.25,
  timePhase: 'day',
  lampsLit: false,
};

const TIME_PHASE_META: Record<
  TimeOfDayPhase,
  { icon: string; label: string; style: string }
> = {
  dawn: {
    icon: '🌄',
    label: '清晨',
    style: 'bg-[#ffe4e6] border-[#fb7185] text-[#881337]',
  },
  day: {
    icon: '☀️',
    label: '白晝',
    style: 'bg-[#e0f2fe] border-[#38bdf8] text-[#0c4a6e]',
  },
  sunset: {
    icon: '🌅',
    label: '黃昏',
    style: 'bg-[#ffedd5] border-[#fb923c] text-[#7c2d12]',
  },
  night: {
    icon: '🌙',
    label: '夜晚',
    style: 'bg-[#1e293b] border-[#64748b] text-[#f8fafc]',
  },
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const overlayLayerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DreamIslandEngine | null>(null);
  const toastIdRef = useRef(0);

  const [snapshot, setSnapshot] = useState<GameSnapshot>(INITIAL_SNAPSHOT);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [showAchievements, setShowAchievements] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [contextLost, setContextLost] = useState(false);

  const pushToast = useCallback((text: string) => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    const overlayEl = overlayLayerRef.current;
    if (!mountEl || !overlayEl) return;

    const engine = new DreamIslandEngine(mountEl, overlayEl, {
      onSnapshot: (next) => setSnapshot(next),
      onToast: (msg) => pushToast(msg),
      onSoundStateChange: (enabled) => setSoundEnabled(enabled),
      onContextLost: (lost) => setContextLost(lost),
    });
    engineRef.current = engine;
    if (engine.applySaveData(readSave(SAVE_KEY))) showSaveToast('已讀取上次的度假島進度');
    const stopAutoSave = startAutoSave(() => {
      if (!savingDisabled) writeSave(SAVE_KEY, engine.toSaveData());
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      } else if (e.key === 'a' || e.key === 'A') {
        setShowAchievements((prev) => !prev);
      } else if (e.key === 'Escape') {
        setShowAchievements(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      stopAutoSave();
      window.removeEventListener('keydown', onKeyDown);
      engine.dispose();
      engineRef.current = null;
    };
  }, [pushToast]);

  const getDishPrice = (recipeId: RecipeId) => {
    const base = RECIPES[recipeId].price;
    return snapshot.upgrades.patisserie ? Math.round(base * 1.4) : base;
  };

  const handleSelectCrop = (cropId: CropId) => {
    engineRef.current?.selectCrop(cropId);
  };

  const handlePlantAllEmpty = () => {
    engineRef.current?.plantAllEmpty();
  };

  const handleHarvestAllReady = () => {
    engineRef.current?.harvestAllReady();
  };

  const handleQueueRecipe = (recipeId: RecipeId) => {
    engineRef.current?.queueRecipe(recipeId);
  };

  const handleBuyUpgrade = (upgradeId: UpgradeId) => {
    engineRef.current?.buyUpgrade(upgradeId);
  };

  const handleToggleSound = () => {
    engineRef.current?.toggleSound();
  };

  const handleResetCamera = () => {
    engineRef.current?.resetCamera();
  };

  const handleCycleTimePhase = () => {
    engineRef.current?.cycleTimeOfDayPhase();
  };

  const getAchievementMetricValue = (def: AchievementDef): number => {
    switch (def.metric) {
      case 'cropsHarvested':
        return snapshot.stats.cropsHarvested;
      case 'dishesServed':
        return snapshot.stats.dishesServed;
      case 'upgradesBought':
        return snapshot.stats.upgradesBought;
      case 'stars':
        return Number(snapshot.stars.toFixed(1));
      case 'totalCoinsEarned':
        return snapshot.stats.totalCoinsEarned;
    }
  };

  const unlockedCount = ACHIEVEMENT_DEFS.filter(
    (d) => snapshot.unlockedAchievements[d.id],
  ).length;

  const phaseMeta = TIME_PHASE_META[snapshot.timePhase];
  const cycleSec = Math.floor(snapshot.cycleProgress * DAY_NIGHT_DURATION);
  const cycleMM = String(Math.floor(cycleSec / 60)).padStart(2, '0');
  const cycleSS = String(cycleSec % 60).padStart(2, '0');

  const cropList: CropId[] = ['tomato', 'strawberry', 'wheat'];
  const recipeList: RecipeId[] = ['pasta', 'cake', 'soup'];

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* Dedicated WebGL Mount Container */}
      <div ref={canvasMountRef} className="fixed inset-0 z-[1]" />

      {/* 3D-Projected Overlay Bubbles & Floating Numbers */}
      <div
        ref={overlayLayerRef}
        className="fixed inset-0 z-[5] pointer-events-none overflow-hidden"
      />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#d8f4ff]/90 p-6">
          <div className="bg-[#fffdf7] border-2 border-[#d7b899] rounded-2xl px-6 py-5 shadow-lg text-center max-w-md">
            <h2 className="text-lg font-extrabold text-[#5c3d2e] mb-2">
              3D 畫面暫時休眠中
            </h2>
            <p className="text-sm text-[#8b5e3c]">
              偵測到圖形環境重設，正在恢復解憂夢幻島場景。若未自動恢復，請重新整理頁面。
            </p>
          </div>
        </div>
      )}

      {/* Toast Notification Stack */}
      <div className="fixed top-[68px] left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="bg-[#5c3d2e]/95 text-[#fffdf7] px-4 py-1.5 rounded-full text-[13px] font-bold shadow-lg animate-toast whitespace-nowrap"
          >
            {t.text}
          </div>
        ))}
      </div>

      {/* Top HUD */}
      <header className="fixed top-3 left-3.5 right-3.5 z-10 flex justify-between items-center flex-wrap gap-2.5 pointer-events-none">
        <div className="flex items-center flex-wrap gap-2 pointer-events-auto">
          <div className="bg-[#fff8fb] border-[2.5px] border-[#ff8fb1] rounded-full px-3.5 py-1.5 flex items-center gap-2 shadow-[0_8px_24px_rgba(92,61,46,0.16)] text-[15px] font-bold text-[#5c3d2e] whitespace-nowrap">
            <span>🌸 解憂夢幻島</span>
            <span className="text-[11px] text-[#8b5e3c] font-semibold">
              田園海景餐廳
            </span>
          </div>

          <div className="bg-[#fffdf7]/95 border-[2.5px] border-[#d7b899] rounded-full px-3.5 py-1.5 flex items-center gap-2.5 shadow-[0_8px_24px_rgba(92,61,46,0.16)] text-sm font-bold whitespace-nowrap">
            <div className="flex items-center gap-1">
              <span>💰</span>
              <span className="text-[#8b5e3c] font-extrabold tabular-nums">
                {snapshot.coins}
              </span>
            </div>
            <span className="text-[#d7b899]" aria-hidden="true">
              |
            </span>
            <div className="flex items-center gap-1">
              <span>⭐</span>
              <span className="text-[#8b5e3c] font-extrabold tabular-nums">
                {snapshot.stars.toFixed(1)}
              </span>
            </div>
            {snapshot.upgrades.patisserie && (
              <span className="bg-[#fce7f3] text-[#be185d] border border-[#f9a8d4] rounded-full text-[11px] px-2 py-0.5 font-bold">
                💐 甜點屋 +40% 售價
              </span>
            )}
          </div>

          <div className="bg-[#fffdf7]/95 border-[2.5px] border-[#d7b899] rounded-full px-3.5 py-1.5 flex items-center gap-2.5 shadow-[0_8px_24px_rgba(92,61,46,0.16)] text-sm font-bold whitespace-nowrap">
            <div className="flex items-center gap-1">
              <span>🍅</span>
              <span className="text-[#8b5e3c] font-extrabold tabular-nums">
                {snapshot.inventory.tomato}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span>🍓</span>
              <span className="text-[#8b5e3c] font-extrabold tabular-nums">
                {snapshot.inventory.strawberry}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span>🌾</span>
              <span className="text-[#8b5e3c] font-extrabold tabular-nums">
                {snapshot.inventory.wheat}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={handleCycleTimePhase}
            title="5 分鐘日夜循環（點擊可切換至下一個時段）"
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-bold cursor-pointer shadow-[0_8px_24px_rgba(92,61,46,0.16)] transition-transform duration-150 hover:-translate-y-0.5 border-[2.5px] whitespace-nowrap flex items-center gap-1.5 tabular-nums ${phaseMeta.style}`}
          >
            <span>
              {phaseMeta.icon} {phaseMeta.label}
            </span>
            <span className="opacity-70 text-[11px]">
              {cycleMM}:{cycleSS}
            </span>
            {snapshot.lampsLit && (
              <span className="text-[11px] font-extrabold text-[#fbbf24]">
                · 🏮點燈
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowAchievements((prev) => !prev)}
            title="開啟夢幻島成就面板 (A)"
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-extrabold cursor-pointer shadow-[0_8px_24px_rgba(92,61,46,0.16)] transition-transform duration-150 hover:-translate-y-0.5 border-[2.5px] whitespace-nowrap tabular-nums ${
              showAchievements
                ? 'bg-[#fef08a] border-[#eab308] text-[#713f12]'
                : 'bg-[#fffdf7]/95 border-[#f59e0b] text-[#5c3d2e]'
            }`}
          >
            🏆 成就 ({unlockedCount}/{ACHIEVEMENT_DEFS.length})
          </button>

          <button
            type="button"
            onClick={handleResetCamera}
            title="重設 3D 鏡頭視角"
            className="bg-[#fffdf7]/95 border-[2.5px] border-[#d7b899] text-[#5c3d2e] rounded-full px-3.5 py-1.5 text-[13px] font-bold cursor-pointer shadow-[0_8px_24px_rgba(92,61,46,0.16)] transition-transform duration-150 hover:-translate-y-0.5 whitespace-nowrap"
          >
            🎥 重設視角
          </button>

          <button
            type="button"
            onClick={() => {
              if (!window.confirm('確定要重新開始嗎？金幣、田地與擴建都會回到最初。')) return;
              savingDisabled = true;
              clearSave(SAVE_KEY);
              window.location.reload();
            }}
            title="重新開始（清除存檔）"
            className="bg-[#fffdf7]/95 border-[2.5px] border-[#d7b899] text-[#5c3d2e] rounded-full px-3.5 py-1.5 text-[13px] font-bold cursor-pointer shadow-[0_8px_24px_rgba(92,61,46,0.16)] transition-transform duration-150 hover:-translate-y-0.5 whitespace-nowrap"
          >
            🔄 重新開始
          </button>

          <button
            type="button"
            onClick={handleToggleSound}
            title="切換田園療癒音效"
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-extrabold cursor-pointer shadow-[0_8px_24px_rgba(92,61,46,0.16)] transition-transform duration-150 hover:-translate-y-0.5 border-[2.5px] whitespace-nowrap ${
              soundEnabled
                ? 'bg-[#fef3c7] border-[#f59e0b] text-[#5c3d2e]'
                : 'bg-[#f3f4f6] border-[#9ca3af] text-[#6b7280]'
            }`}
          >
            {soundEnabled ? '🔊 療癒音效：開啟' : '🔇 療癒音效：靜音'}
          </button>
        </div>
      </header>

      {/* Achievement Tracking Panel */}
      {showAchievements && (
        <div
          className="fixed inset-0 z-25 flex items-center justify-center bg-black/35 p-4"
          onClick={() => setShowAchievements(false)}
        >
          <div
            className="w-full max-w-[540px] bg-[#fffdf7] border-[3px] border-[#d7b899] rounded-[24px] p-5 shadow-[0_20px_50px_rgba(92,61,46,0.32)] flex flex-col gap-3.5 max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b-2 border-dashed border-[#d7b899] pb-2.5">
              <div>
                <h2 className="text-lg font-extrabold text-[#5c3d2e] leading-tight">
                  🏆 夢幻島榮譽成就館
                </h2>
                <p className="text-xs font-semibold text-[#8b5e3c] mt-0.5 tabular-nums">
                  已解鎖 {unlockedCount} / {ACHIEVEMENT_DEFS.length} 項島嶼里程碑
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAchievements(false)}
                className="px-3 py-1 rounded-full bg-[#fff1e6] border-2 border-[#d7b899] text-xs font-bold text-[#5c3d2e] hover:bg-[#ffe4cc] cursor-pointer"
              >
                ✕ 關閉
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <div className="bg-[#fff9f0] border border-[#e7d3be] rounded-xl px-2 py-1.5">
                <div className="text-[11px] font-semibold text-[#8b5e3c]">
                  已採收作物
                </div>
                <div className="text-sm font-extrabold text-[#5c3d2e] tabular-nums">
                  {snapshot.stats.cropsHarvested}
                </div>
              </div>
              <div className="bg-[#fff9f0] border border-[#e7d3be] rounded-xl px-2 py-1.5">
                <div className="text-[11px] font-semibold text-[#8b5e3c]">
                  已上菜料理
                </div>
                <div className="text-sm font-extrabold text-[#5c3d2e] tabular-nums">
                  {snapshot.stats.dishesServed}
                </div>
              </div>
              <div className="bg-[#fff9f0] border border-[#e7d3be] rounded-xl px-2 py-1.5">
                <div className="text-[11px] font-semibold text-[#8b5e3c]">
                  設施擴建
                </div>
                <div className="text-sm font-extrabold text-[#5c3d2e] tabular-nums">
                  {snapshot.stats.upgradesBought} / 6
                </div>
              </div>
              <div className="bg-[#fff9f0] border border-[#e7d3be] rounded-xl px-2 py-1.5">
                <div className="text-[11px] font-semibold text-[#8b5e3c]">
                  累計營收
                </div>
                <div className="text-sm font-extrabold text-[#d97706] tabular-nums">
                  ${snapshot.stats.totalCoinsEarned}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-2.5">
              {ACHIEVEMENT_DEFS.map((ach) => {
                const unlocked = snapshot.unlockedAchievements[ach.id];
                const rawValue = getAchievementMetricValue(ach);
                const clamped = Math.min(ach.target, rawValue);
                const pct = Math.min(100, (clamped / ach.target) * 100);
                const displayVal =
                  ach.metric === 'stars'
                    ? `${clamped.toFixed(1)} / ${ach.target.toFixed(1)}`
                    : `${Math.floor(clamped)} / ${ach.target}`;

                return (
                  <div
                    key={ach.id}
                    className={`rounded-2xl border-2 px-3.5 py-2.5 flex flex-col gap-1.5 ${
                      unlocked
                        ? 'bg-[#ecfdf5] border-[#5fb854]'
                        : 'bg-white border-[#e2cbb5]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="text-2xl leading-none">{ach.icon}</span>
                        <div>
                          <div className="text-sm font-extrabold text-[#5c3d2e] flex items-center gap-1.5">
                            <span>{ach.title}</span>
                            <span className="text-[11px] font-semibold text-[#8b5e3c]">
                              {ach.subtitle}
                            </span>
                          </div>
                          <div className="text-xs text-[#7c5c46]">
                            {ach.description}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`text-[11px] font-extrabold px-2 py-0.5 rounded-full whitespace-nowrap tabular-nums ${
                          unlocked
                            ? 'bg-[#5fb854] text-white'
                            : 'bg-[#fef3c7] text-[#b45309]'
                        }`}
                      >
                        {unlocked ? '✅ 已達成' : displayVal}
                      </span>
                    </div>

                    <div className="w-full h-2 bg-[#f3e8dc] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-[width] duration-200 ${
                          unlocked
                            ? 'bg-[#5fb854]'
                            : 'bg-gradient-to-r from-[#fbbf24] to-[#f59e0b]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Camera Hint */}
      <div className="hidden lg:block fixed left-3.5 top-16 z-[8] bg-[#fffdf7]/85 border border-[#d7b899] rounded-xl px-2.5 py-1 text-[11px] font-semibold text-[#8b5e3c] pointer-events-none">
        🖱️ 拖曳旋轉 360°｜滾輪縮放視角｜點擊農田種植/採收｜點擊顧客氣泡上菜
      </div>

      {/* Collapsible Bottom Control Dock */}
      <section className="fixed bottom-3 left-3 right-3 z-10 flex flex-col items-center pointer-events-none">
        <button
          type="button"
          onClick={() => setDockCollapsed((prev) => !prev)}
          className="pointer-events-auto bg-[#fffdf7]/95 border-2 border-[#d7b899] border-b-0 rounded-t-[14px] px-4 py-1 text-xs font-bold text-[#8b5e3c] cursor-pointer shadow-[0_-2px_10px_rgba(92,61,46,0.1)]"
        >
          {dockCollapsed ? '▴ 展開操作面板 (H)' : '▾ 收合操作面板 (H)'}
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full max-w-[1240px] grid grid-cols-1 lg:grid-cols-[1.05fr_1.25fr_1.45fr] gap-2.5 max-h-[44vh] lg:max-h-none overflow-y-auto lg:overflow-visible">
            {/* Garden Card */}
            <div className="bg-[#fffdf7]/95 border-[2.5px] border-[#d7b899] rounded-[20px] px-3 py-2.5 shadow-[0_8px_24px_rgba(92,61,46,0.16)] flex flex-col gap-2">
              <div className="flex justify-between items-center text-[13px] font-extrabold text-[#5c3d2e] border-b border-dashed border-[#d7b899] pb-1">
                <span>🌱 玻璃溫室菜園</span>
                <span className="text-[11px] font-semibold text-[#8b5e3c]">
                  點擊農田或快速播種
                </span>
              </div>

              <div className="flex gap-1.5 flex-wrap">
                {cropList.map((cropId) => {
                  const crop = CROPS[cropId];
                  const selected = snapshot.selectedCrop === cropId;
                  return (
                    <button
                      key={cropId}
                      type="button"
                      onClick={() => handleSelectCrop(cropId)}
                      className={`flex-1 min-w-[72px] rounded-[14px] px-2 py-1.5 cursor-pointer text-xs font-bold flex flex-col items-center justify-center gap-0.5 border-2 transition-transform duration-150 hover:-translate-y-0.5 ${
                        selected
                          ? 'bg-[#eefbe9] border-[#5fb854] text-[#5c3d2e] shadow-[0_0_0_2px_rgba(95,184,84,0.22)]'
                          : 'bg-white border-[#d7b899] text-[#5c3d2e] hover:border-[#8b5e3c] hover:bg-[#fff9f0]'
                      }`}
                    >
                      <span className="whitespace-nowrap">
                        {crop.emoji} {crop.name}
                      </span>
                      <span className="text-[10px] font-semibold text-[#7c5c46] leading-tight">
                        {crop.growTime}秒 · +{crop.yield}
                        {crop.unitLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handlePlantAllEmpty}
                  className="flex-1 bg-gradient-to-b from-[#74cc68] to-[#57ad4c] hover:from-[#81d775] hover:to-[#5fb854] border-2 border-[#408a36] text-white rounded-[14px] px-2.5 py-1.5 text-xs font-bold cursor-pointer transition-transform duration-150 hover:-translate-y-0.5 whitespace-nowrap"
                >
                  🌱 一鍵播種空田
                </button>
                <button
                  type="button"
                  onClick={handleHarvestAllReady}
                  className="flex-1 bg-gradient-to-b from-[#fbbf24] to-[#f59e0b] hover:from-[#fcd34d] hover:to-[#f59e0b] border-2 border-[#d97706] text-[#451a03] rounded-[14px] px-2.5 py-1.5 text-xs font-bold cursor-pointer transition-transform duration-150 hover:-translate-y-0.5 whitespace-nowrap tabular-nums"
                >
                  🧺 一鍵採收 ({snapshot.readyCropCount})
                </button>
              </div>
            </div>

            {/* Kitchen Card */}
            <div className="bg-[#fffdf7]/95 border-[2.5px] border-[#d7b899] rounded-[20px] px-3 py-2.5 shadow-[0_8px_24px_rgba(92,61,46,0.16)] flex flex-col gap-2">
              <div className="flex justify-between items-center text-[13px] font-extrabold text-[#5c3d2e] border-b border-dashed border-[#d7b899] pb-1">
                <span>🍳 開放式木質廚房</span>
                <span className="text-[11px] font-semibold text-[#8b5e3c] tabular-nums">
                  吧台待取：{snapshot.totalReadyDishes} /{' '}
                  {snapshot.maxCounterDishes}
                </span>
              </div>

              <div className="flex gap-1.5 flex-wrap">
                {recipeList.map((recipeId) => {
                  const recipe = RECIPES[recipeId];
                  const readyCount = snapshot.readyDishCounts[recipeId];
                  const costText = Object.entries(recipe.cost)
                    .map(([cid, amt]) => `${CROPS[cid as CropId].emoji}${amt}`)
                    .join(' ');
                  return (
                    <button
                      key={recipeId}
                      type="button"
                      onClick={() => handleQueueRecipe(recipeId)}
                      className="relative flex-1 min-w-[78px] bg-white border-2 border-[#d7b899] hover:border-[#8b5e3c] hover:bg-[#fff9f0] rounded-[14px] px-2 py-1.5 cursor-pointer text-[#5c3d2e] text-xs font-bold flex flex-col items-center justify-center gap-0.5 transition-transform duration-150 hover:-translate-y-0.5"
                    >
                      {readyCount > 0 && (
                        <span className="absolute -top-1.5 -right-1 bg-[#ef4444] text-white text-[10px] font-extrabold min-w-[18px] h-[18px] rounded-full flex items-center justify-center px-1 border-[1.5px] border-white tabular-nums">
                          {readyCount}
                        </span>
                      )}
                      <span className="whitespace-nowrap">
                        {recipe.emoji} {recipe.name}
                      </span>
                      <span className="text-[10px] font-semibold text-[#7c5c46] leading-tight tabular-nums">
                        {costText} · ${getDishPrice(recipeId)}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="text-[11px] font-bold text-[#b45309] bg-[#fef3c7] rounded-[10px] px-2 py-1 flex items-center justify-between gap-2">
                <span className="truncate">
                  {snapshot.activeCookRecipe
                    ? `🔥 正在料理 ${RECIPES[snapshot.activeCookRecipe].emoji} ${RECIPES[snapshot.activeCookRecipe].name}...`
                    : '🔥 爐灶待機中（點擊食譜開煮）'}
                </span>
                <div className="flex-1 min-w-[60px] h-[7px] bg-[#b45309]/20 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#f59e0b] to-[#ef4444] rounded-full transition-[width] duration-75 ease-linear"
                    style={{ width: `${snapshot.activeCookProgress * 100}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Upgrades & Expansions Card */}
            <div className="bg-[#fffdf7]/95 border-[2.5px] border-[#d7b899] rounded-[20px] px-3 py-2.5 shadow-[0_8px_24px_rgba(92,61,46,0.16)] flex flex-col gap-2">
              <div className="flex justify-between items-center text-[13px] font-extrabold text-[#5c3d2e] border-b border-dashed border-[#d7b899] pb-1">
                <span>🏡 島嶼設施與旁側擴建</span>
                <span className="text-[11px] font-semibold text-[#8b5e3c]">
                  打造夢幻度假勝地
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {UPGRADE_DEFS.map((upg) => {
                  const done = snapshot.upgrades[upg.id];
                  const canAfford = snapshot.coins >= upg.cost;
                  return (
                    <button
                      key={upg.id}
                      type="button"
                      disabled={done || !canAfford}
                      onClick={() => handleBuyUpgrade(upg.id)}
                      className={`rounded-xl px-1.5 py-1 text-left flex flex-col justify-between gap-0.5 border-2 transition-transform duration-150 ${
                        done
                          ? 'bg-[#ecfdf5] border-[#5fb854] cursor-default'
                          : upg.isExpansion
                            ? 'bg-gradient-to-br from-[#fff9fc] to-[#f0f9ff] border-[#f472b6] hover:-translate-y-0.5 disabled:opacity-65 disabled:cursor-not-allowed disabled:hover:translate-y-0 cursor-pointer'
                            : 'bg-white border-[#d7b899] hover:border-[#8b5e3c] hover:bg-[#fffaf2] hover:-translate-y-0.5 disabled:opacity-65 disabled:cursor-not-allowed disabled:hover:translate-y-0 cursor-pointer'
                      }`}
                    >
                      <div className="text-[11px] font-extrabold text-[#5c3d2e] leading-tight">
                        {upg.title}
                      </div>
                      <div className="text-[10px] text-[#7c5c46] leading-tight">
                        {upg.desc}
                      </div>
                      <div
                        className={`text-[11px] font-extrabold tabular-nums ${
                          done ? 'text-[#45963b]' : 'text-[#d97706]'
                        }`}
                      >
                        {done ? '✅ 已完成' : `💰 $${upg.cost}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
