import { MapContainer, TileLayer, Marker, Popup, useMapEvents, Circle, Polyline } from 'react-leaflet';
import L from 'leaflet';
import { Navigation } from 'lucide-react';
import { Location, Priority } from '../types';
import { calculateSafeRoutePath, isValidLocation } from '../utils/civicLogic';
import React, { useEffect, useMemo } from 'react';

const createIcon = (color: string, isEmergency: boolean = false) => {
  return L.divIcon({
    className: 'custom-div-icon',
    html: `<div style="
      position: relative;
      width: 14px;
      height: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
    ">
      ${isEmergency ? `<span style="
        position: absolute;
        inset: -5px;
        border-radius: 9999px;
        background: ${color};
        opacity: 0.35;
        animation: map-pulse 1.8s cubic-bezier(0.16, 1, 0.3, 1) infinite;
      "></span>` : ''}
      <span style="
        position: relative;
        background-color: ${color};
        width: 12px;
        height: 12px;
        border-radius: 9999px;
        border: 2px solid #080D16;
        box-shadow: 0 0 0 1.5px ${color}80, 0 0 12px ${color}99;
      "></span>
    </div>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
};

const defaultIcon = createIcon('#35B6E8');

interface MapComponentProps {
  center: Location;
  reports?: any[];
  onMapClick?: (lat: number, lng: number) => void;
  height?: string;
  zoom?: number;
  showRoute?: boolean;
  destinationName?: string;
  destinationCoord?: Location;
}

function MapEvents({ onClick }: { onClick?: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      if (onClick) {
        onClick(e.latlng.lat, e.latlng.lng);
      }
    },
  });
  return null;
}

function ChangeView({ lat, lng, zoom }: { lat: number; lng: number; zoom: number }) {
  const map = useMapEvents({});
  useEffect(() => {
    map.setView([lat, lng], zoom);
  }, [lat, lng, zoom, map]);
  return null;
}

