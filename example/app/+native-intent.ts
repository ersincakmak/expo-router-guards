import { guards } from '../demo/guards';

/** System URLs (deep links, universal links, the launch URL) pass the guards before Expo Router opens them. */
export const redirectSystemPath = guards.redirectSystemPath;
