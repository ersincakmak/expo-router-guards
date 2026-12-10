import { guards } from '../demo/guards';

/** System URLs (deep links, universal links, the launch URL) pass the guards before Expo Router opens them. */
export async function redirectSystemPath(event: { path: string; initial: boolean }) {
  const result = await guards.redirectSystemPath(event);
  console.log(`[native-intent] ${event.path} initial=${event.initial} -> ${result}`);
  return result;
}