export default function MapComponent({
  center,
  reports = [],
  onMapClick,
  height = '400px',
  zoom = 15,
  showRoute = false,
  destinationName,
  destinationCoord,
}: MapComponentProps) {
  const safeCenter = isValidLocation(center) ? center : { lat: 12.9716, lng: 77.5946 };

  const routeState = useMemo(() => {
    if (!showRoute) return { points: [] as [number, number][], color: '#35B6E8', health: 'Safe', statusText: '', risk: 0 };
    return calculateSafeRoutePath(safeCenter, destinationCoord, reports);
  }, [showRoute, safeCenter.lat, safeCenter.lng, reports, destinationCoord?.lat, destinationCoord?.lng]);

  return (
    <div
      className="rg-dark-map rounded-xl overflow-hidden border border-slate-400/18 bg-[#080D16] relative z-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]"
      style={{ height }}
    >
      <MapContainer
        center={[safeCenter.lat, safeCenter.lng]}
        zoom={zoom}
        style={{ width: '100%', height: '100%' }}
        zoomControl={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        <ChangeView lat={safeCenter.lat} lng={safeCenter.lng} zoom={zoom} />
        <MapEvents onClick={onMapClick} />

        <Marker position={[safeCenter.lat, safeCenter.lng]} icon={defaultIcon}>
          <Popup>
            <div className="p-1 min-w-[150px] text-[#F1F5F9]">
              <div className="text-xs font-semibold text-[#35B6E8]">Current GPS Position</div>
              <div className="text-[11px] font-mono text-[#94A3B8] mt-0.5 tabular-nums">
                {safeCenter.lat.toFixed(4)}, {safeCenter.lng.toFixed(4)}
              </div>
            </div>
          </Popup>
        </Marker>

        {showRoute && routeState.points.length > 0 && (
          <>
            <Polyline
              positions={routeState.points}
              color={routeState.color}
              weight={11}
              opacity={0.18}
            />
            <Polyline
              positions={routeState.points}
              color={routeState.color}
              weight={4.5}
              opacity={0.92}
              dashArray="8, 12"
              className="route-animation"
            />
            <Marker position={routeState.points[routeState.points.length - 1]} icon={createIcon(routeState.color)}>
              <Popup>
                <div className="p-1 min-w-[180px] text-[#F1F5F9] font-sans">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#35B6E8] mb-1">
                    <Navigation className="w-3 h-3" />
                    <span>Safe Route Active</span>
                  </div>
                  <div className="text-sm font-semibold truncate">{destinationName || 'Selected Destination'}</div>
                  <div className="mt-1.5 text-xs text-[#94A3B8] leading-snug">{routeState.statusText}</div>
                  <div className="mt-2.5 pt-2 border-t border-slate-400/15 flex justify-between items-center text-[11px]">
                    <span className="font-semibold" style={{ color: routeState.color }}>{routeState.health}</span>
                    <span className="font-mono text-[#94A3B8] tabular-nums">Risk {routeState.risk.toFixed(1)}</span>
                  </div>
                </div>
              </Popup>
            </Marker>
          </>
        )}

        {reports
          .filter((report) => isValidLocation(report?.location))
          .map((report) => {
            let color = '#35B6E8';
            const priority = report.priority || Priority.LOW;
            let radius = 50;

            if (priority === Priority.EMERGENCY) {
              color = '#F06464';
              radius = 150;
            } else if (priority === Priority.HIGH) {
              color = '#F2B84B';
              radius = 100;
            } else if (priority === Priority.MEDIUM) {
              color = '#35B6E8';
              radius = 60;
            } else {
              color = '#94A3B8';
              radius = 35;
            }

            return (
              <React.Fragment key={report.id}>
                <Circle
                  center={[report.location.lat, report.location.lng]}
                  radius={radius}
                  pathOptions={{
                    fillColor: color,
                    color: color,
                    weight: 1,
                    fillOpacity: 0.12,
                    dashArray: '3, 6',
                  }}
                />
                <Marker
                  position={[report.location.lat, report.location.lng]}
                  icon={createIcon(color, priority === Priority.EMERGENCY)}
                >
                  <Popup>
                    <div className="p-1 min-w-[190px] max-w-[230px] text-[#F1F5F9] font-sans">
                      <div className="font-semibold text-xs text-[#F1F5F9] leading-snug">
                        {report.type}
                      </div>
                      <div className="text-[11px] text-[#94A3B8] font-mono mt-1 flex items-center gap-1.5 tabular-nums">
                        <span>#{String(report.id).slice(0, 8)}</span>
                        <span>·</span>
                        <span className="font-semibold" style={{ color }}>{priority}</span>
                      </div>
                      {report.locationName && (
                        <div className="text-[11px] text-[#94A3B8] mt-1 truncate">
                          {report.locationName}
                        </div>
                      )}
                      {report.imageUrl && (
                        <img
                          src={report.imageUrl}
                          referrerPolicy="no-referrer"
                          className="mt-2.5 w-full h-24 object-cover rounded-lg border border-slate-400/20"
                          alt={report.type || 'Reported hazard'}
                        />
                      )}
                    </div>
                  </Popup>
                </Marker>
              </React.Fragment>
            );
          })}
      </MapContainer>

      {showRoute && routeState.points.length > 0 && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] max-w-[280px] px-3.5 py-2.5 rounded-xl bg-[#080D16]/88 backdrop-blur-md border border-slate-400/20 shadow-lg">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold" style={{ color: routeState.color }}>
              {routeState.health}
            </span>
            <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">
              Risk {routeState.risk.toFixed(1)}
            </span>
          </div>
          <p className="text-[11px] text-[#94A3B8] mt-0.5 leading-snug">
            {routeState.statusText}
          </p>
        </div>
      )}

      <style>{`
        .rg-dark-map .leaflet-tile-pane {
          filter: invert(100%) hue-rotate(190deg) brightness(86%) contrast(94%) saturate(65%);
        }
        @keyframes map-pulse {
          0% { transform: scale(0.95); opacity: 0.45; }
          60% { transform: scale(1.9); opacity: 0; }
          100% { transform: scale(1.9); opacity: 0; }
        }
        .route-animation {
          animation: dash 12s linear infinite;
        }
        @keyframes dash {
          to {
            stroke-dashoffset: -120;
          }
        }
      `}</style>
    </div>
  );
}
