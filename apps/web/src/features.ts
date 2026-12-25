// TP03 (D-TP-18): the switches of this build (VITE_GM_REPAIR_INTAKE), shared by the router and menus.
// The API has its own switch and refuses on its own; this only keeps the screens honest.
import type { FeatureFlags } from '@gm/domain';
import { webConfig } from './firebase';

export const features: FeatureFlags = { repairIntake: webConfig.repairIntake };
