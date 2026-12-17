import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair, MapPinned, Pentagon, RefreshCw, ShieldCheck, Trash2,
} from 'lucide-react';
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, Field, PatientPicker, SkeletonBlock, Switch, ViewHeader, inputClass,
} from './components/ui.jsx';
import { formatDate } from './lib/format.js';

const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const STATUS_META = {
  inside: { text: 'อยู่ในพื้นที่ปลอดภัย', tone: 'green' },
  outside: { text: 'ออกนอกพื้นที่ปลอดภัย', tone: 'red' },
  no_geofence: { text: 'ยังไม่ได้ตั้งพื้นที่แจ้งเตือน', tone: 'amber' },
  unknown: { text: 'รอข้อมูลตำแหน่งแรกจากอุปกรณ์', tone: 'slate' },
};

function pulseIcon() {
  return L.divIcon({
    className: 'gx-pulse-marker',
    html: '<span class="gx-pulse-dot"></span><span class="gx-pulse-ring"></span>',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

function haversineM(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function formatDistance(metres) {
  return metres >= 1000 ? `${(metres / 1000).toFixed(2)} กม.` : `${Math.round(metres)} ม.`;
}

function textNode(text) {
  const el = document.createElement('span');
  el.textContent = String(text ?? '');
  return el;
}

function TrackMap({ points, lastPoint, geofences, drawing, drawPoints, onMapClick }) {
  const mapRef = useRef(null);
  const containerRef = useRef(null);
  const layerRef = useRef(null);
  const drawLayerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    mapRef.current = L.map(containerRef.current, { scrollWheelZoom: true });
    L.tileLayer(TILE_URL, { attribution: TILE_ATTR, maxZoom: 19 }).addTo(mapRef.current);
    layerRef.current = L.layerGroup().addTo(mapRef.current);
    drawLayerRef.current = L.layerGroup().addTo(mapRef.current);
    return () => {
      mapRef.current.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !drawing) return undefined;
    map.getContainer().classList.add('gx-drawing');
    const handler = (e) => onMapClick([
      Number(e.latlng.lat.toFixed(6)),
      Number(e.latlng.lng.toFixed(6)),
    ]);
    map.on('click', handler);
    return () => {
      map.off('click', handler);
      map.getContainer().classList.remove('gx-drawing');
    };
  }, [drawing, onMapClick]);

  useEffect(() => {
    const layers = drawLayerRef.current;
    if (!layers) return;
    layers.clearLayers();
    if (!drawPoints || drawPoints.length === 0) return;
    drawPoints.forEach((c) => L.circleMarker(c, {
      radius: 4, color: '#b45309', weight: 2, fillColor: '#fbbf24', fillOpacity: 1,
    }).addTo(layers));
    if (drawPoints.length >= 2) {
      L.polyline(drawPoints.concat(drawPoints.length >= 3 ? [drawPoints[0]] : []), {
        color: '#b45309', weight: 2, dashArray: '6 6',
      }).addTo(layers);
    }
    if (drawPoints.length >= 3) {
      L.polygon(drawPoints, { color: '#b45309', weight: 2, fillColor: '#f59e0b', fillOpacity: 0.08, dashArray: '6 6' }).addTo(layers);
    }
  }, [drawPoints]);

  const dataKey = useMemo(() => JSON.stringify({
    p: points,
    g: geofences.map((g) => g.id),
    lp: lastPoint && lastPoint.recorded_at,
  }), [points, geofences, lastPoint]);

  useEffect(() => {
    const map = mapRef.current;
    const layers = layerRef.current;
    if (!map || !layers) return;
    layers.clearLayers();

    const bounds = [];
    if (points.length >= 2) {
      const coords = points.map((p) => [p.lat, p.lng]);
      L.polyline(coords, { color: '#0f6a6e', weight: 3, opacity: 0.85 }).addTo(layers);
      coords.forEach((c) => bounds.push(c));
      const first = points[0];
      L.circleMarker([first.lat, first.lng], {
        radius: 5, color: '#0f6a6e', weight: 2, fillColor: '#7ecbc6', fillOpacity: 1,
      }).addTo(layers).bindTooltip(textNode(`จุดเริ่มต้น · ${new Date(first.recorded_at).toLocaleTimeString('th-TH')}`), { direction: 'top' });
    }
    for (const fence of geofences) {
      if (fence.kind === 'circle') {
        const lat = Number(fence.center_lat);
        const lng = Number(fence.center_lng);
        L.circle([lat, lng], {
          radius: Number(fence.radius_m) || 0,
          color: '#0f6a6e',
          weight: 2,
          fillColor: '#0f6a6e',
          fillOpacity: 0.09,
        }).addTo(layers).bindTooltip(textNode(fence.label), { permanent: true, direction: 'top' });
        bounds.push([lat, lng]);
      } else {
        const poly = typeof fence.polygon === 'string' ? JSON.parse(fence.polygon) : fence.polygon;
        if (Array.isArray(poly) && poly.length >= 3) {
          L.polygon(poly, {
            color: '#0f6a6e', weight: 2, fillColor: '#0f6a6e', fillOpacity: 0.09,
          }).addTo(layers).bindTooltip(textNode(fence.label), { permanent: true, direction: 'top' });
          poly.forEach((c) => bounds.push(c));
        }
      }
    }
    if (lastPoint) {
      L.marker([lastPoint.lat, lastPoint.lng], { icon: pulseIcon(), title: 'ตำแหน่งล่าสุด' })
        .addTo(layers)
        .bindPopup(`<b>${lastPoint.lat.toFixed(5)}, ${lastPoint.lng.toFixed(5)}</b><br/>${new Date(lastPoint.recorded_at).toLocaleString('th-TH')}<br/>ความคลาดเคลื่อน ±${lastPoint.acc_m ?? '?'} ม.`);
      bounds.push([lastPoint.lat, lastPoint.lng]);
    }
    if (bounds.length) {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 });
    } else {
      map.setView([13.7367, 100.5231], 13, { animate: false });
    }
  }, [dataKey, geofences, lastPoint, points]);

  return <div ref={containerRef} className="gx-map h-[380px] w-full rounded-xl border border-[var(--border)] sm:h-[440px]" />;
}

