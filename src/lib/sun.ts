/** Sunrise / sunset for a place (NOAA-style sunrise equation, good to about a minute). */

const RAD = Math.PI / 180;

export function sunTimes(date: Date, lat: number, lon: number) {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const n = Math.round(jd - 2451545.0 + 0.0008 - lon / 360);
  const jStar = n - lon / 360; // mean solar noon (east longitudes positive)
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransit = 2451545.0 + jStar + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);
  const sinDec = Math.sin(lambda * RAD) * Math.sin(23.4397 * RAD);
  const cosDec = Math.cos(Math.asin(sinDec));
  const cosW = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDec) / (Math.cos(lat * RAD) * cosDec);
  const w = Math.acos(Math.max(-1, Math.min(1, cosW))) / RAD;
  const toDate = (j: number) => new Date((j - 2440587.5) * 86400000);
  return {rise: toDate(jTransit - w / 360), set: toDate(jTransit + w / 360), noon: toDate(jTransit)};
}

export const UDAIPUR = {lat: 24.5854, lon: 73.7125, tz: 'Asia/Kolkata'};

const fmt = new Intl.DateTimeFormat('en-GB', {hour: '2-digit', minute: '2-digit', hour12: false, timeZone: UDAIPUR.tz});
export const clock = (d: Date) => fmt.format(d);

const span = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(m / 60);
  return h ? `${h} h ${String(m % 60).padStart(2, '0')} m` : `${m} min`;
};

export type SunState = {time: string; line: string; dayT: number; isDay: boolean};

/** The sentence the nav shows, plus how far the sun is through its arc today (0 rise … 1 set). */
export function sunState(now = new Date()): SunState {
  const {rise, set} = sunTimes(now, UDAIPUR.lat, UDAIPUR.lon);
  const t = now.getTime();
  const golden = set.getTime() - 55 * 60000;
  let line: string;
  if (t < rise.getTime()) line = `Sunrise ${clock(rise)}`;
  else if (t < golden) line = `Golden hour in ${span(golden - t)}`;
  else if (t < set.getTime()) line = `Golden hour · ${span(set.getTime() - t)} of light`;
  else if (t < set.getTime() + 40 * 60000) line = `Saanjh · the sun just set`;
  else {
    const tomorrow = sunTimes(new Date(t + 86400000), UDAIPUR.lat, UDAIPUR.lon);
    line = `Sunrise ${clock(tomorrow.rise)}`;
  }
  const dayT = (t - rise.getTime()) / (set.getTime() - rise.getTime());
  return {time: clock(now), line, dayT: Math.max(0, Math.min(1, dayT)), isDay: dayT > 0 && dayT < 1};
}
