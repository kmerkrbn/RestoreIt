export type WorkshopProjectId = 'gaming-pc' | 'creator-workstation' | 'home-server' | 'game-server';
export type HardwareSlot = 'case' | 'motherboard' | 'cpu' | 'memory' | 'graphics' | 'storage' | 'power' | 'cooling' | 'network';

export interface HardwarePart {
  id: string;
  name: string;
  detail: string;
  formFactor?: string;
  supportsFormFactors?: string[];
  socket?: string;
  memoryType?: string;
  maxMemoryGb?: number;
  cores?: number;
  tdpW?: number;
  gpuTier?: number;
  drawW?: number;
  capacityGb?: number;
  storageType?: 'NVMe' | 'SATA';
  raidReady?: boolean;
  psuW?: number;
  coolingW?: number;
  networkGbps?: number;
  ecc?: boolean;
}

export type BuildSelection = Record<HardwareSlot, string>;

export interface WorkshopSetup {
  memoryProfile: boolean;
  fanCurve: boolean;
  secureBoot: boolean;
  staticIp: boolean;
  firewall: boolean;
  backups: boolean;
  raid: boolean;
  monitoring: boolean;
}

export interface WorkshopCheck {
  label: string;
  detail: string;
  ok: boolean;
}

export interface BuildEvaluation {
  compatible: boolean;
  projectReady: boolean;
  score: number;
  recommendedPsuW: number;
  checks: WorkshopCheck[];
  targetChecks: WorkshopCheck[];
  setupChecks: WorkshopCheck[];
}

export interface WorkshopProject {
  id: WorkshopProjectId;
  name: string;
  category: 'Bilgisayar' | 'Sunucu';
  summary: string;
  objective: string;
  minimumCores: number;
  minimumMemoryGb: number;
  minimumStorageGb: number;
  minimumGpuTier: number;
  minimumNetworkGbps: number;
  requiresEcc?: boolean;
  requiresRaid?: boolean;
  requiredSetup?: Array<keyof WorkshopSetup>;
}

export const WORKSHOP_PROJECTS: WorkshopProject[] = [
  {
    id: 'gaming-pc',
    name: 'Oyuncu Bilgisayarı',
    category: 'Bilgisayar',
    summary: 'Akıcı oyun için dengeli, serin ve yükseltilebilir bir sistem kur.',
    objective: '6+ çekirdek · 32 GB RAM · 1 TB NVMe · orta seviye GPU',
    minimumCores: 6,
    minimumMemoryGb: 32,
    minimumStorageGb: 1000,
    minimumGpuTier: 1,
    minimumNetworkGbps: 1,
  },
  {
    id: 'creator-workstation',
    name: 'İş İstasyonu',
    category: 'Bilgisayar',
    summary: 'Render ve ağır işler için yüksek bellekli profesyonel kasa hazırla.',
    objective: '12+ çekirdek · 64 GB RAM · 2 TB NVMe · profesyonel GPU',
    minimumCores: 12,
    minimumMemoryGb: 64,
    minimumStorageGb: 2000,
    minimumGpuTier: 2,
    minimumNetworkGbps: 1,
  },
  {
    id: 'home-server',
    name: 'Ev Sunucusu',
    category: 'Sunucu',
    summary: 'Dosya ve yedekleri güvenle saklayacak bir kule sunucusu kur.',
    objective: '8+ çekirdek · 64 GB ECC · 8 TB disk · RAID · 2.5 GbE',
    minimumCores: 8,
    minimumMemoryGb: 64,
    minimumStorageGb: 8000,
    minimumGpuTier: 0,
    minimumNetworkGbps: 2.5,
    requiresEcc: true,
    requiresRaid: true,
    requiredSetup: ['backups', 'raid', 'monitoring'],
  },
  {
    id: 'game-server',
    name: 'Topluluk Oyun Sunucusu',
    category: 'Sunucu',
    summary: 'Düşük gecikmeli, izlenen ve güvenlik duvarıyla korunan bir sunucu dağıt.',
    objective: '12+ çekirdek · 64 GB RAM · statik IP · güvenlik duvarı · izleme',
    minimumCores: 12,
    minimumMemoryGb: 64,
    minimumStorageGb: 1000,
    minimumGpuTier: 0,
    minimumNetworkGbps: 2.5,
    requiredSetup: ['staticIp', 'firewall', 'backups', 'monitoring'],
  },
];

