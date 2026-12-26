export function ShortcutsModal({ open, onClose }: { open: boolean; onClose: () => void }): JSX.Element | null {
  if (!open) return null;
  const rows: [string, string][] = [
    ["Ctrl+K / Cmd+K", "Open command palette"],
    ["?", "Toggle keyboard shortcuts"],
    ["1 – 5", "Jump to Home, Library, Store, Downloads, Settings"],
    ["Esc", "Close active overlay or palette"],
  ];
  return (
    <div className="palette-backdrop" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" onClick={onClose}>
      <div className="shortcuts-modal" onClick={(e) => e.stopPropagation()}>
        <header className="shortcuts-head">
          <h2>Keyboard shortcuts</h2>
          <button type="button" className="btn sm" onClick={onClose}>Close</button>
        </header>
        <ul className="shortcuts-list">
          {rows.map(([key, desc]) => (
            <li key={key}>
              <kbd>{key}</kbd>
              <span>{desc}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
