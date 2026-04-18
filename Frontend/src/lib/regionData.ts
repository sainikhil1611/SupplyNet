/**
 * Region-specific data utilities
 * Maps regions to their risk multipliers and event templates
 */

export const REGION_MULTIPLIERS: Record<string, { risk: number; priceVolatility: number }> = {
  "Strait of Hormuz": { risk: 1.4, priceVolatility: 1.3 },
  "Bab el-Mandeb": { risk: 1.3, priceVolatility: 1.2 },
  "Suez Canal": { risk: 1.2, priceVolatility: 1.1 },
  "Panama Canal": { risk: 0.9, priceVolatility: 0.8 },
  "Strait of Malacca": { risk: 1.0, priceVolatility: 0.9 },
  "Turkish Straits": { risk: 1.1, priceVolatility: 1.0 },
};

export const REGION_EVENTS: Record<string, string[]> = {
  "Strait of Hormuz": [
    "Tanker Reroutes After Threat Risk",
    "Missile Test Near Shipping Lane Risk",
    "Iranian Vessel Approach Detected",
    "Insurance Rates Spike for Gulf Routes",
    "Naval Escort Requested",
    "Drone Activity Near Tanker",
  ],
  "Bab el-Mandeb": [
    "Houthi Attack Warning Issued",
    "Red Sea Transit Suspended",
    "Alternative Route Around Africa",
    "Insurance Premiums Surge",
    "Military Convoy Organized",
    "Port Facility Attack",
  ],
  "Suez Canal": [
    "Canal Congestion Delays",
    "Ever Given-type Grounding Risk",
    "Pilotage Shortage Reported",
    "Transit Fees Increased",
    "Tugboat Availability Low",
    "Sandstorm Reduces Visibility",
  ],
  "Panama Canal": [
    "Drought Reduces Draft Limits",
    "Booking Slots Unavailable",
    "Neopanamax Transit Delayed",
    "Lake Gatun Water Levels Low",
    "Alternative US Route Considered",
    "Canal Authority Warning Issued",
  ],
  "Strait of Malacca": [
    "Piracy Incident Reported",
    "Naval Patrol Increased",
    "Collision Risk High",
    "Fog Reduces Visibility",
    "Port Congestion Singapore",
    "Maritime Security Alert",
  ],
  "Turkish Straits": [
    "Russian Warship Transit",
    "Weather Closure Risk",
    "Traffic Separation Scheme Busy",
    "Pilotage Queue Extended",
    "Regional Tension Escalation",
    "Mine Drift Reported",
  ],
};

export function getRegionMultiplier(region: string) {
  return REGION_MULTIPLIERS[region] || { risk: 1.0, priceVolatility: 1.0 };
}

export function getRegionEvents(region: string): string[] {
  return REGION_EVENTS[region] || REGION_EVENTS["Strait of Hormuz"];
}
