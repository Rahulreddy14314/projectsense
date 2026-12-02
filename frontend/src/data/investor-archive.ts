/**
 * Investor & Commercial Reference Archive (Not rendered on the public telemetry page).
 * Retained for a dedicated investor/summit view.
 */

export const ARCHIVED_COMPETITORS = [
  {
    name: 'Emotiv EPOC X',
    formFactor: '14-ch Saline Headset',
    haptic: 'None',
    artifact: 'Offline / basic ICA',
    indicativePrice: '~₹70,750 ($849)',
  },
  {
    name: 'Muse 2 / S',
    formFactor: 'Consumer Headband',
    haptic: 'None',
    artifact: 'Consumer threshold',
    indicativePrice: '~₹20,830 ($250)',
  },
  {
    name: 'OpenBCI Cyton',
    formFactor: 'Dev Board + Cap',
    haptic: 'None',
    artifact: 'DIY user pipeline',
    indicativePrice: '~₹83,330 ($1,000)',
  },
  {
    name: 'Neurosity Crown',
    formFactor: '8-ch Desk Headset',
    haptic: 'Weak single motor',
    artifact: 'Static desk filter',
    indicativePrice: '~₹83,250 ($999)',
  },
  {
    name: 'WearWorks Wayband',
    formFactor: 'Single Wristband',
    haptic: '1-ch wrist vibration',
    artifact: 'No EEG',
    indicativePrice: '~₹24,900 ($299)',
  },
  {
    name: 'feelSpace naviBelt',
    formFactor: 'Compass Waist Belt',
    haptic: 'Multi-motor belt',
    artifact: 'No EEG',
    indicativePrice: '~₹45,830 ($550)',
  },
  {
    name: 'Generic Smartwatch',
    formFactor: 'Wrist Wearable',
    haptic: 'Single Taptic / ERM',
    artifact: 'No EEG',
    indicativePrice: '~₹16,660 ($200)',
  },
  {
    name: 'Project SENSE (Belt + Ear-EEG)',
    formFactor: 'Dry Ear-EEG + 8-Node LRA Belt',
    haptic: '8-Node 360° LRA (<10 ms)',
    artifact: '1 kHz ESI + 64-tap NLMS + Hampel',
    indicativePrice: '₹60,000 ($720) / unit [MODELED]',
  },
];

export const ARCHIVED_MARKET_SCOPE = {
  assumptions: '2.5M technicians · 5–8% penetration · ₹75,000/worker/year (USD 1 = INR 83.33)',
  tam: '₹416.65 B ($5.0 B)',
  sam: '₹99.99 B ($1.2 B)',
  som: '₹12.50 B ($150 M)',
};

export const ARCHIVED_FACILITY_ECONOMICS = [
  {
    label: 'Hardware (100 units)',
    assumption: '100 units × ₹60,000 / unit',
    value: '₹6,000,000 ($72,000)',
  },
  {
    label: 'SaaS & Safety Analytics',
    assumption: '100 seats × ₹1,500 / worker / month × 12 mo',
    value: '₹1,800,000 ($21,600) / yr',
  },
  {
    label: 'Avoided Unplanned Downtime',
    assumption: '18 hours avoided × ₹833,300 / hour outage cost',
    value: '₹14,999,400 ($180,000) / yr',
  },
  {
    label: 'Payback Period',
    assumption: 'Year-1 hardware + SaaS vs. modeled downtime savings',
    value: '6.2 months',
  },
  {
    label: '3-Year Modeled ROI',
    assumption: 'Cumulative 36-month facility net benefit',
    value: '376%',
  },
  {
    label: 'Prototype BOM (100 units)',
    assumption: 'Small-batch alpha/beta PCBA + 8-node LRA belt',
    value: '₹8,535 (~$102.40)',
  },
  {
    label: 'Production BOM (10,000 units)',
    assumption: 'Volume ADS129x + STM32F4 + molded belt enclosure',
    value: '₹3,335 (~$40.00)',
  },
];
