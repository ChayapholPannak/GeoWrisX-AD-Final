import { useMemo, useState } from 'react';
import {
  AlertTriangle, BellRing, CheckCircle2, Info, RotateCcw, ShieldAlert, VolumeX,
} from 'lucide-react';
import { Badge, Button, Card, EmptyState, PatientPicker, ViewHeader } from '../components/ui.jsx';
import { formatDate } from '../lib/format.js';

const FILTERS = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'unacked', label: 'ยังไม่รับทราบ' },
  { value: 'critical', label: 'เร่งด่วน' },
  { value: 'warning', label: 'เตือน' },
];

const TYPE_LABEL = {
  GEOFENCE_EXIT: 'ออกนอกพื้นที่ปลอดภัย',
  TAMPER: 'ถอดสายรัดข้อมือ',
  LOW_BATTERY: 'แบตเตอรี่ต่ำ',
  BLE_DISCONNECTED: 'กำไลขาดการเชื่อมต่อ',
  PILL_NOT_TAKEN: 'ไม่ได้รับประทานยาตามเวลา',
  ROUTINE_MISSED: 'ไม่ได้ทำกิจวัตรตามเวลา',
  SUNDOWNING_FLAG: 'พบแนวโน้มกระสับกระส่ายช่วงเย็น',
  OTHER: 'เหตุการณ์อื่นๆ',
};

function severityIcon(severity) {
  if (severity === 'critical') return ShieldAlert;
  if (severity === 'warning') return AlertTriangle;
  return Info;
}

export default function AlertsView({
  patients, patientId, onPatientChange, alerts = [], onAck, acknowledgingId = '', onBack,
}) {
  const [filter, setFilter] = useState('all');
  const names = useMemo(() => new Map((patients || []).map((p) => [p.id, p.display_name])), [patients]);

  const patientAlerts = useMemo(
    () => (patientId ? alerts.filter((a) => a.patient_id === patientId) : alerts),
    [alerts, patientId],
  );

  const scoped = useMemo(() => {
    if (filter === 'all') return patientAlerts;
    if (filter === 'unacked') return patientAlerts.filter((a) => !a.acknowledged_at);
    return patientAlerts.filter((a) => a.severity === filter);
  }, [patientAlerts, filter]);

  const counts = useMemo(() => ({
    critical: patientAlerts.filter((a) => a.severity === 'critical' && !a.acknowledged_at).length,
    warning: patientAlerts.filter((a) => a.severity === 'warning' && !a.acknowledged_at).length,
    unacked: patientAlerts.filter((a) => !a.acknowledged_at).length,
  }), [patientAlerts]);

  return (
    <div className="space-y-5">
      <ViewHeader
        title="ศูนย์การแจ้งเตือน"
        subtitle="ติดตามเหตุการณ์สำคัญทั้งหมด และกดรับทราบเมื่อตรวจสอบแล้ว"
        onBack={onBack}
      >
        <PatientPicker patients={patients} value={patientId} onChange={onPatientChange} />
      </ViewHeader>

      <div className="grid grid-cols-2 gap-3 sm:max-w-lg">
        <Card className={counts.critical > 0 ? 'border-[var(--negative-border)] bg-[var(--negative-bg)]' : ''}>
          <div className="text-sm font-medium text-[var(--muted)]">เร่งด่วน · ยังไม่รับทราบ</div>
          <div className="mt-1 text-3xl font-bold tabular-nums text-[var(--negative)]">{counts.critical}</div>
        </Card>
        <Card className={counts.warning > 0 ? 'border-[var(--warning-border)] bg-[var(--warning-bg)]' : ''}>
          <div className="text-sm font-medium text-[var(--muted)]">เตือน · ยังไม่รับทราบ</div>
          <div className="mt-1 text-3xl font-bold tabular-nums text-[var(--warning)]">{counts.warning}</div>
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="ตัวกรองการแจ้งเตือน">
        {FILTERS.map((item) => {
          const active = filter === item.value;
          return (
            <button
              key={item.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item.value)}
              className={`min-h-11 rounded-full border px-4 text-[15px] font-semibold transition ${
                active
                  ? 'border-transparent bg-[var(--accent)] text-[var(--on-accent)]'
                  : 'border-[var(--border)] bg-[var(--bg-surface)] text-[var(--muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]'
              }`}
            >
              {item.label}
              {item.value === 'unacked' && counts.unacked > 0 ? ` (${counts.unacked})` : ''}
            </button>
          );
        })}
      </div>

      <div className="space-y-2.5">
        {scoped.length === 0 ? (
          <EmptyState
            icon={BellRing}
            title="ไม่มีการแจ้งเตือนในหมวดนี้"
            text="เหตุการณ์ใหม่จากกำไลข้อมือและกล่องยาจะแสดงที่นี่ทันที"
          />
        ) : (
          scoped.map((alert) => {
            const Icon = severityIcon(alert.severity);
            const acknowledged = Boolean(alert.acknowledged_at);
            const tone = alert.severity === 'critical' ? 'red' : alert.severity === 'warning' ? 'amber' : 'slate';
            const badgeText = alert.severity === 'critical' ? 'เร่งด่วน' : alert.severity === 'warning' ? 'เตือน' : 'ข้อมูล';

            return (
              <Card
                key={alert.id}
                className={acknowledged ? 'opacity-80 bg-[var(--bg-subtle)]/50' : ''}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <span
                      className={`mt-0.5 grid h-11 w-11 shrink-0 place-items-center rounded-xl ${
                        alert.severity === 'critical'
                          ? 'bg-[var(--negative-bg)] text-[var(--negative)]'
                          : alert.severity === 'warning'
                            ? 'bg-[var(--warning-bg)] text-[var(--warning)]'
                            : 'bg-[var(--bg-subtle)] text-[var(--muted)]'
                      }`}
                    >
                      <Icon size={20} aria-hidden="true" />
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-[var(--text)]">
                          {TYPE_LABEL[alert.alert_type] || alert.alert_type}
                        </span>
                        <Badge tone={tone}>{badgeText}</Badge>
                        {names.get(alert.patient_id) && (
                          <span className="text-sm text-[var(--muted)]">· {names.get(alert.patient_id)}</span>
                        )}
                      </div>
                      <p className="mt-1 text-[15px] leading-6 text-[var(--text)]">{alert.message}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
                        <span>{formatDate(alert.occurred_at)}</span>
                        {alert.severity === 'critical' ? (
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--negative)]">
                            <BellRing size={13} aria-hidden="true" /> แจ้งเตือนระดับสูงสุด
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <VolumeX size={13} aria-hidden="true" /> ปรับลดเสียงตามช่วงเวลาได้
                          </span>
                        )}
                        {acknowledged && (
                          <span className="inline-flex items-center gap-1 font-semibold text-[var(--positive)]">
                            <CheckCircle2 size={13} aria-hidden="true" /> รับทราบแล้ว
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {onAck && (
                    <div className="shrink-0">
                      {!acknowledged ? (
                        <Button
                          variant="primary"
                          size="sm"
                          loading={acknowledgingId === alert.id}
                          onClick={() => onAck(alert.id, true)}
                          className="w-full sm:w-auto"
                        >
                          <CheckCircle2 size={15} aria-hidden="true" /> รับทราบ
                        </Button>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={acknowledgingId === alert.id}
                          onClick={() => onAck(alert.id, false)}
                          className="w-full sm:w-auto"
                        >
                          <RotateCcw size={14} aria-hidden="true" /> ยกเลิกการรับทราบ
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