export const HARDWARE: Record<HardwareSlot, HardwarePart[]> = {
  case: [
    { id: 'compact-airflow', name: 'Kompakt Airflow', detail: 'mATX · 2 disk yuvası', supportsFormFactors: ['mATX', 'ITX'] },
    { id: 'tower-airflow', name: 'Airflow Tower', detail: 'ATX · 4 disk yuvası', supportsFormFactors: ['ATX', 'mATX', 'ITX'] },
    { id: 'rack-4u', name: '4U Sunucu Kasası', detail: 'EATX · 8 disk yuvası', supportsFormFactors: ['EATX', 'ATX', 'mATX'] },
  ],
  motherboard: [
    { id: 'am5-matx', name: 'B650 mATX Anakart', detail: 'AM5 · DDR5 · mATX · NVMe/SATA', formFactor: 'mATX', socket: 'AM5', memoryType: 'DDR5', maxMemoryGb: 128 },
    { id: 'am5-atx', name: 'B650 ATX Anakart', detail: 'AM5 · DDR5 · ATX · NVMe/SATA', formFactor: 'ATX', socket: 'AM5', memoryType: 'DDR5', maxMemoryGb: 192 },
    { id: 'workstation-atx', name: 'Creator ATX Anakart', detail: 'AM5 · DDR5 · 192 GB · çift NVMe', formFactor: 'ATX', socket: 'AM5', memoryType: 'DDR5', maxMemoryGb: 192 },
    { id: 'server-eatx', name: 'Server EATX Anakart', detail: 'SP3 · DDR4 ECC · EATX', formFactor: 'EATX', socket: 'SP3', memoryType: 'DDR4 ECC', maxMemoryGb: 512 },
  ],
  cpu: [
    { id: 'six-core', name: '6 Çekirdek İşlemci', detail: 'AM5 · 65 W', socket: 'AM5', cores: 6, tdpW: 65 },
    { id: 'eight-core', name: '8 Çekirdek İşlemci', detail: 'AM5 · 105 W', socket: 'AM5', cores: 8, tdpW: 105 },
    { id: 'twelve-core', name: '12 Çekirdek İşlemci', detail: 'AM5 · 150 W', socket: 'AM5', cores: 12, tdpW: 150 },
    { id: 'server-sixteen-core', name: '16 Çekirdek Sunucu İşlemcisi', detail: 'SP3 · 180 W', socket: 'SP3', cores: 16, tdpW: 180 },
  ],
  memory: [
    { id: 'ddr5-16', name: '16 GB DDR5', detail: '2 × 8 GB · 5600 MT/s', memoryType: 'DDR5', maxMemoryGb: 16 },
    { id: 'ddr5-32', name: '32 GB DDR5', detail: '2 × 16 GB · 6000 MT/s', memoryType: 'DDR5', maxMemoryGb: 32 },
    { id: 'ddr5-64', name: '64 GB DDR5', detail: '2 × 32 GB · 6000 MT/s', memoryType: 'DDR5', maxMemoryGb: 64 },
    { id: 'ddr5-128', name: '128 GB DDR5', detail: '4 × 32 GB · 5600 MT/s', memoryType: 'DDR5', maxMemoryGb: 128 },
    { id: 'ecc-64', name: '64 GB ECC DDR4', detail: 'Hata düzeltmeli · 4 × 16 GB', memoryType: 'DDR4 ECC', maxMemoryGb: 64, ecc: true },
    { id: 'ecc-128', name: '128 GB ECC DDR4', detail: 'Hata düzeltmeli · 8 × 16 GB', memoryType: 'DDR4 ECC', maxMemoryGb: 128, ecc: true },
  ],
  graphics: [
    { id: 'integrated', name: 'Dahili Grafik', detail: 'Ek güç tüketmez · ofis/sunucu', gpuTier: 0, drawW: 0 },
    { id: 'mid-gpu', name: 'Orta Seviye GPU', detail: '1440p sınıfı · 220 W', gpuTier: 1, drawW: 220 },
    { id: 'pro-gpu', name: 'Profesyonel GPU', detail: 'Render sınıfı · 300 W', gpuTier: 2, drawW: 300 },
  ],
  storage: [
    { id: 'nvme-1tb', name: '1 TB NVMe SSD', detail: 'Yüksek hızlı · NVMe', capacityGb: 1000, storageType: 'NVMe' },
    { id: 'nvme-2tb', name: '2 TB NVMe SSD', detail: 'Yüksek hızlı · NVMe', capacityGb: 2000, storageType: 'NVMe' },
    { id: 'nas-2x4tb', name: '2 × 4 TB NAS Diski', detail: '8 TB toplam · SATA · RAID uyumlu', capacityGb: 8000, storageType: 'SATA', raidReady: true },
    { id: 'nas-4x4tb', name: '4 × 4 TB NAS Diski', detail: '16 TB toplam · SATA · RAID uyumlu', capacityGb: 16000, storageType: 'SATA', raidReady: true },
  ],
  power: [
    { id: 'psu-550', name: '550 W Güç Kaynağı', detail: '80+ Bronze · tek hat', psuW: 550 },
    { id: 'psu-750', name: '750 W Güç Kaynağı', detail: '80+ Gold · sessiz fan', psuW: 750 },
    { id: 'psu-850', name: '850 W Güç Kaynağı', detail: '80+ Gold · yüksek yük', psuW: 850 },
    { id: 'psu-1000', name: '1000 W Yedekli Güç', detail: 'Sunucu sınıfı · çift modül', psuW: 1000 },
  ],
  cooling: [
    { id: 'stock-cooler', name: 'Temel Hava Soğutma', detail: '95 W ısı kapasitesi', coolingW: 95 },
    { id: 'tower-cooler', name: 'Çift Kule Soğutucu', detail: '180 W ısı kapasitesi', coolingW: 180 },
    { id: 'liquid-cooler', name: '360 mm Sıvı Soğutma', detail: '280 W ısı kapasitesi', coolingW: 280 },
    { id: 'server-cooling', name: 'Aktif Sunucu Soğutma', detail: '240 W · sürekli çalışma', coolingW: 240 },
  ],
  network: [
    { id: 'network-1g', name: '1 GbE Ağ Kartı', detail: 'Standart gigabit', networkGbps: 1 },
    { id: 'network-25g', name: '2.5 GbE Ağ Kartı', detail: 'Yüksek hızlı yerel ağ', networkGbps: 2.5 },
    { id: 'network-10g', name: '10 GbE Ağ Kartı', detail: 'Sunucu omurgası', networkGbps: 10 },
  ],
};

