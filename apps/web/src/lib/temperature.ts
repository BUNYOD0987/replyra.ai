/**
 * Agent temperature is stored in the DB as an integer 0-100
 * (see @replyra/db Agent.temperature); the UI slider works in 0-1.
 */

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** DB integer (0-100) -> slider value (0-1). */
export function toSliderTemperature(dbValue: number): number {
  return clamp01(dbValue / 100);
}

/** Slider value (0-1) -> DB integer (0-100). Rounds float artifacts (0.7*100). */
export function toDbTemperature(sliderValue: number): number {
  return Math.round(clamp01(sliderValue) * 100);
}
