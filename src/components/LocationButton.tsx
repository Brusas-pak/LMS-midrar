'use client';

import { useState } from 'react';
import { CircleCheck, Loader2, LocateFixed, X } from 'lucide-react';

export type Place = { lat: number; lng: number; address: string; city: string; country: string };

/**
 * "Use my current location": asks the browser for the position, then OpenStreetMap for the written address
 * (only the two numbers are sent there, and only when the person presses the button).
 * With `pin` set, it shows the attached location with a map link and a way to remove it.
 */
export function LocationButton({
  onPlace,
  pin,
  onClear,
  hint = 'Optional',
}: {
  onPlace: (p: Place) => void;
  pin?: { lat: number; lng: number } | null;
  onClear?: () => void;
  hint?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const locate = () => {
    setError('');
    if (!navigator.geolocation) return setError('Location is not supported on this device. Please type it in.');
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Math.round(pos.coords.latitude * 1e6) / 1e6;
        const lng = Math.round(pos.coords.longitude * 1e6) / 1e6;
        const place: Place = { lat, lng, address: '', city: '', country: '' };
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`, {
            headers: { 'Accept-Language': 'en' },
          });
          if (res.ok) {
            const d = (await res.json()) as { display_name?: string; address?: Record<string, string> };
            const a = d.address ?? {};
            place.address = String(d.display_name ?? '').slice(0, 500);
            place.city = String(a.city || a.town || a.village || a.county || '').slice(0, 80);
            place.country = String(a.country || '').slice(0, 80);
          }
        } catch {
          // The position is still known; the person can type the rest.
        }
        onPlace(place);
        setBusy(false);
      },
      (err) => {
        setBusy(false);
        setError(
          err.code === err.PERMISSION_DENIED
            ? document.documentElement.dataset.app
              ? 'Location is off for this app. Open your phone Settings › Apps › Al Midrar LMS › Permissions › Location, allow it, then try again. Or type it in.'
              : 'Location is blocked. Allow it from the lock icon next to the address bar, or type it in.'
            : 'We could not get your location. Turn on your phone’s location (GPS) and try again, or type it in.'
        );
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 }
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {pin ? (
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-600/30 bg-emerald-600/10 px-3 py-1 text-xs font-semibold text-emerald-700">
          <CircleCheck size={14} aria-hidden /> Current location attached
          <a href={`https://maps.google.com/?q=${pin.lat},${pin.lng}`} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            View on map
          </a>
          {onClear && (
            <button type="button" className="rounded-full p-0.5 hover:bg-emerald-600/15" aria-label="Remove attached location" onClick={onClear}>
              <X size={12} aria-hidden />
            </button>
          )}
        </span>
      ) : (
        <button type="button" className="btn-ghost py-1.5 text-xs" onClick={locate} disabled={busy}>
          {busy ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <LocateFixed size={14} aria-hidden />}
          {busy ? 'Getting your location…' : 'Use my current location'}
        </button>
      )}
      <span className="text-[11px] text-muted">
        {hint}
        {!pin && ' · If your phone or browser asks, please press “Allow”.'}
      </span>
      {error && (
        <p className="w-full text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