export const HARDWARE_SLOTS: HardwareSlot[] = ['case', 'motherboard', 'cpu', 'memory', 'graphics', 'storage', 'power', 'cooling', 'network'];

export const SLOT_LABELS: Record<HardwareSlot, string> = {
  case: 'Kasa',
  motherboard: 'Anakart',
  cpu: 'İşlemci',
  memory: 'Bellek',
  graphics: 'Ekran kartı',
  storage: 'Depolama',
  power: 'Güç kaynağı',
  cooling: 'Soğutma',
  network: 'Ağ kartı',
};

export const DEFAULT_BUILDS: Record<WorkshopProjectId, BuildSelection> = {
  'gaming-pc': {
    case: 'tower-airflow', motherboard: 'am5-atx', cpu: 'eight-core', memory: 'ddr5-32', graphics: 'mid-gpu', storage: 'nvme-1tb', power: 'psu-750', cooling: 'tower-cooler', network: 'network-1g',
  },
  'creator-workstation': {
    case: 'tower-airflow', motherboard: 'workstation-atx', cpu: 'twelve-core', memory: 'ddr5-64', graphics: 'pro-gpu', storage: 'nvme-2tb', power: 'psu-850', cooling: 'liquid-cooler', network: 'network-25g',
  },
  'home-server': {
    case: 'rack-4u', motherboard: 'server-eatx', cpu: 'server-sixteen-core', memory: 'ecc-128', graphics: 'integrated', storage: 'nas-2x4tb', power: 'psu-1000', cooling: 'server-cooling', network: 'network-10g',
  },
  'game-server': {
    case: 'rack-4u', motherboard: 'server-eatx', cpu: 'server-sixteen-core', memory: 'ecc-64', graphics: 'integrated', storage: 'nvme-1tb', power: 'psu-750', cooling: 'server-cooling', network: 'network-25g',
  },
};

