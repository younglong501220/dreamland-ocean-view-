export type CropId = 'tomato' | 'strawberry' | 'wheat';
export type RecipeId = 'pasta' | 'cake' | 'soup';
export type UpgradeId =
  | 'sprinkler'
  | 'stove'
  | 'tables'
  | 'waiter'
  | 'coffee'
  | 'patisserie';

export type AchievementId =
  | 'expert_farmer'
  | 'master_chef'
  | 'resort_tycoon'
  | 'five_star_island'
  | 'golden_host';

export type TimeOfDayPhase = 'dawn' | 'day' | 'sunset' | 'night';

export const DAY_NIGHT_DURATION = 300; // 5-minute full loop in seconds

export interface CropDef {
  id: CropId;
  name: string;
  emoji: string;
  growTime: number;
  yield: number;
  fruitColor: number;
  leafColor: number;
  unitLabel: string;
}

export interface RecipeDef {
  id: RecipeId;
  name: string;
  emoji: string;
  cost: Partial<Record<CropId, number>>;
  cookTime: number;
  price: number;
  stars: number;
  color: number;
}

export interface UpgradeDef {
  id: UpgradeId;
  title: string;
  desc: string;
  cost: number;
  isExpansion?: boolean;
}

export interface AchievementDef {
  id: AchievementId;
  icon: string;
  title: string;
  subtitle: string;
  description: string;
  target: number;
  metric: 'cropsHarvested' | 'dishesServed' | 'upgradesBought' | 'stars' | 'totalCoinsEarned';
}

export const CROPS: Record<CropId, CropDef> = {
  tomato: {
    id: 'tomato',
    name: '多汁番茄',
    emoji: '🍅',
    growTime: 6.0,
    yield: 2,
    fruitColor: 0xe63946,
    leafColor: 0x3b8c32,
    unitLabel: '顆',
  },
  strawberry: {
    id: 'strawberry',
    name: '香甜草莓',
    emoji: '🍓',
    growTime: 8.0,
    yield: 2,
    fruitColor: 0xff4d6d,
    leafColor: 0x4ca640,
    unitLabel: '顆',
  },
  wheat: {
    id: 'wheat',
    name: '金黃小麥',
    emoji: '🌾',
    growTime: 5.0,
    yield: 2,
    fruitColor: 0xfbbf24,
    leafColor: 0x84cc16,
    unitLabel: '把',
  },
};

export const RECIPES: Record<RecipeId, RecipeDef> = {
  pasta: {
    id: 'pasta',
    name: '番茄義大利麵',
    emoji: '🍝',
    cost: { tomato: 2, wheat: 1 },
    cookTime: 4.2,
    price: 38,
    stars: 0.14,
    color: 0xe76f51,
  },
  cake: {
    id: 'cake',
    name: '草莓鮮奶油蛋糕',
    emoji: '🍰',
    cost: { strawberry: 2, wheat: 1 },
    cookTime: 5.2,
    price: 52,
    stars: 0.2,
    color: 0xff8fab,
  },
  soup: {
    id: 'soup',
    name: '田園濃湯',
    emoji: '🍲',
    cost: { tomato: 1, strawberry: 1, wheat: 1 },
    cookTime: 3.8,
    price: 46,
    stars: 0.16,
    color: 0xf4a261,
  },
};

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    id: 'sprinkler',
    title: '💧 自動灑水溫室',
    desc: '作物生長 +50%',
    cost: 100,
  },
  {
    id: 'stove',
    title: '🔥 雙口高速料理台',
    desc: '烹飪速度 2 倍',
    cost: 140,
  },
  {
    id: 'tables',
    title: '⛱️ 擴增景觀餐桌',
    desc: '露天席位 +2 桌',
    cost: 160,
  },
  {
    id: 'waiter',
    title: '🐇 服務生助手',
    desc: '自動端菜上桌',
    cost: 200,
  },
  {
    id: 'coffee',
    title: '☕ 海景咖啡吧',
    desc: '右側沙灘被動創收',
    cost: 280,
    isExpansion: true,
  },
  {
    id: 'patisserie',
    title: '💐 花藝甜點屋',
    desc: '全島料理售價 +40%',
    cost: 380,
    isExpansion: true,
  },
];

export const UPGRADE_COSTS: Record<UpgradeId, number> = {
  sprinkler: 100,
  stove: 140,
  tables: 160,
  waiter: 200,
  coffee: 280,
  patisserie: 380,
};

export const ACHIEVEMENT_DEFS: AchievementDef[] = [
  {
    id: 'expert_farmer',
    icon: '🌾',
    title: '農業達人',
    subtitle: 'Expert Farmer',
    description: '於玻璃溫室菜園累計採收 50 次新鮮作物',
    target: 50,
    metric: 'cropsHarvested',
  },
  {
    id: 'master_chef',
    icon: '👨‍🍳',
    title: '大師主廚',
    subtitle: 'Master Chef',
    description: '為島嶼度假遊客累計端上 100 道美味料理',
    target: 100,
    metric: 'dishesServed',
  },
  {
    id: 'resort_tycoon',
    icon: '🏝️',
    title: '度假村大亨',
    subtitle: 'Resort Tycoon',
    description: '解鎖全島所有 6 項設施升級與旁側擴建',
    target: 6,
    metric: 'upgradesBought',
  },
  {
    id: 'five_star_island',
    icon: '⭐',
    title: '五星夢幻聖地',
    subtitle: 'Five-Star Haven',
    description: '將餐廳療癒評價提升至滿分 5.0 星',
    target: 5,
    metric: 'stars',
  },
  {
    id: 'golden_host',
    icon: '💰',
    title: '黃金島主',
    subtitle: 'Golden Island Host',
    description: '島嶼累計營收突破 1,500 金幣',
    target: 1500,
    metric: 'totalCoinsEarned',
  },
];

export const CUSTOMER_COLORS = [
  0xff758f,
  0x60a5fa,
  0xfbbf24,
  0xa78bfa,
  0x34d399,
  0xfb923c,
];

export interface GameSnapshot {
  coins: number;
  stars: number;
  inventory: Record<CropId, number>;
  selectedCrop: CropId;
  upgrades: Record<UpgradeId, boolean>;
  readyCropCount: number;
  readyDishCounts: Record<RecipeId, number>;
  totalReadyDishes: number;
  maxCounterDishes: number;
  activeCookRecipe: RecipeId | null;
  activeCookProgress: number;
  stats: {
    cropsHarvested: number;
    dishesServed: number;
    totalCoinsEarned: number;
    upgradesBought: number;
  };
  unlockedAchievements: Record<AchievementId, boolean>;
  cycleProgress: number;
  timePhase: TimeOfDayPhase;
  lampsLit: boolean;
}
