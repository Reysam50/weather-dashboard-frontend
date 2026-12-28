export interface GpsFix {
  lat: number;
  lng: number;
  accuracyM: number;
  altitudeM: number | null;
  altitudeAccuracyM: number | null;
}

export function getGpsFix(): Promise<GpsFix> {
  return new Promise((resolve, reject) => {
    if (!window.isSecureContext) return reject(new Error("GPS needs a secure page: open the site over https or on localhost."));
    if (!navigator.geolocation) return reject(new Error("This browser doesn't support GPS location."));
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          lat: coords.latitude,
          lng: coords.longitude,
          accuracyM: coords.accuracy,
          altitudeM: coords.altitude,
          altitudeAccuracyM: coords.altitudeAccuracy,
        }),
      (e) =>
        reject(new Error(
          e.code === e.PERMISSION_DENIED ? "Location permission was denied. Allow it in your browser settings and try again."
          : e.code === e.TIMEOUT ? "Getting your location took too long. Try again outdoors."
          : "Your location isn't available right now.",
        )),
      { enableHighAccuracy: true, timeout: 25_000, maximumAge: 0 },
    );
  });
}
