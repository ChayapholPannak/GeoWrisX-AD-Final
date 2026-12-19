import { useMemo, useState } from 'react';
import {
  Archive, Battery, Clock3, Copy, Download, FileText, HeartPulse, KeyRound, Paperclip,
  Pencil, Plus, RefreshCw, RotateCcw, Save, Search, Trash2, UserPlus, Users, Watch,
} from 'lucide-react';
import {
  Badge, Button, Card, ConfirmDialog, EmptyState, Field, Segmented, Sheet, StatusIndicator, inputClass,
} from '../components/ui.jsx';
import { deviceTypeLabel, formatBytes, formatDate, formatShortDate, inviteLink } from '../lib/format.js';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export default function PatientsView({
  patients,
  devices,
  files,
  viewerId,
  showFiles = true,
  authedRequest,
  requireToken,
  apiUpload,
  apiDownload,
  onReload,
  onNotice,
  onSelectPatient,
  onGoto,
}) {
  const [scope, setScope] = useState('active');
  const [search, setSearch] = useState('');

  // Create patient sheet
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRel, setNewRel] = useState('');
  const [newDob, setNewDob] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit patient sheet
  const [editingPatient, setEditingPatient] = useState(null);
  const [draft, setDraft] = useState({ display_name: '', relationship: '', date_of_birth: '' });
  const [savingEdit, setSavingEdit] = useState(false);

  // Archive confirm dialog
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [archiving, setArchiving] = useState(false);

  // Caregiver team sheet
  const [circlePatient, setCirclePatient] = useState(null);
  const [circleData, setCircleData] = useState(null);
  const [circleLoading, setCircleLoading] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviting, setInviting] = useState(false);
  const [freshInvite, setFreshInvite] = useState(null);
  const [busyCircleId, setBusyCircleId] = useState('');
  const [removeMemberTarget, setRemoveMemberTarget] = useState(null);

  // Attachments sheet
  const [filesPatient, setFilesPatient] = useState(null);
  const [uploadingId, setUploadingId] = useState('');
  const [downloadingId, setDownloadingId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [deleteFileTarget, setDeleteFileTarget] = useState(null);

  const activePatients = useMemo(() => patients.filter((p) => !p.is_archived), [patients]);
  const archivedPatients = useMemo(() => patients.filter((p) => Boolean(p.is_archived)), [patients]);
  const visiblePatients = useMemo(() => {
    const base = scope === 'archived' ? archivedPatients : activePatients;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((p) =>
      p.display_name.toLowerCase().includes(q)
      || (p.relationship || '').toLowerCase().includes(q),
    );
  }, [scope, activePatients, archivedPatients, search]);

  const filesByPatient = useMemo(() => {
    const map = new Map();
    for (const file of files || []) {
      if (!map.has(file.patient_id)) map.set(file.patient_id, []);
      map.get(file.patient_id).push(file);
    }
    return map;
  }, [files]);

  const isOwnerOf = (patient) => Boolean(viewerId) && patient.owner_id === viewerId;

  async function handleCreate(e) {
    e.preventDefault();
    setCreating(true);
    try {
      await authedRequest('create-patient', {
        method: 'POST',
        body: {
          display_name: newName,
          relationship: newRel,
          date_of_birth: newDob,
        },
      });
      setNewName('');
      setNewRel('');
      setNewDob('');
      setCreateOpen(false);
      onNotice({ kind: 'success', text: 'เพิ่มข้อมูลผู้ป่วยเรียบร้อยแล้ว' });
      await onReload();
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'เพิ่มผู้ป่วยไม่สำเร็จ' });
    } finally {
      setCreating(false);
    }
  }

  function openEdit(patient) {
    setEditingPatient(patient);
    setDraft({
      display_name: patient.display_name || '',
      relationship: patient.relationship || '',
      date_of_birth: patient.date_of_birth || '',
    });
  }

  async function handleSaveEdit(e) {
    e.preventDefault();
    if (!editingPatient) return;
    setSavingEdit(true);
    try {
      await authedRequest('update-patient', {
        method: 'PATCH',
        body: { patient_id: editingPatient.id, ...draft },
      });
      setEditingPatient(null);
      onNotice({ kind: 'success', text: 'บันทึกข้อมูลผู้ป่วยแล้ว' });
      await onReload();
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'แก้ไขข้อมูลผู้ป่วยไม่สำเร็จ' });
    } finally {
      setSavingEdit(false);
    }
  }

  async function confirmArchive() {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      const archive = !archiveTarget.is_archived;
      const result = await authedRequest('archive-patient', {
        method: 'POST',
        body: { patient_id: archiveTarget.id, is_archived: archive },
      });
      setArchiveTarget(null);
      onNotice({ kind: 'success', text: result.message });
      await onReload();
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'เปลี่ยนสถานะไม่สำเร็จ' });
    } finally {
      setArchiving(false);
    }
  }

  async function loadCircle(patientId) {
    setCircleLoading(true);
    try {
      const result = await authedRequest('caregivers', { query: { patient_id: patientId } });
      setCircleData({ members: result.members || [], invites: result.invites || [] });
    } catch (err) {
      setCircleData({ error: err.message || 'โหลดรายชื่อทีมผู้ดูแลไม่สำเร็จ' });
    } finally {
      setCircleLoading(false);
    }
  }

  function openCircle(patient) {
    setCirclePatient(patient);
    setCircleData(null);
    setFreshInvite(null);
    setInviteEmail('');
    loadCircle(patient.id);
  }

  async function handleCreateInvite(e) {
    e.preventDefault();
    if (!circlePatient) return;
    setInviting(true);
    try {
      const result = await authedRequest('caregivers', {
        method: 'POST',
        body: { action: 'invite', patient_id: circlePatient.id, email: inviteEmail },
      });
      setFreshInvite({
        patient_id: circlePatient.id,
        token: result.invite.token,
        email: result.invite.email,
      });
      setInviteEmail('');
      onNotice({ kind: 'success', text: 'สร้างลิงก์เชิญแล้ว กดคัดลอกแล้วส่งให้ผู้รับได้เลย' });
      await loadCircle(circlePatient.id);
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'สร้างคำเชิญไม่สำเร็จ' });
    } finally {
      setInviting(false);
    }
  }

  async function handleCopyInvite(token) {
    try {
      await navigator.clipboard.writeText(inviteLink(token));
      onNotice({ kind: 'success', text: 'คัดลอกลิงก์เชิญแล้ว' });
    } catch {
      window.prompt('คัดลอกลิงก์นี้:', inviteLink(token));
    }
  }

  async function handleRevokeInvite(inviteId) {
    if (!circlePatient) return;
    setBusyCircleId(inviteId);
    try {
      await authedRequest('caregivers', { method: 'POST', body: { action: 'revoke', invite_id: inviteId } });
      setFreshInvite(null);
      onNotice({ kind: 'success', text: 'ยกเลิกคำเชิญแล้ว' });
      await loadCircle(circlePatient.id);
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'ยกเลิกคำเชิญไม่สำเร็จ' });
    } finally {
      setBusyCircleId('');
    }
  }

  async function confirmRemoveMember() {
    if (!circlePatient || !removeMemberTarget) return;
    setBusyCircleId(removeMemberTarget.user_id);
    try {
      await authedRequest('caregivers', {
        method: 'POST',
        body: { action: 'remove', patient_id: circlePatient.id, user_id: removeMemberTarget.user_id },
      });
      setRemoveMemberTarget(null);
      onNotice({ kind: 'success', text: 'นำผู้ดูแลร่วมออกจากทีมแล้ว' });
      await loadCircle(circlePatient.id);
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'ลบผู้ดูแลร่วมไม่สำเร็จ' });
    } finally {
      setBusyCircleId('');
    }
  }

  async function handleUploadFile(patientId, file) {
    if (file.size > MAX_UPLOAD_BYTES) {
      onNotice({ kind: 'error', text: 'ไฟล์มีขนาดใหญ่เกิน 25 MB' });
      return;
    }
    setUploadingId(patientId);
    try {
      const token = await requireToken();
      const formData = new FormData();
      formData.append('patient_id', patientId);
      formData.append('file', file);
      await apiUpload('files', { token, formData });
      onNotice({ kind: 'success', text: `อัปโหลด “${file.name}” เรียบร้อยแล้ว` });
      await onReload();
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'อัปโหลดไฟล์ไม่สำเร็จ' });
    } finally {
      setUploadingId('');
    }
  }

  async function handleDownloadFile(file) {
    setDownloadingId(file.id);
    try {
      const token = await requireToken();
      const { blob, filename } = await apiDownload('file-download', { token, query: { file_id: file.id } });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename || file.file_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'ดาวน์โหลดไฟล์ไม่สำเร็จ' });
    } finally {
      setDownloadingId('');
    }
  }

  async function confirmDeleteFile() {
    if (!deleteFileTarget) return;
    setDeletingId(deleteFileTarget.id);
    try {
      await authedRequest('files', { method: 'DELETE', query: { file_id: deleteFileTarget.id } });
      setDeleteFileTarget(null);
      onNotice({ kind: 'success', text: 'ลบไฟล์แล้ว' });
      await onReload();
    } catch (err) {
      onNotice({ kind: 'error', text: err.message || 'ลบไฟล์ไม่สำเร็จ' });
    } finally {
      setDeletingId('');
    }
  }

  const activePatientFiles = filesPatient ? (filesByPatient.get(filesPatient.id) || []) : [];

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-4 border-b border-[var(--rule)] pb-5 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text)] sm:text-[1.75rem]">
            ผู้ป่วยและทีมผู้ดูแล
          </h1>
          <p className="mt-1.5 text-[15px] leading-6 text-[var(--muted)]">
            จัดการรายชื่อผู้ป่วย ดูสถานะสายรัดและกล่องยา เชิญคนในครอบครัว และเก็บเอกสารสำคัญ
          </p>
        </div>
        <Button variant="primary" onClick={() => setCreateOpen(true)}>
          <UserPlus size={18} aria-hidden="true" /> เพิ่มผู้ป่วยใหม่
        </Button>
      </header>

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full sm:w-72">
          <Segmented
            ariaLabel="กลุ่มผู้ป่วย"
            value={scope}
            onChange={setScope}
            options={[
              { value: 'active', label: `กำลังดูแล (${activePatients.length})` },
              { value: 'archived', label: `คลัง (${archivedPatients.length})` },
            ]}
          />
        </div>

        <label className="relative block w-full sm:w-72">
          <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted)]" aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาชื่อผู้ป่วย..."
            aria-label="ค้นหาชื่อผู้ป่วย"
            className={`${inputClass} pl-10`}
          />
        </label>
      </div>

      {/* Patient Cards */}
      {visiblePatients.length === 0 ? (
        <EmptyState
          icon={HeartPulse}
          title={search ? 'ไม่พบรายชื่อที่ค้นหา' : scope === 'archived' ? 'ยังไม่มีข้อมูลในคลัง' : 'ยังไม่มีรายชื่อผู้ป่วย'}
          text={
            search
              ? 'ลองค้นหาด้วยคำอื่น หรือล้างคำค้นหา'
              : scope === 'archived'
                ? 'รายชื่อผู้ป่วยที่ถูกเก็บเข้าคลังจะแสดงในหน้านี้'
                : 'กด “เพิ่มผู้ป่วยใหม่” เพื่อเริ่มต้นบันทึกข้อมูลและผูกอุปกรณ์'
          }
          action={
            !search && scope === 'active' ? (
              <Button variant="primary" onClick={() => setCreateOpen(true)}>
                <Plus size={16} aria-hidden="true" /> เพิ่มผู้ป่วยใหม่
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visiblePatients.map((patient) => {
            const patientDevices = devices.filter((d) => d.patient_id === patient.id && !d.is_archived);
            const patientFiles = filesByPatient.get(patient.id) || [];
            const owner = isOwnerOf(patient);

            return (
              <Card key={patient.id} className="flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="grid h-13 w-13 shrink-0 place-items-center rounded-full bg-[var(--accent)] text-xl font-bold text-[var(--on-accent)]" aria-hidden="true">
                        {patient.display_name.slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-lg font-bold text-[var(--text)]">{patient.display_name}</h2>
                          <Badge tone={owner ? 'teal' : 'slate'}>{owner ? 'ผู้ดูแลหลัก' : 'ผู้ดูแลร่วม'}</Badge>
                        </div>
                        <p className="mt-0.5 text-sm text-[var(--muted)]">
                          {patient.relationship ? `${patient.relationship} · ` : ''}
                          เพิ่มเมื่อ {formatShortDate(patient.created_at)}
                        </p>
                      </div>
                    </div>

                    {owner && (
                      <button
                        type="button"
                        onClick={() => openEdit(patient)}
                        aria-label={`แก้ไขข้อมูล ${patient.display_name}`}
                        className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text)]"
                      >
                        <Pencil size={14} aria-hidden="true" /> แก้ไข
                      </button>
                    )}
                  </div>

                  {/* Devices List */}
                  <div className="mt-4 space-y-2">
                    <div className="text-xs font-semibold text-[var(--muted)]">
                      อุปกรณ์ที่เชื่อมต่อ ({patientDevices.length} เครื่อง)
                    </div>
                    {patientDevices.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[var(--border)] px-3.5 py-3 text-sm text-[var(--muted)]">
                        ยังไม่มีอุปกรณ์ผูกกับผู้ป่วยรายนี้
                      </div>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {patientDevices.map((device) => (
                          <div key={device.id} className="rounded-xl border border-[var(--rule)] bg-[var(--bg-subtle)]/60 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate text-sm font-bold text-[var(--text)]">{device.device_name}</span>
                              <StatusIndicator status={device.status} />
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                              <span>{deviceTypeLabel(device.device_type)}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <Battery size={13} aria-hidden="true" />
                                {device.battery_percent == null ? '—' : `${device.battery_percent}%`}
                              </span>
                            </div>
                            <div className="mt-1 inline-flex items-center gap-1 text-xs text-[var(--muted)]">
                              <Clock3 size={12} aria-hidden="true" />
                              {device.last_seen_at ? formatShortDate(device.last_seen_at) : 'ยังไม่เคยส่งข้อมูล'}
                            </div>
                            {!device.device_key && (
                              <div className="mt-2 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--warning)]">
                                ยังไม่มีรหัสเชื่อมต่อ — สร้างได้ที่หน้าตั้งค่า › อุปกรณ์และรหัสเชื่อมต่อ
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Contextual Actions */}
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--rule)] pt-3.5">
                  <Button
                    variant="tonal"
                    size="sm"
                    onClick={() => {
                      onSelectPatient(patient.id);
                      onGoto('track');
                    }}
                  >
                    <Watch size={15} aria-hidden="true" /> ดูแผนที่
                  </Button>
                  {owner && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        onSelectPatient(patient.id);
                        onGoto('settings');
                      }}
                    >
                      <KeyRound size={15} aria-hidden="true" /> อุปกรณ์
                    </Button>
                  )}
                  {owner && (
                    <Button variant="secondary" size="sm" onClick={() => openCircle(patient)}>
                      <Users size={15} aria-hidden="true" /> ทีมผู้ดูแล
                    </Button>
                  )}
                  {showFiles && (
                    <Button variant="secondary" size="sm" onClick={() => setFilesPatient(patient)}>
                      <Paperclip size={15} aria-hidden="true" /> เอกสาร ({patientFiles.length})
                    </Button>
                  )}
                  {owner && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setArchiveTarget(patient)}
                      className="ml-auto"
                    >
                      {patient.is_archived ? <RotateCcw size={15} aria-hidden="true" /> : <Archive size={15} aria-hidden="true" />}
                      {patient.is_archived ? 'กู้คืน' : 'เก็บเข้าคลัง'}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Patient Sheet */}
      <Sheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="เพิ่มผู้ป่วยใหม่"
        subtitle="บันทึกข้อมูลพื้นฐานเพื่อเริ่มติดตามตำแหน่งและตั้งเวลารับประทานยา"
      >
        <form id="create-patient-form" onSubmit={handleCreate} className="space-y-4">
          <Field label="ชื่อผู้ป่วย หรือชื่อเรียกที่จำง่าย" hint="เช่น คุณพ่อสมชาย หรือ รหัสนามแฝงระหว่างทดสอบ">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              minLength={2}
              maxLength={100}
              required
              placeholder="กรอกชื่อผู้ป่วย"
              className={inputClass}
            />
          </Field>
          <Field label="ความสัมพันธ์ (ไม่บังคับ)">
            <input
              value={newRel}
              onChange={(e) => setNewRel(e.target.value)}
              maxLength={80}
              placeholder="เช่น คุณพ่อ, คุณยาย"
              className={inputClass}
            />
          </Field>
          <Field label="วันเกิด (ไม่บังคับ)">
            <input
              type="date"
              value={newDob}
              onChange={(e) => setNewDob(e.target.value)}
              max={new Date().toISOString().slice(0, 10)}
              className={inputClass}
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={creating}>
              <Plus size={16} aria-hidden="true" /> บันทึกผู้ป่วย
            </Button>
          </div>
        </form>
      </Sheet>

      {/* Edit Patient Sheet */}
      <Sheet
        open={Boolean(editingPatient)}
        onClose={() => setEditingPatient(null)}
        title={`แก้ไขข้อมูล · ${editingPatient?.display_name || ''}`}
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <Field label="ชื่อผู้ป่วย">
            <input
              value={draft.display_name}
              onChange={(e) => setDraft((p) => ({ ...p, display_name: e.target.value }))}
              minLength={2}
              maxLength={100}
              required
              className={inputClass}
            />
          </Field>
          <Field label="ความสัมพันธ์">
            <input
              value={draft.relationship}
              onChange={(e) => setDraft((p) => ({ ...p, relationship: e.target.value }))}
              maxLength={80}
              className={inputClass}
            />
          </Field>
          <Field label="วันเกิด (ไม่บังคับ)">
            <input
              type="date"
              value={draft.date_of_birth || ''}
              onChange={(e) => setDraft((p) => ({ ...p, date_of_birth: e.target.value }))}
              max={new Date().toISOString().slice(0, 10)}
              className={inputClass}
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <Button variant="secondary" onClick={() => setEditingPatient(null)}>ยกเลิก</Button>
            <Button type="submit" variant="primary" loading={savingEdit}>
              <Save size={16} aria-hidden="true" /> บันทึกการแก้ไข
            </Button>
          </div>
        </form>
      </Sheet>

      {/* Caregiver Circle Sheet */}
      <Sheet
        open={Boolean(circlePatient)}
        onClose={() => setCirclePatient(null)}
        title={`ทีมผู้ดูแล · ${circlePatient?.display_name || ''}`}
        subtitle="เชิญคนในครอบครัวหรือผู้ช่วยมาดูตำแหน่งและรับการแจ้งเตือนร่วมกัน"
      >
        <div className="space-y-5">
          {freshInvite && circlePatient && freshInvite.patient_id === circlePatient.id && (
            <div className="rounded-xl border border-[var(--positive-border)] bg-[var(--positive-bg)] p-4">
              <div className="font-bold text-[var(--positive)]">
                ลิงก์เชิญสำหรับ {freshInvite.email} พร้อมแล้ว
              </div>
              <div className="mt-1.5 break-all text-xs text-[var(--text)]">{inviteLink(freshInvite.token)}</div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button variant="primary" size="sm" onClick={() => handleCopyInvite(freshInvite.token)}>
                  <Copy size={14} aria-hidden="true" /> คัดลอกลิงก์เชิญ
                </Button>
                <span className="text-xs text-[var(--muted)]">ส่งลิงก์นี้ให้ผู้รับทางแชทหรือ LINE</span>
              </div>
            </div>
          )}

          <form onSubmit={handleCreateInvite} className="space-y-2.5">
            <Field label="เชิญผู้ดูแลร่วมทางอีเมล" hint="ผู้รับต้องเข้าสู่ระบบด้วยอีเมลที่ระบุนี้">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="somchai.care@gmail.com"
                  className={inputClass}
                />
                <Button type="submit" variant="primary" loading={inviting} className="shrink-0">
                  <Plus size={16} aria-hidden="true" /> สร้างลิงก์เชิญ
                </Button>
              </div>
            </Field>
          </form>

          {circleLoading ? (
            <p className="py-6 text-center text-sm text-[var(--muted)]">กำลังโหลดรายชื่อทีม…</p>
          ) : circleData?.error ? (
            <div role="alert" className="rounded-xl border border-[var(--negative-border)] bg-[var(--negative-bg)] p-3.5 text-sm text-[var(--negative)]">
              {circleData.error}
            </div>
          ) : circleData ? (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-[var(--text)]">
                สมาชิกปัจจุบัน ({circleData.members.length} คน)
              </h3>
              <ul className="space-y-2">
                {circleData.members.map((member) => (
                  <li
                    key={member.user_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)]/50 px-3.5 py-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-[var(--text)]">
                        {member.full_name || member.user_id}
                      </div>
                      <div className="text-xs text-[var(--muted)]">เข้าร่วมเมื่อ {formatDate(member.created_at)}</div>
                    </div>
                    {member.role === 'primary' ? (
                      <Badge tone="teal">ผู้ดูแลหลัก</Badge>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Badge tone="slate">ผู้ดูแลร่วม</Badge>
                        <Button
                          variant="danger"
                          size="sm"
                          loading={busyCircleId === member.user_id}
                          onClick={() => setRemoveMemberTarget(member)}
                        >
                          นำออก
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>

              {circleData.invites.length > 0 && (
                <>
                  <h3 className="pt-2 text-sm font-bold text-[var(--text)]">
                    คำเชิญที่รอยืนยัน ({circleData.invites.length})
                  </h3>
                  <ul className="space-y-2">
                    {circleData.invites.map((invite) => (
                      <li
                        key={invite.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3.5 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-semibold text-[var(--text)]">{invite.email}</div>
                          <div className="text-xs text-[var(--muted)]">หมดอายุ {formatDate(invite.expires_at)}</div>
                        </div>
                        <Button
                          variant="secondary"
                          size="sm"
                          loading={busyCircleId === invite.id}
                          onClick={() => handleRevokeInvite(invite.id)}
                        >
                          ยกเลิกคำเชิญ
                        </Button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          ) : null}
        </div>
      </Sheet>

      {/* Patient Files Sheet */}
      <Sheet
        open={Boolean(filesPatient)}
        onClose={() => setFilesPatient(null)}
        title={`เอกสารสำคัญ · ${filesPatient?.display_name || ''}`}
        subtitle="แนบผลตรวจ ใบสั่งยา หรือเอกสารที่ต้องใช้เวลาไปโรงพยาบาล (สูงสุด 25 MB ต่อไฟล์)"
      >
        <div className="space-y-4">
          {filesPatient && isOwnerOf(filesPatient) ? (
            <label
              className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--accent)] bg-[var(--bg-active)] px-4 py-3 text-[15px] font-semibold text-[var(--accent-strong)] dark:text-[var(--accent)] ${
                uploadingId === filesPatient.id ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:brightness-95'
              }`}
            >
              {uploadingId === filesPatient.id ? (
                <RefreshCw size={17} className="animate-spin" aria-hidden="true" />
              ) : (
                <Plus size={17} aria-hidden="true" />
              )}
              {uploadingId === filesPatient.id ? 'กำลังอัปโหลดไฟล์…' : 'เลือกไฟล์เพื่ออัปโหลด'}
              <input
                type="file"
                className="hidden"
                disabled={uploadingId === filesPatient.id}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) handleUploadFile(filesPatient.id, file);
                }}
              />
            </label>
          ) : (
            <p className="rounded-xl bg-[var(--warning-bg)] p-3 text-sm text-[var(--warning)]">
              ดูและดาวน์โหลดเอกสารได้เท่านั้น — เฉพาะผู้ดูแลหลักที่อัปโหลดหรือลบไฟล์ได้
            </p>
          )}

          {activePatientFiles.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="ยังไม่มีเอกสารแนบ"
              text="เก็บผลตรวจ ใบนัด หรือใบสั่งยาไว้ที่นี่เพื่อเปิดดูได้ทันทีเมื่อต้องการ"
            />
          ) : (
            <ul className="space-y-2">
              {activePatientFiles.map((file) => (
                <li
                  key={file.id}
                  className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-3"
                >
                  <FileText size={18} className="shrink-0 text-[var(--accent)]" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-[var(--text)]">{file.file_name}</div>
                    <div className="text-xs text-[var(--muted)]">
                      {formatBytes(file.size_bytes)} · {formatShortDate(file.created_at)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadFile(file)}
                    disabled={downloadingId === file.id}
                    aria-label={`ดาวน์โหลด ${file.file_name}`}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--border)] text-[var(--text)] hover:bg-[var(--bg-subtle)]"
                  >
                    {downloadingId === file.id ? <RefreshCw size={15} className="animate-spin" /> : <Download size={16} />}
                  </button>
                  {filesPatient && isOwnerOf(filesPatient) && (
                    <button
                      type="button"
                      onClick={() => setDeleteFileTarget(file)}
                      disabled={deletingId === file.id}
                      aria-label={`ลบ ${file.file_name}`}
                      className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[var(--negative-border)] text-[var(--negative)] hover:bg-[var(--negative-bg)]"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Sheet>

      {/* Confirmations */}
      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title={archiveTarget?.is_archived ? 'กู้คืนโปรไฟล์ผู้ป่วย?' : 'เก็บโปรไฟล์เข้าคลัง?'}
        message={
          archiveTarget?.is_archived
            ? `ต้องการนำข้อมูลของ “${archiveTarget?.display_name}” กลับมาแสดงในรายการผู้ป่วยที่กำลังดูแลหรือไม่`
            : `ข้อมูลและประวัติทั้งหมดของ “${archiveTarget?.display_name}” จะยังถูกเก็บไว้อย่างปลอดภัย และสามารถกู้คืนได้ทุกเมื่อ`
        }
        confirmLabel={archiveTarget?.is_archived ? 'กู้คืนข้อมูล' : 'เก็บเข้าคลัง'}
        tone={archiveTarget?.is_archived ? 'primary' : 'danger'}
        loading={archiving}
        onConfirm={confirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(removeMemberTarget)}
        title="นำผู้ดูแลร่วมออกจากทีม?"
        message={`ต้องการนำ “${removeMemberTarget?.full_name || 'ผู้ดูแลร่วม'}” ออกจากทีมดูแลของ ${circlePatient?.display_name || ''} หรือไม่`}
        confirmLabel="นำออกจากทีม"
        tone="danger"
        loading={Boolean(removeMemberTarget && busyCircleId === removeMemberTarget.user_id)}
        onConfirm={confirmRemoveMember}
        onCancel={() => setRemoveMemberTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteFileTarget)}
        title="ลบเอกสารนี้ออกจากระบบ?"
        message={`ไฟล์ “${deleteFileTarget?.file_name || ''}” จะถูกลบถาวรและไม่สามารถกู้คืนได้`}
        confirmLabel="ลบไฟล์"
        tone="danger"
        loading={Boolean(deleteFileTarget && deletingId === deleteFileTarget.id)}
        onConfirm={confirmDeleteFile}
        onCancel={() => setDeleteFileTarget(null)}
      />
    </div>
  );
}
