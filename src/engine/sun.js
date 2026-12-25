const RAD = Math.PI / 180;

// Low-precision solar position (Astronomical Almanac), good to about 0.01 degrees.
export function sunPosition(date, lat = 48.777, lon = 9.18) {
  const days = date.getTime() / 86_400_000 + 2440587.5 - 2451545;
  const meanLongitude = (280.46 + 0.9856474 * days) % 360;
  const anomaly = (357.528 + 0.9856003 * days) * RAD;
  const ecliptic = (meanLongitude + 1.915 * Math.sin(anomaly) + 0.02 * Math.sin(2 * anomaly)) * RAD;
  const obliquity = (23.439 - 0.0000004 * days) * RAD;
  const rightAscension = Math.atan2(Math.cos(obliquity) * Math.sin(ecliptic), Math.cos(ecliptic));
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(ecliptic));
  const siderealTime = (280.46061837 + 360.98564736629 * days) * RAD;
  const hourAngle = siderealTime + lon * RAD - rightAscension;
  const phi = lat * RAD;
  const altitude = Math.asin(
    Math.sin(phi) * Math.sin(declination) + Math.cos(phi) * Math.cos(declination) * Math.cos(hourAngle),
  );
  const azimuth =
    (Math.atan2(
      Math.sin(hourAngle),
      Math.cos(hourAngle) * Math.sin(phi) - Math.tan(declination) * Math.cos(phi),
    ) +
      Math.PI +
      2 * Math.PI) %
    (2 * Math.PI);
  return { altitude: altitude / RAD, azimuth: azimuth / RAD };
}
