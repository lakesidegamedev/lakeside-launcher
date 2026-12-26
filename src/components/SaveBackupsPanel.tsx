import { useEffect, useState } from "react";
import { DEMO_BACKUPS } from "../lib/demo";
import { formatBytes } from "../lib/format";
import {
  createSaveBackup,
  deleteSaveBackup,
  isDesktop,
  listSaveBackups,
  restoreSaveBackup,
  type SaveBackup,
} from "../lib/tauri";

const BACKUP_PRODUCTS = new Set(["urban-sprawl", "corporate-warfare", "ahd", "grand-century-desktop"]);

export function SaveBackupsPanel({ productId, running }: { productId: string; running: boolean }): JSX.Element | null {
  const desktop = isDesktop();
  const [backups, setBackups] = useState<SaveBackup[]>(() => (desktop ? [] : DEMO_BACKUPS[productId] ?? []));
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setConfirmId(null);
    setStatus(null);
    if (!desktop) {
      setBackups(DEMO_BACKUPS[productId] ?? []);
      return;
    }
    let active = true;
    void listSaveBackups(productId).then(
      (list) => { if (active) setBackups(list); },
      () => { if (active) setBackups([]); },
    );
    return () => { active = false; };
  }, [desktop, productId]);

  if (!BACKUP_PRODUCTS.has(productId)) return null;

  const handleCreate = async () => {
    setBusy(true);
    setStatus(null);
    try {
      if (!desktop) {
        const next: SaveBackup = {
          id: `b-demo-${Date.now()}`,
          productId,
          label: label.trim() || "Manual backup",
          createdAt: Math.floor(Date.now() / 1000),
          fileCount: 3,
          totalBytes: 245760,
        };
        setBackups((cur) => [next, ...cur]);
        setLabel("");
        setStatus("Preview backup created.");
        return;
      }
      const created = await createSaveBackup(productId, label.trim() || undefined);
      setBackups((cur) => [created, ...cur]);
      setLabel("");
      setStatus(`Saved "${created.label}".`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (id: string) => {
    setBusy(true);
    setStatus(null);
    try {
      if (!desktop) {
        setConfirmId(null);
        setStatus("Preview restore simulated (saves untouched).");
        return;
      }
      const restored = await restoreSaveBackup(productId, id);
      setConfirmId(null);
      setStatus(`Restored "${restored.label}".`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    setStatus(null);
    try {
      if (desktop) await deleteSaveBackup(productId, id);
      setBackups((cur) => cur.filter((b) => b.id !== id));
      setConfirmId(null);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="panel save-backups-panel" aria-label="Save backups">
      <div className="build-option">
        <h3>Save backups</h3>
        <span className="source-pill">{desktop ? "Local" : "Preview"}</span>
      </div>
      <div className="backup-create-row">
        <input type="text" value={label} maxLength={64} placeholder="Optional backup label" aria-label="Backup label" onChange={(e) => setLabel(e.target.value)} />
        <button type="button" className="btn sm" disabled={busy} onClick={() => void handleCreate()}>Back up now</button>
      </div>
      {status ? <div className="sub" role="status">{status}</div> : null}
      {backups.length === 0 ? (
        <div className="sub muted">No backups saved yet.</div>
      ) : (
        <ul className="backup-list">
          {backups.map((b) => (
            <li key={b.id} className="backup-item">
              <div className="backup-copy">
                <b>{b.label}</b>
                <small className="muted">{new Date(b.createdAt * 1000).toLocaleDateString()} · {b.fileCount} files · {formatBytes(b.totalBytes)}</small>
              </div>
              {confirmId === b.id ? (
                <div className="btnrow">
                  <button type="button" className="btn sm p" disabled={busy || running} onClick={() => void handleRestore(b.id)}>Confirm</button>
                  <button type="button" className="btn sm" onClick={() => setConfirmId(null)}>Cancel</button>
                </div>
              ) : (
                <div className="btnrow">
                  <button type="button" className="btn sm" disabled={busy || running} title={running ? "Close the game before restoring a backup" : "Restore this save snapshot"} onClick={() => setConfirmId(b.id)}>Restore</button>
                  <button type="button" className="btn sm danger" disabled={busy} onClick={() => void handleDelete(b.id)}>Delete</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