export default function TrackView({
  patients,
  patientId: propPatientId,
  onPatientChange,
  viewerUserId,
  authedRequest,
  onNotice,
  onBack,
}) {
  const activePatients = useMemo(() => patients.filter((p) => !p.is_archived), [patients]);
  const [localPatientId, setLocalPatientId] = useState(activePatients[0]?.id || '');
  const patientId = propPatientId || localPatientId;
  const setPatientId = onPatientChange || setLocalPatientId;

  const [hours, setHours] = useState(24);
  const [track, setTrack] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const current = activePatients.find((p) => p.id === patientId);
  const canManage = Boolean(current) && current.owner_id === viewerUserId;

  useEffect(() => {
    if (!activePatients.length) return;
    if (patientId && activePatients.some((p) => p.id === patientId)) return;
    setPatientId(activePatients[0].id);
  }, [patientId, activePatients, setPatientId]);

  // Circle geofence form
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ label: '', address: '', center_lat: '', center_lng: '', radius_m: 150 });
  const [savingFence, setSavingFence] = useState(false);

  // Polygon drawing
  const [drawing, setDrawing] = useState(false);
  const [drawPoints, setDrawPoints] = useState([]);
  const [polyLabel, setPolyLabel] = useState('');

  const addDrawnPoint = useCallback((point) => {
    setDrawPoints((prev) => (prev.length >= 64 ? prev : [...prev, point]));
  }, []);

  function exitDrawing() {
    setDrawing(false);
    setDrawPoints([]);
    setPolyLabel('');
  }

  const loadTrack = useCallback(async (quiet = false) => {
    if (!patientId) return;
    if (quiet) setRefreshing(true); else setLoading(true);
    try {
      const result = await authedRequest('track', { query: { patient_id: patientId, hours }, retries: 1 });
      setTrack(result);
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'โหลดข้อมูลตำแหน่งไม่สำเร็จ' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authedRequest, patientId, hours, onNotice]);

  useEffect(() => {
    setTrack(null);
    loadTrack();
  }, [loadTrack]);

  useEffect(() => {
    if (!patientId) return undefined;
    const tick = () => { if (document.visibilityState === 'visible') loadTrack(true); };
    const timer = setInterval(tick, 120000);
    const onVisible = () => { if (document.visibilityState === 'visible') loadTrack(true); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadTrack, patientId]);

  async function savePolygon() {
    if (drawPoints.length < 3 || !polyLabel.trim()) return;
    setSavingFence(true);
    try {
      await authedRequest('geofences', {
        method: 'POST',
        body: {
          patient_id: patientId,
          label: polyLabel.trim(),
          kind: 'polygon',
          polygon: drawPoints,
          notify_all: true,
        },
      });
      exitDrawing();
      onNotice({ kind: 'success', text: 'บันทึกพื้นที่แจ้งเตือนแล้ว' });
      loadTrack(true);
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'บันทึกพื้นที่ไม่สำเร็จ' });
    } finally {
      setSavingFence(false);
    }
  }

  function useLastKnown() {
    if (track?.last_point) {
      setForm((f) => ({
        ...f,
        center_lat: String(track.last_point.lat).slice(0, 12),
        center_lng: String(track.last_point.lng).slice(0, 12),
      }));
    } else {
      onNotice({ kind: 'error', text: 'ยังไม่มีพิกัดจากอุปกรณ์ กรุณากรอกพิกัดหรือรอกำไลส่งข้อมูล' });
    }
  }

  async function createFence(e) {
    e.preventDefault();
    setSavingFence(true);
    try {
      await authedRequest('geofences', {
        method: 'POST',
        body: {
          patient_id: patientId,
          label: form.label,
          address: form.address,
          kind: 'circle',
          center_lat: Number(form.center_lat),
          center_lng: Number(form.center_lng),
          radius_m: Number(form.radius_m),
          notify_all: true,
        },
      });
      setFormOpen(false);
      setForm({ label: '', address: '', center_lat: '', center_lng: '', radius_m: 150 });
      onNotice({ kind: 'success', text: 'เพิ่มพื้นที่ปลอดภัยเรียบร้อยแล้ว' });
      loadTrack(true);
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'บันทึกพื้นที่ไม่สำเร็จ' });
    } finally {
      setSavingFence(false);
    }
  }

  async function patchFence(id, patch) {
    setBusy(id);
    try {
      await authedRequest('geofences', { method: 'PATCH', query: { id }, body: patch });
      loadTrack(true);
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'แก้ไขพื้นที่ไม่สำเร็จ' });
    } finally {
      setBusy('');
    }
  }

  async function confirmDeleteFence() {
    if (!deleteTarget) return;
    setBusy(deleteTarget.id);
    try {
      await authedRequest('geofences', { method: 'DELETE', query: { id: deleteTarget.id } });
      setDeleteTarget(null);
      onNotice({ kind: 'success', text: 'ปิดใช้งานพื้นที่ปลอดภัยนี้แล้ว' });
      loadTrack(true);
    } catch (e) {
      onNotice({ kind: 'error', text: e.message || 'ปิดใช้งานพื้นที่ไม่สำเร็จ' });
    } finally {
      setBusy('');
    }
  }

  const points = useMemo(() => track?.points || [], [track]);
  const geofences = useMemo(() => track?.geofences || [], [track]);
  const lastPoint = track?.last_point || null;

  const routeMeters = useMemo(() => {
    let total = 0;
    for (let i = 1; i < points.length; i += 1) {
      total += haversineM(points[i - 1].lat, points[i - 1].lng, points[i].lat, points[i].lng);
    }
    return total;
  }, [points]);

  if (activePatients.length === 0) {
    return (
      <div className="space-y-5">
        <ViewHeader title="ตำแหน่งและพื้นที่ปลอดภัย" subtitle="ดูพิกัดล่าสุดและตั้งค่าพื้นที่แจ้งเตือน" onBack={onBack} />
        <EmptyState
          icon={MapPinned}
          title="ยังไม่มีรายชื่อผู้ป่วย"
          text="เพิ่มผู้ป่วยในหน้า “ผู้ป่วยและทีม” ก่อน แล้วหน้านี้จะพร้อมแสดงแผนที่และพื้นที่ปลอดภัย"
        />
      </div>
    );
  }

  const statusMeta = STATUS_META[track?.status] || STATUS_META.unknown;

  return (
    <div className="space-y-5">
      <ViewHeader
        title="ตำแหน่งและพื้นที่ปลอดภัย"
        subtitle="ดูตำแหน่งล่าสุดจากกำไลข้อมือ และตั้งค่าพื้นที่แจ้งเตือนเมื่อออกนอกบริเวณ"
        onBack={onBack}
      >
        <PatientPicker patients={patients} value={patientId} onChange={setPatientId} />
        <select
          value={hours}
          onChange={(e) => setHours(Number(e.target.value))}
          aria-label="ช่วงเวลาย้อนหลัง"
          className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 text-sm font-semibold text-[var(--text)]"
        >
          <option value={1}>ย้อนหลัง 1 ชม.</option>
          <option value={6}>ย้อนหลัง 6 ชม.</option>
          <option value={24}>ย้อนหลัง 24 ชม.</option>
          <option value={72}>ย้อนหลัง 3 วัน</option>
          <option value={168}>ย้อนหลัง 7 วัน</option>
        </select>
        <Button variant="secondary" onClick={() => loadTrack(true)} loading={refreshing}>
          {!refreshing && <RefreshCw size={15} aria-hidden="true" />}
          รีเฟรช
        </Button>
      </ViewHeader>

      <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr] xl:items-start">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={statusMeta.tone}>{statusMeta.text}</Badge>
              {track?.latest_exit && (
                <span className="text-xs text-[var(--muted)]">
                  ออกนอกเขตล่าสุด: {formatDate(track.latest_exit.occurred_at)}
                </span>
              )}
            </div>
            <div className="text-xs text-[var(--muted)]">
              {points.length >= 2 ? `ระยะทาง ~${formatDistance(routeMeters)} · ` : ''}
              {lastPoint
                ? `อัปเดต ${formatDate(lastPoint.recorded_at)} (±${lastPoint.acc_m ?? '?'} ม.)`
                : `ยังไม่มีพิกัดใน ${track?.window_hours || hours} ชม. ล่าสุด`}
            </div>
          </div>

          <div className="mt-3.5">
            {loading ? (
              <SkeletonBlock className="h-[380px] rounded-xl sm:h-[440px]" />
            ) : (
              <>
                <TrackMap
                  points={points}
                  lastPoint={lastPoint}
                  geofences={geofences.filter((g) => g.is_active)}
                  drawing={drawing}
                  drawPoints={drawPoints}
                  onMapClick={addDrawnPoint}
                />

                {drawing && (
                  <div className="mt-3.5 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--warning-border)] bg-[var(--warning-bg)] p-3.5">
                    <span className="text-sm font-bold text-[var(--warning)]">
                      กำลังวาดขอบเขต ({drawPoints.length} จุด — แตะบนแผนที่อย่างน้อย 3 จุด)
                    </span>
                    <div className="flex w-full flex-wrap items-center gap-2">
                      <input
                        aria-label="ชื่อพื้นที่ปลอดภัย"
                        placeholder="ตั้งชื่อพื้นที่ เช่น บ้าน, หมู่บ้าน"
                        value={polyLabel}
                        onChange={(e) => setPolyLabel(e.target.value)}
                        className={`${inputClass} min-w-[180px] flex-1`}
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={drawPoints.length < 3 || !polyLabel.trim()}
                        loading={savingFence}
                        onClick={savePolygon}
                      >
                        บันทึกพื้นที่ ({drawPoints.length} จุด)
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={drawPoints.length === 0}
                        onClick={() => setDrawPoints((p) => p.slice(0, -1))}
                      >
                        ลบจุดล่าสุด
                      </Button>
                      <Button variant="ghost" size="sm" onClick={exitDrawing}>
                        ยกเลิก
                      </Button>
                    </div>
                  </div>
                )}

                <p className="mt-2.5 text-xs text-[var(--muted)]">
                  แผนที่อัปเดตอัตโนมัติทุก 2 นาที · ข้อมูลแผนที่จาก OpenStreetMap
                </p>
              </>
            )}
          </div>
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--text)]">
              <ShieldCheck size={19} className="text-[var(--accent)]" aria-hidden="true" />
              ตั้งค่าพื้นที่แจ้งเตือน
            </h2>
            <Badge tone="teal">{geofences.filter((g) => g.is_active).length} แห่ง</Badge>
          </div>

          {!canManage && (
            <p className="mt-3 rounded-xl bg-[var(--warning-bg)] p-3 text-sm text-[var(--warning)]">
              คุณอยู่ในสิทธิ์ผู้ดูแลร่วม — ดูพื้นที่ปลอดภัยได้เท่านั้น เฉพาะผู้ดูแลหลักที่เพิ่มหรือแก้ไขได้
            </p>
          )}

          {canManage && !formOpen && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  exitDrawing();
                  setFormOpen(true);
                }}
              >
                <Crosshair size={15} aria-hidden="true" /> เพิ่มพื้นที่วงกลม
              </Button>
              <Button
                variant={drawing ? 'danger' : 'secondary'}
                size="sm"
                onClick={() => {
                  if (drawing) exitDrawing();
                  else { setFormOpen(false); setDrawing(true); }
                }}
              >
                <Pentagon size={15} aria-hidden="true" /> {drawing ? 'หยุดวาดขอบเขต' : 'วาดขอบเขตบนแผนที่'}
              </Button>
            </div>
          )}

          {formOpen && (
            <form onSubmit={createFence} className="mt-4 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)]/50 p-4">
              <Field label="ชื่อพื้นที่ปลอดภัย">
                <input
                  required
                  placeholder="เช่น บ้านคุณพ่อ, ศูนย์ดูแล"
                  value={form.label}
                  onChange={(e) => setForm({ ...form, label: e.target.value })}
                  className={inputClass}
                />
              </Field>
              <Field label="ที่อยู่หรือจุดสังเกต (ไม่บังคับ)">
                <input
                  placeholder="เช่น ซอยสุขุมวิท 12"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className={inputClass}
                />
              </Field>

              <Button type="button" variant="tonal" size="sm" onClick={useLastKnown}>
                ใช้พิกัดล่าสุดของกำไล
              </Button>

              <div className="grid grid-cols-2 gap-2.5">
                <Field label="ละติจูด (Lat)">
                  <input
                    required
                    placeholder="13.7367"
                    value={form.center_lat}
                    onChange={(e) => setForm({ ...form, center_lat: e.target.value })}
                    className={inputClass}
                  />
                </Field>
                <Field label="ลองจิจูด (Lng)">
                  <input
                    required
                    placeholder="100.5231"
                    value={form.center_lng}
                    onChange={(e) => setForm({ ...form, center_lng: e.target.value })}
                    className={inputClass}
                  />
                </Field>
              </div>

              <Field label={`รัศมีปลอดภัย: ${form.radius_m} เมตร`}>
                <input
                  type="range"
                  min={20}
                  max={3000}
                  step={10}
                  value={form.radius_m}
                  onChange={(e) => setForm({ ...form, radius_m: Number(e.target.value) })}
                  className="ui-range h-2.5 w-full cursor-pointer appearance-none rounded-full bg-[var(--border)]"
                  style={{ accentColor: 'var(--accent)' }}
                />
              </Field>

              <div className="flex gap-2 pt-1">
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={savingFence}
                  disabled={!form.label || !form.center_lat || !form.center_lng}
                >
                  บันทึกพื้นที่
                </Button>
                <Button type="button" variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
                  ยกเลิก
                </Button>
              </div>
            </form>
          )}

          <div className="mt-4 space-y-2.5">
            {geofences.length === 0 && !formOpen ? (
              <p className="rounded-xl border border-dashed border-[var(--border)] p-4 text-sm text-[var(--muted)]">
                ยังไม่มีพื้นที่ปลอดภัย — กด “เพิ่มพื้นที่วงกลม” หรือ “วาดขอบเขตบนแผนที่” เพื่อเริ่มต้น
              </p>
            ) : (
              geofences.map((f) => (
                <div
                  key={f.id}
                  className={`rounded-xl border p-3.5 ${
                    f.is_active ? 'border-[var(--border)] bg-[var(--bg-surface)]' : 'border-dashed border-[var(--border)] opacity-65'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[15px] font-bold text-[var(--text)]">{f.label}</div>
                      <div className="mt-0.5 text-xs text-[var(--muted)]">
                        {f.kind === 'circle' ? `วงกลม · รัศมี ${f.radius_m} เมตร` : 'พื้นที่หลายเหลี่ยม'}
                        {f.address ? ` · ${f.address}` : ''}
                      </div>
                    </div>
                    {canManage && (
                      <button
                        type="button"
                        aria-label={`ปิดใช้งาน ${f.label}`}
                        onClick={() => setDeleteTarget(f)}
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--border)] text-[var(--muted)] hover:border-[var(--negative-border)] hover:bg-[var(--negative-bg)] hover:text-[var(--negative)]"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                  {canManage && (
                    <div className="mt-2.5">
                      <Switch
                        checked={f.is_active}
                        disabled={busy === f.id}
                        label={f.is_active ? 'เปิดใช้งานการแจ้งเตือน' : 'ปิดใช้งานอยู่'}
                        onChange={(checked) => patchFence(f.id, { is_active: checked })}
                      />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="ปิดใช้งานพื้นที่ปลอดภัยนี้?"
        message={`ต้องการปิดใช้งานพื้นที่ “${deleteTarget?.label || ''}” หรือไม่ ระบบจะหยุดแจ้งเตือนสำหรับบริเวณนี้`}
        confirmLabel="ปิดใช้งานพื้นที่"
        tone="danger"
        loading={Boolean(deleteTarget && busy === deleteTarget.id)}
        onConfirm={confirmDeleteFence}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
