import { DecodingParadigm, HapticPattern, ScenarioId } from '../types/sense';

export interface IndustrialScenario {
  id: ScenarioId;
  title: string;
  shortTitle: string;
  sector: string;
  paradigm: DecodingParadigm;
  recommendedBetaThreshold: number;
  recommendedFatigueThreshold: number;
  defaultHazardAngle: number;
  defaultPattern: HapticPattern;
  summary: string;
  hapticProtocol: string;
  validationProtocol: string;
  projectedBenefit: string;
  emiRiskLevel: 'EXTREME' | 'HIGH' | 'MODERATE';
}

export const INDUSTRIAL_SCENARIOS: IndustrialScenario[] = [
  {
    id: 'HV_GRID',
    title: '400 kV High-Voltage Grid Maintenance',
    shortTitle: '400 kV HV Grid',
    sector: 'Power Transmission',
    paradigm: 'SMR',
    recommendedBetaThreshold: 82,
    recommendedFatigueThreshold: 70,
    defaultHazardAngle: 45,
    defaultPattern: 'DIRECTIONAL_HAZARD',
    summary:
      'Live substation switching and arc-flash proximity alerting. Operators issue hands-free SMR breaker isolation confirmations while insulated gloves stay on.',
    hapticProtocol: 'Directional Arc-Flash Vector + N0/N4 Intent Double-Tap',
    validationProtocol:
      '30-day baseline, de-energized training facility; success: 99.9% directional perception accuracy',
    projectedBenefit: '85% arc-flash exposure reduction',
    emiRiskLevel: 'EXTREME',
  },
  {
    id: 'MINING_EXCAVATOR',
    title: 'Subterranean Mining Excavator',
    shortTitle: 'Mining Excavator',
    sector: 'Heavy Extraction',
    paradigm: 'P300',
    recommendedBetaThreshold: 78,
    recommendedFatigueThreshold: 68,
    defaultHazardAngle: 180,
    defaultPattern: 'ASCENDING_FATIGUE_BURST',
    summary:
      'High-vibration cab MAC filtering suppresses 2–15 Hz chassis shock while tracking Delta/Alpha drift for micro-sleep intervention and P300 hydraulic cues.',
    hapticProtocol: '360° Ascending Micro-Sleep Burst + Rear Proximity Warning',
    validationProtocol:
      'Motion-platform cab trial under 2–15 Hz vibration; success: > 12 dB artifact rejection and < 3 s pre-lapse alert',
    projectedBenefit: '64% reduction in fatigue-related cab incidents',
    emiRiskLevel: 'HIGH',
  },
  {
    id: 'AUTO_QA',
    title: 'Automotive Assembly Quality Inspection',
    shortTitle: 'Auto Assembly QA',
    sector: 'Smart Manufacturing',
    paradigm: 'SSSEP',
    recommendedBetaThreshold: 76,
    recommendedFatigueThreshold: 74,
    defaultHazardAngle: 90,
    defaultPattern: 'INTENT_CONFIRM_DOUBLE_TAP',
    summary:
      'Hands-free 20 Hz SSSEP defect logging directly to plant MES during two-handed chassis torque verification with immediate lower-back tactile confirmation.',
    hapticProtocol: '20 Hz SSSEP Carrier + Bilateral MES Log Confirmation',
    validationProtocol:
      '200-cycle assembly line shadow trial; success: ≥ 92% hands-free defect classification accuracy',
    projectedBenefit: '42% faster defect logging cycle time',
    emiRiskLevel: 'MODERATE',
  },
  {
    id: 'CHEM_VALVE',
    title: 'Hazardous Chemical Valve Actuation',
    shortTitle: 'Chem Valve Ops',
    sector: 'Petrochemical Safety',
    paradigm: 'SMR',
    recommendedBetaThreshold: 88,
    recommendedFatigueThreshold: 72,
    defaultHazardAngle: 315,
    defaultPattern: 'VALVE_SEAL_PULSE',
    summary:
      'Level-A pressurized hazmat suit operation where audio and visual displays fog or fail. SMR valve sequencing triggers bilateral N2+N6 seal confirmation.',
    hapticProtocol: 'N2 + N6 Bilateral Valve Seal Integrity Pulse',
    validationProtocol:
      'Level-A suit pressurized chamber simulation; success: 100% disconnect freeze guard & zero unconfirmed valve steps',
    projectedBenefit: '78% reduction in procedural valve-sequencing errors',
    emiRiskLevel: 'HIGH',
  },
  {
    id: 'WAREHOUSE_AMR',
    title: 'Warehouse AMR Co-Operation',
    shortTitle: 'Warehouse AMR',
    sector: 'Autonomous Logistics',
    paradigm: 'SMR',
    recommendedBetaThreshold: 75,
    recommendedFatigueThreshold: 70,
    defaultHazardAngle: 135,
    defaultPattern: 'DIRECTIONAL_HAZARD',
    summary:
      '360° approaching Autonomous Mobile Robot (AMR) spatial wave scaling tactile urgency dynamically when worker neural attention drops.',
    hapticProtocol: 'Dynamic 360° AMR Approach Vector scaled by Neural Attention',
    validationProtocol:
      'Multi-AMR floor intersection protocol; success: < 25 ms end-to-end tactile cue & 99% correct yield direction',
    projectedBenefit: '71% reduction in blind-spot near-miss events',
    emiRiskLevel: 'MODERATE',
  },
];

export const ALPHA_VS_BETA_ROWS = [
  {
    subsystem: 'Bio-Potential Front-End',
    alpha: 'AD8232 Single-Lead Eval Board (1-ch)',
    beta: 'Dry Ag/AgCl Ear-EEG + 1 kHz DRL Carrier',
  },
  {
    subsystem: 'ADC Resolution & Rate',
    alpha: 'ESP32 Internal 12-bit SAR @ 256 Hz',
    beta: 'TI ADS129x 24-bit Simultaneous @ 500 SPS',
  },
  {
    subsystem: 'Edge Compute MCU',
    alpha: 'ESP32-WROOM-32 Dual-Core Xtensa',
    beta: 'STM32F4 Cortex-M4F (Hardware FPU DSP)',
  },
  {
    subsystem: 'Telemetry Transport',
    alpha: 'USB-UART Serial Bridge (115200 baud)',
    beta: 'BLE 5.2 Encrypted GATT + Edge Privacy Hash',
  },
  {
    subsystem: 'Haptic Actuation Array',
    alpha: 'GPIO D2 LED + D25 Single ERM/MOSFET (35 ms rise)',
    beta: '8-Node LRA Belt via TI DRV2605L (6.5 ms rise, 175 Hz)',
  },
  {
    subsystem: 'Electrical Safety Target',
    alpha: 'Battery-Only Laptop Isolation (ref IEC 60601-1)',
    beta: 'DRL injection design target < 10 µA under single fault · TARGET',
  },
];
