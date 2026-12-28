import { Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { FIELD_CONSTRAINTS, type TimeEntry, type WorkSettings } from '../types/work';
import {
  calculateDaySummary,
  formatDuration,
  formatMinutesHuman,
  isValidDateKey,
  sanitizeNote,
} from '../utils/timeCalc';

interface EntryEditorModalProps {
  initialEntry: TimeEntry;
  settings: WorkSettings;
  isNew: boolean;
  onSave: (entry: TimeEntry) => void;
  onDelete?: (dateKey: string) => void;
  onClose: () => void;
}

export function EntryEditorModal({
  initialEntry,
  settings,
  isNew,
  onSave,
  onDelete,
  onClose,
}: EntryEditorModalProps) {
  const [date, setDate] = useState(initialEntry.date);
  const [clockIn, setClockIn] = useState(initialEntry.clockIn ?? '');
  const [lunchStart, setLunchStart] = useState(initialEntry.lunchStart ?? '');
  const [lunchEnd, setLunchEnd] = useState(initialEntry.lunchEnd ?? '');
  const [clockOut, setClockOut] = useState(initialEntry.clockOut ?? '');
  const [note, setNote] = useState(initialEntry.note ?? '');
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  const draftEntry: TimeEntry = useMemo(
    () => ({
      date: isValidDateKey(date) ? date : initialEntry.date,
      clockIn: clockIn.trim() ? clockIn.trim() : null,
      lunchStart: lunchStart.trim() ? lunchStart.trim() : null,
      lunchEnd: lunchEnd.trim() ? lunchEnd.trim() : null,
      clockOut: clockOut.trim() ? clockOut.trim() : null,
      note: sanitizeNote(note),
      updatedAtMs: Date.now(),
    }),
    [date, clockIn, lunchStart, lunchEnd, clockOut, note, initialEntry.date]
  );

  const preview = useMemo(
    () => calculateDaySummary(draftEntry, settings),
    [draftEntry, settings]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isValidDateKey(date)) {
      setFormError('Informe uma data válida.');
      return;
    }
    if (preview.validationError) {
      setFormError(preview.validationError);
      return;
    }
    setFormError(null);
    onSave(draftEntry);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl bg-white border border-[#E4E7EC] p-6 shadow-xl my-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="entry-modal-title" className="text-lg font-semibold text-[#111827]">
              {isNew ? 'Lançar registro de ponto' : 'Editar horários do dia'}
            </h2>
            <p className="mt-0.5 text-sm text-[#475467]">
              Ajuste os quatro horários e veja a compensação de almoço e extras em tempo real.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar edição"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#475467] hover:bg-[#F5F6F8]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label htmlFor="entry-date" className="block text-sm font-medium text-[#111827] mb-1.5">
              Data
            </label>
            <input
              id="entry-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={!isNew}
              className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm font-mono tabular-nums text-[#111827] disabled:bg-[#F5F6F8] disabled:text-[#475467] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="entry-clock-in" className="block text-sm font-medium text-[#111827] mb-1.5">
                Chegada
              </label>
              <input
                id="entry-clock-in"
                type="time"
                value={clockIn}
                onChange={(e) => setClockIn(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
              />
            </div>

            <div>
              <label htmlFor="entry-lunch-start" className="block text-sm font-medium text-[#111827] mb-1.5">
                Entrada almoço
              </label>
              <input
                id="entry-lunch-start"
                type="time"
                value={lunchStart}
                onChange={(e) => setLunchStart(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
              />
            </div>

            <div>
              <label htmlFor="entry-lunch-end" className="block text-sm font-medium text-[#111827] mb-1.5">
                Volta almoço
              </label>
              <input
                id="entry-lunch-end"
                type="time"
                value={lunchEnd}
                onChange={(e) => setLunchEnd(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
              />
            </div>

            <div>
              <label htmlFor="entry-clock-out" className="block text-sm font-medium text-[#111827] mb-1.5">
                Saída
              </label>
              <input
                id="entry-clock-out"
                type="time"
                value={clockOut}
                onChange={(e) => setClockOut(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm font-mono tabular-nums text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
              />
            </div>
          </div>

          {/* Live calculation preview */}
          <div className="rounded-lg bg-[#F5F6F8] border border-[#E4E7EC] p-3.5 text-sm">
            <div className="grid grid-cols-3 gap-3">
              <div>
                <p className="text-xs text-[#475467]">Almoço permitido</p>
                <p className="mt-0.5 font-mono tabular-nums font-medium text-[#111827]">
                  {formatMinutesHuman(preview.allowedLunchMinutes)}
                  {preview.lunchBonusMinutes > 0 && (
                    <span className="text-xs text-[#B45309] ml-1">
                      (+{preview.lunchBonusMinutes}m)
                    </span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#475467]">Trabalhado</p>
                <p className="mt-0.5 font-mono tabular-nums font-medium text-[#111827]">
                  {preview.status === 'complete' ? formatDuration(preview.workedMinutes) : '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#475467]">
                  {preview.status === 'complete' ? 'Saldo / Extra' : preview.lateMinutes > 0 ? 'A compensar' : 'Saldo / Extra'}
                </p>
                <p
                  className={`mt-0.5 font-mono tabular-nums font-medium ${
                    preview.status !== 'complete' && preview.lateMinutes > 0
                      ? 'text-[#B91C1C]'
                      : preview.balanceMinutes === null
                        ? 'text-[#475467]'
                        : preview.balanceMinutes > 0
                          ? 'text-[#15803D]'
                          : preview.balanceMinutes < 0
                            ? 'text-[#B91C1C]'
                            : 'text-[#111827]'
                  }`}
                >
                  {preview.balanceMinutes !== null
                    ? formatDuration(preview.balanceMinutes, true)
                    : preview.lateMinutes > 0
                      ? `+${preview.lateMinutes}m (${preview.expectedClockOut})`
                      : '—'}
                </p>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="entry-note" className="text-sm font-medium text-[#111827]">
                Observação (opcional)
              </label>
              <span className="text-xs font-mono tabular-nums text-[#475467]">
                {note.length}/{FIELD_CONSTRAINTS.noteMaxLength}
              </span>
            </div>
            <input
              id="entry-note"
              type="text"
              maxLength={FIELD_CONSTRAINTS.noteMaxLength}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ex.: Cheguei mais cedo e compensei no almoço"
              className="w-full min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-[#0F5156]"
            />
          </div>

          {(formError || preview.validationError) && (
            <p className="text-sm font-medium text-[#B91C1C]" role="alert">
              {formError || preview.validationError}
            </p>
          )}

          <div className="flex items-center justify-between gap-3 pt-2">
            {onDelete && !isNew ? (
              <button
                type="button"
                onClick={() => onDelete(initialEntry.date)}
                className="inline-flex items-center gap-1.5 min-h-[44px] rounded-lg px-3 py-2 text-sm font-medium text-[#B91C1C] hover:bg-[#FEF2F2] transition-colors"
              >
                <Trash2 className="w-4 h-4 shrink-0" />
                Excluir
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] rounded-lg border border-[#D0D5DD] bg-white px-4 py-2 text-sm font-medium text-[#111827] hover:bg-[#F9FAFB] transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-lg bg-[#0F5156] px-5 py-2 text-sm font-medium text-white hover:bg-[#0B3E42] transition-colors"
              >
                Salvar horários
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
