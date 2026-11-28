import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Clock, ExternalLink, LocateFixed, MapPin, Phone } from 'lucide-react';
import type { LanguageCode, OfficeLocation, StateCode } from '../../engine/types';
import { getDict } from '../../i18n';
import { OFFICES_CATALOG } from '../../packs/loader';
import { haversineKm } from '../../utils/helpers';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { SectionHeader } from '../components/SectionHeader';

interface WhereToGoScreenProps {
  lang: LanguageCode;
  defaultState?: StateCode;
  lowBandwidth: boolean;
}

export const WhereToGoScreen: React.FC<WhereToGoScreenProps> = ({
  lang,
  defaultState,
  lowBandwidth,
}) => {
  const t = getDict(lang);
  const [stateFilter, setStateFilter] = useState<'ALL' | StateCode>(defaultState ?? 'ALL');
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsStatus, setGpsStatus] = useState('');
  const mapRef = useRef<HTMLDivElement | null>(null);
  const leafletMap = useRef<L.Map | null>(null);

  const filteredOffices = useMemo(
    () =>
      OFFICES_CATALOG.filter((o) => stateFilter === 'ALL' || o.state === stateFilter)
        .map((office) => ({
          office,
          distanceKm: userCoords
            ? haversineKm(userCoords.lat, userCoords.lng, office.lat, office.lng)
            : null,
        }))
        .sort((a, b) => {
          if (a.distanceKm !== null && b.distanceKm !== null) {
            return a.distanceKm - b.distanceKm;
          }
          return 0;
        }),
    [stateFilter, userCoords]
  );

  const handleLocate = () => {
    if (!navigator.geolocation) {
      setGpsStatus('GPS unavailable');
      return;
    }
    setGpsStatus('Locating…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGpsStatus('Sorted by nearest');
      },
      () => setGpsStatus('Location denied'),
      { timeout: 6000 }
    );
  };

  useEffect(() => {
    if (!mapRef.current || lowBandwidth || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return;
    }
    if (!leafletMap.current) {
      const center: [number, number] =
        stateFilter === 'AS' ? [26.1433, 91.7898] : [22.5726, 88.3639];
      leafletMap.current = L.map(mapRef.current).setView(center, 7);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(leafletMap.current);
    }

    const map = leafletMap.current;
    // Clear existing circle markers
    map.eachLayer((layer) => {
      if (layer instanceof L.CircleMarker) {
        map.removeLayer(layer);
      }
    });

    const styles = getComputedStyle(document.documentElement);
    const ghostColor = styles.getPropertyValue('--ghost').trim();
    const bgColor = styles.getPropertyValue('--bg').trim();
    const warningColor = styles.getPropertyValue('--warning').trim();

    const markers: L.LatLngExpression[] = [];
    for (const item of filteredOffices) {
      const o = item.office;
      const latlng: [number, number] = [o.lat, o.lng];
      markers.push(latlng);
      L.circleMarker(latlng, {
        radius: 8,
        color: bgColor,
        fillColor: ghostColor,
        fillOpacity: 0.92,
        weight: 2,
      })
        .bindPopup(`<strong>${o.name}</strong><br/>${o.timings}`)
        .addTo(map);
    }

    if (userCoords) {
      L.circleMarker([userCoords.lat, userCoords.lng], {
        radius: 9,
        color: bgColor,
        fillColor: warningColor,
        fillOpacity: 0.92,
        weight: 2,
      })
        .bindPopup('You')
        .addTo(map);
      markers.push([userCoords.lat, userCoords.lng]);
    }

    if (markers.length > 0) {
      map.fitBounds(L.latLngBounds(markers), { padding: [30, 30], maxZoom: 12 });
    }
  }, [filteredOffices, lowBandwidth, stateFilter, userCoords]);

  useEffect(() => {
    return () => {
      if (leafletMap.current) {
        leafletMap.current.remove();
        leafletMap.current = null;
      }
    };
  }, []);

  const officeTitle = (o: OfficeLocation) => {
    if (lang === 'bn' && o.name_bn) return o.name_bn;
    if (lang === 'as' && o.name_as) return o.name_as;
    if (lang === 'hi' && o.name_hi) return o.name_hi;
    if (lang === 'ne' && o.name_ne) return o.name_ne;
    return o.name;
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8 space-y-6">
      <SectionHeader
        as="h1"
        title={t.offices.title}
        subtitle={t.offices.subtitle}
        action={
          <Button
            variant="green"
            size="sm"
            onClick={handleLocate}
            leftIcon={<LocateFixed className="h-4 w-4 stroke-[1.85]" />}
          >
            {t.offices.findNearest}
          </Button>
        }
      />

      {gpsStatus && <p className="text-xs font-semibold text-[var(--ys-green-ink)]">{gpsStatus}</p>}

      {/* State filter buttons */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-[16px] border border-[var(--border)] bg-[var(--surface-2)] p-1.5 w-fit max-w-full">
        {(['ALL', 'WB', 'AS'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStateFilter(st)}
            className={`min-h-[40px] rounded-[12px] border px-4 py-1.5 text-xs font-semibold transition cursor-pointer ${
              stateFilter === st
                ? 'border-[var(--ghost)] bg-[var(--ghost-dim)] text-[var(--ghost)]'
                : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            {st === 'ALL' ? t.offices.allStates : st === 'WB' ? t.stateSelect.wb : t.stateSelect.as}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12 items-start">
        {/* Leaflet OpenStreetMap container or offline placeholder */}
        <div className="lg:col-span-6">
          {lowBandwidth || (typeof navigator !== 'undefined' && !navigator.onLine) ? (
            <EmptyState
              illustration="office"
              title={t.results.offlineMapCaption}
              description="Map tiles paused in offline / low-bandwidth mode. Use the office addresses & call buttons beside."
            />
          ) : (
            <div
              ref={mapRef}
              className="h-80 lg:h-[460px] w-full rounded-[20px] border border-[var(--border)] z-10 overflow-hidden"
            />
          )}
        </div>

        {/* Offices List */}
        <div className="lg:col-span-6 space-y-3">
          {filteredOffices.length === 0 ? (
            <EmptyState illustration="office" title={t.offices.title} />
          ) : (
            filteredOffices.map(({ office, distanceKm }) => (
              <div
                key={office.id}
                className="rounded-[18px] border border-[var(--border)] bg-[var(--surface-2)] p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[var(--text-muted)]">
                      {office.state} · {office.district} · {office.type.replace(/_/g, ' ')}
                    </div>
                    <h2 className="mt-0.5 font-serif text-lg font-semibold text-[var(--text)] leading-snug">
                      {officeTitle(office)}
                    </h2>
                  </div>
                  {distanceKm !== null && (
                    <span className="text-xs font-bold text-[var(--ghost)] tabular-nums whitespace-nowrap shrink-0">
                      {distanceKm.toFixed(1)} {t.offices.distanceAway}
                    </span>
                  )}
                </div>

                <div className="space-y-1.5 text-xs sm:text-sm text-[var(--text-muted)]">
                  <p className="flex items-start gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-[var(--ghost)] mt-0.5" />
                    <span>{office.address}</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0 text-[var(--ghost)]" />
                    <span>{office.timings}</span>
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {office.phone && (
                    <a
                      href={`tel:${office.phone}`}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[14px] border border-[var(--ghost)] bg-[var(--ghost)] px-4 py-2 text-xs font-semibold text-[var(--on-ghost)] transition hover:bg-[var(--ghost-strong)] hover:border-[var(--ghost-strong)] focus-visible:shadow-[var(--focus-halo)]"
                    >
                      <Phone className="h-4 w-4 shrink-0" />
                      <span>{t.offices.callBtn}</span>
                    </a>
                  )}
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${office.lat}&mlon=${office.lng}#map=15/${office.lat}/${office.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[14px] border border-[var(--ghost)] bg-transparent px-4 py-2 text-xs font-semibold text-[var(--ghost)] transition hover:bg-[var(--ghost-dim)] focus-visible:shadow-[var(--focus-halo)]"
                  >
                    <ExternalLink className="h-4 w-4 shrink-0" />
                    <span>{t.offices.mapBtn}</span>
                  </a>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
