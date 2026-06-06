import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichAntworten } from '@/lib/enrich';
import type { Fragen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { formatDate } from '@/lib/formatters';
import { useState, useMemo, useCallback } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StatCard } from '@/components/StatCard';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { FragenDialog } from '@/components/dialogs/FragenDialog';
import { AntwortenDialog } from '@/components/dialogs/AntwortenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import {
  IconAlertCircle, IconTool, IconRefresh, IconCheck,
  IconPlus, IconPencil, IconTrash, IconToggleLeft, IconToggleRight,
  IconChartBar, IconMessage, IconList, IconMessageCircle,
  IconCheck as IconCheckIcon, IconX,
} from '@tabler/icons-react';

const APPGROUP_ID = '6a247bd38f8aade2a900c674';
const REPAIR_ENDPOINT = '/claude/build/repair';

export default function DashboardOverview() {
  const {
    fragen, antworten,
    fragenMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const enrichedAntworten = enrichAntworten(antworten, { fragenMap });

  // UI State — alle Hooks VOR early returns
  const [selectedFrageId, setSelectedFrageId] = useState<string | null>(null);
  const [fragenDialogOpen, setFragenDialogOpen] = useState(false);
  const [antwortenDialogOpen, setAntwortenDialogOpen] = useState(false);
  const [editFrage, setEditFrage] = useState<Fragen | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);

  // Antworten für ausgewählte Frage
  const selectedAntworten = useMemo(() => {
    if (!selectedFrageId) return [];
    return enrichedAntworten.filter(a => {
      const id = extractRecordId(a.fields.frage_id);
      return id === selectedFrageId;
    });
  }, [selectedFrageId, enrichedAntworten]);

  // Antworten-Auswertung
  const antwortStats = useMemo(() => {
    if (!selectedFrageId) return null;
    const frage = fragenMap.get(selectedFrageId);
    if (!frage) return null;

    const typ = frage.fields.fragetyp?.key;

    if (typ === 'freitext_wortwolke') {
      // Wortwolke: Alle Freitexte sammeln und Häufigkeit zählen
      const wordCount: Record<string, number> = {};
      selectedAntworten.forEach(a => {
        const text = a.fields.freitext ?? '';
        text.split(/\s+/).filter(w => w.length > 2).forEach(w => {
          const lw = w.toLowerCase().replace(/[^a-zäöüß]/gi, '');
          if (lw) wordCount[lw] = (wordCount[lw] ?? 0) + 1;
        });
      });
      return { typ, wordCount };
    }

    if (typ === 'single_choice' || typ === 'multiple_choice') {
      // Optionen aus der Frage extrahieren
      const optionText = frage.fields.option_text ?? '';
      const options = optionText.split('\n').map(o => o.trim()).filter(Boolean);
      const counts: Record<string, number> = {};
      options.forEach(o => { counts[o] = 0; });

      selectedAntworten.forEach(a => {
        const auswahl = a.fields.auswahl;
        if (!auswahl) return;
        // auswahl ist multipleapplookup (URLs zu Fragen-Records) — hier nutzen wir freitext als Fallback
        const freitext = a.fields.freitext ?? '';
        if (freitext) {
          freitext.split(',').map(s => s.trim()).forEach(s => {
            if (counts[s] !== undefined) counts[s]++;
          });
        }
      });
      return { typ, options, counts };
    }

    // ja_nein
    const ja = selectedAntworten.filter(a => a.fields.ja_nein?.key === 'ja').length;
    const nein = selectedAntworten.filter(a => a.fields.ja_nein?.key === 'nein').length;
    return { typ: 'ja_nein', ja, nein };
  }, [selectedFrageId, selectedAntworten, fragenMap]);

  const handleToggleAktiv = useCallback(async (frage: Fragen) => {
    setToggling(frage.record_id);
    try {
      await LivingAppsService.updateFragenEntry(frage.record_id, {
        aktiv: !frage.fields.aktiv,
      });
      await fetchAll();
    } finally {
      setToggling(null);
    }
  }, [fetchAll]);

  const handleDeleteFrage = useCallback(async () => {
    if (!deleteTarget) return;
    await LivingAppsService.deleteFragenEntry(deleteTarget.id);
    if (selectedFrageId === deleteTarget.id) setSelectedFrageId(null);
    setDeleteTarget(null);
    fetchAll();
  }, [deleteTarget, selectedFrageId, fetchAll]);

  const aktiveFragen = fragen.filter(f => f.fields.aktiv);
  const inaktiveFragen = fragen.filter(f => !f.fields.aktiv);

  const defaultAntwortenValues = useMemo(() => {
    if (!selectedFrageId) return undefined;
    return { frage_id: createRecordUrl(APP_IDS.FRAGEN, selectedFrageId) };
  }, [selectedFrageId]);

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  const selectedFrage = selectedFrageId ? fragenMap.get(selectedFrageId) : null;
  const frageTypLabel = (key?: string) => {
    const opt = LOOKUP_OPTIONS.fragen?.fragetyp?.find(o => o.key === key);
    return opt?.label ?? key ?? '—';
  };

  const frageTypColor = (key?: string) => {
    if (key === 'single_choice') return 'bg-blue-100 text-blue-700';
    if (key === 'multiple_choice') return 'bg-violet-100 text-violet-700';
    if (key === 'freitext_wortwolke') return 'bg-emerald-100 text-emerald-700';
    return 'bg-gray-100 text-gray-700';
  };

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard
          title="Fragen gesamt"
          value={String(fragen.length)}
          description="Alle Fragen"
          icon={<IconList size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Aktiv"
          value={String(aktiveFragen.length)}
          description="Fragen live"
          icon={<IconToggleRight size={18} className="text-emerald-500" />}
        />
        <StatCard
          title="Antworten"
          value={String(antworten.length)}
          description="Insgesamt"
          icon={<IconMessageCircle size={18} className="text-muted-foreground" />}
        />
        <StatCard
          title="Sessions"
          value={String(new Set(fragen.map(f => f.fields.session).filter(Boolean)).size)}
          description="Verschiedene Veranstaltungen"
          icon={<IconChartBar size={18} className="text-muted-foreground" />}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Fragen-Liste */}
        <div className="lg:col-span-2 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-base text-foreground">Fragen</h2>
            <Button
              size="sm"
              onClick={() => { setEditFrage(null); setFragenDialogOpen(true); }}
            >
              <IconPlus size={14} className="mr-1 shrink-0" />
              Neue Frage
            </Button>
          </div>

          {fragen.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border flex flex-col items-center justify-center py-12 gap-3 text-center">
              <IconList size={36} className="text-muted-foreground" stroke={1.5} />
              <p className="text-sm text-muted-foreground">Noch keine Fragen. Erstelle deine erste Frage!</p>
            </div>
          ) : (
            <div className="space-y-2">
              {fragen.map(frage => {
                const antwortCount = enrichedAntworten.filter(a => extractRecordId(a.fields.frage_id) === frage.record_id).length;
                const isSelected = selectedFrageId === frage.record_id;
                const isToggling = toggling === frage.record_id;

                return (
                  <div
                    key={frage.record_id}
                    onClick={() => setSelectedFrageId(isSelected ? null : frage.record_id)}
                    className={`
                      rounded-2xl border p-4 cursor-pointer transition-all overflow-hidden
                      ${isSelected
                        ? 'border-primary bg-primary/5 shadow-sm'
                        : 'border-border bg-card hover:border-primary/40 hover:bg-accent/30'}
                    `}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                          <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${frageTypColor(frage.fields.fragetyp?.key)}`}>
                            {frageTypLabel(frage.fields.fragetyp?.key)}
                          </span>
                          {frage.fields.aktiv ? (
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Aktiv</span>
                          ) : (
                            <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">Inaktiv</span>
                          )}
                        </div>
                        <p className="text-sm font-medium text-foreground truncate">{frage.fields.titel ?? '(ohne Titel)'}</p>
                        {frage.fields.session && (
                          <p className="text-xs text-muted-foreground mt-0.5 truncate">{frage.fields.session}</p>
                        )}
                        <p className="text-xs text-muted-foreground mt-1">{antwortCount} Antwort{antwortCount !== 1 ? 'en' : ''}</p>
                      </div>
                    </div>

                    {/* Aktionen */}
                    <div className="flex items-center gap-1.5 mt-3 flex-wrap">
                      <button
                        onClick={e => { e.stopPropagation(); handleToggleAktiv(frage); }}
                        disabled={isToggling}
                        title={frage.fields.aktiv ? 'Deaktivieren' : 'Aktivieren'}
                        className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition-colors bg-background border border-border hover:bg-accent shrink-0"
                      >
                        {isToggling
                          ? <span className="w-3 h-3 border-2 border-muted border-t-foreground rounded-full animate-spin" />
                          : frage.fields.aktiv
                            ? <IconToggleRight size={13} className="text-emerald-500 shrink-0" />
                            : <IconToggleLeft size={13} className="text-gray-400 shrink-0" />}
                        <span>{frage.fields.aktiv ? 'Aktiv' : 'Inaktiv'}</span>
                      </button>
                      <button
                        onClick={e => { e.stopPropagation(); setEditFrage(frage); setFragenDialogOpen(true); }}
                        title="Bearbeiten"
                        className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition-colors bg-background border border-border hover:bg-accent shrink-0"
                      >
                        <IconPencil size={12} className="shrink-0" />
                        <span>Bearbeiten</span>
                      </button>
                      <button
                        onClick={e => { e.stopPropagation(); setDeleteTarget({ id: frage.record_id, name: frage.fields.titel ?? 'diese Frage' }); }}
                        title="Löschen"
                        className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs transition-colors bg-background border border-border hover:bg-destructive/10 hover:text-destructive shrink-0"
                      >
                        <IconTrash size={12} className="shrink-0" />
                        <span>Löschen</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Rechte Spalte: Ergebnisse / Detail */}
        <div className="lg:col-span-3">
          {!selectedFrage ? (
            <div className="rounded-2xl border border-dashed border-border flex flex-col items-center justify-center py-20 gap-3 text-center h-full">
              <IconChartBar size={40} className="text-muted-foreground" stroke={1.5} />
              <p className="text-sm text-muted-foreground max-w-xs">Wähle eine Frage aus der Liste, um die Ergebnisse zu sehen und Antworten zu verwalten.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Header */}
              <div className="rounded-2xl border border-border bg-card p-5 overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap gap-2 mb-2">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${frageTypColor(selectedFrage.fields.fragetyp?.key)}`}>
                        {frageTypLabel(selectedFrage.fields.fragetyp?.key)}
                      </span>
                      {selectedFrage.fields.aktiv
                        ? <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Aktiv</span>
                        : <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-gray-100 text-gray-500">Inaktiv</span>}
                    </div>
                    <h3 className="font-semibold text-foreground">{selectedFrage.fields.titel ?? '(ohne Titel)'}</h3>
                    {selectedFrage.fields.session && (
                      <p className="text-xs text-muted-foreground mt-1">{selectedFrage.fields.session}</p>
                    )}
                    {selectedFrage.fields.option_text && (
                      <p className="text-xs text-muted-foreground mt-2 whitespace-pre-line">
                        Optionen: {selectedFrage.fields.option_text}
                      </p>
                    )}
                  </div>
                  <Button
                    size="sm"
                    onClick={() => setAntwortenDialogOpen(true)}
                    className="shrink-0"
                  >
                    <IconPlus size={14} className="mr-1 shrink-0" />
                    Antwort erfassen
                  </Button>
                </div>
              </div>

              {/* Ergebnisse */}
              <div className="rounded-2xl border border-border bg-card p-5 overflow-hidden">
                <div className="flex items-center justify-between mb-4">
                  <h4 className="font-medium text-sm text-foreground">Ergebnisse</h4>
                  <span className="text-xs text-muted-foreground">{selectedAntworten.length} Antwort{selectedAntworten.length !== 1 ? 'en' : ''}</span>
                </div>

                {selectedAntworten.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 gap-2 text-center">
                    <IconMessage size={32} className="text-muted-foreground" stroke={1.5} />
                    <p className="text-sm text-muted-foreground">Noch keine Antworten für diese Frage.</p>
                  </div>
                ) : (
                  <>
                    {/* Ja/Nein Auswertung */}
                    {antwortStats?.typ === 'ja_nein' && 'ja' in antwortStats && (
                      <div className="space-y-3">
                        {[
                          { label: 'Ja', count: antwortStats.ja ?? 0, color: 'bg-emerald-500' },
                          { label: 'Nein', count: antwortStats.nein ?? 0, color: 'bg-red-400' },
                        ].map(item => {
                          const total = (antwortStats.ja ?? 0) + (antwortStats.nein ?? 0);
                          const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
                          return (
                            <div key={item.label}>
                              <div className="flex items-center justify-between text-sm mb-1">
                                <div className="flex items-center gap-1.5">
                                  {item.label === 'Ja'
                                    ? <IconCheckIcon size={14} className="text-emerald-500 shrink-0" />
                                    : <IconX size={14} className="text-red-400 shrink-0" />}
                                  <span className="font-medium">{item.label}</span>
                                </div>
                                <span className="text-muted-foreground">{item.count} ({pct}%)</span>
                              </div>
                              <div className="h-2 rounded-full bg-muted overflow-hidden">
                                <div className={`h-full ${item.color} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Freitext / Wortwolke */}
                    {antwortStats?.typ === 'freitext_wortwolke' && 'wordCount' in antwortStats && (
                      <div>
                        <div className="flex flex-wrap gap-2">
                          {Object.entries(antwortStats.wordCount ?? {})
                            .sort(([, a], [, b]) => b - a)
                            .slice(0, 30)
                            .map(([word, count]) => {
                              const maxCount = Math.max(...Object.values(antwortStats.wordCount ?? {}));
                              const size = 12 + Math.round((count / maxCount) * 12);
                              return (
                                <span
                                  key={word}
                                  className="px-2 py-1 rounded-lg bg-primary/10 text-primary font-medium"
                                  style={{ fontSize: `${size}px` }}
                                >
                                  {word}
                                </span>
                              );
                            })}
                        </div>
                        {Object.keys(antwortStats.wordCount ?? {}).length === 0 && (
                          <p className="text-sm text-muted-foreground text-center py-4">Keine auswertbaren Texte gefunden.</p>
                        )}
                      </div>
                    )}

                    {/* Single/Multiple Choice */}
                    {(antwortStats?.typ === 'single_choice' || antwortStats?.typ === 'multiple_choice') && 'options' in antwortStats && (
                      <div className="space-y-3">
                        {((antwortStats.options as string[]) ?? []).map(option => {
                          const count = (antwortStats.counts as Record<string, number> | undefined)?.[option] ?? 0;
                          const total = selectedAntworten.length;
                          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                          return (
                            <div key={option}>
                              <div className="flex items-center justify-between text-sm mb-1">
                                <span className="font-medium truncate min-w-0 flex-1 pr-2">{option}</span>
                                <span className="text-muted-foreground shrink-0">{count} ({pct}%)</span>
                              </div>
                              <div className="h-2 rounded-full bg-muted overflow-hidden">
                                <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${pct}%` }} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Antworten-Liste */}
              {selectedAntworten.length > 0 && (
                <div className="rounded-2xl border border-border bg-card overflow-hidden">
                  <div className="px-5 py-3 border-b border-border">
                    <h4 className="font-medium text-sm text-foreground">Einzelne Antworten</h4>
                  </div>
                  <div className="divide-y divide-border max-h-72 overflow-y-auto">
                    {selectedAntworten.map(a => (
                      <div key={a.record_id} className="px-5 py-3 flex items-start gap-3 min-w-0">
                        <div className="flex-1 min-w-0">
                          {a.fields.freitext && (
                            <p className="text-sm text-foreground line-clamp-2">{a.fields.freitext}</p>
                          )}
                          {a.fields.ja_nein && (
                            <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${a.fields.ja_nein.key === 'ja' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-600'}`}>
                              {a.fields.ja_nein.label}
                            </span>
                          )}
                          {a.fields.eingabe_zeitpunkt && (
                            <p className="text-xs text-muted-foreground mt-0.5">{formatDate(a.fields.eingabe_zeitpunkt)}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Dialoge */}
      <FragenDialog
        open={fragenDialogOpen}
        onClose={() => { setFragenDialogOpen(false); setEditFrage(null); }}
        onSubmit={async (fields) => {
          if (editFrage) {
            await LivingAppsService.updateFragenEntry(editFrage.record_id, fields);
          } else {
            await LivingAppsService.createFragenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editFrage?.fields}
        recordId={editFrage?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Fragen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fragen']}
      />

      <AntwortenDialog
        open={antwortenDialogOpen}
        onClose={() => setAntwortenDialogOpen(false)}
        onSubmit={async (fields) => {
          await LivingAppsService.createAntwortenEntry(fields);
          fetchAll();
        }}
        defaultValues={defaultAntwortenValues}
        fragenList={fragen}
        enablePhotoScan={AI_PHOTO_SCAN['Antworten']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Antworten']}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Frage löschen"
        description={`Möchtest du "${deleteTarget?.name}" wirklich löschen? Alle zugehörigen Antworten bleiben erhalten.`}
        onConfirm={handleDeleteFrage}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2 space-y-3">
          <Skeleton className="h-8 w-40" />
          {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}
        </div>
        <div className="lg:col-span-3">
          <Skeleton className="h-80 rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

function DashboardError({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const [repairing, setRepairing] = useState(false);
  const [repairStatus, setRepairStatus] = useState('');
  const [repairDone, setRepairDone] = useState(false);
  const [repairFailed, setRepairFailed] = useState(false);

  const handleRepair = async () => {
    setRepairing(true);
    setRepairStatus('Reparatur wird gestartet...');
    setRepairFailed(false);

    const errorContext = JSON.stringify({
      type: 'data_loading',
      message: error.message,
      stack: (error.stack ?? '').split('\n').slice(0, 10).join('\n'),
      url: window.location.href,
    });

    try {
      const resp = await fetch(REPAIR_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ appgroup_id: APPGROUP_ID, error_context: errorContext }),
      });

      if (!resp.ok || !resp.body) {
        setRepairing(false);
        setRepairFailed(true);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const raw of lines) {
          const line = raw.trim();
          if (!line.startsWith('data: ')) continue;
          const content = line.slice(6);
          if (content.startsWith('[STATUS]')) setRepairStatus(content.replace(/^\[STATUS]\s*/, ''));
          if (content.startsWith('[DONE]')) { setRepairDone(true); setRepairing(false); }
          if (content.startsWith('[ERROR]') && !content.includes('Dashboard-Links')) setRepairFailed(true);
        }
      }
    } catch {
      setRepairing(false);
      setRepairFailed(true);
    }
  };

  if (repairDone) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <div className="w-12 h-12 rounded-2xl bg-green-500/10 flex items-center justify-center">
          <IconCheck size={22} className="text-green-500" />
        </div>
        <div className="text-center">
          <h3 className="font-semibold text-foreground mb-1">Dashboard repariert</h3>
          <p className="text-sm text-muted-foreground max-w-xs">Das Problem wurde behoben. Bitte lade die Seite neu.</p>
        </div>
        <Button size="sm" onClick={() => window.location.reload()}>
          <IconRefresh size={14} className="mr-1" />Neu laden
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-24 gap-4">
      <div className="w-12 h-12 rounded-2xl bg-destructive/10 flex items-center justify-center">
        <IconAlertCircle size={22} className="text-destructive" />
      </div>
      <div className="text-center">
        <h3 className="font-semibold text-foreground mb-1">Fehler beim Laden</h3>
        <p className="text-sm text-muted-foreground max-w-xs">
          {repairing ? repairStatus : error.message}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onRetry} disabled={repairing}>Erneut versuchen</Button>
        <Button size="sm" onClick={handleRepair} disabled={repairing}>
          {repairing
            ? <span className="inline-block w-3.5 h-3.5 border-2 border-primary-foreground/30 border-t-primary-foreground rounded-full animate-spin mr-1" />
            : <IconTool size={14} className="mr-1" />}
          {repairing ? 'Reparatur läuft...' : 'Dashboard reparieren'}
        </Button>
      </div>
      {repairFailed && <p className="text-sm text-destructive">Automatische Reparatur fehlgeschlagen. Bitte kontaktiere den Support.</p>}
    </div>
  );
}
