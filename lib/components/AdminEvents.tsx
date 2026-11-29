"use client";

import { useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { Landmark, TourismEvent } from "@/lib/types";
import { deleteEvent, getEvents, isUpcoming, saveEvent } from "@/lib/events";
import { EventCard } from "./EventCard";

const EMPTY = { title: "", description: "", startDate: "", endDate: "", city: "", landmarkId: "", url: "", image: "", imageCredit: "" };

const inputClass = "w-full rounded-lg border px-3 py-2 text-sm outline-none";
const inputStyle = { borderColor: "var(--brand-line)", background: "var(--background)" };

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
        {label}
      </label>
      {children}
    </div>
  );
}

// The admin page's events section: add an event (optionally tied to a
// landmark, which also places it on the map), and remove old ones.
export function AdminEvents({ landmarks }: { landmarks: Landmark[] }) {
  const [events, setEvents] = useState<TourismEvent[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cities = useMemo(() => [...new Set(landmarks.map((l) => l.city))].sort((a, b) => a.localeCompare(b, "ar")), [landmarks]);
  const byId = useMemo(() => new Map(landmarks.map((l) => [l.id, l])), [landmarks]);
  // Landmarks of the chosen city first, so the list stays short.
  const landmarkChoices = useMemo(
    () => landmarks.filter((l) => !form.city || l.city === form.city).sort((a, b) => a.name.localeCompare(b.name, "ar")),
    [landmarks, form.city]
  );

  const loadFailed = (err: unknown) =>
    setError(
      String(err).includes("permission")
        ? "قاعدة البيانات لا تسمح بقراءة الفعاليات بعد — أضيفي قاعدة events في Firebase (راجعي التعليمات)."
        : `تعذّر تحميل الفعاليات: ${err}`
    );

  async function refresh() {
    try {
      setEvents(await getEvents());
    } catch (err) {
      loadFailed(err);
    }
  }

  useEffect(() => {
    getEvents().then(setEvents).catch(loadFailed);
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!form.title.trim() || !form.startDate || !form.city) {
      setError("العنوان وتاريخ البداية والمدينة مطلوبة.");
      return;
    }
    const endDate = form.endDate || form.startDate;
    if (endDate < form.startDate) {
      setError("تاريخ النهاية قبل تاريخ البداية.");
      return;
    }
    const landmark = form.landmarkId ? byId.get(form.landmarkId) : undefined;
    setSaving(true);
    try {
      await saveEvent({
        id: `${form.startDate}-${Date.now().toString(36)}`,
        title: form.title.trim(),
        description: form.description.trim(),
        startDate: form.startDate,
        endDate,
        city: form.city,
        landmarkId: landmark?.id ?? null,
        latitude: landmark?.latitude ?? null,
        longitude: landmark?.longitude ?? null,
        url: form.url.trim() || null,
        image: form.image.trim() || null,
        imageCredit: form.image.trim() ? form.imageCredit.trim() || null : null,
        createdAt: Date.now(),
      });
      setForm(EMPTY);
      await refresh();
      // After the reset, so it isn't cleared along with the form.
      setNotice("تمت إضافة الفعالية ✓");
    } catch (err) {
      setError(String(err).includes("permission") ? "قاعدة البيانات رفضت الحفظ — أضيفي قاعدة events في Firebase (راجعي التعليمات)." : `تعذّر الحفظ: ${err}`);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("حذف هذه الفعالية؟")) return;
    try {
      await deleteEvent(id);
      await refresh();
    } catch (err) {
      setError(`تعذّر الحذف: ${err}`);
    }
  }

  return (
    <section className="mt-12">
      <h2 className="text-2xl font-extrabold">الفعاليات</h2>
      <p className="mt-1 mb-6 text-sm" style={{ color: "var(--text-muted)" }}>
        أضيفي فعالية، وتظهر للزوار في صفحة المعلم المرتبطة به والمعالم القريبة منها، وفي الصفحة الرئيسية.
      </p>

      <form onSubmit={handleSubmit} className="mb-8 rounded-2xl border p-6" style={{ borderColor: "var(--brand-line)", background: "var(--surface)" }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="عنوان الفعالية *">
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثال: مهرجان شتاء طنطورة" className={inputClass} style={inputStyle} />
          </Field>
          <Field label="المدينة *">
            <select value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value, landmarkId: "" })} className={inputClass} style={inputStyle}>
              <option value="">اختاري المدينة</option>
              {cities.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="تاريخ البداية *">
            <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} className={inputClass} style={inputStyle} />
          </Field>
          <Field label="تاريخ النهاية (اتركيه فارغًا لفعالية يوم واحد)">
            <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} className={inputClass} style={inputStyle} />
          </Field>
          <Field label="عند معلم (اختياري)">
            <select value={form.landmarkId} onChange={(e) => setForm({ ...form, landmarkId: e.target.value })} className={inputClass} style={inputStyle}>
              <option value="">— بدون —</option>
              {landmarkChoices.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </select>
          </Field>
          <Field label="رابط التفاصيل أو التذاكر (اختياري)">
            <input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://..." dir="ltr" className={inputClass} style={inputStyle} />
          </Field>
          <Field label="رابط صورة الفعالية (اختياري)">
            <input value={form.image} onChange={(e) => setForm({ ...form, image: e.target.value })} placeholder="https://..." dir="ltr" className={inputClass} style={inputStyle} />
          </Field>
          <Field label="مصدر الصورة (مثال: Visit Saudi)">
            <input value={form.imageCredit} onChange={(e) => setForm({ ...form, imageCredit: e.target.value })} className={inputClass} style={inputStyle} />
          </Field>
          <div className="sm:col-span-2">
            <Field label="وصف قصير">
              <textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} className={inputClass} style={inputStyle} />
            </Field>
          </div>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className="rounded-full px-6 py-2.5 text-sm font-bold text-white disabled:opacity-60" style={{ background: "var(--brand-green)" }}>
            {saving ? "جارٍ الحفظ..." : "إضافة الفعالية"}
          </button>
          {notice && <span className="text-sm font-semibold" style={{ color: "var(--brand-green)" }}>{notice}</span>}
          {error && <span className="text-sm text-red-600">{error}</span>}
        </div>
      </form>

      <h3 className="mb-3 font-bold">الفعاليات القادمة والجارية ({events.filter(isUpcoming).length})</h3>
      <div className="grid gap-3 md:grid-cols-2">
        {events.filter(isUpcoming).map((ev) => (
          <div key={ev.id} className="relative">
            <EventCard event={ev} landmarkName={ev.landmarkId ? byId.get(ev.landmarkId)?.name : undefined} />
            <button
              onClick={() => handleDelete(ev.id)}
              aria-label="حذف"
              className="absolute bottom-3 end-3 rounded-lg p-2 text-red-500"
              style={{ background: "var(--surface-2)" }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
      {events.length > events.filter(isUpcoming).length && (
        <p className="mt-3 text-xs" style={{ color: "var(--text-muted)" }}>
          و{events.length - events.filter(isUpcoming).length} فعالية منتهية لا تظهر للزوار.
        </p>
      )}
    </section>
  );
}