export const DEFAULT_WORKSHOP_SETUP: WorkshopSetup = {
  memoryProfile: false,
  fanCurve: false,
  secureBoot: false,
  staticIp: false,
  firewall: false,
  backups: false,
  raid: false,
  monitoring: false,
};

export function getHardware(slot: HardwareSlot, id: string): HardwarePart {
  return HARDWARE[slot].find((part) => part.id === id) ?? HARDWARE[slot][0];
}

export function evaluateBuild(project: WorkshopProject, selection: BuildSelection, setup: WorkshopSetup): BuildEvaluation {
  const parts = Object.fromEntries(HARDWARE_SLOTS.map((slot) => [slot, getHardware(slot, selection[slot])])) as Record<HardwareSlot, HardwarePart>;
  const cpu = parts.cpu;
  const board = parts.motherboard;
  const ram = parts.memory;
  const gpu = parts.graphics;
  const storage = parts.storage;
  const power = parts.power;
  const cooling = parts.cooling;
  const casePart = parts.case;
  const network = parts.network;
  const requiredPsuW = Math.ceil(((cpu.tdpW ?? 0) + (gpu.drawW ?? 0) + 90) * 1.25 / 50) * 50;
  const checks: WorkshopCheck[] = [
    { label: 'İşlemci soketi', detail: `${cpu.socket} işlemci / ${board.socket} anakart`, ok: cpu.socket === board.socket },
    { label: 'Bellek nesli', detail: `${ram.memoryType} bellek / ${board.memoryType} anakart`, ok: ram.memoryType === board.memoryType },
    { label: 'Anakart bellek sınırı', detail: `${ram.maxMemoryGb} GB takılı / ${board.maxMemoryGb} GB destek`, ok: (ram.maxMemoryGb ?? 0) <= (board.maxMemoryGb ?? 0) },
    { label: 'Kasa boyutu', detail: `${board.formFactor} anakart / ${casePart.supportsFormFactors?.join(', ')} kasa`, ok: Boolean(casePart.supportsFormFactors?.includes(board.formFactor ?? '')) },
    { label: 'Güç payı', detail: `${power.psuW} W kaynak / önerilen en az ${requiredPsuW} W`, ok: (power.psuW ?? 0) >= requiredPsuW },
    { label: 'Soğutma kapasitesi', detail: `${cooling.coolingW} W soğutma / ${cpu.tdpW} W işlemci`, ok: (cooling.coolingW ?? 0) >= (cpu.tdpW ?? 0) },
    { label: 'Disk bağlantısı', detail: `${storage.storageType} disk seçildi`, ok: storage.storageType === 'NVMe' || storage.storageType === 'SATA' },
  ];

  const targetChecks: WorkshopCheck[] = [
    { label: 'İşlemci gücü', detail: `${cpu.cores} / ${project.minimumCores} çekirdek`, ok: (cpu.cores ?? 0) >= project.minimumCores },
    { label: 'Bellek kapasitesi', detail: `${ram.maxMemoryGb} / ${project.minimumMemoryGb} GB`, ok: (ram.maxMemoryGb ?? 0) >= project.minimumMemoryGb },
    { label: 'Depolama', detail: `${storage.capacityGb} / ${project.minimumStorageGb} GB`, ok: (storage.capacityGb ?? 0) >= project.minimumStorageGb },
    { label: 'Grafik kapasitesi', detail: (gpu.gpuTier ?? 0) >= project.minimumGpuTier ? 'Hedef karşılandı' : 'Daha güçlü GPU gerekli', ok: (gpu.gpuTier ?? 0) >= project.minimumGpuTier },
    { label: 'Ağ hızı', detail: `${network.networkGbps} / ${project.minimumNetworkGbps} Gb/sn`, ok: (network.networkGbps ?? 0) >= project.minimumNetworkGbps },
    ...(project.requiresEcc ? [{ label: 'ECC bellek', detail: ram.ecc ? 'Hata düzeltme açık' : 'ECC bellek seçilmeli', ok: Boolean(ram.ecc) }] : []),
    ...(project.requiresRaid ? [{ label: 'RAID depolama', detail: storage.raidReady ? 'Diskler RAID uyumlu' : 'RAID uyumlu disk seti gerekli', ok: Boolean(storage.raidReady) }] : []),
  ];

  const setupChecks: WorkshopCheck[] = project.category === 'Sunucu'
    ? [
        { label: 'Statik IP', detail: setup.staticIp ? 'Adres sabitlendi' : 'Dış erişim için gerekli', ok: setup.staticIp },
        { label: 'Güvenlik duvarı', detail: setup.firewall ? 'Gelen bağlantılar filtreleniyor' : 'Ağ koruması kapalı', ok: setup.firewall },
        { label: 'Yedekleme', detail: setup.backups ? 'Otomatik yedek açık' : 'Veri yedeği kapalı', ok: setup.backups },
        { label: 'RAID dizisi', detail: project.requiresRaid ? (setup.raid && storage.raidReady ? 'Dizi hazır' : 'Diskleri RAID olarak eşleştir') : (setup.raid ? 'RAID etkin' : 'Tek disk/ayrı yedekleme'), ok: !project.requiresRaid || (setup.raid && Boolean(storage.raidReady)) },
        { label: 'Sistem izleme', detail: setup.monitoring ? 'Sıcaklık ve yük takibi açık' : 'İzleme kapalı', ok: setup.monitoring },
      ]
    : [
        { label: 'Bellek profili', detail: setup.memoryProfile ? 'Hız profili etkin' : 'Bellek temel hızda çalışıyor', ok: setup.memoryProfile },
        { label: 'Fan eğrisi', detail: setup.fanCurve ? 'Sessizlik ve sıcaklık dengelendi' : 'Varsayılan fan ayarı', ok: setup.fanCurve },
        { label: 'Secure Boot', detail: setup.secureBoot ? 'Açılış koruması açık' : 'Açılış koruması kapalı', ok: setup.secureBoot },
      ];

  const compatible = checks.every((check) => check.ok);
  const projectReady = compatible
    && targetChecks.every((check) => check.ok)
    && (project.requiredSetup ?? []).every((key) => setup[key]);
  const targetScore = targetChecks.length ? targetChecks.filter((check) => check.ok).length / targetChecks.length : 0;
  const setupScore = setupChecks.length ? setupChecks.filter((check) => check.ok).length / setupChecks.length : 0;
  const score = compatible ? Math.round(45 + targetScore * 40 + setupScore * 15) : 0;
  return { compatible, projectReady, score, recommendedPsuW: requiredPsuW, checks, targetChecks, setupChecks };
}
